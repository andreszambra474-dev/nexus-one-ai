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
  assert.equal((await image.json()).code, 'IMAGE_SERVICE_NOT_CONFIGURED');
});
