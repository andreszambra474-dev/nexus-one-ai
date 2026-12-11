import { randomUUID } from 'node:crypto';
import {
  DEFAULT_IMAGE_MODEL,
  buildImageRequest,
  cleanText,
  extractImage,
  isGoogleVerified,
  welcomePromptFor,
} from '../lib/ai-core.mjs';

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });
const plans = Object.freeze({ free: 0, basic: 599, plus: 1299, pro: 1999, ultra_max: 2999 });
const devWelcomeUsed = new Set();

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

function bearer(event) {
  return (event.headers?.authorization || event.headers?.Authorization || '').match(/^Bearer (.+)$/i)?.[1] || '';
}

async function identify(event, body) {
  const token = bearer(event);
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    if (process.env.NEXAONE_LOCAL_API !== '1') {
      return { error: reply(503, { code: 'IMAGE_SERVICE_NOT_CONFIGURED', error: 'El servicio de imágenes necesita configuración de servidor.' }) };
    }
    // Local preview only. The flag is set exclusively by scripts/dev-server.mjs.
    return { uid: cleanText(body.devUid, 64) || 'dev-user', google: true, emailVerified: true, local: true };
  }
  if (!token) return { error: reply(401, { error: 'Inicia sesión para usar imágenes.' }) };
  try {
    const admin = await getAdmin();
    const decoded = await admin.auth().verifyIdToken(token, true);
    return {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      google: isGoogleVerified(decoded),
    };
  } catch (error) {
    const code = String(error?.code || '');
    console.error('IMAGE_AUTH_FAILURE', code);
    if (String(error?.message || '').includes('SERVICE_ACCOUNT_PROJECT_MISMATCH')) {
      return { error: reply(503, { error: 'Firebase server project mismatch. Check service account configuration.' }) };
    }
    if (code === 'auth/id-token-expired') return { error: reply(401, { error: 'Tu sesión venció. Vuelve a iniciar sesión.' }) };
    if (code === 'auth/id-token-revoked') return { error: reply(401, { error: 'Tu sesión fue revocada. Vuelve a iniciar sesión.' }) };
    return { error: reply(401, { error: 'No se pudo verificar tu sesión con Firebase.' }) };
  }
}

async function callGeminiImage(prompt, image) {
  const model = process.env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify(buildImageRequest({ prompt, image })),
      },
    );
    if (!response.ok) throw new Error(`IMAGE_PROVIDER_ERROR_${response.status}`);
    const found = extractImage(await response.json());
    if (!found) throw new Error('NO_IMAGE_RETURNED');
    return found;
  } finally {
    clearTimeout(timeout);
  }
}

