import {tools} from "./catalog.js";
import {create} from "./generators.js";
import {parseBackup, mergeProjects, createDraftSaver} from "./storage.js";

'use strict';
const $=id=>document.getElementById(id),KEY='nexaone-v02-projects',PROFILE='nexaone-v02-profile';
const THEME_NAMES={violet:'Violeta & lila',dark:'Negro & blanco',light:'Blanco & negro',sky:'Azul & violeta'};
function applyTheme(theme,persist=true){
 if(!Object.hasOwn(THEME_NAMES,theme))theme='violet';
 document.documentElement.dataset.theme=theme;
 if(persist){try{localStorage.setItem('nexaone-theme',theme)}catch{}}
 const picker=$('themePicker');
 if(picker)picker.querySelectorAll('[data-theme-choice]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.themeChoice===theme)));
 const status=$('themeStatus');if(status)status.textContent='Tema seleccionado: '+THEME_NAMES[theme];
}
function initThemePicker(){
 const picker=$('themePicker');
 if(picker)picker.querySelectorAll('[data-theme-choice]').forEach(btn=>btn.addEventListener('click',()=>applyTheme(btn.dataset.themeChoice)));
 let saved='violet';try{saved=localStorage.getItem('nexaone-theme')||'violet'}catch{}
 applyTheme(saved,false);
}


let current=tools[0],category='Todas',loadedId=null;const categories=['Todas','Favoritos',...new Set(tools.map(x=>x[3]))];
function getJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function safe(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function go(id){draftSaver.flush();document.querySelectorAll('.section').forEach(x=>x.classList.toggle('on',x.id===id));document.querySelectorAll('.bottom button').forEach(x=>x.classList.toggle('on',x.id==='b'+id));if(id==='projects')renderProjects();window.scrollTo(0,0)}
function favorites(){const f=getJSON('nexa-favorites',[]);return Array.isArray(f)?f:[]}function toggleFavorite(id){let f=favorites();f=f.includes(id)?f.filter(x=>x!==id):[...f,id];localStorage.setItem('nexa-favorites',JSON.stringify(f));renderTools()}
function renderTools(){let q=($('search').value||'').toLowerCase(),f=favorites();$('categories').innerHTML=categories.map(c=>`<button class="${category===c?'on':''}" data-cat="${safe(c)}">${safe(c)}</button>`).join('');$('categories').querySelectorAll('button').forEach(b=>b.onclick=()=>{category=b.dataset.cat;renderTools()});let filtered=tools.filter(t=>(category==='Todas'||(category==='Favoritos'?f.includes(t[0]):t[3]===category))&&(t[2]+' '+t[3]+' '+t[4]).toLowerCase().includes(q));$('toolGrid').innerHTML=filtered.map(t=>`<div class="tile"><button class="soft" style="float:right;padding:4px 8px" aria-label="Favorito" data-fav="${t[0]}">${f.includes(t[0])?'★':'☆'}</button><button style="border:0;background:none;color:white;text-align:left;width:75%;padding:0" data-open="${t[0]}"><span style="font-size:24px">${t[1]}</span><strong>${safe(t[2])}</strong><span>${safe(t[4])}</span></button></div>`).join('')||'<p>No hay herramientas que coincidan.</p>';$('toolGrid').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openTool(b.dataset.open));$('toolGrid').querySelectorAll('[data-fav]').forEach(b=>b.onclick=()=>toggleFavorite(b.dataset.fav))}
function openTool(id){draftSaver.flush();current=tools.find(t=>t[0]===id)||tools[0];loadedId=null;$('toolName').textContent=current[1]+' '+current[2];$('toolCat').textContent=current[3];$('toolDesc').textContent=current[4];$('toolFields').innerHTML=current[5].map(([key,label,type,options])=>`<label for="f_${key}">${safe(label)}</label>${type==='select'?`<select id="f_${key}">${options.split('|').map(v=>`<option>${safe(v)}</option>`).join('')}</select>`:`<input id="f_${key}" type="${type==='number'?'number':'text'}" ${type==='number'?'min="0" step="any"':''} placeholder="Escribe aquí">`}`).join('');$('result').value='';let draft=getJSON('nexa-draft-'+id,null);if(draft){current[5].forEach(([key])=>{if($('f_'+key))$('f_'+key).value=draft.fields?.[key]??''});$('result').value=draft.result||''}document.querySelectorAll('#toolFields input,#toolFields select').forEach(x=>x.addEventListener('input',scheduleDraft));go('studio')}
function fields(){return Object.fromEntries(current[5].map(([k])=>[k,$('f_'+k)?.value||'']))}
const draftSaver=createDraftSaver(localStorage,{onError:()=>{document.getElementById('saveStatus').textContent='No se pudo guardar el borrador. Exporta tu texto para conservarlo.';}});
function scheduleDraft(){draftSaver.schedule(current[0],fields(),$('result').value)}
$('result').addEventListener('input',scheduleDraft);
window.addEventListener('pagehide',()=>draftSaver.flush());
window.nexaAIContext=()=>({tool:current,values:fields()});window.nexaAISaveDraft=()=>scheduleDraft();
function generate(){let f=fields();$('result').value=create(current[0],f,$('currency').value);scheduleDraft()}
function projects(){const p=getJSON(KEY,[]);return Array.isArray(p)?p:[]}function saveProject(){if(!$('result').value.trim())return alert('Genera o escribe contenido primero.');let p=projects(),item={id:loadedId||(globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(36).slice(2)),tool:current[0],title:current[2]+' · '+new Date().toLocaleDateString(),fields:fields(),text:$('result').value,updated:new Date().toISOString()};p=p.filter(x=>x.id!==item.id);p.unshift(item);try{localStorage.setItem(KEY,JSON.stringify(p));loadedId=item.id;alert('Proyecto guardado en este dispositivo.')}catch{alert('No se pudo guardar: espacio local insuficiente.')}}
function renderProjects(){$('projectList').innerHTML=projects().map(p=>`<div class="panel"><h3>${safe(p.title)}</h3><p class="muted">${safe(p.updated?.slice(0,10)||'')}</p><button class="soft" data-load="${safe(p.id)}">Abrir</button> <button class="soft danger" data-del="${safe(p.id)}">Eliminar</button></div>`).join('')||'<div class="panel">Todavía no hay proyectos guardados.</div>';$('projectList').querySelectorAll('[data-load]').forEach(b=>b.onclick=()=>{let p=projects().find(x=>x.id===b.dataset.load);if(!p)return;openTool(p.tool);loadedId=p.id;Object.entries(p.fields||{}).forEach(([k,v])=>{if($('f_'+k))$('f_'+k).value=v});$('result').value=p.text;scheduleDraft()});$('projectList').querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{if(confirm('¿Eliminar proyecto?')){localStorage.setItem(KEY,JSON.stringify(projects().filter(x=>x.id!==b.dataset.del)));renderProjects()}})}
async function copyText(){let el=$('result'),txt=el.value;if(!txt)return alert('No hay contenido para copiar.');try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(txt);alert('Texto copiado.');return}}catch(e){}el.focus();el.select();el.setSelectionRange(0,el.value.length);try{if(document.execCommand('copy')){alert('Texto copiado.');return}}catch(e){}alert('El texto quedó seleccionado. Mantén pulsado y toca Copiar, o utiliza el botón TXT.')}
function downloadBlob(blob,name){let a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function downloadText(){downloadBlob(new Blob([$('result').value],{type:'text/plain;charset=utf-8'}),'nexaone-resultado.txt')}
function printText(){let txt=$('result').value;if(!txt.trim())return alert('Primero crea contenido.');let w=window.open('','_blank');if(!w)return alert('Permite ventanas emergentes para exportar a PDF.');w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>NexaOne AI - Resultado</title><style>body{font:12pt/1.5 Arial;margin:15mm;color:#172033}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style><style>.bottom{padding-bottom:calc(14px + env(safe-area-inset-bottom));min-height:68px}.bottom button{min-width:0;flex:1;line-height:1.4}.shell{padding-bottom:150px}#aiDebugLog{font-size:12px;overflow-wrap:anywhere}</style></head><body><h2>NexaOne AI</h2><pre id="content"></pre></body></html>');w.document.getElementById('content').textContent=txt;w.document.close();w.focus();setTimeout(()=>w.print(),300)}
function exportAll(){downloadBlob(new Blob([JSON.stringify({version:2,projects:projects()},null,2)],{type:'application/json'}),'nexaone-copia.json')}
async function importAll(ev){
  const file=ev.target.files?.[0];if(!file)return;
  try{
    if(file.size>5*1024*1024)throw Error('La copia supera 5 MB.');
    const imported=parseBackup(await file.text());
    const before=projects();
    const merged=mergeProjects(before,imported);
    localStorage.setItem(KEY,JSON.stringify(merged));
    renderProjects();
    alert('Copia importada: '+(merged.length-before.length)+' proyectos añadidos. Los proyectos existentes se conservaron.');
  }catch(e){alert('No se pudo importar la copia. Tus proyectos actuales siguen intactos. '+e.message)}
  finally{ev.target.value=''}
}
function saveProfile(){localStorage.setItem(PROFILE,JSON.stringify({username:$('username').value,country:$('country').value,currency:$('currency').value}));alert('Preferencias guardadas.')}function wipe(){if(!confirm('¿Borrar proyectos, borradores y preferencias locales de NexaOne? Esta acción no elimina tu cuenta.'))return;draftSaver.cancel();Object.keys(localStorage).filter(k=>k.startsWith('nexa')).forEach(k=>localStorage.removeItem(k));location.reload()}
$('plans').innerHTML=[['Gratis','US$0','1 imagen de bienvenida por cuenta verificada (pendiente de activación)',false],['Básico','US$5.99/mes','Límites mensuales por definir',true],['Plus','US$12.99/mes','Límites mensuales por definir',true],['Pro','US$19.99/mes','Límites mensuales por definir',true],['Ultra Max','US$29.99/mes','Límites mensuales por definir',true]].map((x,i)=>`<article class="panel plan${i===4?' plan-ultra':''}"><h3>${x[0]}</h3><h2>${x[1]}</h2><p>${x[2]}</p>${x[3]?'<span class="plan-status">Próximamente · sin cobros</span>':''}</article>`).join('');$('countTools').textContent=tools.length+' herramientas';$('featured').innerHTML=tools.slice(0,4).map(t=>`<button class="tile" onclick="openTool('${t[0]}')">${t[1]}<strong>${safe(t[2])}</strong><span>Abrir →</span></button>`).join('');let profile=getJSON(PROFILE,{});['username','country','currency'].forEach(k=>{if(profile[k])$(k).value=profile[k]});renderTools();
initThemePicker();


Object.assign(window,{go,renderTools,openTool,generate,saveProject,copyText,downloadText,printText,exportAll,importAll,saveProfile,wipe});
