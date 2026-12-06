'use strict';
/* ===== Utilidades ===== */
const $=id=>document.getElementById(id);
const P={play:'M8 5v14l11-7z',pause:'M6 5h4v14H6zM14 5h4v14h-4z',next:'M6 18l8.5-6L6 6zM16 6h2v12h-2z',prev:'M6 6h2v12H6zM9.5 12l8.5 6V6z',
more:'M12 8a2 2 0 100-4 2 2 0 000 4zm0 6a2 2 0 100-4 2 2 0 000 4zm0 6a2 2 0 100-4 2 2 0 000 4z',vol:'M4 9v6h4l5 4V5L8 9z',
heart:'M12 20.5s-8-4.8-8-11A4.5 4.5 0 0112 7a4.5 4.5 0 018 2.5c0 6.2-8 11-8 11z',search:'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.5-4.5',
down:'M6 9l6 6 6-6',back:'M15 18l-6-6 6-6',lib:'M9 18V6l10-2v12M6 21a3 3 0 100-6 3 3 0 000 6zM16 19a3 3 0 100-6 3 3 0 000 6z',list:'M4 6h16M4 12h10M4 18h7M18 15v6M15 18h6'};
const STROKE=new Set(['heart','search','down','back','lib','list']);
const I=n=>`<svg viewBox="0 0 24 24"${STROKE.has(n)?' class="st"':''}><path d="${P[n]}"/></svg>`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const fmt=t=>{t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const hue=s=>{let h=0;for(const c of s)h=(h*31+c.charCodeAt(0))%360;return h};
const grad=s=>{const h=hue(s);return `linear-gradient(135deg,hsl(${h} 75% 58%),hsl(${(h+55)%360} 70% 38%))`};
let tt;function toast(m){const t=$('toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2400)}

/* ===== Estado y datos guardados ===== */
const LS='onda.v1';
const S={lyr:false,songs:[],favs:new Set(),lists:[],tab:'lib',listId:null,q:'',sort:'recent',vol:1,queue:[],idx:-1,cur:[]};
try{const d=JSON.parse(localStorage.getItem(LS)||'{}');S.favs=new Set(d.favs||[]);S.lists=d.lists||[];S.vol=d.vol??1;S.sort=d.sort||'recent';S.lyr=!!d.lyr}catch{}
const save=()=>{try{localStorage.setItem(LS,JSON.stringify({favs:[...S.favs],lists:S.lists,vol:S.vol,sort:S.sort,lyr:S.lyr}))}catch{toast('No se pudo guardar')}};
const byId=id=>S.songs.find(s=>s.id===id);

/* Canciones: metadatos y archivos en IndexedDB (persisten al cerrar la app) */
const DB=new Promise((ok,no)=>{const r=indexedDB.open('onda',2);
  r.onupgradeneeded=()=>{const d=r.result;
    if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta',{keyPath:'id'});
    if(!d.objectStoreNames.contains('blob'))d.createObjectStore('blob');
    if(!d.objectStoreNames.contains('lyrics'))d.createObjectStore('lyrics')};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const store=async(n,m='readonly')=>(await DB).transaction(n,m).objectStore(n);

function parseName(n){
  n=n.replace(/\.[^.]+$/,'').replace(/_/g,' ').replace(/^\d+[\s.\-)]+(?=\D)/,'').trim();
  const p=n.split(/\s+-\s+/);
  return p.length>1?{artist:p[0].trim(),title:p.slice(1).join(' - ').trim()}:{artist:'Artista desconocido',title:n||'Sin título'};
}
const getDur=f=>new Promise(ok=>{const a=new Audio(),u=URL.createObjectURL(f);
  const end=d=>{URL.revokeObjectURL(u);ok(d)};
  a.preload='metadata';a.onloadedmetadata=()=>end(isFinite(a.duration)?a.duration:0);a.onerror=()=>end(0);a.src=u;setTimeout(()=>end(0),5000)});

async function importFiles(files){
  const ok=files.filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i.test(f.name));
  if(!ok.length)return toast('Selecciona archivos de audio');
  toast('Importando '+ok.length+(ok.length>1?' canciones…':' canción…'));
  let n=0;
  for(const f of ok){
    try{
      const key=f.name+'|'+f.size;
      if(S.songs.some(s=>s.key===key))continue;
      const m={id:uid(),key,...parseName(f.name),dur:await getDur(f),added:Date.now()};
      await req((await store('blob','readwrite')).put(f,m.id));
      await req((await store('meta','readwrite')).put(m));
      S.songs.push(m);n++;
    }catch{toast('No se pudo guardar «'+f.name+'»')}
  }
  refresh();toast(n?(n+(n>1?' canciones añadidas':' canción añadida')):'Esas canciones ya estaban en tu biblioteca');
}

/* ===== Música del teléfono (solo en la app Android) ===== */
const CAP=window.Capacitor;
let NATIVE=false,Scan=null;
try{
  NATIVE=!!(CAP&&(typeof CAP.isNativePlatform==='function'?CAP.isNativePlatform():CAP.isNative));
  if(NATIVE)Scan=(CAP.Plugins&&CAP.Plugins.MusicScanner)||(typeof CAP.registerPlugin==='function'?CAP.registerPlugin('MusicScanner'):null);
}catch(e){Scan=null}
const devSrc=u=>typeof CAP.convertFileSrc==='function'?CAP.convertFileSrc(u):u.replace('content:/',location.origin+'/_capacitor_content_');
let syncing=false,asked=false;
async function syncDevice(manual){
  if(!Scan||syncing)return;syncing=true;
  try{
    const {granted}=await Scan.requestAccess();
    if(!granted){if(manual||!asked)toast('Permite el acceso a la música para ver tus canciones');asked=true;return}
    const {songs}=await Scan.scan();
    const have=new Map(S.songs.filter(s=>s.dev).map(s=>[s.id,s]));
    const seen=new Set(),add=[];
    for(const d of songs){
      const id='d'+d.id;seen.add(id);
      const old=have.get(id);
      if(old){old.uri=d.uri;continue}
      const p=parseName(d.name||d.title);
      add.push({id,key:id,title:d.title||p.title,artist:d.artist||p.artist,dur:d.dur,added:d.added||Date.now(),dev:1,uri:d.uri,mime:d.mime});
    }
    const gone=[...have.keys()].filter(id=>!seen.has(id));
    if(add.length||gone.length){
      const t=(await DB).transaction('meta','readwrite'),m=t.objectStore('meta');
      add.forEach(x=>m.put(x));gone.forEach(id=>m.delete(id));
      await new Promise((ok,no)=>{t.oncomplete=ok;t.onerror=()=>no(t.error)});
      S.songs=S.songs.filter(s=>!gone.includes(s.id)).concat(add);
      gone.forEach(dropFromQueue);
      refresh();
      if(add.length)toast(add.length+(add.length>1?' canciones encontradas':' canción encontrada'));
    }
  }catch{toast('No se pudo leer la música del teléfono')}
  finally{syncing=false}
}
async function devBlob(s){
  const r=await fetch(devSrc(s.uri));
  if(!r.ok)throw 0;
  return new Blob([await r.arrayBuffer()],{type:s.mime||'audio/mpeg'});
}

/* ===== Reproductor ===== */
const au=new Audio();au.preload='auto';au.volume=Scan?1:S.vol;
let url='',tok=0,drag=false;
async function play(list,i){S.queue=list.map(s=>s.id);S.idx=i;await load()}
async function load(){
  const s=byId(S.queue[S.idx]);if(!s)return;
  const my=++tok;paintPlayer();
  try{
    const b=s.dev?await devBlob(s):await req((await store('blob')).get(s.id));
    if(my!==tok)return;
    if(!b)throw 0;
    if(url)URL.revokeObjectURL(url);
    url=URL.createObjectURL(b);au.src=url;await au.play();
  }catch(e){if(my===tok&&e?.name!=='AbortError')toast('No se pudo reproducir esta canción')}
}
const step=d=>{if(!S.queue.length)return;S.idx=(S.idx+d+S.queue.length)%S.queue.length;load()};
const prev=()=>au.currentTime>3?(au.currentTime=0):step(-1);
const toggle=()=>{if(S.idx<0)return;au.paused?au.play().catch(()=>toast('No se pudo reproducir')):au.pause()};
const skip=d=>{if(S.idx>=0)au.currentTime=Math.min(Math.max(0,au.currentTime+d),au.duration||0)};
function dropFromQueue(id){
  const k=S.queue.indexOf(id);if(k<0)return;
  S.queue.splice(k,1);
  if(k===S.idx){tok++;au.pause();au.removeAttribute('src');au.load();S.idx=-1;S.queue=[];paintPlayer();if(Scan)Scan.stopPlayback().catch(()=>{})}
  else if(k<S.idx)S.idx--;
}
let psT;
const pushSoon=()=>{clearTimeout(psT);psT=setTimeout(()=>{
  const s=byId(S.queue[S.idx]);if(!Scan||!s)return;
  Scan.updatePlayback({title:s.title,artist:s.artist,dur:isFinite(au.duration)?au.duration:(s.dur||0),pos:au.currentTime||0,playing:!au.paused,hue:hue(s.title),letter:[...s.title][0]||'♪'}).catch(()=>{});
},150)};
au.onplay=au.onpause=()=>{paintState();pushSoon()};
au.onended=()=>{if(S.idx<S.queue.length-1)step(1);else{au.currentTime=0;paintState()}};
au.onerror=()=>{if(au.src)toast('Error al reproducir el archivo')};
au.onloadedmetadata=()=>{$('dur').textContent=fmt(au.duration);pushSoon()};
au.ontimeupdate=()=>{
  const d=au.duration||0,r=d?au.currentTime/d:0;
  if(!drag){$('seek').value=r*1000;pct($('seek'))}
  $('cur').textContent=fmt(au.currentTime);$('bar').style.width=r*100+'%';lyrTick();
};
const pct=el=>el.style.setProperty('--p',(el.value-el.min)/(el.max-el.min)*100+'%');
function paintState(){
  const pl=!au.paused;
  $('mPlay').innerHTML=I(pl?'pause':'play');$('fPlay').innerHTML=I(pl?'pause':'play');
  $('full').classList.toggle('pl',pl);markRows();
}
function paintPlayer(){
  const s=byId(S.queue[S.idx]);
  $('mini').classList.toggle('hidden',!s);
  if(!s){closeFull();$('bar').style.width='0';return markRows()}
  const h=hue(s.title),ini=esc([...s.title][0]?.toUpperCase()||'♪');
  document.documentElement.style.setProperty('--h',h);
  $('mTitle').textContent=$('fTitle').textContent=s.title;
  $('mArtist').textContent=$('fArtist').textContent=s.artist;
  $('mCover').style.background=$('fCover').style.background=grad(s.title);
  $('mCover').textContent=$('fCover').textContent=ini;
  if(lyr.id!==s.id)loadLyrics(s);
  $('dur').textContent=fmt(s.dur);$('cur').textContent='0:00';$('seek').value=0;pct($('seek'));
  $('fFav').dataset.fav=s.id;$('fFav').classList.toggle('on',S.favs.has(s.id));
  if('mediaSession' in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:s.title,artist:s.artist,album:'Onda'});
  paintState();
}
function markRows(){
  const id=S.queue[S.idx];
  document.querySelectorAll('.row').forEach(r=>{r.classList.toggle('now',r.dataset.id===id);r.classList.toggle('pl',!au.paused)});
}
const seek=$('seek'),vol=$('vol');
seek.oninput=()=>{drag=true;pct(seek);$('cur').textContent=fmt(seek.value/1000*(au.duration||0))};
seek.onchange=()=>{if(au.duration)au.currentTime=seek.value/1000*au.duration;drag=false;pushSoon()};
let volDrag=false;
vol.value=S.vol;pct(vol);
vol.oninput=()=>{volDrag=true;pct(vol);if(Scan)Scan.setVolume({value:+vol.value}).catch(()=>{});else au.volume=+vol.value};
vol.onchange=()=>{if(!Scan){S.vol=au.volume;save()}setTimeout(()=>volDrag=false,400)};
const syncVol=()=>{if(!Scan||volDrag||document.hidden)return;
  Scan.getVolume().then(r=>{if(Math.abs(r.value-+vol.value)>0.01){vol.value=r.value;pct(vol)}}).catch(()=>{})};
if('mediaSession' in navigator){const m=navigator.mediaSession;
  [['play',()=>au.play()],['pause',()=>au.pause()],['previoustrack',prev],['nexttrack',()=>step(1)],['seekbackward',()=>skip(-10)],['seekforward',()=>skip(10)]]
  .forEach(([a,f])=>{try{m.setActionHandler(a,f)}catch{}})}

/* Pantalla completa del reproductor y botón «atrás» (lo llama la app de Android) */
const openFull=()=>$('full').classList.add('open');
const closeFull=()=>$('full').classList.remove('open');
window.ondaBack=()=>{
  if($('sheet').classList.contains('open')){closeSheet();return true}
  if($('dlg').classList.contains('open')){$('dlgC').click();return true}
  if($('full').classList.contains('open')){closeFull();return true}
  if(S.tab==='lists'&&S.listId){S.listId=null;render();return true}
  if(S.tab!=='lib'){S.tab='lib';render();return true}
  return false;
};
/* Órdenes desde la notificación */
window.ondaCmd=c=>{
  if(c==='play')au.play().catch(()=>{});
  else if(c==='pause')au.pause();
  else if(c==='next')step(1);
  else if(c==='prev')prev();
  else if(c.startsWith('seek:')&&au.duration)au.currentTime=Math.min(+c.slice(5),au.duration);
};

/* ===== Letras (se buscan en LRCLIB al elegir la canción y se guardan en el teléfono) ===== */
let lyr={id:null,st:'load',lines:[],plain:'',cur:-1},lyrTok=0,lyrHold=0;
const clean=s=>s.replace(/\s*[\(\[][^\)\]]*[\)\]]/g,'').replace(/\s+(feat\.?|ft\.?)\s.*$/i,'').replace(/\s+/g,' ').trim();
const firstArtist=a=>a.split(/\s*(?:,|&|;|\/|\sy\s|\sx\s|\sft\.?\s|\sfeat\.?\s)\s*/i)[0].trim();
async function httpJson(url){
  if(Scan&&Scan.httpGet){const r=await Scan.httpGet({url});if(r.status===404)return null;if(r.status!==200)throw 0;return JSON.parse(r.body)}
  const c=new AbortController(),t=setTimeout(()=>c.abort(),9000);
  try{const r=await fetch(url,{signal:c.signal});if(r.status===404)return null;if(!r.ok)throw 0;return await r.json()}finally{clearTimeout(t)}
}
async function findLyrics(s){
  const title=clean(s.title)||s.title,artist=/desconocid/i.test(s.artist)?'':firstArtist(s.artist),d=s.dur||0;
  const tries=[];
  if(artist)tries.push([{track_name:title,artist_name:artist},30,false]);
  tries.push([{q:(artist+' '+title).trim()},30,false]);
  tries.push([{track_name:title},15,true]);
  let net=false;
  for(const [p,tol,exact] of tries){
    let a;try{a=await httpJson('https://lrclib.net/api/search?'+new URLSearchParams(p))}catch{net=true;continue}
    a=(Array.isArray(a)?a:[]).filter(x=>(x.syncedLyrics||x.plainLyrics)&&(!d||!x.duration||Math.abs(x.duration-d)<=tol)&&(!exact||norm(x.trackName||'')===norm(title)));
    if(!a.length)continue;
    const sc=x=>Math.abs((x.duration||d)-d)+(x.syncedLyrics?0:10);
    a.sort((x,y)=>sc(x)-sc(y));
    return{synced:a[0].syncedLyrics||'',plain:a[0].plainLyrics||''};
  }
  return net?'offline':null;
}
function parseLrc(t){
  const out=[];
  for(const ln of t.split(/\r?\n/)){
    const m=[...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if(!m.length)continue;
    const x=ln.replace(/\[[^\]]*\]/g,'').trim();
    m.forEach(k=>out.push({t:+k[1]*60+ +k[2],x}));
  }
  return out.sort((a,b)=>a.t-b.t);
}
async function loadLyrics(s){
  const my=++lyrTok;lyr={id:s.id,st:'load',lines:[],plain:'',cur:-1};paintLyr();
  let c=null;
  try{
    c=await req((await store('lyrics')).get(s.id));
    if(!c||(c.st==='none'&&Date.now()-c.ts>3*864e5)){
      const r=await findLyrics(s);
      if(my!==lyrTok)return;
      if(r==='offline'){lyr.st='offline';return paintLyr()}
      c=r?{st:'ok',synced:r.synced,plain:r.plain,ts:Date.now()}:{st:'none',ts:Date.now()};
      try{await req((await store('lyrics','readwrite')).put(c,s.id))}catch{}
    }
  }catch{if(my===lyrTok){lyr.st='offline';paintLyr()}return}
  if(my!==lyrTok)return;
  const lines=c.synced?parseLrc(c.synced):[];
  lyr={id:s.id,st:lines.length?'synced':c.plain?'plain':'none',lines,plain:c.plain||'',cur:-1};
  paintLyr();
}
function paintLyr(){
  let h;
  if(lyr.st==='load')h='<p class="msg">Buscando letra…</p>';
  else if(lyr.st==='offline')h='<p class="msg">No se pudo buscar la letra. Revisa tu conexión.</p><button class="pill" id="lyrRetry">Reintentar</button>';
  else if(lyr.st==='none')h='<p class="msg">No encontré la letra de esta canción.</p>';
  else if(lyr.st==='plain')h='<div class="plain">'+esc(lyr.plain).replace(/\n/g,'<br>')+'</div><p class="src">Letras de LRCLIB</p>';
  else h='<div class="pad"></div>'+lyr.lines.map((l,i)=>`<p class="ln" data-i="${i}">${esc(l.x||'♪')}</p>`).join('')+'<div class="pad"></div><p class="src">Letras de LRCLIB</p>';
  $('lyr').innerHTML=h;$('lyr').scrollTop=0;lyrTick(true);
}
function lyrTick(force){
  if(lyr.st!=='synced')return;
  const t=au.currentTime+0.3;let i=-1;
  for(let k=0;k<lyr.lines.length;k++){if(lyr.lines[k].t<=t)i=k;else break}
  if(i===lyr.cur&&!force)return;
  lyr.cur=i;
  const els=$('lyr').querySelectorAll('.ln');
  els.forEach((e,k)=>e.classList.toggle('on',k===i));
  if(i>=0&&$('full').classList.contains('lyrics')&&(force||Date.now()-lyrHold>3000)){
    const e=els[i],box=$('lyr');
    box.scrollTo({top:e.offsetTop-box.clientHeight/2+e.clientHeight/2,behavior:force?'auto':'smooth'});
  }
}
$('lyr').addEventListener('touchstart',()=>lyrHold=Date.now(),{passive:true});
$('lyr').addEventListener('wheel',()=>lyrHold=Date.now(),{passive:true});
$('lyr').onclick=e=>{
  const p=e.target.closest('.ln');
  if(p&&lyr.lines[+p.dataset.i]){au.currentTime=lyr.lines[+p.dataset.i].t;lyrHold=0;lyrTick(true)}
  if(e.target.id==='lyrRetry'){const s=byId(S.queue[S.idx]);if(s)loadLyrics(s)}
};
$('fLyr').onclick=()=>{S.lyr=!S.lyr;save();$('full').classList.toggle('lyrics',S.lyr);$('fLyr').classList.toggle('on',S.lyr);if(S.lyr)lyrTick(true)};

