import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const MAX_BODY = 10 * 1024 * 1024;

function send(res, statusCode, body, contentType = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(statusCode, { 'content-type': contentType, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra });
  res.end(body);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Cuerpo demasiado grande.'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function handleApi(req, res, pathname) {
  if (req.method === 'OPTIONS') return send(res, 204, '');
  const allowedMethod = pathname === '/api/health' ? 'GET' : 'POST';
  if (req.method !== allowedMethod) return send(res, 405, 'Método no permitido.', 'text/plain', { allow: `${allowedMethod}, OPTIONS` });
  const modulePath = pathname === '/api/chat'
    ? '../netlify/functions/chat.mjs'
    : pathname === '/api/generate-image'
      ? '../netlify/functions/generate-image.mjs'
      : pathname === '/api/health'
        ? '../netlify/functions/health.mjs'
        : null;
  if (!modulePath) return send(res, 404, 'Endpoint no encontrado.');
  let body = {};
  if (allowedMethod === 'POST') {
    try { body = await readJson(req); } catch (error) {
      return send(res, error.status || 400, error.status === 413 ? JSON.stringify({ error: error.message }) : 'JSON no válido.', 'application/json; charset=utf-8');
    }
  }
  process.env.NEXAONE_LOCAL_API = '1';
  try {
    const { handler } = await import(new URL(modulePath, import.meta.url));
    const result = await handler({
      httpMethod: allowedMethod,
      headers: { ...req.headers, authorization: req.headers.authorization || '' },
      body: JSON.stringify(body),
    });
    const resultHeaders = { ...(result.headers || {}) };
    delete resultHeaders['content-length'];
    return send(res, result.statusCode || 200, result.body || '', resultHeaders['content-type'] || 'application/json; charset=utf-8', resultHeaders);
  } catch (error) {
    console.error('API proxy error', String(error?.message || error).slice(0, 200));
    return send(res, 500, JSON.stringify({ error: 'Error interno del servidor de desarrollo.' }), 'application/json; charset=utf-8');
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname.startsWith('/api/')) return await handleApi(req, res, pathname);
      if (!['GET', 'HEAD'].includes(req.method)) {
        return send(res, 405, '', 'text/plain', { allow: 'GET, HEAD' });
      }
      if (pathname.split('/').some(segment => segment.startsWith('.'))) throw new Error('Forbidden');
      let target = path.resolve(root, '.' + pathname);
      if (target !== path.resolve(root) && !target.startsWith(root)) throw new Error('Forbidden');
      if ((await stat(target)).isDirectory()) target = path.join(target, 'index.html');
      const bytes = await readFile(target);
      res.writeHead(200, {
        'content-type': types[path.extname(target)] || 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch {
      send(res, 404, 'No encontrado');
    }
  });
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const portIndex = process.argv.indexOf('--port');
  const port = Number(portIndex >= 0 ? process.argv[portIndex + 1] : process.env.PORT) || 3000;
  createServer().listen(port, '0.0.0.0', () => console.log(`NexaOne AI: http://localhost:${port}`));
}
