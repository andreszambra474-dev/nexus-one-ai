import {
  DEFAULT_TEXT_MODEL,
  buildChatRequest,
  buildToolPrompt,
  extractText,
  friendlyGeminiError,
  geminiErrorCode,
  localChatReply,
  localToolReply,
  normalizeMessages,
} from '../lib/ai-core.mjs';

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });

const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key) || { start: now, hits: 0 };
  if (now - entry.start > windowMs) { entry.start = now; entry.hits = 0; }
  entry.hits += 1;
  buckets.set(key, entry);
  if (buckets.size > 2000) {
    for (const [k, v] of buckets) if (now - v.start > windowMs) buckets.delete(k);
  }
  return entry.hits <= max;
}

async function getAdmin() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const { default: admin } = await import('firebase-admin');
  if (!admin.apps.length) {
    const account = JSON.parse(raw);
    if (account.project_id !== process.env.FIREBASE_PROJECT_ID) {
      throw new Error('SERVICE_ACCOUNT_PROJECT_MISMATCH');
    }
    admin.initializeApp({ credential: admin.credential.cert(account), projectId: process.env.FIREBASE_PROJECT_ID });
  }
  return admin;
}

async function identify(event) {
  const token = (event.headers?.authorization || event.headers?.Authorization || '').match(/^Bearer (.+)$/i)?.[1];
  const ip = String(event.headers?.['x-forwarded-for'] || event.headers?.['client-ip'] || 'local').split(',')[0].trim().slice(0, 64);
  if (!token) return { uid: `guest:${ip}`, guest: true };
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    // Only the local dev server sets this flag; Netlify never receives it.
    if (process.env.NEXAONE_LOCAL_API === '1') return { uid: 'dev-user', guest: false };
    return { uid: `guest:${ip}`, guest: true };
  }
  try {
    const admin = await getAdmin();
    const decoded = await admin.auth().verifyIdToken(token);
    return { uid: decoded.uid, guest: false, emailVerified: Boolean(decoded.email_verified) };
  } catch (error) {
    console.error('CHAT_AUTH_FAILURE', String(error?.code || 'unknown'));
    return { uid: `guest:${ip}`, guest: true };
  }
}

export const handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Método no permitido.' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'JSON no válido.' }); }

  let messages;
  try { messages = normalizeMessages(body.messages); } catch (error) {
    return reply(400, { error: error.message });
  }
  const tool = body.tool?.id ? {
    id: String(body.tool.id).slice(0, 40),
    fields: body.tool.fields && typeof body.tool.fields === 'object' && !Array.isArray(body.tool.fields) ? body.tool.fields : {},
    currency: String(body.tool.currency || 'USD').slice(0, 10),
  } : null;
  if (tool) {
    try { buildToolPrompt(tool.id, tool.fields, tool.currency); }
    catch (error) { return reply(400, { error: error.message }); }
  }

  const identity = await identify(event);
  const hasKey = Boolean(process.env.GEMINI_API_KEY);
  // Local answers cost nothing; only rate-limit calls that really hit Gemini.
  if (hasKey && !rateLimit(`chat:${identity.uid}`, identity.guest ? 60 : 200, 60 * 60 * 1000)) {
    return reply(429, { error: 'Límite horario alcanzado. El asistente local sigue disponible en la app.' });
  }

  const model = process.env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL;
  if (!hasKey) {
    return reply(200, {
      mode: 'local',
      model: 'modo-local',
      text: tool ? localToolReply(tool.id, tool.fields, tool.currency) : localChatReply(messages),
      note: 'Respuesta local: configura GEMINI_API_KEY en el servidor para activar respuestas generadas.',
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify(buildChatRequest(messages, { maxOutputTokens: Number(process.env.GEMINI_MAX_OUTPUT_TOKENS) || 2200, tool })),
      },
    );
    if (!response.ok) {
      let detail = '';
      try {
        const data = await response.json();
        detail = String(data?.error?.message || '').slice(0, 120);
      } catch { /* ignore empty error body */ }
      throw new Error(`GEMINI_HTTP_${response.status}${detail ? ': ' + detail : ''}`);
    }
    const data = await response.json();
    const text = extractText(data);
    if (!text) throw new Error('EMPTY_GEMINI_RESPONSE');
    return reply(200, { mode: 'gemini', model, text });
  } catch (error) {
    console.error('CHAT_GEMINI_FAILURE', String(error?.message || error).slice(0, 120));
    return reply(200, {
      mode: 'local',
      degraded: true,
      model: 'modo-local',
      errorCode: geminiErrorCode(error),
      text: `${friendlyGeminiError(error)}\n\n${tool ? localToolReply(tool.id, tool.fields, tool.currency) : localChatReply(messages)}`,
    });
  } finally {
    clearTimeout(timeout);
  }
};