/* ===== Menús y diálogos ===== */
function sheet(title,items){
  $('sheetT').textContent=title;const box=$('sheetB');box.innerHTML='';
  items.forEach(it=>{const b=document.createElement('button');b.className='opt'+(it.bad?' bad':'');b.textContent=it.label;
    b.onclick=()=>{closeSheet();if(it.fn)setTimeout(it.fn,200)};box.append(b)});
  $('sheet').classList.add('open');
}
const closeSheet=()=>$('sheet').classList.remove('open');
$('sheet').onclick=e=>{if(e.target.matches('.back')||e.target.id==='sheetX')closeSheet()};
function ask(title,val=''){return new Promise(ok=>{
  const d=$('dlg'),inp=$('dlgI');$('dlgT').textContent=title;inp.value=val;d.classList.add('open');setTimeout(()=>inp.focus(),150);
  const end=v=>{d.classList.remove('open');$('dlgF').onsubmit=$('dlgC').onclick=null;ok(v)};
  $('dlgF').onsubmit=e=>{e.preventDefault();end(inp.value.trim()||null)};$('dlgC').onclick=()=>end(null);
})}

/* ===== Listas de reproducción ===== */
async function newList(then){
  const n=await ask('Nueva lista');if(!n)return;
  const l={id:uid(),name:n,ids:[]};S.lists.push(l);save();
  if(then)then(l);else refresh();
}
function addTo(sid){
  const pick=l=>{if(l.ids.includes(sid))return toast('Ya está en «'+l.name+'»');l.ids.push(sid);save();toast('Añadida a «'+l.name+'»');refresh()};
  sheet('Añadir a una lista',[...S.lists.map(l=>({label:l.name+'  ·  '+l.ids.length,fn:()=>pick(l)})),{label:'+ Nueva lista',fn:()=>newList(pick)}]);
}
function listMenu(l){
  sheet(l.name,[
    {label:'Cambiar nombre',fn:async()=>{const n=await ask('Cambiar nombre',l.name);if(n){l.name=n;save();render()}}},
    {label:'Eliminar lista',bad:1,fn:()=>sheet('¿Eliminar «'+l.name+'»?',[{label:'Sí, eliminar',bad:1,fn:()=>{S.lists=S.lists.filter(x=>x!==l);S.listId=null;save();render();toast('Lista eliminada')}}])}
  ]);
}
function songMenu(s){
  const l=S.tab==='lists'&&S.lists.find(x=>x.id===S.listId);
  const it=[{label:'Añadir a una lista',fn:()=>addTo(s.id)}];
  if(l)it.push({label:'Quitar de esta lista',fn:()=>{l.ids=l.ids.filter(i=>i!==s.id);save();refresh()}});
  if(!s.dev)it.push({label:'Eliminar de la biblioteca',bad:1,fn:()=>sheet('¿Eliminar «'+s.title+'»?',[{label:'Sí, eliminar',bad:1,fn:()=>delSong(s)}])});
  sheet(s.title,it);
}
async function delSong(s){
  try{await req((await store('meta','readwrite')).delete(s.id));await req((await store('blob','readwrite')).delete(s.id))}catch{return toast('No se pudo eliminar')}
  S.songs=S.songs.filter(x=>x.id!==s.id);S.favs.delete(s.id);S.lists.forEach(l=>l.ids=l.ids.filter(i=>i!==s.id));
  save();dropFromQueue(s.id);refresh();toast('Canción eliminada');
}
function toggleFav(id){
  S.favs.has(id)?S.favs.delete(id):S.favs.add(id);save();
  document.querySelectorAll(`[data-fav="${id}"]`).forEach(b=>b.classList.toggle('on',S.favs.has(id)));
  if(S.tab==='fav')fill();
}

