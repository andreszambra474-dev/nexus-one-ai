import {
  DEFAULT_TEXT_MODEL,
  DEFAULT_IMAGE_MODEL,
  buildImageRequest,
  cleanText,
  extractImage,
  welcomePromptFor,
  buildChatRequest,
  buildToolPrompt,
  extractText,
  friendlyGeminiError,
  geminiErrorCode,
  localChatReply,
  localToolReply,
  normalizeMessages,
} from "./ai-core.mjs";
import { verifyFirebaseToken, reserveImageJob, completeImageJob, refundImageJob } from "./firebase-rest.js";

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
  if (!apiKey) {
    return reply({
      mode: "local",
      model: "modo-local",
      text: tool ? localToolReply(tool.id, tool.fields, tool.currency) : localChatReply(messages),
      note: "Respuesta local: configura GEMINI_API_KEY como secreto del Worker para activar Gemini.",
    });
  }

  try {
    const modelTier = body.modelTier === "lite" ? "lite" : "standard";
    const result = await callGeminiText(messages, tool, env, modelTier);
    return reply({ mode: "gemini", tier: modelTier, model: result.model, text: result.text, attemptedModels: result.attemptedModels, usage: result.usage });
  } catch (error) {
    return reply({
      mode: "local",
      degraded: true,
      model: "modo-local",
      errorCode: geminiErrorCode(error),
      attemptedModels: error.attemptedModels || [],
      text: `${friendlyGeminiError(error)}\\n\\n${tool ? localToolReply(tool.id, tool.fields, tool.currency) : localChatReply(messages)}`,
    });
  }
}

const DEFAULT_TEXT_FALLBACKS = Object.freeze([
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
]);
const LITE_TEXT_MODELS = Object.freeze([
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
]);

function textModelCandidates(env, tier = "standard") {
  const configured = String(env.GEMINI_TEXT_MODELS || "")
    .split(",").map(value => value.trim()).filter(Boolean);
  const primary = String(env.GEMINI_TEXT_MODEL || "").trim();
  const standard = configured.length
    ? configured
    : [...(primary ? [primary] : []), ...DEFAULT_TEXT_FALLBACKS];
  const requested = tier === "lite"
    ? [...LITE_TEXT_MODELS, ...standard]
    : standard;
  return [...new Set(requested)].slice(0, 6);
}

function isRetryableGeminiError(error) {
  const message = String(error?.message || error || "");
  const status = Number(message.match(/GEMINI_HTTP_(\d{3})/)?.[1] || 0);
  return [404, 408, 409, 429, 500, 502, 503, 504].includes(status)
    || /network|fetch failed|timeout|abort|EMPTY_GEMINI_RESPONSE/i.test(message);
}

async function callGeminiText(messages, tool, env, tier = "standard") {
  const models = textModelCandidates(env, tier);
  const attemptedModels = [];
  let lastError = new Error("GEMINI_ERROR");
  for (const model of models) {
    attemptedModels.push(model);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      let response;
      try {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            signal: controller.signal,
            headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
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
      const payload = await response.json();
      const text = extractText(payload);
      if (!text) throw new Error("EMPTY_GEMINI_RESPONSE");
      return {
        model, text, attemptedModels,
        usage: {
          promptTokens: Number(payload.usageMetadata?.promptTokenCount || 0),
          outputTokens: Number(payload.usageMetadata?.candidatesTokenCount || 0),
          totalTokens: Number(payload.usageMetadata?.totalTokenCount || 0),
        },
      };
    } catch (error) {
      clearTimeout(timeout);
      lastError = error;
      if (!isRetryableGeminiError(error)) break;
    }
  }
  lastError.attemptedModels = attemptedModels;
  throw lastError;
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
    ? ((/^AIza[\w-]{30,}$/.test(key) || key.startsWith("AQ."))
      ? { level: "ok", code: "GEMINI_API_KEY_PRESENT", message: "GEMINI_API_KEY presente con formato válido." }
      : { level: "error", code: "GEMINI_API_KEY_FORMAT", message: "La clave Gemini no tiene un formato reconocido (AIza o AQ.)." })
    : { level: "error", code: "GEMINI_API_KEY_MISSING", message: "Falta el secreto GEMINI_API_KEY del Worker." });
  checks.push(firebase.present && firebase.hasPrivateKey && firebase.projectMatch
    ? { level: "ok", code: "FIREBASE_SERVICE_ACCOUNT_PRESENT", message: "Cuenta de servicio Firebase presente y proyecto coincidente." }
    : { level: "error", code: "FIREBASE_SERVICE_ACCOUNT_MISSING_OR_INVALID", message: "Configura FIREBASE_SERVICE_ACCOUNT_JSON y FIREBASE_PROJECT_ID como variables del Worker." });
  checks.push(env.FIREBASE_WEB_API_KEY
    ? { level: "ok", code: "FIREBASE_WEB_API_KEY_PRESENT", message: "Identity Toolkit disponible para validar cuentas deshabilitadas y tokens revocados." }
    : { level: "error", code: "FIREBASE_WEB_API_KEY_MISSING", message: "Configura FIREBASE_WEB_API_KEY para verificar el estado de las cuentas Firebase." });
  checks.push(env.OPENAI_API_KEY
    ? { level: "ok", code: "OPENAI_IMAGE_KEY_PRESENT", message: "OPENAI_API_KEY presente para generación y edición GPT Image." }
    : { level: "info", code: "OPENAI_IMAGE_KEY_OPTIONAL", message: "OPENAI_API_KEY no configurada; GPT Image no estará disponible hasta añadir el secreto." });
  checks.push({ level: "info", code: "MODELS", message: `Texto (fallback): ${textModelCandidates(env).join(" → ")} · Imagen Gemini: ${env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL} · GPT Image: ${env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-flare"}` });
  return reply({
    ok: checks.every(item => item.level !== "error"),
    environment: "cloudflare-workers",
    projectIdConfigured: Boolean(projectId),
    firebaseAuthLookupConfigured: Boolean(env.FIREBASE_WEB_API_KEY),
    geminiKey: { present: Boolean(key), plausible: Boolean(key && /^AIza[\w-]{30,}$/.test(key)) },
    firebaseAdmin: firebase,
    models: {
      text: textModelCandidates(env),
      image: env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
    },
    checks,
    hint: "El diagnóstico nunca devuelve claves privadas.",
  });
}


