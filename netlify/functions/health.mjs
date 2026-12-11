import { DEFAULT_IMAGE_MODEL, DEFAULT_TEXT_MODEL } from '../lib/ai-core.mjs';

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });

function describeKey(value) {
  if (!value) return { present: false, plausible: false };
  return { present: true, plausible: /^AIza[\w-]{30,}$/.test(value) };
}

function describeServiceAccount(raw, projectId) {
  if (!raw) return { present: false, projectMatch: null };
  try {
    const account = JSON.parse(raw);
    return {
      present: true,
      projectMatch: Boolean(projectId) && account.project_id === projectId,
      hasPrivateKey: Boolean(account.private_key && account.client_email),
    };
  } catch {
    return { present: true, projectMatch: false, hasPrivateKey: false, invalidJson: true };
  }
}

export const handler = async event => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return reply(405, { error: 'Método no permitido.' });
  const key = describeKey(process.env.GEMINI_API_KEY);
  const serviceAccount = describeServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON, process.env.FIREBASE_PROJECT_ID);
  const checks = [];

  if (!key.present) {
    checks.push({ level: 'error', code: 'GEMINI_API_KEY_MISSING', message: 'Falta GEMINI_API_KEY en el servidor. El chat y las herramientas trabajan en modo local.' });
  } else if (!key.plausible) {
    checks.push({ level: 'error', code: 'GEMINI_API_KEY_FORMAT', message: 'GEMINI_API_KEY no tiene el formato esperado de una clave de API de Gemini (AIza…). No la pegues en el campo de App Check.' });
  } else {
    checks.push({ level: 'ok', code: 'GEMINI_API_KEY_PRESENT', message: 'GEMINI_API_KEY presente con formato válido.' });
  }

  if (!serviceAccount.present) {
    checks.push({ level: 'error', code: 'FIREBASE_ADMIN_MISSING', message: 'Falta FIREBASE_SERVICE_ACCOUNT_JSON. Las imágenes y la bienvenida no pueden verificar sesiones.' });
  } else if (serviceAccount.invalidJson || !serviceAccount.hasPrivateKey) {
    checks.push({ level: 'error', code: 'FIREBASE_ADMIN_INVALID', message: 'FIREBASE_SERVICE_ACCOUNT_JSON no es un JSON de cuenta de servicio válido.' });
  } else if (serviceAccount.projectMatch === false) {
    checks.push({ level: 'error', code: 'FIREBASE_PROJECT_MISMATCH', message: 'FIREBASE_PROJECT_ID no coincide con project_id de la cuenta de servicio.' });
  } else {
    checks.push({ level: 'ok', code: 'FIREBASE_ADMIN_PRESENT', message: 'Firebase Admin configurado y proyecto coincidente.' });
  }

  checks.push({
    level: 'info',
    code: 'MODELS',
    message: `Texto: ${process.env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL} · Imagen: ${process.env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL}`,
  });

  return reply(200, {
    ok: checks.every(c => c.level !== 'error'),
    environment: process.env.NETLIFY ? 'netlify' : (process.env.NEXAONE_LOCAL_API === '1' ? 'local' : 'node'),
    projectIdConfigured: Boolean(process.env.FIREBASE_PROJECT_ID),
    geminiKey: key,
    firebaseAdmin: serviceAccount,
    models: {
      text: process.env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL,
      image: process.env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
    },
    checks,
    hint: 'Esta ruta nunca muestra el valor de las claves. Para probar Firebase Admin y Firestore necesitas una cuenta real.',
  });
};