/* ===== Vistas ===== */
const view=$('view');
const sorters={recent:(a,b)=>b.added-a.added,title:(a,b)=>a.title.localeCompare(b.title,'es'),artist:(a,b)=>a.artist.localeCompare(b.artist,'es')};
const refresh=()=>$('list')?fill():render();
const curList=()=>S.lists.find(l=>l.id===S.listId);
const empty=(ico,t,p,btn)=>`<div class="empty"><div class="blob">${ico}</div><h2>${t}</h2><p>${p}</p>${btn?(NATIVE?'<button class="btn" data-scan>Buscar música del teléfono</button>':'<button class="btn" data-add>Añadir música</button>'):''}</div>`;

function render(){
  const L=S.tab==='lists'&&S.listId?curList():null;if(S.tab==='lists'&&S.listId&&!L)S.listId=null;
  $('title').textContent=S.tab==='lib'?'Biblioteca':S.tab==='fav'?'Favoritos':L?L.name:'Mis listas';
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===S.tab));
  let h='<div id="list"></div>';
  if(S.tab==='lib')h=`<div class="tools"><label class="search">${I('search')}<input id="q" type="search" placeholder="Buscar canción o artista" autocomplete="off" value="${esc(S.q)}"></label><select id="sort" aria-label="Ordenar"><option value="recent">Recientes</option><option value="title">Título</option><option value="artist">Artista</option></select></div>`+h;
  else if(L)h=`<div class="head"><button class="ic" id="back" aria-label="Volver">${I('back')}</button><button class="btn" id="playAll">Reproducir lista</button><button class="ic" id="listMenu" aria-label="Opciones de la lista">${I('more')}</button></div>`+h;
  else if(S.tab==='lists')h=`<button class="btn wide" id="newList">Nueva lista</button>`+(S.lists.length?`<div class="grid">${S.lists.map(l=>`<button class="card" data-l="${l.id}"><div class="art" style="background:${grad(l.name)}"></div><b>${esc(l.name)}</b><span>${l.ids.length} ${l.ids.length===1?'canción':'canciones'}</span></button>`).join('')}</div>`:empty('♫','Aún no tienes listas','Crea una para agrupar tus canciones.'));
  view.innerHTML=h;view.classList.remove('fade');void view.offsetWidth;view.classList.add('fade');
  if($('sort'))$('sort').value=S.sort;
  fill();
}
function fill(){
  const el=$('list');if(!el)return;let a;
  if(S.tab==='fav')a=S.songs.filter(s=>S.favs.has(s.id));
  else if(S.tab==='lists'){const l=curList();a=l?l.ids.map(byId).filter(Boolean):[]}
  else{const q=norm(S.q.trim());a=S.songs.filter(s=>!q||norm(s.title+' '+s.artist).includes(q)).sort(sorters[S.sort])}
  S.cur=a;
  el.innerHTML=a.length?a.map((s,i)=>`<div class="row" data-i="${i}" data-id="${s.id}"><div class="cover" style="background:${grad(s.title)}">${esc([...s.title][0]?.toUpperCase()||'♪')}<span class="eq"><i></i><i></i><i></i></span></div><div class="meta"><b>${esc(s.title)}</b><span>${esc(s.artist)} · ${fmt(s.dur)}</span></div><button class="ic fav${S.favs.has(s.id)?' on':''}" data-fav="${s.id}" aria-label="Favorito">${I('heart')}</button><button class="ic" data-more="${s.id}" aria-label="Más opciones">${I('more')}</button></div>`).join('')
  :S.tab==='fav'?empty('♥','Sin favoritos','Toca el corazón de una canción para guardarla aquí.')
  :S.tab==='lists'?empty('♫','Lista vacía','Usa ⋯ en una canción de tu biblioteca para añadirla.')
  :S.songs.length?empty('⌕','Sin resultados','Prueba con otra búsqueda.')
  :empty('♪','Tu biblioteca está vacía','Añade canciones de tu dispositivo para empezar a escuchar.',1);
  markRows();
}

