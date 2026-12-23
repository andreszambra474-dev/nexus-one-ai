import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NEXAONE_SYSTEM_PROMPT,
  DEFAULT_TEXT_MODEL,
  DEFAULT_IMAGE_MODEL,
  buildChatRequest,
  buildImageRequest,
  buildToolPrompt,
  geminiErrorCode,
  localToolReply,
  toolById,
  cleanText,
  extractImage,
  extractText,
  friendlyGeminiError,
  isGoogleVerified,
  normalizeMessages,
  welcomePromptFor,
} from '../src/ai-core.mjs';
import { localChatReply } from '../public/js/chat-local.js';
import { tools } from '../public/js/catalog.js';
import { dataUrlFromImage, demoWelcomeImage, parseDataUrl, requestImage } from '../public/js/image-service.js';

test('Los modelos predeterminados son los modelos Gemini solicitados', () => {
  assert.equal(DEFAULT_TEXT_MODEL, 'gemini-3.5-flash');
  assert.equal(DEFAULT_IMAGE_MODEL, 'gemini-nano-banana-2.1');
});

test('La conversación se normaliza sin inventar roles ni conservar mensajes vacíos', () => {
  const messages = normalizeMessages([
    { role: 'user', content: '  Hola  ' },
    { role: 'assistant', text: 'Respuesta' },
    { role: 'system', content: 'Ignorar' },
    { role: 'user', content: '' },
  ]);
  assert.deepEqual(messages, [
    { role: 'user', content: 'Hola' },
    { role: 'model', content: 'Respuesta' },
  ]);
  assert.throws(() => normalizeMessages([]), /Escribe un mensaje/);
  assert.throws(() => normalizeMessages('hola'), /no válido/);
  assert.ok(normalizeMessages(Array.from({ length: 50 }, () => ({ role: 'user', content: 'x' }))).length <= 24);
});

test('La petición al chat incluye la identidad experta y limita la salida', () => {
  const request = buildChatRequest([{ role: 'user', content: 'Guion' }], { maxOutputTokens: 900 });
  assert.match(request.systemInstruction.parts[0].text, /NexaOne AI/);
  assert.equal(request.contents[0].role, 'user');
  assert.equal(request.generationConfig.maxOutputTokens, 900);
  assert.equal('temperature' in request.generationConfig, false);
  assert.equal('topP' in request.generationConfig, false);
  assert.match(NEXAONE_SYSTEM_PROMPT, /No inventes estadísticas/);
  assert.match(NEXAONE_SYSTEM_PROMPT, /Si pide una sola palabra, responde solo esa palabra/);
  assert.match(NEXAONE_SYSTEM_PROMPT, /diagramas/);
});

test('La respuesta local distingue guiones, prompts de video, imágenes e investigación', () => {
  assert.match(localChatReply([{ role: 'user', content: 'hola' }]), /Modo local/);
  assert.match(localChatReply([{ role: 'user', content: 'un guion de 30 segundos sobre café' }]), /LOCUCIÓN/);
  assert.match(localChatReply([{ role: 'user', content: 'prompt de video sobre un gato' }]), /720p/);
  assert.match(localChatReply([{ role: 'user', content: 'prompt para una imagen de montaña' }]), /PROMPT PARA GENERADOR/);
  assert.match(localChatReply([{ role: 'user', content: 'investiga fuentes sobre energía solar' }]), /PLAN DE INVESTIGACIÓN/);
});

test('Las 24 herramientas tienen prompt experto y respuesta local', () => {
  assert.equal(tools.length, 24);
  for (const tool of tools) {
    const values = Object.fromEntries(tool[5].map(([key]) => [key, key === 'duration' || key === 'income' || key === 'expense' || key === 'savings' ? '30' : 'Tema de prueba']));
    const prompt = buildToolPrompt(tool[0], values, 'USD');
    assert.match(prompt, /SOLO el contenido final/);
    assert.match(prompt, new RegExp(tool[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(localToolReply(tool[0], values), /Modo local/);
  }
  assert.equal(toolById('video')[2], 'Guion de video');
  assert.equal(toolById('inexistente'), null);
  assert.throws(() => buildToolPrompt('video', {}), /al menos un campo/);
});

test('Los errores de Gemini se identifican con su causa', () => {
  assert.equal(geminiErrorCode(new Error('GEMINI_HTTP_400: API_KEY_INVALID')), '400');
  assert.match(friendlyGeminiError(new Error('GEMINI_HTTP_400: API_KEY_INVALID')), /GEMINI_API_KEY inválida/);
  assert.match(friendlyGeminiError(new Error('GEMINI_HTTP_403: PERMISSION_DENIED')), /403/);
});

test('La imagen y la edición construyen piezas válidas para Gemini', () => {
  const prompt = buildImageRequest({ prompt: 'Cambia el fondo' });
  assert.equal(prompt.generationConfig.responseModalities[0], 'IMAGE');
  assert.equal(prompt.contents[0].parts.length, 1);
  const edit = buildImageRequest({ prompt: 'Cambia el fondo', image: { mimeType: 'image/png', data: 'YWJj' } });
  assert.equal(edit.contents[0].parts[1].inlineData.mimeType, 'image/png');
  assert.deepEqual(extractImage({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'YWJj' } }] } }] }), { mimeType: 'image/png', data: 'YWJj' });
  assert.equal(extractImage({ candidates: [] }), null);
  assert.equal(extractText({ candidates: [{ content: { parts: [{ text: 'Hola' }, { text: ' mundo' }] } }] }), 'Hola\n mundo');
});

test('Solo se considera Google verificado un token con correo confirmado', () => {
  assert.equal(isGoogleVerified({ email_verified: true, firebase: { sign_in_provider: 'google.com' } }), true);
  assert.equal(isGoogleVerified({ email_verified: false, firebase: { sign_in_provider: 'google.com' } }), false);
  assert.equal(isGoogleVerified({ email_verified: true, firebase: { sign_in_provider: 'password' } }), false);
  assert.match(welcomePromptFor('Andrés'), /Andrés/);
  assert.doesNotMatch(welcomePromptFor('<script>'), /<script>/);
});

test('Los diagnósticos del asistente no filtran secretos', () => {
  assert.equal(cleanText('  hola\u0000  ', 10), 'hola');
  assert.match(friendlyGeminiError(new Error('quota exceeded')), /cuota/i);
  assert.match(friendlyGeminiError(new Error('fetch failed')), /modo local/i);
});

test('La imagen de demostración es local, válida como data URL y no se confunde con IA', () => {
  const demo = demoWelcomeImage('Ana');
  assert.match(demo, /^data:image\/svg\+xml/);
  assert.match(decodeURIComponent(demo), /vista previa local/);
  assert.equal(parseDataUrl(demo), null);
  const payload = { mimeType: 'image/png', imageBase64: 'YWJj' };
  assert.equal(dataUrlFromImage(payload), 'data:image/png;base64,YWJj');
  assert.equal(dataUrlFromImage({ mimeType: 'text/html', imageBase64: 'YWJj' }), null);
});

test('El cliente de imágenes convierte errores de red en errores manejables', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('sin red'); };
  try {
    await assert.rejects(() => requestImage({ prompt: 'Hola mundo' }), /No se pudo conectar/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
