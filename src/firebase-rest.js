const TOKEN_URL = "https://oauth2.googleapis.com/token";
const FIRESTORE_ROOT = "https://firestore.googleapis.com/v1/projects";
const FIREBASE_KEYS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let firebaseKeys = null;
let firebaseKeysUntil = 0;
const accessTokens = new Map();

const b64url = value => btoa(String.fromCharCode(...new Uint8Array(value)))
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const decodePart = value => JSON.parse(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4)));
const pemBytes = pem => Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "")), c => c.charCodeAt(0));

export async function verifyFirebaseToken(token, env) {
  if (!token || !env.FIREBASE_PROJECT_ID) throw new Error("AUTH_REQUIRED");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("INVALID_TOKEN");
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("INVALID_TOKEN_ALGORITHM");
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== env.FIREBASE_PROJECT_ID ||
      claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` ||
      !claims.sub || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 300 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 300) {
    throw new Error("INVALID_TOKEN_CLAIMS");
  }
  if (!firebaseKeys || Date.now() > firebaseKeysUntil) {
    const response = await fetch(FIREBASE_KEYS_URL);
    if (!response.ok) throw new Error("FIREBASE_KEYS_UNAVAILABLE");
    firebaseKeys = await response.json();
    firebaseKeysUntil = Date.now() + 50 * 60 * 1000;
  }
  const jwk = firebaseKeys.keys?.find(key => key.kid === header.kid);
  if (!jwk) throw new Error("UNKNOWN_TOKEN_KEY");
  const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey,
    Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - parts[2].length % 4) % 4)), c => c.charCodeAt(0)),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new Error("INVALID_TOKEN_SIGNATURE");
  if (!env.FIREBASE_WEB_API_KEY) throw new Error("FIREBASE_AUTH_LOOKUP_NOT_CONFIGURED");
  {
    const lookup = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: token }),
    });
    if (!lookup.ok) throw new Error("INVALID_OR_REVOKED_TOKEN");
    const user = (await lookup.json()).users?.[0];
    if (!user || user.disabled || (Number(user.validSince || 0) && Number(claims.auth_time || 0) < Number(user.validSince))) {
      throw new Error("INVALID_OR_REVOKED_TOKEN");
    }
  }
  const providers = claims.firebase?.identities?.["google.com"];
  return {
    uid: claims.sub,
    email: claims.email || "",
    emailVerified: claims.email_verified === true,
    google: claims.email_verified === true &&
      (claims.firebase?.sign_in_provider === "google.com" || (Array.isArray(providers) && providers.length > 0)),
  };
}

async function serviceAccessToken(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON || !env.FIREBASE_PROJECT_ID) throw new Error("FIREBASE_ADMIN_NOT_CONFIGURED");
  const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (account.project_id !== env.FIREBASE_PROJECT_ID || !account.client_email || !account.private_key) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_INVALID");
  }
  const cached = accessTokens.get(account.client_email);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const body = b64url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = `${head}.${body}`;
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${b64url(signature)}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error("FIREBASE_OAUTH_FAILED");
  const result = await response.json();
  accessTokens.set(account.client_email, { token: result.access_token, expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000 });
  return result.access_token;
}

const val = {
  string: value => ({ stringValue: String(value) }),
  integer: value => ({ integerValue: String(value) }),
  boolean: value => ({ booleanValue: Boolean(value) }),
  timestamp: value => ({ timestampValue: new Date(value).toISOString() }),
  map: fields => ({ mapValue: { fields } }),
  null: () => ({ nullValue: null }),
};
const decodeValue = value => {
  if (!value) return undefined;
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("mapValue" in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
  if ("nullValue" in value) return null;
  return undefined;
};
async function firestore(env, path, options = {}) {
  const token = await serviceAccessToken(env);
  const response = await fetch(`${FIRESTORE_ROOT}/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`, {
    ...options,
    headers: { authorization: `Bearer ${token}`, ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`FIRESTORE_HTTP_${response.status}`);
  return response.status === 204 ? {} : response.json();
}
function fieldsToObject(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}
async function getDocument(env, path) {
  const doc = await firestore(env, path);
  return doc ? { name: doc.name, updateTime: doc.updateTime, data: fieldsToObject(doc.fields) } : null;
}
async function commitWrites(env, writes) {
  const token = await serviceAccessToken(env);
  const response = await fetch(`${FIRESTORE_ROOT}/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents:commit`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ writes }),
  });
  if (!response.ok) throw new Error(`FIRESTORE_COMMIT_${response.status}`);
  return response.json();
}
async function updateWrite(env, docPath, fields, mask, currentDocument) {
  const name = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${docPath}`;
  return {
    update: { name, fields },
    updateMask: { fieldPaths: mask },
    currentDocument,
  };
}

