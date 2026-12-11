import { safeError } from "./storage.js";

// Generation now goes through the server. This means the 24 tools use
// GEMINI_API_KEY from Cloudflare Workers and no longer depend on an App Check site key.
const el = id => document.getElementById(id);
const SITE_KEY = 'nexaone-appcheck-public-site-key';
let working = false;
let legacyApp = null;
let legacyAppCheck = null;

const say = message => {
  if (el('geminiStatus')) el('geminiStatus').textContent = message;
  if (el('aiSetupStatus')) el('aiSetupStatus').textContent = message;
};
const log = message => { if (el('aiDebugLog')) el('aiDebugLog').value = message; };

async function loadLegacySdk() {
  const version = (await import('./config.js')).SDK_VERSION;
  const appModule = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`);
  const checkModule = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app-check.js`);
  return { ...appModule, ...checkModule };
}

async function initLegacy() {
  const key = (el('siteKeyInput')?.value || '').trim();
  if (!key) { say('El laboratorio heredado necesita una clave pública de App Check (6L…). No es obligatoria para generar.'); return false; }
  if (!/^6L[\w-]{15,}$/.test(key)) {
    say('Esa parece una clave secreta o una API key. La clave pública de App Check empieza por 6L; una GEMINI_API_KEY va solo en Cloudflare Workers.');
    return false;
  }
  try {
    const sdk = await loadLegacySdk();
    legacyApp = sdk.getApps().find(app => app.name === '[DEFAULT]') || sdk.initializeApp((await import('./config.js')).firebaseConfig);
    legacyAppCheck = sdk.initializeAppCheck(legacyApp, { provider: new sdk.ReCaptchaEnterpriseProvider(key), isTokenAutoRefreshEnabled: true });
    localStorage.setItem(SITE_KEY, key);
    say('App Check heredado inicializado. Para generar contenido ya no necesitas este paso.');
    return true;
  } catch (error) {
    log('App Check heredado: ' + safeError(error.message || error).slice(0, 400));
    say('El laboratorio heredado no pudo inicializarse. La generación normal usa el servidor y sigue disponible.');
    return false;
  }
}

async function serverGenerate(test = false) {
  if (working) return;
  const target = window.nexaAIContext?.();
  let payloadBody;
  if (test) {
    payloadBody = { messages: [{ role: 'user', content: 'Responde exactamente: NexaOne AI conectada.' }] };
  } else {
    if (!target) { say('No se pudo leer la herramienta actual.'); return; }
    const [id, , name, , description, fields] = target.tool;
    const values = target.values || {};
    if (!Object.values(values).some(value => String(value || '').trim())) {
      say('Escribe al menos un campo antes de generar.');
      return;
    }
    payloadBody = {
      messages: [{ role: 'user', content: `Genera el contenido de la herramienta ${name}.` }],
      tool: { id, fields: values, currency: el('currency')?.value || 'USD' },
    };
  }
  working = true;
  el('geminiGenerate') && (el('geminiGenerate').disabled = true);
  el('testGemini') && (el('testGemini').disabled = true);
  say('Conectando con el motor de IA…');
  try {
    let token = '';
    try { token = await window.nexaOneAuth?.getToken?.() || ''; } catch { /* guest */ }
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: token ? `Bearer ${token}` : '' },
      body: JSON.stringify(payloadBody),
    });
    let payload = {};
    try { payload = await response.json(); } catch { /* handled below */ }
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    if (test) {
      say(payload.mode === 'gemini'
        ? `Prueba correcta con Gemini: ${String(payload.text).slice(0, 100)}`
        : 'Prueba correcta en modo local. Configura GEMINI_API_KEY en Cloudflare Workers para activar Gemini.');
      log(`motor=${payload.mode || 'local'} modelo=${payload.model || 'n/a'}`);
      return;
    }
    if (window.nexaAIContext?.()?.tool?.[0] !== target.tool[0]) {
      say('Cambiaste de herramienta mientras se generaba. Vuelve a pulsar Generar.');
      return;
    }
    el('result').value = payload.text || '';
    window.nexaAISaveDraft?.();
    const firstLine = String(payload.text || '').split('\n')[0].slice(0, 140);
    if (payload.mode === 'gemini') {
      say(`Contenido generado con Gemini. Revísalo antes de guardar. ${firstLine}`);
    } else if (payload.degraded) {
      say(`Gemini falló (${payload.errorCode || 'error'}). Se entregó una alternativa local: ${firstLine}`);
    } else {
      say(`Modo local: configura GEMINI_API_KEY en Cloudflare Workers para usar Gemini. ${firstLine}`);
    }
    log(`motor=${payload.mode || 'local'} modelo=${payload.model || 'n/a'} código=${payload.errorCode || '-'} nota=${payload.note || '-'}`);
  } catch (error) {
    const detail = safeError(error.message || error);
    log('Error del motor: ' + detail.slice(0, 400));
    say('No se pudo consultar el motor de IA: ' + detail.slice(0, 180));
  } finally {
    working = false;
    if (el('geminiGenerate')) el('geminiGenerate').disabled = false;
    if (el('testGemini')) el('testGemini').disabled = false;
  }
}

async function serverHealth() {
  say('Consultando diagnóstico del servidor…');
  try {
    const response = await fetch('/api/health');
    const data = await response.json();
    const lines = (data.checks || []).map(c => `[${c.level.toUpperCase()}] ${c.code}: ${c.message}`);
    lines.push(`Entorno: ${data.environment} · clave Gemini: ${data.geminiKey?.present ? 'presente' : 'ausente'} · Firebase Admin: ${data.firebaseAdmin?.present ? 'presente' : 'ausente'}`);
    log(lines.join('\n'));
    say(data.ok ? 'Diagnóstico: servidor listo para IA.' : 'Diagnóstico: hay problemas de configuración. Revisa el detalle técnico.');
  } catch (error) {
    log('No se pudo consultar /api/health: ' + safeError(error.message || error).slice(0, 300));
    say('No se pudo consultar el diagnóstico del servidor.');
  }
}

if (el('siteKeyInput')) el('siteKeyInput').value = localStorage.getItem(SITE_KEY) || '';
el('activateGemini')?.addEventListener('click', () => { initLegacy(); });
el('checkAppCheck')?.addEventListener('click', async () => {
  if (!initLegacy()) return;
  say('Verificando token de App Check heredado…');
  try {
    const sdk = await loadLegacySdk();
    const result = await sdk.getToken(legacyAppCheck, false);
    if (!result?.token) throw new Error('Sin token');
    log('App Check heredado: token recibido (oculto por seguridad).');
    say('App Check heredado respondió. Recuerda que la generación usa la clave del servidor.');
  } catch (error) {
    log('App Check heredado: ' + safeError(error.message || error).slice(0, 400));
    say('App Check heredado no pudo validarse. No afecta a los botones Generar.');
  }
});
el('copyDiagnostic')?.addEventListener('click', async () => {
  const text = el('aiDebugLog')?.value || '';
  if (!text) { say('Todavía no hay un diagnóstico que copiar.'); return; }
  try { await navigator.clipboard.writeText(text); say('Diagnóstico copiado. No compartas claves privadas.'); }
  catch { el('aiDebugLog').focus(); el('aiDebugLog').select(); say('Selecciona y copia manualmente el texto.'); }
});
el('checkServerAI')?.addEventListener('click', serverHealth);
el('testGemini')?.addEventListener('click', () => serverGenerate(true));
el('geminiGenerate')?.addEventListener('click', () => serverGenerate(false));
say('Motor listo: los botones Generar usan la clave configurada en el servidor.');
