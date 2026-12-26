function escapeHtml(value) {
  return String(value).replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
}
function markdownToHtml(source) {
  const lines=String(source||'').replace(/\r/g,'').split('\n');
  let html='',list=false,code=false;
  const closeList=()=>{if(list){html+='</ul>';list=false;}};
  for(const line of lines){
    if(/^```/.test(line)){closeList();code=!code;html+=code?'<pre><code>':'</code></pre>';continue;}
    if(code){html+=escapeHtml(line)+'\n';continue;}
    if(/^\s*\|.*\|\s*$/.test(line)){
      closeList();if(/^\s*\|[\s:|-]+\|\s*$/.test(line))continue;
      const cells=line.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim());
      html+='<table><tr>'+cells.map(x=>'<td>'+escapeHtml(x)+'</td>').join('')+'</tr></table>';continue;
    }
    if(line.trim()==='[[PAGE_BREAK]]'){closeList();html+='<div class="page-break"></div>';continue;}
    if(/^#{1,3}\s/.test(line)){closeList();const level=line.match(/^#+/)[0].length;const heading=escapeHtml(line.replace(/^#+\s*/,''));html+='<h'+level+'>'+heading+'</h'+level+'>';continue;}
    if(/^\s*[-*•]\s+/.test(line)){if(!list){html+='<ul>';list=true;}html+='<li>'+escapeHtml(line.replace(/^\s*[-*•]\s+/,''))+'</li>';continue;}
    closeList();if(!line.trim()){html+='<div class="space"></div>';continue;}
    html+='<p>'+escapeHtml(line).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')+'</p>';
  }
  closeList();return html;
}
function documentHtml(content,title='Documento NexaOne AI') {
  const safeTitle=escapeHtml(title);
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>'+safeTitle+'</title><style>'+
  '@page{size:A4;margin:19mm 18mm 20mm}body{font-family:Arial,Helvetica,sans-serif;color:#20283a;line-height:1.58;font-size:11pt;margin:0}'+
  '.cover{border-bottom:5px solid #c8a35f;padding:12mm 0 9mm;margin-bottom:9mm}.eyebrow{font-size:9pt;letter-spacing:2px;text-transform:uppercase;color:#92713b;font-weight:bold}'+
  'h1{font-size:27pt;line-height:1.16;color:#17243b;margin:7mm 0 3mm}h2{font-size:17pt;color:#213b5b;border-bottom:1px solid #d9c79e;padding-bottom:3mm;margin:9mm 0 4mm}'+
  'h3{font-size:13pt;color:#92713b;margin:6mm 0 2mm}p{margin:0 0 3.5mm;text-align:justify}li{margin:0 0 2mm}ul{padding-left:7mm}'+
  'table{width:100%;border-collapse:collapse;margin:5mm 0;font-size:10pt}td{border:1px solid #d7deea;padding:7px;vertical-align:top}tr:first-child td{background:#edf2f8;font-weight:bold}'+
  'pre{white-space:pre-wrap;background:#f1f4f8;border-left:3px solid #c8a35f;padding:10px;font-size:9pt}.space{height:2mm}.page-break{break-before:page;page-break-before:always}footer{margin-top:12mm;border-top:1px solid #d8deea;padding-top:4mm;color:#788397;font-size:8pt}</style></head><body>'+
  '<div class="cover"><div class="eyebrow">NexaOne AI · Documento generado con inteligencia artificial</div><h1>'+safeTitle+'</h1><p>Contenido estructurado y editable</p></div>'+
  markdownToHtml(content)+'<footer>NexaOne AI · Documento preparado para revisión y uso personal.</footer></body></html>';
}
export function exportNexaDocument(content,format='pdf') {
  const title=(String(content).split('\n').find(x=>x.trim())||'Documento NexaOne AI').replace(/^#+\s*/,'').slice(0,100);
  const html=documentHtml(content,title);
  if(format==='pdf'){
    const win=window.open('','_blank');if(!win){alert('Permite ventanas emergentes para crear el PDF.');return;}
    win.document.open();win.document.write(html);win.document.close();win.onload=()=>{win.focus();setTimeout(()=>win.print(),250);};return;
  }
  const blob=new Blob(['\ufeff',html],{type:'application/msword;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='NexaOne-documento.doc';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