export async function reserveImageJob(env, identity, purpose, jobId, plans) {
  const userPath = `users/${identity.uid}`;
  const jobPath = `generationJobs/${jobId}`;
  const existing = await getDocument(env, userPath);
  const user = existing?.data || {};
  const plan = Object.hasOwn(plans, user.plan) ? user.plan : "free";
  const credits = Number.isSafeInteger(user.imageCredits) && user.imageCredits >= 0 ? user.imageCredits : 0;
  if (purpose === "welcome" && user.welcomeImage?.jobId) return { alreadyGenerated: true };
  if (purpose !== "welcome" && credits < 1) throw new Error("NO_CREDITS");
  const now = new Date().toISOString();
  const userFields = purpose === "welcome"
    ? { freeImageUsed: val.boolean(true), welcomeImage: val.map({ status: val.string("reserved"), jobId: val.string(jobId), createdAt: val.timestamp(now) }), updatedAt: val.timestamp(now) }
    : { imageCredits: val.integer(credits - 1), updatedAt: val.timestamp(now) };
  userFields.plan = val.string(plan);
  const userMask = purpose === "welcome" ? ["freeImageUsed", "welcomeImage", "updatedAt", "plan"] : ["imageCredits", "updatedAt", "plan"];
  const userPrecondition = existing ? { updateTime: existing.updateTime } : { exists: false };
  const jobName = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${jobPath}`;
  await commitWrites(env, [
    await updateWrite(env, userPath, userFields, userMask, userPrecondition),
    { update: { name: jobName, fields: {
      uid: val.string(identity.uid), kind: val.string(purpose), status: val.string("reserved"),
      usedFreeWelcome: val.boolean(purpose === "welcome"), createdAt: val.timestamp(now),
    } }, currentDocument: { exists: false } },
  ]);
  return { reserved: true, userPath, jobPath, usedFreeWelcome: purpose === "welcome" };
}

export async function completeImageJob(env, reservation, purpose) {
  const job = await getDocument(env, reservation.jobPath);
  if (!job || job.data.status !== "reserved") throw new Error("JOB_STATE_CONFLICT");
  const now = new Date().toISOString();
  const writes = [await updateWrite(env, reservation.jobPath, {
    status: val.string("completed"), completedAt: val.timestamp(now),
  }, ["status", "completedAt"], { updateTime: job.updateTime })];
  if (purpose === "welcome") {
    const user = await getDocument(env, reservation.userPath);
    if (!user) throw new Error("USER_DOCUMENT_MISSING");
    writes.push(await updateWrite(env, reservation.userPath, {
      welcomeImage: val.map({ status: val.string("completed"), jobId: val.string(reservation.jobPath.split("/").pop()), createdAt: val.timestamp(now), completedAt: val.timestamp(now) }),
      updatedAt: val.timestamp(now),
    }, ["welcomeImage", "updatedAt"], { updateTime: user.updateTime }));
  }
  await commitWrites(env, writes);
}

export async function refundImageJob(env, reservation) {
  const job = await getDocument(env, reservation.jobPath);
  if (!job || job.data.status !== "reserved") return false;
  const user = await getDocument(env, reservation.userPath);
  if (!user) throw new Error("REFUND_USER_MISSING");
  const now = new Date().toISOString();
  const fields = reservation.usedFreeWelcome
    ? { freeImageUsed: val.boolean(false), welcomeImage: val.null(), updatedAt: val.timestamp(now) }
    : { imageCredits: val.integer((Number(user.data.imageCredits) || 0) + 1), updatedAt: val.timestamp(now) };
  const mask = reservation.usedFreeWelcome
    ? ["freeImageUsed", "welcomeImage", "updatedAt"]
    : ["imageCredits", "updatedAt"];
  await commitWrites(env, [
    await updateWrite(env, reservation.userPath, fields, mask, { updateTime: user.updateTime }),
    await updateWrite(env, reservation.jobPath, { status: val.string("refunded"), updatedAt: val.timestamp(now) }, ["status", "updatedAt"], { updateTime: job.updateTime }),
  ]);
  return true;
}
