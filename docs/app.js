(function(){
const PAGE=40;
const $=id=>document.getElementById(id);
const COLORS={ZEC:['#f7c04a','#b5780f'],BTC:['#ffa94d','#d9690a'],MON:['#9b7bff','#4b2fc9'],ALGO:['#8f98a6','#3a414d'],SOL:['#b86bff','#14c9a0'],GRASS:['#7fe36b','#1f8a3a']};
let data=null, coin='', shown=PAGE, scene=null;
const fmtFull=new Intl.DateTimeFormat('es',{dateStyle:'long',timeStyle:'short'});
const fmtDay=new Intl.DateTimeFormat('es',{day:'numeric',month:'short',year:'numeric'});
const rtf=new Intl.RelativeTimeFormat('es',{numeric:'auto'});
function rel(d){
  const s=(d-Date.now())/1000, a=Math.abs(s);
  if(a<3600)return rtf.format(Math.round(s/60),'minute');
  if(a<86400)return rtf.format(Math.round(s/3600),'hour');
  if(a<86400*7)return rtf.format(Math.round(s/86400),'day');
  return fmtDay.format(d);
}
function norm(s){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')}

function setCoin(c){
  coin=(c&&c===coin)?'':(c||''); shown=PAGE;
  chips(); coinRow(); render();
  $('back').hidden=!coin;
  if(scene) scene.select(coin);
}
function chips(){
  const box=$('chips'); box.innerHTML='';
  const mk=(code,label,n)=>{
    const b=document.createElement('button'); b.className='chip'; b.type='button';
    b.setAttribute('aria-pressed',String(coin===code));
    b.innerHTML=label+'<small>'+n+'</small>';
    b.onclick=()=>{coin=code;shown=PAGE;chips();coinRow();render();$('back').hidden=!coin;if(scene)scene.select(coin)};
    box.appendChild(b);
  };
  mk('','Todas',data.items.length);
  for(const [c,name] of Object.entries(data.coins)) mk(c,name+' ('+c+')',data.counts[c]||0);
}
function coinRow(){
  const box=$('coinrow'); box.innerHTML='';
  for(const [c,name] of Object.entries(data.coins)){
    const b=document.createElement('button'); b.type='button'; b.className='coin';
    b.setAttribute('aria-pressed',String(coin===c));
    b.setAttribute('aria-label','Filtrar noticias de '+name);
    b.style.setProperty('--c1',COLORS[c][0]); b.style.setProperty('--c2',COLORS[c][1]);
    b.innerHTML='<span class="disc" aria-hidden="true">'+c+'</span><span>'+name+'</span>';
    b.onclick=()=>setCoin(c);
    box.appendChild(b);
  }
}
function filtered(){
  const q=norm($('q').value.trim()), lang=$('lang').value;
  return data.items.filter(i=>(!coin||i.coins.includes(coin))&&(!lang||i.lang===lang)&&(!q||norm(i.title+' '+i.source).includes(q)));
}
function render(){
  const list=filtered(), ul=$('list'); ul.innerHTML='';
  const name=coin?data.coins[coin]:'';
  $('count').textContent=list.length+' noticias'+(name?' · '+name:'');
  for(const i of list.slice(0,shown)){
    const li=document.createElement('li'); li.className='item';
    const a=document.createElement('a'); a.className='t'; a.href=i.url; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent=i.title;
    const m=document.createElement('div'); m.className='meta';
    const d=new Date(i.published);
    const s=document.createElement('span'); s.className='src'; s.textContent=i.source;
    const t=document.createElement('time'); t.dateTime=i.published; t.title=fmtFull.format(d); t.textContent=fmtFull.format(d)+' · '+rel(d);
    m.append(s,t);
    for(const c of i.coins){const g=document.createElement('span'); g.className='tag'; g.textContent=c; m.append(g)}
    li.append(a,m); ul.append(li);
  }
  $('more').hidden=list.length<=shown;
  $('empty').hidden=list.length>0;
}

/* ---- 3D diferido: solo si el dispositivo y las preferencias lo permiten ---- */
function want3D(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav=navigator, conn=nav.connection||{};
  if(conn.saveData||/(^|-)2g$/.test(conn.effectiveType||'')) return false;
  if(nav.hardwareConcurrency&&nav.hardwareConcurrency<=2) return false;
  if(nav.deviceMemory&&nav.deviceMemory<=2) return false;
  try{const c=document.createElement('canvas');if(!(c.getContext('webgl2')||c.getContext('webgl')))return false}catch(e){return false}
  return true;
}
function start3D(){
  if(!want3D()) return;
  const go=()=>import('./coins3d.js').then(m=>m.init({
    canvas:$('c3d'),stage:$('stage'),coins:Object.keys(data.coins),names:data.coins,colors:COLORS,
    onPick:c=>setCoin(c),
    onReady:api=>{scene=api;api.select(coin);document.body.classList.add('three-on');$('stage').hidden=false},
    onFail:()=>{scene=null;document.body.classList.remove('three-on');$('stage').hidden=true}
  })).catch(()=>{document.body.classList.remove('three-on');$('stage').hidden=true});
  (window.requestIdleCallback||(f=>setTimeout(f,300)))(go,{timeout:2000});
}

fetch('data/news.json',{cache:'no-cache'}).then(r=>r.json()).then(d=>{
  data=d; $('updated').textContent=fmtFull.format(new Date(d.updated));
  chips(); coinRow(); render();
  $('q').addEventListener('input',()=>{shown=PAGE;render()});
  $('lang').addEventListener('change',()=>{shown=PAGE;render()});
  $('more').onclick=()=>{shown+=PAGE;render()};
  $('back').onclick=()=>{coin='';shown=PAGE;chips();coinRow();render();$('back').hidden=true;if(scene)scene.select('')};
  start3D();
}).catch(()=>{$('updated').textContent='error al cargar los datos'});
})();
