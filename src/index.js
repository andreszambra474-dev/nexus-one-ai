import {
  DEFAULT_TEXT_MODEL,
  DEFAULT_IMAGE_MODEL,
  buildChatRequest,
  buildToolPrompt,
  extractText,
  friendlyGeminiError,
  geminiErrorCode,
  localChatReply,
  localToolReply,
  normalizeMessages,
} from "../netlify/lib/ai-core.mjs";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
const buckets = new Map();

function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key) || { start: now, hits: 0 };
  if (now - entry.start > windowMs) { entry.start = now; entry.hits = 0; }
  entry.hits += 1;
  buckets.set(key, entry);
  if (buckets.size > 2000) {
    for (const [k, value] of buckets) if (now - value.start > windowMs) buckets.delete(k);
  }
  return entry.hits <= max;
}

function clientKey(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return ip.slice(0, 64);
}

async function handleChat(request, env) {
  if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
  let body;
  try { body = await request.json(); } catch { return reply({ error: "JSON no válido." }, 400); }

  let messages;
  try { messages = normalizeMessages(body.messages); }
  catch (error) { return reply({ error: error.message }, 400); }

  const tool = body.tool?.id ? {
    id: String(body.tool.id).slice(0, 40),
    fields: body.tool.fields && typeof body.tool.fields === "object" && !Array.isArray(body.tool.fields) ? body.tool.fields : {},
    currency: String(body.tool.currency || "USD").slice(0, 10),
  } : null;
  if (tool) {
    try { buildToolPrompt(tool.id, tool.fields, tool.currency); }
    catch (error) { return reply({ error: error.message }, 400); }
  }

  const apiKey = env.GEMINI_API_KEY;
  const key = clientKey(request);
  if (apiKey && !rateLimit(`chat:${key}`, 40, 60 * 60 * 1000)) {
    return reply({ error: "Límite horario alcanzado. El asistente local sigue disponible en la app." }, 429);
  }
  const model = env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL;
  if (!apiKey) {
    return reply({
      mode: "local",
      model: "modo-local",
      text: tool ? localToolReply(tool.id, tool.fields, tool.currency) : localChatReply(messages),
      note: "Respuesta local: configura GEMINI_API_KEY como secreto del Worker para activar Gemini.",
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    let response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify(buildChatRequest(messages, {
            maxOutputTokens: Number(env.GEMINI_MAX_OUTPUT_TOKENS) || 2200,
            tool,
          })),
        },
      );
    } finally { clearTimeout(timeout); }
    if (!response.ok) {
      let detail = "";
      try { detail = String((await response.json())?.error?.message || "").slice(0, 120); } catch {}
      throw new Error(`GEMINI_HTTP_${response.status}${detail ? ": " + detail : ""}`);
    }
    const text = extractText(await response.json());
    if (!text) throw new Error("EMPTY_GEMINI_RESPONSE");
    return reply({ mode: "gemini", model, text });
  } catch (error) {
    return reply({
      mode: "local",
      degraded: true,
      model: "modo-local",
      errorCode: geminiErrorCode(error),
      text: `${friendlyGeminiError(error)}\\n\\n${tool ? localToolReply(tool.id, tool.fields, tool.currency) : localChatReply(messages)}`,
    });
  }
}

function handleHealth(env) {
  const key = env.GEMINI_API_KEY || "";
  const projectId = env.FIREBASE_PROJECT_ID || "";
  const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT_JSON || "";
  let firebase = { present: Boolean(serviceAccount), projectMatch: null, hasPrivateKey: false };
  if (serviceAccount) {
    try {
      const account = JSON.parse(serviceAccount);
      firebase = {
        present: true,
        projectMatch: Boolean(projectId) && account.project_id === projectId,
        hasPrivateKey: Boolean(account.private_key && account.client_email),
      };
    } catch { firebase = { present: true, projectMatch: false, hasPrivateKey: false, invalidJson: true }; }
  }
  const checks = [];
  checks.push(key
    ? (/^AIza[\w-]{30,}$/.test(key)
      ? { level: "ok", code: "GEMINI_API_KEY_PRESENT", message: "GEMINI_API_KEY presente con formato válido." }
      : { level: "error", code: "GEMINI_API_KEY_FORMAT", message: "La clave Gemini no tiene el formato esperado." })
    : { level: "error", code: "GEMINI_API_KEY_MISSING", message: "Falta el secreto GEMINI_API_KEY del Worker." });
  checks.push(firebase.present && firebase.hasPrivateKey && firebase.projectMatch
    ? { level: "ok", code: "FIREBASE_SERVICE_ACCOUNT_PRESENT", message: "Cuenta de servicio Firebase presente y proyecto coincidente." }
    : { level: "info", code: "FIREBASE_IMAGE_MIGRATION_PENDING", message: "La integración segura de Firebase/Firestore para imágenes aún no está migrada a Workers." });
  checks.push({ level: "info", code: "MODELS", message: `Texto: ${env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL} · Imagen: ${env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL}` });
  return reply({
    ok: checks.every(item => item.level !== "error"),
    environment: "cloudflare-workers",
    projectIdConfigured: Boolean(projectId),
    geminiKey: { present: Boolean(key), plausible: Boolean(key && /^AIza[\w-]{30,}$/.test(key)) },
    firebaseAdmin: firebase,
    models: {
      text: env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL,
      image: env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
    },
    checks,
    hint: "El diagnóstico nunca devuelve claves privadas.",
  });
}

async function route(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/health") {
    if (!["GET", "HEAD"].includes(request.method)) return reply({ error: "Método no permitido." }, 405);
    return handleHealth(env);
  }
  if (url.pathname === "/api/chat") return handleChat(request, env);
  if (url.pathname === "/api/generate-image") {
    return reply({
      code: "IMAGE_SERVICE_MIGRATION_PENDING",
      error: "La generación de imágenes estará disponible cuando termine la migración segura de Firebase y Firestore.",
    }, 503);
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    try {
      const response = await route(request, env);
      const headers = new Headers(response.headers);
      headers.set("x-content-type-options", "nosniff");
      headers.set("referrer-policy", "strict-origin-when-cross-origin");
      headers.set("x-frame-options", "DENY");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
      console.error("WORKER_UNHANDLED_ERROR", String(error?.message || error).slice(0, 160));
      return reply({ error: "Error interno del servidor." }, 500);
    }
  },
};