const IMAGE_PLANS = Object.freeze({ free: 0, basic: 599, plus: 1299, pro: 1999, ultra_max: 2999 });

async function callGeminiImage(prompt, image, env) {
  const model = env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
      {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify(buildImageRequest({ prompt, image })),
      },
    );
    if (!response.ok) throw new Error("IMAGE_PROVIDER_ERROR_" + response.status);
    const found = extractImage(await response.json());
    if (!found) throw new Error("NO_IMAGE_RETURNED");
    return found;
  } finally { clearTimeout(timeout); }
}

async function callFluxImage(prompt, image, env, modelName) {
  if (!env.AI?.run) throw new Error("FLUX_BINDING_NOT_CONFIGURED");
  const model = modelName === "flux-2" ? "@cf/black-forest-labs/flux-2-klein-9b" : "@cf/black-forest-labs/flux-1-schnell";
  let result;
  if (modelName === "flux-2") {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", "1024");
    form.append("height", "1024");
    if (image?.data) {
      const bytes = Uint8Array.from(atob(image.data), char => char.charCodeAt(0));
      form.append("input_image_0", new Blob([bytes], { type: image.mimeType || "image/png" }), "reference.png");
    }
    const encoded = new Response(form);
    result = await env.AI.run(model, {
      multipart: { body: encoded.body, contentType: encoded.headers.get("content-type") },
    });
  } else {
    if (image) throw new Error("FLUX1_EDIT_UNSUPPORTED");
    result = await env.AI.run(model, { prompt, steps: 4 });
  }
  if (!result?.image) throw new Error("FLUX_EMPTY_IMAGE");
  return { data: result.image, mimeType: "image/jpeg", model };
}

