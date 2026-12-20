// Shared image API client. No DOM access: safe to import from tests.
export class ImageApiError extends Error {
  constructor(message, { code, status } = {}) {
    super(message);
    this.code = code || '';
    this.status = status || 0;
  }
}

export async function requestImage({ prompt = '', purpose = 'image', image = null, token = '', name = '', provider = 'openai', fluxModel = 'flux-1', openaiModel = 'gpt-image-2.6-flare' } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch('/api/generate-image', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt,
        purpose,
        provider,
        fluxModel,
        openaiModel,
        name,
        image,
        devUid: purpose === 'welcome' ? `local-${name || 'nexaone'}` : undefined,
      }),
    });
  } catch {
    throw new ImageApiError('No se pudo conectar con el servicio de imágenes.', { code: 'NETWORK_ERROR' });
  }
  let payload = {};
  try { payload = await response.json(); } catch { /* keep empty payload */ }
  if (!response.ok) {
    throw new ImageApiError(payload.error || 'El servidor no pudo generar la imagen.', {
      code: payload.code || `HTTP_${response.status}`,
      status: response.status,
    });
  }
  return payload;
}

export function parseDataUrl(dataUrl) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataUrl || ''));
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), data: match[2] };
}

export function dataUrlFromImage(payload) {
  if (!payload?.imageBase64 || !/^image\//.test(payload?.mimeType || '')) return null;
  return `data:${payload.mimeType};base64,${payload.imageBase64}`;
}

// Clearly local placeholder: it is never presented as an AI-generated image.
export function demoWelcomeImage(name = '') {
  const safeName = String(name || 'creador').replace(/[<>&"']/g, '').slice(0, 32);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" role="img" aria-label="Imagen de bienvenida de demostración">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#071022"/><stop offset="1" stop-color="#123a6b"/></linearGradient>
<radialGradient id="h"><stop stop-color="#ffd979" stop-opacity=".5"/><stop offset="1" stop-color="#ffd979" stop-opacity="0"/></radialGradient></defs>
<rect width="800" height="1000" fill="url(#g)"/><circle cx="400" cy="430" r="330" fill="url(#h)"/>
<path d="M400 170l40 90 99 12-72 68 18 98-85-47-85 47 18-98-72-68 99-12z" fill="#f4c860"/>
<text x="400" y="675" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="58" font-weight="bold">Bienvenido/a</text>
<text x="400" y="735" text-anchor="middle" fill="#ffd979" font-family="Arial,sans-serif" font-size="40">${safeName}</text>
<text x="400" y="820" text-anchor="middle" fill="#b9cde6" font-family="Arial,sans-serif" font-size="26">NexaOne AI · vista previa local</text>
<text x="400" y="860" text-anchor="middle" fill="#8fa6c4" font-family="Arial,sans-serif" font-size="20">Configura OPENAI_API_KEY para generar la imagen real</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