/* ===== Eventos ===== */
view.onclick=e=>{
  const g=s=>e.target.closest(s);let el;
  if(g('[data-fav]'))return;
  if(el=g('[data-more]'))return songMenu(byId(el.dataset.more));
  if(el=g('.row'))return play(S.cur,+el.dataset.i);
  if(el=g('[data-l]')){S.listId=el.dataset.l;return render()}
  if(g('[data-scan]'))return syncDevice(true);
  if(g('[data-add]'))return $('file').click();
  if(g('#newList'))return newList();
  if(g('#back')){S.listId=null;return render()}
  if(g('#playAll')){if(S.cur.length)play(S.cur,0);else toast('La lista está vacía');return}
  if(g('#listMenu'))return listMenu(curList());
};
view.oninput=e=>{if(e.target.id==='q'){S.q=e.target.value;fill()}};
view.onchange=e=>{if(e.target.id==='sort'){S.sort=e.target.value;save();fill()}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-fav]');if(b)toggleFav(b.dataset.fav)});
document.querySelector('.tabs').onclick=e=>{
  const b=e.target.closest('button');if(!b||(S.tab===b.dataset.t&&!S.listId))return;
  S.tab=b.dataset.t;S.listId=null;render();
};
$('addBtn').onclick=()=>$('file').click();
$('file').onchange=e=>{const f=[...e.target.files];e.target.value='';if(f.length)importFiles(f)};
$('mini').onclick=e=>{if(!e.target.closest('#mPlay'))openFull()};
[['mPlay',toggle],['fPlay',toggle],['fPrev',prev],['fNext',()=>step(1)],['fBack',()=>skip(-10)],['fFwd',()=>skip(10)],['fClose',closeFull]]
  .forEach(([id,f])=>$(id).onclick=f);

/* ===== Inicio ===== */
(async()=>{
  document.querySelectorAll('[data-ic]').forEach(e=>e.innerHTML=I(e.dataset.ic));
  $('full').classList.toggle('lyrics',S.lyr);$('fLyr').classList.toggle('on',S.lyr);
  try{S.songs=await req((await store('meta')).getAll())}catch{toast('No se pudo abrir la biblioteca')}
  render();paintState();
  if(Scan){syncVol();setInterval(syncVol,500);syncDevice();document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncDevice()})}
  navigator.storage?.persist?.();
  if(!NATIVE&&'serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