export const handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Método no permitido.' });
  if (!process.env.GEMINI_API_KEY) {
    return reply(503, {
      code: 'IMAGE_SERVICE_NOT_CONFIGURED',
      error: 'La generación de imágenes requiere GEMINI_API_KEY en el servidor.',
    });
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'JSON no válido.' }); }
  const purpose = ['welcome', 'image', 'edit'].includes(body.purpose) ? body.purpose : 'image';
  const identity = await identify(event, body);
  if (identity.error) return identity.error;

  if (purpose === 'welcome' && !identity.google) {
    return reply(403, {
      code: 'GOOGLE_VERIFIED_REQUIRED',
      error: 'La imagen de bienvenida es exclusiva de cuentas verificadas que ingresaron con Google.',
    });
  }
  if (purpose !== 'welcome' && !identity.emailVerified) {
    return reply(403, { error: 'Verifica tu correo antes de generar o editar imágenes.' });
  }

  let prompt;
  if (purpose === 'welcome') {
    prompt = welcomePromptFor(body.name || identity.email || '');
  } else {
    prompt = cleanText(body.prompt, 2000);
    if (prompt.length < 5) return reply(400, { error: 'Describe la imagen con al menos 5 caracteres.' });
  }

  let image = null;
  if (purpose === 'edit') {
    const data = cleanText(body.image?.data, 8 * 1024 * 1024);
    const mimeType = cleanText(body.image?.mimeType, 40);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(mimeType) || !/^[A-Za-z0-9+/=]+$/.test(data)) {
      return reply(400, { error: 'Adjunta una imagen PNG, JPEG, WebP o GIF válida.' });
    }
    image = { data, mimeType };
  }

  const jobId = randomUUID();
  let reserved = false;
  let db = null;
  let userRef = null;
  let jobRef = null;
  let usedFreeWelcome = false;

  const alreadyGenerated = Object.freeze({ alreadyGenerated: true });
  if (!identity.local) {
    try {
      const admin = await getAdmin();
      db = admin.firestore();
      userRef = db.collection('users').doc(identity.uid);
      jobRef = db.collection('generationJobs').doc(jobId);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(userRef);
        const user = snapshot.exists ? snapshot.data() : {};
        const plan = Object.hasOwn(plans, user.plan) ? user.plan : 'free';
        const credits = Number.isSafeInteger(user.imageCredits) && user.imageCredits >= 0 ? user.imageCredits : 0;
        if (purpose === 'welcome') {
          if (user.welcomeImage?.jobId) {
            throw alreadyGenerated;
          }
          tx.set(userRef, {
            plan,
            freeImageUsed: true,
            welcomeImage: { status: 'reserved', jobId, createdAt: admin.firestore.FieldValue.serverTimestamp() },
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
          usedFreeWelcome = true;
        } else {
          if (credits < 1) throw new Error('NO_CREDITS');
          tx.set(userRef, {
            plan,
            imageCredits: credits - 1,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
        }
        tx.create(jobRef, {
          uid: identity.uid,
          kind: purpose,
          status: 'reserved',
          usedFreeWelcome,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      reserved = true;
    } catch (error) {
      if (error === alreadyGenerated) {
        return reply(200, { alreadyGenerated: true, message: 'Esta cuenta ya recibió su imagen de bienvenida.' });
      }
      const noCredits = error?.message === 'NO_CREDITS';
      console.error('IMAGE_RESERVE_FAILURE', noCredits ? 'NO_CREDITS' : String(error?.message || '').slice(0, 100));
      return reply(noCredits ? 402 : 503, {
        code: noCredits ? 'NO_CREDITS' : 'RESERVATION_FAILED',
        error: noCredits ? 'No tienes créditos de imagen disponibles.' : 'No se pudo reservar la generación. Inténtalo de nuevo.',
      });
    }
  } else if (purpose === 'welcome' && devWelcomeUsed.has(identity.uid)) {
    return reply(200, { alreadyGenerated: true, message: 'Esta cuenta ya recibió su imagen de bienvenida.' });
  }

  try {
    const generated = await callGeminiImage(prompt, image);
    if (!identity.local) {
      await jobRef.update({ status: 'completed', completedAt: new Date().toISOString() });
      if (purpose === 'welcome') {
        await userRef.update({
          'welcomeImage.status': 'completed',
          'welcomeImage.completedAt': new Date().toISOString(),
        });
      }
    } else if (purpose === 'welcome') {
      devWelcomeUsed.add(identity.uid);
    }
    return reply(200, { jobId, purpose, mimeType: generated.mimeType, imageBase64: generated.data });
  } catch (error) {
    console.error('IMAGE_GENERATION_FAILURE', jobId, String(error?.message || '').slice(0, 100));
    if (reserved && db) {
      try {
        await db.runTransaction(async tx => {
          const job = await tx.get(jobRef);
          if (job.data()?.status !== 'reserved') return;
          const user = await tx.get(userRef);
          const credits = user.data()?.imageCredits || 0;
          const patch = usedFreeWelcome
            ? { freeImageUsed: false, welcomeImage: null }
            : { imageCredits: credits + 1 };
          tx.update(userRef, patch);
          tx.update(jobRef, { status: 'refunded', error: String(error?.message || '').slice(0, 90) });
        });
      } catch (refundError) {
        console.error('REFUND_REQUIRES_RECONCILIATION', jobId, String(refundError?.message || '').slice(0, 100));
      }
    }
    const status = /IMAGE_PROVIDER_ERROR_429|RESOURCE_EXHAUSTED/.test(String(error?.message || '')) ? 429 : 502;
    return reply(status, {
      error: status === 429 ? 'Cuota del proveedor agotada. Inténtalo más tarde.' : 'No se pudo generar la imagen; se intentó devolver el crédito.',
      jobId,
    });
  }
};
