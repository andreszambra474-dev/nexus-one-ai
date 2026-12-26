import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const env = {
  ASSETS: { fetch: async request => new Response('<main>Asistente NexaOne AI</main>', { headers: { 'content-type': 'text/html' } }) },
};

test('Cloudflare Worker serves static assets and the local chat fallback', async () => {
  const page = await worker.fetch(new Request('https://nexaone.test/'), env);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Asistente NexaOne AI/);

  const chat = await worker.fetch(new Request('https://nexaone.test/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hola' }] }),
  }), env);
  assert.equal(chat.status, 200);
  const payload = await chat.json();
  assert.equal(payload.mode, 'local');
  assert.match(payload.text, /NexaOne AI/);

  const bad = await worker.fetch(new Request('https://nexaone.test/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [] }),
  }), env);
  assert.equal(bad.status, 400);

  const health = await worker.fetch(new Request('https://nexaone.test/api/health'), env);
  assert.equal(health.status, 200);
  const healthData = await health.json();
  assert.equal(healthData.ok, false);
  assert.equal(healthData.environment, 'cloudflare-workers');
  assert.ok(healthData.checks.some(c => c.code === 'GEMINI_API_KEY_MISSING'));
  assert.doesNotMatch(JSON.stringify(healthData), /AIza[\w-]{20,}/);

  const toolChat = await worker.fetch(new Request('https://nexaone.test/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Generar' }],
      tool: { id: 'video', fields: { topic: 'Café', duration: '30' }, currency: 'USD' },
    }),
  }), env);
  assert.equal(toolChat.status, 200);
  assert.match((await toolChat.json()).text, /GUION DE 30 SEGUNDOS/);

  const image = await worker.fetch(new Request('https://nexaone.test/api/generate-image', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ purpose: 'image', prompt: 'Un paisaje azul y dorado' }),
  }), env);
  assert.equal(image.status, 503);
  assert.equal((await image.json()).code, 'FLUX_BINDING_NOT_CONFIGURED');
});


test('Gemini pasa al siguiente modelo cuando el proveedor devuelve 429', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async url => {
    const match = String(url).match(/models\/([^:]+):generateContent/);
    requested.push(decodeURIComponent(match?.[1] || ''));
    if (requested.length === 1) return new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), { status: 429 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Respuesta del segundo modelo' }] } }] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const response = await worker.fetch(new Request('https://nexaone.test/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Prueba de fallback' }] }),
    }), { ...env, GEMINI_API_KEY: 'AIza' + 'a'.repeat(35) });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.mode, 'gemini');
    assert.equal(payload.model, 'gemini-3.6-flash');
    assert.deepEqual(requested, ['gemini-3.5-flash', 'gemini-3.6-flash']);
    assert.equal(payload.attemptedModels.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini no reintenta en otros modelos cuando la clave devuelve 403', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: 'permission denied' } }), { status: 403 });
  };
  try {
    const response = await worker.fetch(new Request('https://nexaone.test/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Prueba de error permanente' }] }),
    }), { ...env, GEMINI_API_KEY: 'AIza' + 'a'.repeat(35) });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.mode, 'local');
    assert.equal(payload.errorCode, '403');
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('El historial requiere el binding D1 antes de aceptar sincronización', async () => {
  const response = await worker.fetch(new Request('https://nexaone.test/api/conversations'), env);
  assert.equal(response.status, 503);
  const payload = await response.json();
  assert.equal(payload.code, 'D1_BINDING_MISSING');
});
