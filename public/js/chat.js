import { localChatReply } from './chat-local.js';
import { requestImage, parseDataUrl, dataUrlFromImage, demoWelcomeImage } from './image-service.js';
import { safeError } from './storage.js';
import { exportNexaDocument } from './documents.js';

const $ = id => document.getElementById(id);
const HISTORY_KEY = 'nexaone-chat-v3';
const LEGACY_HISTORY_KEY = 'nexaone-chat-v2';
let conversations = [];
let activeConversationId = '';
const REAL_KEY = uid => `nexaone-welcome-real-${uid}`;
const DEMO_KEY = uid => `nexaone-welcome-demo-${uid}`;
const QUICK = [
  'Guion de 30 segundos sobre energía solar',
  'Prompt de video con diálogo exacto',
  'Prompt corto para una imagen azul y dorada',
  'Investiga fuentes sobre turismo en Ecuador',
  'Redacta un correo profesional',
];

let history = [];
let auth = null;
let busy = false;
let pendingImage = null;
let mode = 'unknown';
let recognition = null;
let voiceDraft = '';
let remoteSyncTimer = null;
let remoteSyncReady = false;
const welcomeInFlight = new Set();

function load() {
  try {
    conversations = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(conversations)) conversations = [];
    if (!conversations.length) {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_HISTORY_KEY) || '[]');
      if (Array.isArray(legacy) && legacy.length) conversations = [{ id: crypto.randomUUID(), title: legacy.find(x=>x.role==='user')?.text?.slice(0,48)||'Chat anterior', messages: legacy, pinned:false, updated:Date.now() }];
    }
    const latest = conversations.sort((a,b)=>(Number(b.pinned)-Number(a.pinned)) || (b.updated-a.updated))[0];
    if (latest) { activeConversationId=latest.id; history=latest.messages||[]; }
    else createConversation(false);
  } catch { conversations=[]; createConversation(false); }
}
function save() {
  const current=conversations.find(c=>c.id===activeConversationId);
  if(current){current.messages=history.slice(-60).map(({image,...rest})=>rest);current.updated=Date.now();if(!current.title||current.title==='Nuevo chat'){const first=history.find(m=>m.role==='user');if(first)current.title=first.text.slice(0,48);}}
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(conversations.slice(-40))); } catch { /* storage full: chat still works in memory */ }
  renderHistory();
  if (remoteSyncReady && current) {
    clearTimeout(remoteSyncTimer);
    remoteSyncTimer = setTimeout(() => syncConversation(current), 500);
  }
}
async function syncConversation(conversation) {
  const token = await getToken();
  if (!token || !conversation?.id) return;
  try {
    await fetch('/api/conversations', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ conversation: {
        id: conversation.id, title: conversation.title || 'Nuevo chat',
        pinned: Boolean(conversation.pinned), updated: Number(conversation.updated) || Date.now(),
        messages: (conversation.messages || []).slice(-60).map(({image,...message}) => message),
      } }),
    });
  } catch { /* El historial local sigue disponible si la red falla. */ }
}
async function syncRemoteHistory(detail) {
  if (!detail?.uid || !detail.getToken) return;
  const token = await detail.getToken();
  if (!token) return;
  try {
    const response = await fetch('/api/conversations', { headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) return;
    const payload = await response.json();
    if (!Array.isArray(payload.conversations)) return;
    const byId = new Map(conversations.map(item => [item.id, item]));
    for (const remote of payload.conversations) {
      const local = byId.get(remote.id);
      if (!local || Number(remote.updated) > Number(local.updated)) byId.set(remote.id, remote);
    }
    conversations = [...byId.values()].sort((a,b)=>(Number(b.pinned)-Number(a.pinned)) || (b.updated-a.updated)).slice(0,40);
    const active = conversations.find(item => item.id === activeConversationId);
    if (active) history = active.messages || [];
    else if (!history.length && conversations[0]) { activeConversationId = conversations[0].id; history = conversations[0].messages || []; }
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(conversations)); } catch {}
    remoteSyncReady = true;
    render(); renderHistory();
    for (const item of conversations) syncConversation(item);
  } catch { /* Sin D1, el chat continúa con historial local. */ }
}
async function deleteRemoteConversation(id) {
  const token = await getToken();
  if (!token || !id) return;
  try { await fetch('/api/conversations?id=' + encodeURIComponent(id), { method:'DELETE', headers:{ authorization:`Bearer ${token}` } }); } catch {}
}
function resizeComposer() {
  const input = $('chatInput');
  if (!input) return;
  input.style.height = 'auto';
  const height = Math.min(input.scrollHeight, 160);
  input.style.height = height + 'px';
  input.style.overflowY = input.scrollHeight > 160 ? 'auto' : 'hidden';
}
function createConversation(announce=true) {
  if(history.length) save();
  activeConversationId=crypto.randomUUID();history=[];
  conversations.unshift({id:activeConversationId,title:'Nuevo chat',messages:[],pinned:false,updated:Date.now()});
  conversations=conversations.slice(0,40);save();render();
  if(announce)setStatus('Nuevo chat listo.');
}
function renderHistory(){
  const list=$('chatHistoryList');if(!list)return;list.textContent='';
  const ordered=[...conversations].sort((a,b)=>(Number(b.pinned)-Number(a.pinned))||(b.updated-a.updated));
  if(!ordered.length){list.textContent='Todavía no hay conversaciones anteriores.';return;}
  ordered.forEach(c=>{const b=document.createElement('button');b.type='button';b.className='chat-history-item';b.textContent=(c.pinned?'📌 ':'')+(c.title||'Nuevo chat');b.onclick=()=>{save();activeConversationId=c.id;history=c.messages||[];render();setHistoryDrawer(false);};list.append(b);});
}
function presentAssistantText(value) {
  return String(value || "")
    .replace(/\x60{3}[\w-]*\s*([\s\S]*?)\x60{3}/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/^\s*\d+[.)]\s+/gm, "• ")
    .replace(/\*{1,2}/g, "")
    .replace(/_{1,2}/g, "")
    .replace(/\x60([^\x60]+)\x60/g, "$1")
    .replace(/\[\[PAGE_BREAK\]\]/g, "")
    .replace(/^\s*---+\s*$/gm, "")
    .trim();
}
function push(role, text, meta = {}) {
  history.push({ role, text: String(text || '').slice(0, 12000), ...meta, at: Date.now() });
  history = history.slice(-60);
  save();
  render();
}
function render() {
  const log = $('chatLog');
  if (!log) return;
  log.textContent = '';
  if (!history.length) {
    const empty = document.createElement('p');
    empty.className = 'chat-empty';
    empty.textContent = 'Hola, soy NexaOne AI. ¿Qué te gustaría hacer hoy? Puedes escribirme o dictar tu mensaje.';
    log.append(empty);
  }
  for (const [itemIndex, item] of history.entries()) {
    const wrap = document.createElement('div');
    wrap.className = `chat-msg ${item.role === 'user' ? 'user' : 'assistant'}`;
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    const text = document.createElement('div');
    text.className = 'chat-text';
    text.textContent = item.role === "assistant" ? presentAssistantText(item.text) : item.text;
    bubble.append(text);
    if (item.attachmentNames?.length) { const names=document.createElement('p');names.className='chat-attachment-names';names.textContent='Adjuntos: '+item.attachmentNames.join(', ');bubble.append(names); }
    if (item.image) {
      const img = document.createElement('img');
      img.className = 'chat-image';
      img.src = item.image;
      img.alt = item.imageAlt || 'Imagen compartida en el chat';
      bubble.append(img);
    }
    if (item.role === 'assistant' && item.text) {
      const actions = document.createElement('div');
      actions.className = 'chat-actions';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Copiar';
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(presentAssistantText(item.text)); copy.textContent = 'Copiado'; }
        catch { copy.textContent = 'Selecciona el texto'; }
        setTimeout(() => { copy.textContent = 'Copiar'; }, 1800);
      };
      const use = document.createElement('button');
      use.type = 'button';
      use.textContent = 'Usar en editor';
      use.onclick = () => {
        const toolId = window.nexaAIContext?.()?.tool?.[0] || 'video';
        window.openTool?.(toolId);
        const result = $('result');
        if (result) {
          result.value = presentAssistantText(item.text);
          result.dispatchEvent(new Event('input', { bubbles: true }));
        }
        window.go?.('studio');
        $('chatPanel').hidden = true;
      };
      actions.append(copy, use);
      const previousUser=history.slice(0,itemIndex).reverse().find(m=>m.role==='user');
      if(previousUser && /\b(pdf|word|documento|document)\b/i.test(previousUser.text||'')){
        const pdf=document.createElement('button');pdf.type='button';pdf.textContent='Crear PDF';pdf.onclick=()=>exportNexaDocument(item.text,'pdf');
        const word=document.createElement('button');word.type='button';word.textContent='Descargar Word';word.onclick=()=>exportNexaDocument(item.text,'doc');
        actions.append(pdf,word);
      }
      bubble.append(actions);
    }
    wrap.append(bubble);
    log.append(wrap);
  }
  log.scrollTop = log.scrollHeight;
}
function setStatus(text, error = false) {
  const el = $('chatStatus');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('error', error);
}
function setMode(next) {
  mode = next;
  const el = $('chatMode');
  if (el) el.textContent = '';
}
async function getToken() {
  try { return await (auth?.getToken?.() || window.nexaOneAuth?.getToken?.() || (async () => '')()); }
  catch { return ''; }
}
function contextMessages() {
  return history.slice(-12).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
}
async function send() {
  if (busy) return;
  const input = $('chatInput');
  const text = String(input?.value || '').trim();
  const attachments = pendingImage;
  if (!text && !attachments) return;
  input.value = '';
  resizeComposer();
  pendingImage = null;
  const chip = $('chatAttachmentChip');
  if (chip) chip.hidden = true;
  push('user', text || '[Archivos adjuntos]', attachments ? { attachmentNames: attachments.map(a=>a.name) } : {});
  busy = true;
  if ($('chatSend')) $('chatSend').disabled = true;
  setStatus('Pensando…');
  try {
    {
      let response;
      let payload = {};
      try {
        response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${await getToken()}` },
          body: JSON.stringify({ messages: contextMessages(), attachments: attachments || [] }),
        });
        try { payload = await response.json(); } catch { /* handled below */ }
      } catch {
        push('assistant', `${localChatReply(contextMessages())}\n\nNota: el servidor de desarrollo no respondió; esta respuesta es local.`);
        setMode('unknown');
        setStatus('Respuesta local.');
        return;
      }
      if (!response.ok) {
        push('assistant', 'No pude completar tu solicitud. El servicio respondió con un error: ' + (payload.error || 'HTTP ' + response.status) + '.');
        setMode('unknown');
        setStatus('Servicio temporalmente no disponible.');
        return;
      }
      if (payload.mode !== 'gemini') {
        push('assistant', 'El servicio de IA todavía no está conectado. No voy a mostrarte una respuesta local como si fuera Gemini. Falta configurar GEMINI_API_KEY como secreto del Worker de Cloudflare.');
        setMode('unknown');
        setStatus('Servicio de IA pendiente de configuración.');
        return;
      }
      setMode('gemini');
      push('assistant', payload.text || 'No obtuve una respuesta. Inténtalo de nuevo.');
      setStatus('');
    }
  } catch (error) {
    const message = safeError(error.message || error);
    if (/configuraci|GEMINI_API_KEY/i.test(message)) {
      push('assistant', 'El editor de imágenes real aún no está configurado en el servidor. Mientras tanto puedo ayudarte con prompts y guiones: ' +
        localChatReply(contextMessages()));
    } else {
      push('assistant', `No pude completar la acción: ${message}`);
    }
    setStatus('Revisa el mensaje del asistente.', true);
  } finally {
    busy = false;
    if ($('chatSend')) $('chatSend').disabled = false;
    if ($('chatInput')) $('chatInput').focus();
  }
}
async function maybeWelcome(detail, force = false) {
  if (!detail?.google || !detail.emailVerified || !detail.uid) return;
  if (welcomeInFlight.has(detail.uid)) return;
  welcomeInFlight.add(detail.uid);
  const name = detail.displayName || String(detail.email || '').split('@')[0] || 'creador';
  try {
    const saved = localStorage.getItem(REAL_KEY(detail.uid));
    if (saved && !force) {
      if (saved.startsWith('data:image/')) {
        push('assistant', 'Tu imagen de bienvenida ya está guardada en este dispositivo.', { image: saved, imageAlt: 'Tu imagen de bienvenida' });
      } else {
        push('assistant', 'Tu cuenta ya recibió su imagen de bienvenida en el servidor.');
      }
      return;
    }
    const payload = await requestImage({ purpose: 'welcome', token: await detail.getToken?.(), name });
    const url = dataUrlFromImage(payload);
    if (url) {
      localStorage.setItem(REAL_KEY(detail.uid), url);
      push('assistant', 'Esta es tu imagen de bienvenida, creada una sola vez para tu cuenta verificada de Google.', { image: url, imageAlt: 'Imagen de bienvenida generada con IA' });
      return;
    }
    if (payload.alreadyGenerated) {
      localStorage.setItem(REAL_KEY(detail.uid), 'claimed');
      push('assistant', 'Tu cuenta ya recibió su imagen de bienvenida. Puedes generar otras imágenes con créditos en la sección Imágenes.');
      return;
    }
    push('assistant', payload.message || 'No se generó la imagen de bienvenida.');
  } catch (error) {
    const code = error?.code || '';
    if (code === 'OPENAI_IMAGE_NOT_CONFIGURED' && !force) {
      const demo = demoWelcomeImage(name);
      localStorage.setItem(DEMO_KEY(detail.uid), demo);
      push('assistant', 'Vista previa local de tu bienvenida. Para generar la imagen real, configura OPENAI_API_KEY y Firebase Admin en el servidor.', { image: demo, imageAlt: 'Vista previa local de bienvenida' });
    } else if (code !== 'IMAGE_SERVICE_NOT_CONFIGURED') {
      push('assistant', `No se pudo crear tu imagen de bienvenida: ${safeError(error.message || error)}`);
    }
  } finally {
    welcomeInFlight.delete(detail.uid);
  }
}
let chatBackStateActive = false;
function setHistoryDrawer(open) {
  const drawer=$('chatHistoryDrawer');
  if(!drawer)return;
  drawer.hidden=!open;
  const backdrop=$('chatHistoryBackdrop');if(backdrop)backdrop.hidden=!open;
  $('chatHistoryToggle')?.setAttribute('aria-expanded',String(open));
}
function returnToMainMenu() {
  setHistoryDrawer(false);
  if($('chatMoreMenu'))$('chatMoreMenu').hidden=true;
  closeChat();
  window.go?.('tools');
}
function wireHistoryGestures() {
  const panel=$('chatPanel');if(!panel)return;
  let start=null;
  panel.addEventListener('touchstart',event=>{
    const touch=event.touches?.[0];if(!touch)return;
    start={x:touch.clientX,y:touch.clientY,drawerOpen:!$('chatHistoryDrawer').hidden};
  },{passive:true});
  panel.addEventListener('touchend',event=>{
    if(!start)return;
    const touch=event.changedTouches?.[0];
    if(touch){
      const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
      if(Math.abs(dx)>70&&Math.abs(dy)<90){
        if(!start.drawerOpen&&start.x<=48&&dx>0)setHistoryDrawer(true);
        else if(start.drawerOpen&&dx<0)setHistoryDrawer(false);
      }
    }
    start=null;
  },{passive:true});
  panel.addEventListener('touchcancel',()=>{start=null;},{passive:true});
}
function openChat() {
  const panel = $('chatPanel');
  if (!panel || !panel.hidden) return;
  setHistoryDrawer(false);
  try {
    window.history.pushState({...window.history.state,nexaChatOpen:true},'',window.location.href);
    chatBackStateActive=true;
  } catch {}
  panel.hidden = false;
  document.body.classList.add('chat-open');
  if ($('chatFab')) $('chatFab').setAttribute('aria-expanded', 'true');
  if ($('chatInput')) $('chatInput').focus();
}
function closeChat({fromPopstate=false}={}) {
  setHistoryDrawer(false);
  if($('chatMoreMenu'))$('chatMoreMenu').hidden=true;
  const shouldGoBack=chatBackStateActive&&!fromPopstate&&window.history.state?.nexaChatOpen;
  chatBackStateActive=false;
  const panel = $('chatPanel');
  if (panel) panel.hidden = true;
  document.body.classList.remove('chat-open');
  if ($('chatFab')) $('chatFab').setAttribute('aria-expanded', 'false');
  if(shouldGoBack)window.history.back();
}
window.addEventListener('popstate',()=>{
  if(chatBackStateActive||document.body.classList.contains('chat-open')){
    chatBackStateActive=false;
    closeChat({fromPopstate:true});
  }
});
function wire() {
  $('chatFab')?.addEventListener('click', () => $('chatPanel').hidden ? openChat() : closeChat());
  $('chatSend')?.addEventListener('click', send);
  $('chatInput')?.addEventListener('input', resizeComposer);
  resizeComposer();
  $('chatInput')?.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); }
  });
  $('chatQuick')?.addEventListener('click', event => {
    const button = event.target.closest('[data-chat-prompt]');
    if (!button) return;
    $('chatInput').value = button.dataset.chatPrompt;
    openChat();
    send();
  });
  $('chatAttach')?.addEventListener('click', () => $('chatImageInput')?.click());
  const voiceControls = $('chatVoiceControls');
  const finishVoice = (cancel = false) => {
    if (cancel && recognition) { try { recognition.abort(); } catch {} }
    if (cancel && $('chatInput')) $('chatInput').value = voiceDraft;
    recognition = null;
    if (voiceControls) voiceControls.hidden = true;
    if ($('chatMic')) $('chatMic').hidden = false;
    if ($('chatInput')) { $('chatInput').disabled = false; resizeComposer(); }
    if (!cancel) { $('chatInput')?.focus(); setStatus(''); }
  };
  $('chatMic')?.addEventListener('click', () => {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) { setStatus('El dictado por voz no está disponible en este navegador.', true); return; }
    voiceDraft = $('chatInput')?.value || '';
    recognition = new Speech();
    recognition.lang = 'es-EC';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = event => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) transcript += event.results[i][0]?.transcript || '';
      if ($('chatInput')) { $('chatInput').value = [voiceDraft.trim(), transcript.trim()].filter(Boolean).join(' '); resizeComposer(); }
    };
    recognition.onerror = () => { setStatus('No se pudo acceder al micrófono. Revisa el permiso del navegador.', true); finishVoice(true); };
    recognition.onend = () => { if (recognition) finishVoice(false); };
    if (voiceControls) voiceControls.hidden = false;
    $('chatMic').hidden = true;
    $('chatInput').disabled = false;
    setStatus('');
    try { recognition.start(); } catch { finishVoice(true); setStatus('No se pudo iniciar el micrófono.', true); }
  });
  $('chatVoiceCancel')?.addEventListener('click', () => finishVoice(true));
  $('chatVoiceStop')?.addEventListener('click', () => { if (recognition) recognition.stop(); });
  $('chatImageInput')?.addEventListener('change', async event => {
    const files=Array.from(event.target.files||[]);if(!files.length)return;
    if(files.length>2){setStatus('Puedes adjuntar como máximo 2 archivos por mensaje.',true);event.target.value='';return;}
    const allowed=files.every(file=>(/^image\/(png|jpeg|webp)$/.test(file.type)||file.type==='application/pdf'||file.type==='text/plain')&&file.size<=8*1024*1024);
    if(!allowed){setStatus('Adjunta hasta 2 fotos o documentos PDF o TXT de máximo 8 MB cada uno.',true);event.target.value='';return;}
    try{
      const attachments=await Promise.all(files.map(async file=>{
        if(file.type==='text/plain')return {name:file.name,mimeType:file.type,text:(await file.text()).slice(0,12000)};
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
        return {name:file.name,mimeType:file.type||'application/octet-stream',data};
      }));
      pendingImage=attachments;const chip=$('chatAttachmentChip');if(chip){chip.hidden=false;chip.textContent=files.length+' archivo(s) adjunto(s) listos';}
      setStatus('Archivos listos. Escribe tu pregunta y envía.');openChat();
    }catch{setStatus('No se pudieron leer los archivos adjuntos.',true);}
    event.target.value='';
  });
  $('chatHistoryToggle')?.addEventListener('click',()=>{setHistoryDrawer($('chatHistoryDrawer').hidden);$('chatMoreMenu').hidden=true;renderHistory();});
  $('chatHistoryBackdrop')?.addEventListener('click',()=>setHistoryDrawer(false));
  $('chatHome')?.addEventListener('click',returnToMainMenu);
  wireHistoryGestures();
  $('chatNew')?.addEventListener('click',()=>{createConversation();$('chatMoreMenu').hidden=true;setHistoryDrawer(false);});
  $('chatMore')?.addEventListener('click',()=>{$('chatMoreMenu').hidden=!$('chatMoreMenu').hidden;setHistoryDrawer(false);});
  document.addEventListener('pointerdown',event=>{
    const target=event.target;
    if(!$('chatMoreMenu').hidden&&!target.closest('#chatMoreMenu')&&!target.closest('#chatMore'))$('chatMoreMenu').hidden=true;
    if(!$('chatHistoryDrawer').hidden&&!target.closest('#chatHistoryDrawer')&&!target.closest('#chatHistoryToggle'))setHistoryDrawer(false);
  });
  $('chatMoreMenu')?.addEventListener('click',event=>{
    const action=event.target.closest('[data-chat-action]')?.dataset.chatAction;if(!action)return;
    const current=conversations.find(c=>c.id===activeConversationId);if(!current)return;
    if(action==='rename'){const name=prompt('Nombre para esta conversación:',current.title||'Chat');if(name?.trim())current.title=name.trim().slice(0,70);}
    if(action==='pin'){current.pinned=!current.pinned;}
    if(action==='delete'){if(!confirm('¿Eliminar solamente esta conversación?'))return;deleteRemoteConversation(activeConversationId);conversations=conversations.filter(c=>c.id!==activeConversationId);const next=conversations.sort((a,b)=>b.updated-a.updated)[0];if(next){activeConversationId=next.id;history=next.messages||[];}else{history=[];createConversation(false);}}
    save();render();$('chatMoreMenu').hidden=true;
  });
  window.addEventListener('nexaone:auth', event => {
    auth = event.detail;
    const signed = Boolean(auth);
    const authLabel = $('chatAuth');
    if (authLabel) authLabel.textContent = signed ? (auth.google ? 'Google verificado' : 'Sesión activa') : 'Modo invitado';
    if (signed) syncRemoteHistory(auth);
    else remoteSyncReady = false;
    if (signed && !localStorage.getItem(`nexaone-welcome-seen-${auth.uid}`)) {
      localStorage.setItem(`nexaone-welcome-seen-${auth.uid}`, '1');
      maybeWelcome(auth);
    }
  });
}
load();
render();
renderHistory();
setMode('local');
$('chatQuick').innerHTML = QUICK.map(p => `<button type="button" data-chat-prompt="${p.replace(/"/g, '&quot;')}">${p}</button>`).join('');
wire();
Object.assign(window, { openChat, closeChat, nexaOneWelcomeImage: () => maybeWelcome(window.nexaOneAuth?.detail || null, true) });