async function callOpenAIImage(prompt, image, env, identity, modelName) {
  if (!env.OPENAI_API_KEY) throw new Error("OPENAI_IMAGE_KEY_MISSING");
  const model = modelName === "gpt-image-2.6-sunburst" ? modelName : "gpt-image-2.6-flare";
  const safetyIdentifier = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity.uid));
  const safetyId = [...new Uint8Array(safetyIdentifier)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const editing = Boolean(image?.data);
  const endpoint = editing ? "edits" : "generations";
  const body = {
    model, prompt, size: "1024x1024", quality: "medium", output_format: "png",
    safety_identifier: safetyId, n: 1,
  };
  if (editing) body.images = [{ image_url: `data:${image.mimeType};base64,${image.data}` }];
  const response = await fetch(`https://api.openai.com/v1/images/${endpoint}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = String(payload.error?.message || "").slice(0, 160);
    throw new Error(`OPENAI_IMAGE_HTTP_${response.status}${detail ? ": " + detail : ""}`);
  }
  const data = payload.data?.[0]?.b64_json;
  if (!data) throw new Error("OPENAI_IMAGE_EMPTY_RESPONSE");
  return { data, mimeType: "image/png", model: payload.model || model };
}

async function handleImage(request, env) {
  if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
  let body;
  try { body = await request.json(); } catch { return reply({ error: "JSON no válido." }, 400); }

  const purpose = ["welcome", "image", "edit"].includes(body.purpose) ? body.purpose : "image";
  const imageProvider = ["openai", "gemini", "flux"].includes(body.provider) ? body.provider : "openai";
  const openaiModel = body.openaiModel === "gpt-image-2.6-sunburst" ? "gpt-image-2.6-sunburst" : "gpt-image-2.6-flare";
  const fluxModel = body.fluxModel === "flux-2" ? "flux-2" : "flux-1";
  if (imageProvider === "openai" && !env.OPENAI_API_KEY) return reply({
    code: "OPENAI_IMAGE_NOT_CONFIGURED",
    error: "Añade OPENAI_API_KEY como secreto del Worker para activar GPT Image.",
  }, 503);
  if (imageProvider === "gemini" && !env.GEMINI_API_KEY) return reply({
    code: "GEMINI_IMAGE_NOT_CONFIGURED",
    error: "Añade GEMINI_API_KEY como secreto del Worker para activar imágenes Gemini.",
  }, 503);
  if (imageProvider === "flux" && !env.AI?.run) return reply({
    code: "FLUX_BINDING_NOT_CONFIGURED",
    error: "El servicio Cloudflare FLUX no está disponible en este Worker.",
  }, 503);
  const token = (request.headers.get("authorization") || "").match(/^Bearer (.+)$/i)?.[1] || "";
  let identity;
  try { identity = await verifyFirebaseToken(token, env); }
  catch (error) {
    const message = String(error?.message || "");
    const status = message === "AUTH_REQUIRED" ? 401 : 401;
    return reply({ error: status === 401 ? "No se pudo verificar tu sesión con Firebase. Inicia sesión nuevamente." : "Sesión no válida." }, status);
  }
  if (purpose === "welcome" && !identity.google) {
    return reply({ code: "GOOGLE_VERIFIED_REQUIRED", error: "La imagen de bienvenida es exclusiva de cuentas verificadas que ingresaron con Google." }, 403);
  }
  if (purpose !== "welcome" && !identity.emailVerified) {
    return reply({ error: "Verifica tu correo antes de generar o editar imágenes." }, 403);
  }

  const prompt = purpose === "welcome"
    ? welcomePromptFor(body.name || identity.email || "")
    : cleanText(body.prompt, 2000);
  if (purpose !== "welcome" && prompt.length < 5) {
    return reply({ error: "Describe la imagen con al menos 5 caracteres." }, 400);
  }
  let image = null;
  if (purpose === "edit") {
    const data = cleanText(body.image?.data, 8 * 1024 * 1024);
    const mimeType = cleanText(body.image?.mimeType, 40);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(mimeType) || !/^[A-Za-z0-9+/=]+$/.test(data)) {
      return reply({ error: "Adjunta una imagen PNG, JPEG, WebP o GIF válida." }, 400);
    }
    image = { data, mimeType };
  }

  const jobId = crypto.randomUUID();
  let reservation;
  try {
    reservation = await reserveImageJob(env, identity, purpose, jobId, IMAGE_PLANS);
    if (reservation.alreadyGenerated) {
      return reply({ alreadyGenerated: true, message: "Esta cuenta ya recibió su imagen de bienvenida." });
    }
  } catch (error) {
    const noCredits = error?.message === "NO_CREDITS";
    console.error("IMAGE_RESERVE_FAILURE", String(error?.message || "").slice(0, 100));
    return reply({
      code: noCredits ? "NO_CREDITS" : "RESERVATION_FAILED",
      error: noCredits ? "No tienes créditos de imagen disponibles." : "No se pudo reservar la generación. Inténtalo de nuevo.",
    }, noCredits ? 402 : 503);
  }

  try {
    const generated = imageProvider === "flux"
      ? await callFluxImage(prompt, image, env, fluxModel)
      : imageProvider === "openai"
        ? await callOpenAIImage(prompt, image, env, identity, openaiModel)
        : await callGeminiImage(prompt, image, env);
    await completeImageJob(env, reservation, purpose);
    return reply({ jobId, purpose, provider: imageProvider, model: generated.model || env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL, mimeType: generated.mimeType, imageBase64: generated.data });
  } catch (error) {
    console.error("IMAGE_GENERATION_FAILURE", jobId, String(error?.message || "").slice(0, 100));
    try { await refundImageJob(env, reservation); }
    catch (refundError) {
      console.error("REFUND_REQUIRES_RECONCILIATION", jobId, String(refundError?.message || "").slice(0, 100));
    }
    const status = /IMAGE_PROVIDER_ERROR_429|RESOURCE_EXHAUSTED/.test(String(error?.message || "")) ? 429 : 502;
    return reply({
      error: status === 429 ? "Cuota del proveedor agotada. Inténtalo más tarde." : "No se pudo generar la imagen; se intentó devolver el crédito.",
      jobId,
    }, status);
  }
}

async function route(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/health") {
    if (!["GET", "HEAD"].includes(request.method)) return reply({ error: "Método no permitido." }, 405);
    return handleHealth(env);
  }
  if (url.pathname === "/api/chat") return handleChat(request, env);
  if (url.pathname === "/api/generate-image") return handleImage(request, env);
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
