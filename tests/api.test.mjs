import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../scripts/dev-server.mjs';

test('El servidor de desarrollo sirve la app y expone el asistente sin secretos', async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  t.after(() => new Promise(resolve => server.close(resolve)).then(() => {
    if (previousKey !== undefined) process.env.GEMINI_API_KEY = previousKey;
  }));

  const page = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Asistente NexaOne AI/);

  const chat = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hola' }] }),
  });
  assert.equal(chat.status, 200);
  const payload = await chat.json();
  assert.equal(payload.mode, 'local');
  assert.match(payload.text, /NexaOne AI/);

  const bad = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [] }),
  });
  assert.equal(bad.status, 400);

  const health = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(health.status, 200);
  const healthData = await health.json();
  assert.equal(healthData.ok, false);
  assert.ok(healthData.checks.some(c => c.code === 'GEMINI_API_KEY_MISSING'));
  assert.doesNotMatch(JSON.stringify(healthData), /AIza[\w-]{20,}/);

  const toolChat = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Generar' }],
      tool: { id: 'video', fields: { topic: 'Café', duration: '30' }, currency: 'USD' },
    }),
  });
  assert.equal(toolChat.status, 200);
  assert.match((await toolChat.json()).text, /GUION DE 30 SEGUNDOS/);

  const image = await fetch(`http://127.0.0.1:${port}/api/generate-image`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ purpose: 'image', prompt: 'Un paisaje azul y dorado' }),
  });
  assert.equal(image.status, 503);
  assert.equal((await image.json()).code, 'IMAGE_SERVICE_NOT_CONFIGURED');
});
