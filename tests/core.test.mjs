import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '../public/js/generators.js';
import { tools } from '../public/js/catalog.js';
import { createDraftSaver, parseBackup, mergeProjects, safeError } from '../public/js/storage.js';

test('Las 24 herramientas conservan identificadores únicos y producen una plantilla', () => {
  assert.equal(tools.length, 24);
  assert.equal(new Set(tools.map(t => t[0])).size, 24);
  for (const tool of tools) {
    assert.ok(create(tool[0], { topic: 'Video de prueba', income: '100', expense: '30', duration: '30' }).length > 20, tool[0]);
  }
});

test('Un calendario de 3 días no se convierte en uno de 10', () => {
  assert.equal(create('calendar', { topic: 'IA', duration: '3' }).split('\n').length, 3);
  assert.match(create('goals', { duration: '3' }), /PLAZO: 3 días/);
  assert.equal(create('study', { topic: 'IA', duration: '2' }).split('\n').length, 3);
});

test('El presupuesto y la ganancia se calculan con los datos aportados', () => {
  assert.match(create('budget', { income: '500', expense: '320', savings: '50' }), /Saldo tras ahorro: \$130\.00/);
  assert.match(create('pricing', { income: '10', expense: '15', savings: '3' }), /Ganancia bruta: \$15\.00/);
  assert.doesNotMatch(create('budget', { income: 'Infinity' }, 'UNKNOWN'), /Infinity|NaN/);
});

test('El guion local de 30 s conserva unas 63 palabras de locución', () => {
  const result = create('video', { topic: 'cómo limpiar', duration: '30' });
  const narration = result.split('LOCUCIÓN:\n')[1].split('\n\nPLAN VISUAL:')[0];
  assert.ok(narration.split(/\s+/).length >= 50);
  assert.ok(narration.split(/\s+/).length <= 75);
  assert.match(narration, /[.!?]$/);
  assert.match(result, /Generador local por reglas, no IA/);
});

test('El prompt conserva el diálogo y el formato 720p', () => {
  const result = create('prompts', { topic: 'Dos amigos', lang: 'English', dialogue: 'Hola, Andrés.', duration: '10' });
  assert.match(result, /720p/);
  assert.match(result, /Hola, Andrés\./);
  assert.match(result, /Latin American Spanish/);
});

const project = (id, text = 'Contenido') => ({ id, tool: 'video', title: 'Mi guion', fields: { topic: 'IA' }, text, updated: '2026-10-30T00:00:00.000Z' });

test('Importar una copia conserva el trabajo actual y no duplica proyectos', () => {
  const current = [project('same', 'Edición nueva')];
  const incoming = parseBackup(JSON.stringify({ version: 2, projects: [project('same', 'Edición antigua'), project('new')] }));
  const merged = mergeProjects(current, incoming);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].text, 'Edición nueva');
  assert.equal(current.length, 1);
  assert.equal(mergeProjects(merged, incoming).length, 2);
});

test('Una copia corrupta se rechaza antes de reemplazar el almacenamiento', () => {
  assert.throws(() => parseBackup('{'));
  assert.throws(() => parseBackup(JSON.stringify({ projects: [project('ok'), { id: 'bad', tool: 'unknown' }] })));
  assert.throws(() => parseBackup(JSON.stringify({ projects: [project('large', 'x'.repeat(100001))] })));
  const raw = JSON.parse('{"id":"x","tool":"video","text":"Hola","fields":{"topic":"IA","__proto__":{"polluted":true}}}');
  assert.equal(Object.hasOwn(parseBackup(JSON.stringify({ projects: [raw] }))[0].fields, '__proto__'), false);
  assert.equal({}.polluted, undefined);
});

test('Cambiar de herramienta no mezcla ni pierde el borrador pendiente', () => {
  const saved = new Map();
  let pending;
  const draft = createDraftSaver({ setItem: (key, value) => saved.set(key, value) }, { setTimer: cb => { pending = cb; return 1; }, clearTimer: () => {} });
  const fields = { topic: 'Primer tema' };
  draft.schedule('video', fields, 'Primer resultado');
  fields.topic = 'Segundo tema';
  draft.schedule('titles', fields, 'Segundo resultado');
  pending();
  assert.equal(JSON.parse(saved.get('nexa-draft-video')).fields.topic, 'Primer tema');
  assert.equal(JSON.parse(saved.get('nexa-draft-video')).result, 'Primer resultado');
  assert.equal(JSON.parse(saved.get('nexa-draft-titles')).result, 'Segundo resultado');
});

test('Un error de cuota local se informa sin interrumpir la aplicación', () => {
  let reported = 0;
  const draft = createDraftSaver({ setItem: () => { throw new Error('Quota exceeded'); } }, { onError: () => reported++, setTimer: () => 1, clearTimer: () => {} });
  draft.schedule('video', {}, 'Texto');
  assert.equal(draft.flush(), false);
  assert.equal(reported, 1);
});

test('Borrar datos cancela cualquier escritura pendiente', () => {
  let writes = 0;
  const draft = createDraftSaver({ setItem: () => writes++ }, { setTimer: () => 1, clearTimer: () => {} });
  draft.schedule('video', {}, 'Texto');
  draft.cancel();
  draft.flush();
  assert.equal(writes, 0);
});

test('Los diagnósticos ocultan URLs, claves y tokens', () => {
  const raw = 'Error https://example.com?key=private Bearer secret-token AIzaabcdefghijklmnopqrstuvwxyz012345 eyJhbGci.aGVsbG8.signature';
  const result = safeError(raw);
  assert.doesNotMatch(result, /private|secret-token|AIza|eyJhbGci/);
  assert.match(result, /omitid|oculto/);
});
