// Browser-safe deterministic answers. Also imported by the Node backend.
// They are always labelled "modo local" and must not be sold as generated AI.
import { create } from './generators.js';

export function cleanText(value, max = 6000) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}

const normalize = value => String(value || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().trim();

function topicFrom(text, stopWords = []) {
  const cleaned = normalize(text)
    .replace(/^(hola|buenas|buenos dias|por favor|ayudame|ayuda|quiero|necesito|puedes|hazme|creame|dame)\b/g, '')
    .replace(/[¿?¡!.,;:]+/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !stopWords.includes(w));
  return cleanText(cleaned.slice(0, 18).join(' ') || 'tu proyecto', 240);
}

const STOP = ['para', 'con', 'una', 'uno', 'los', 'las', 'del', 'la', 'el', 'que', 'como', 'sobre', 'tema', 'video', 'imagen', 'guion', 'prompt', 'prompts', 'texto', 'redacta', 'escribe', 'crea', 'hacer', 'gustaria', 'necesito', 'quiero', 'segundos', 'segundo', 'minutos', 'minuto', 'largo', 'corto', 'nuevo', 'para', 'darme', 'hazme', 'creame'];

export function localChatReply(messages) {
  const last = [...messages].reverse().find(m => m.role === 'user');
  const raw = last?.content || '';
  const q = normalize(raw);
  const topic = topicFrom(raw, STOP);
  const seconds = Number(q.match(/(\d{1,3})\s*segundos?/)?.[1]) || 30;
  let body;

  if (/^(hola|buenas|buenos|hey|saludos)/.test(q) && q.length < 40) {
    body = '¡Hola! Soy NexaOne AI, tu asistente dentro de la app. Puedo ayudarte con:\n' +
      '• Guiones de video y prompts para videos de historias.\n' +
      '• Prompts cortos y largos para crear o editar imágenes.\n' +
      '• Redacciones, investigaciones, resúmenes y planes.\n' +
      '• Ideas para las 24 herramientas del catálogo.\n\n' +
      'Dime qué quieres crear y para quién. Si necesitas una imagen real, abre la sección Imágenes.';
  } else if (/investiga|investigacion|research|fuentes|estudio de mercado/.test(q)) {
    body = `PLAN DE INVESTIGACIÓN: ${topic}\n\n1. Objetivo: definir qué decisión tomará esta investigación.\n` +
      '2. Preguntas clave: 5 preguntas concretas, sin suponer respuestas.\n' +
      '3. Fuentes a verificar: documentación oficial, entrevistas y datos públicos recientes.\n' +
      '4. Método: revisión de fuentes, notas con fecha y comparación de versiones.\n' +
      '5. Entregable: resumen con hallazgos, incertidumbres y próximos pasos.\n\n' +
      'Modo local: no consulto internet en este momento; verifica cualquier dato antes de publicarlo.';
  } else if (/prompt.*video|video.*prompt|prompts para video/.test(q)) {
    body = create('prompts', { topic, tone: 'cinematográfico', lang: 'Español', duration: String(seconds) });
  } else if (/guion|guiun|script|video/.test(q)) {
    body = create('video', { topic, tone: 'educativo', duration: String(seconds), audience: 'audiencia general' });
  } else if (/editar|edit|mejora|mejorar|cambiar fondo|quitar fondo/.test(q) && /imagen|foto|retrato/.test(q)) {
    body = `GUION DE EDICIÓN DE IMAGEN\nObjetivo: ${topic}\n\n` +
      '1. Sube la imagen en la sección Imágenes → Editar imagen.\n' +
      '2. Describe con precisión qué debe cambiar y qué debe permanecer intacto.\n' +
      '3. Indica el resultado deseado: estilo, iluminación, fondo y encuadre.\n\n' +
      `Prompt sugerido: «Conserva a la persona y sus rasgos exactos; ${topic}; manteniendo paleta azul y dorada, luz natural y sin texto».`;
  } else if (/imagen|foto|retrato|dibujo|ilustracion/.test(q)) {
    body = create('imageprompt', { topic, tone: 'azul y dorado, estilo editorial', audience: 'redes sociales, formato vertical 4:5' }) +
      '\n\nPara generar el archivo real, abre Imágenes y pega este prompt allí.';
  } else if (/resume|resumen|explica|explicame/.test(q)) {
    body = create('summary', { topic, audience: 'lector general', tone: 'Extensión media' });
  } else if (/correo|email|mensaje|carta/.test(q)) {
    body = create('emailpro', { topic, audience: '[destinatario]', tone: 'profesional y cercano' });
  } else if (/presupuesto|finanza|precio|costos?/.test(q)) {
    body = create('budget', { income: '500', expense: '300', savings: '50' }) +
      '\n\nReemplaza las cifras con tus datos reales.';
  } else if (/ideas de negocio|negocio|emprendimiento/.test(q)) {
    body = create('ideas', { topic, audience: 'clientes locales' });
  } else if (/que puedes hacer|ayuda|funciones|capacidades|como funciona/.test(q)) {
    body = 'Soy NexaOne AI. En la app puedo ayudarte a redactar textos, crear guiones, prompts de imagen y video, ' +
      'investigaciones, resúmenes y planes. Las 24 herramientas del catálogo también están disponibles.\n\n' +
      'Ejemplos: «un guion de 45 segundos sobre café», «prompt de video con diálogo exacto», «investiga fuentes sobre energía solar».';
  } else {
    body = `Entendido: ${topic}.\n\nPropongo trabajarlo así:\n1. Objetivo concreto y audiencia.\n2. Versión breve (titular y 3 ideas).\n3. Versión extendida lista para editar.\n\n` +
      'En modo local puedo entregarte una estructura; activa Gemini en Perfil → Motor de IA para una respuesta generada completa.';
  }
  return `Modo local (sin conexión con Gemini):\n\n${body}`;
}
