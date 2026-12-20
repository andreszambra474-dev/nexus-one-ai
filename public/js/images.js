import { requestImage, parseDataUrl, dataUrlFromImage, demoWelcomeImage } from './image-service.js';
import { safeError } from './storage.js';

const $ = id => document.getElementById(id);
const button = $('imageGenerate');
const status = $('imageStatus');
const result = $('imageResult');
const image = $('generatedImage');
const download = $('imageDownload');
let mode = 'image';
let selectedImage = null;

function setMode(next) {
  mode = next;
  for (const [id, name] of [['imageTabGenerate', 'image'], ['imageTabEdit', 'edit'], ['imageTabWelcome', 'welcome']]) {
    $(id)?.classList.toggle('gold', name === mode);
  }
  $('imagePrompt').placeholder = mode === 'edit'
    ? 'Describe el cambio: conserva el rostro, cambia el fondo por…'
    : mode === 'welcome'
      ? 'Opcional: ajustes para tu imagen de bienvenida'
      : 'Retrato profesional de una creadora digital, iluminación de estudio';
  button.textContent = mode === 'edit' ? '✦ Editar imagen con IA' : mode === 'welcome' ? '✦ Obtener mi imagen de bienvenida' : '✦ Generar imagen real';
  $('imageEditorRow').hidden = mode !== 'edit';
  status.textContent = mode === 'edit'
    ? 'Sube una foto y describe el cambio. Requiere cuenta verificada y créditos.'
    : mode === 'welcome'
      ? 'Una sola imagen de bienvenida por cuenta verificada con Google.'
      : 'Genera una imagen con GPT Image. Requiere cuenta verificada y créditos.';
}
function show(dataUrl, message) {
  image.src = dataUrl;
  download.href = dataUrl;
  download.download = dataUrl.startsWith('data:image/svg') ? 'nexaone-bienvenida-vista-previa.svg' : 'nexaone-imagen.png';
  result.hidden = false;
  status.textContent = message;
}
function hide() {
  result.hidden = true;
}
async function token() {
  try { return await window.nexaOneAuth?.getToken?.() || ''; } catch { return ''; }
}
function identity() {
  return window.nexaOneAuth?.detail || null;
}
async function run() {
  if (button.disabled) return;
  hide();
  button.disabled = true;
  const selected = $('imageProvider')?.value || 'openai-flare';
  const provider = selected.startsWith('openai-') ? 'openai' : selected === 'gemini' ? 'gemini' : 'flux';
  const openaiModel = selected === 'openai-sunburst' ? 'gpt-image-2.6-sunburst' : 'gpt-image-2.6-flare';
  const fluxModel = selected === 'flux-2' ? 'flux-2' : 'flux-1';
  status.textContent = 'Verificando tu cuenta y conectando con el modelo de imagen…';
  const prompt = String($('imagePrompt').value || '').trim();
  try {
    if (mode === 'welcome') {
      const user = identity();
      if (!user?.google || !user.emailVerified) throw new Error('Inicia sesión con Google y verifica tu correo para recibir la imagen de bienvenida.');
      const payload = await requestImage({ purpose: 'welcome', name: user.displayName || user.email, token: await token() });
      const url = dataUrlFromImage(payload);
      if (url) return show(url, 'Imagen de bienvenida generada. Es única para tu cuenta.');
      if (payload.alreadyGenerated) { status.textContent = 'Tu cuenta ya recibió su imagen de bienvenida. Puedes verla en el chat o generar otras con créditos.'; return; }
      throw new Error(payload.message || 'No se generó la imagen.');
    }
    if (prompt.length < 5 || prompt.length > 2000) throw new Error('Escribe una descripción de 5 a 2000 caracteres.');
    let attached = null;
    if (mode === 'edit') {
      if (!selectedImage) throw new Error('Selecciona primero la imagen que deseas editar.');
      attached = parseDataUrl(selectedImage);
      if (!attached) throw new Error('No se pudo leer la imagen seleccionada.');
    }
    if (mode === 'edit' && provider === 'flux' && fluxModel === 'flux-1') throw new Error('FLUX.1 Schnell no edita imágenes. Selecciona FLUX.2 Klein 9B o Gemini.');
    const payload = await requestImage({ prompt, purpose: mode, image: attached, token: await token(), provider, fluxModel, openaiModel });
    const url = dataUrlFromImage(payload);
    if (!url) throw new Error(payload.message || 'El servidor no devolvió una imagen válida.');
    show(url, mode === 'edit' ? 'Imagen editada con ' + (payload.model || payload.provider) + '. Descárgala antes de cerrar la página.' : 'Imagen generada con ' + (payload.model || payload.provider) + '. Descárgala antes de cerrar la página.');
  } catch (error) {
    const code = error?.code || '';
    if (['IMAGE_SERVICE_NOT_CONFIGURED', 'OPENAI_IMAGE_NOT_CONFIGURED'].includes(code) && mode === 'welcome') {
      const user = identity();
      const demo = demoWelcomeImage(user?.displayName || user?.email || 'creador');
      show(demo, 'Vista previa local: para generar la imagen real configura GEMINI_API_KEY y Firebase Admin en el servidor.');
    } else if (code === 'IMAGE_SERVICE_NOT_CONFIGURED') {
      status.textContent = 'El servicio de imágenes necesita GEMINI_API_KEY en el servidor. Mientras tanto, «Diseñador de imágenes IA» crea prompts y el chat redacta guiones.';
    } else {
      status.textContent = safeError(error.message || error).slice(0, 240);
    }
  } finally {
    button.disabled = false;
  }
}
button?.addEventListener('click', run);
for (const id of ['imageTabGenerate', 'imageTabEdit', 'imageTabWelcome']) {
  $(id)?.addEventListener('click', () => { hide(); setMode(id === 'imageTabGenerate' ? 'image' : id === 'imageTabEdit' ? 'edit' : 'welcome'); });
}
$('imageEditorFile')?.addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 6 * 1024 * 1024) {
    status.textContent = 'Selecciona una imagen PNG, JPEG o WebP de hasta 6 MB.';
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    selectedImage = String(reader.result);
    $('imageEditorPreview').src = selectedImage;
    $('imageEditorPreview').hidden = false;
    status.textContent = 'Imagen cargada. Describe el cambio y pulsa Editar imagen con IA.';
  };
  reader.readAsDataURL(file);
  event.target.value = '';
});
setMode('image');
