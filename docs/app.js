(function(){
const PAGE=40;
const $=id=>document.getElementById(id);
const COLORS={ZEC:['#f7c04a','#b5780f'],BTC:['#ffa94d','#d9690a'],MON:['#9b7bff','#4b2fc9'],ALGO:['#8f98a6','#3a414d'],SOL:['#b86bff','#14c9a0'],GRASS:['#7fe36b','#1f8a3a'],ENA:['#6d7380','#2b2f38'],ZRO:['#3fd3f2','#0b6f9c']};
let data=null, coin='', shown=PAGE, scene=null;
const KEY='crypto-news-seen-v1', POLL_MS=5*60*1000, MAX_IDS=400;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let seen=null;                 // {v:1, coins:{CODE:{ids:[...], t:ms}}}  null = primera visita
let newByCoin={};              // CODE -> Set(new ids the visitor hasn't seen)
let freshIds=new Set();        // ids that were new in this session (label "New")

const fmtFull=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeStyle:'short'});
const fmtDay=new Intl.DateTimeFormat('en-US',{day:'numeric',month:'short',year:'numeric'});
const rtf=new Intl.RelativeTimeFormat('en-US',{numeric:'auto'});
function rel(d){
  const s=(d-Date.now())/1000, a=Math.abs(s);
  if(a<3600)return rtf.format(Math.round(s/60),'minute');
  if(a<86400)return rtf.format(Math.round(s/3600),'hour');
  if(a<86400*7)return rtf.format(Math.round(s/86400),'day');
  return fmtDay.format(d);
}
function norm(s){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')}

function setCoin(c){
  if(c) ack(c);      // tapping a specific coin = seeing its new items ("All" does not clear anything)
  coin=(c&&c===coin)?'':(c||''); shown=PAGE;
  chips(); coinRow(); render();
  $('back').hidden=!coin;
  if(scene) scene.select(coin);
  syncChart(true);
}
function chips(){
  const box=$('chips'); box.innerHTML='';
  const mk=(code,label,n)=>{
    const b=document.createElement('button'); b.className='chip'; b.type='button';
    b.setAttribute('aria-pressed',String(coin===code));
    b.innerHTML=label+'<small>'+n+'</small>';
    b.onclick=()=>{if(code)ack(code);coin=code;shown=PAGE;chips();coinRow();render();$('back').hidden=!coin;if(scene)scene.select(coin);syncChart(true)};
    const nn=code?countNew(code):totalNew();
    if(nn){const bd=document.createElement('span');bd.className='badge inline';bd.textContent=nn>99?'99+':nn;bd.setAttribute('aria-label',nn+' new news item'+(nn===1?'':'s'));b.appendChild(bd)}
    box.appendChild(b);
  };
  mk('','All',data.items.length);
  for(const [c,name] of Object.entries(data.coins)) mk(c,name+' ('+c+')',data.counts[c]||0);
}
function coinRow(){
  const box=$('coinrow'); box.innerHTML='';
  for(const [c,name] of Object.entries(data.coins)){
    const b=document.createElement('button'); b.type='button'; b.className='coin'; b.dataset.code=c;
    b.setAttribute('aria-pressed',String(coin===c));
    b.setAttribute('aria-label','Filter news for '+name);
    b.style.setProperty('--c1',COLORS[c][0]); b.style.setProperty('--c2',COLORS[c][1]);
    b.innerHTML='<span class="discwrap"><span class="disc" aria-hidden="true">'+c+'</span></span><span>'+name+'</span>';
    const n=countNew(c);
    if(n){
      b.classList.add('hasnew');
      const bd=document.createElement('span');bd.className='badge';bd.textContent=n>99?'99+':n;b.querySelector('.discwrap').appendChild(bd);
      b.setAttribute('aria-label','Filter news for '+name+', '+n+' new');
    }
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
  $('count').textContent=list.length+(list.length===1?' news item':' news items')+(name?' · '+name:'');
  for(const i of list.slice(0,shown)){
    const li=document.createElement('li'); li.className='item';
    const sent=(i.sentiment==='bullish'||i.sentiment==='bearish')?i.sentiment:'neutral';
    if(sent!=='neutral') li.classList.add(sent);
    const a=document.createElement('a'); a.className='t'; a.href=i.url; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent=i.title;
    const m=document.createElement('div'); m.className='meta';
    const d=new Date(i.published);
    const s=document.createElement('span'); s.className='src'; s.textContent=i.source;
    const t=document.createElement('time'); t.dateTime=i.published; t.title=fmtFull.format(d); t.textContent=fmtFull.format(d)+' · '+rel(d);
    m.append(s,t);
    for(const c of i.coins){const g=document.createElement('span'); g.className='tag'; g.textContent=c; m.append(g)}
    if(i.coins.some(c=>newByCoin[c]&&newByCoin[c].has(i.id))){const nw=document.createElement('span');nw.className='nuevo';nw.textContent='New';m.append(nw)}
    if(sent!=='neutral'){
      const lab=sent==='bullish'?'Bullish':'Bearish';
      const st=document.createElement('span'); st.className='sent '+sent; st.title=lab;
      st.innerHTML='<span aria-hidden="true">'+(sent==='bullish'?'▲':'▼')+'</span> '+lab;
      m.append(st);
    }
    li.append(a,m); ul.append(li);
  }
  $('more').hidden=list.length<=shown;
  $('empty').hidden=list.length>0;
}

/* ---- new-news detection (localStorage) ---- */
function loadSeen(){
  try{const o=JSON.parse(localStorage.getItem(KEY));if(o&&o.v===1&&o.coins)return o}catch(e){}
  return null;
}
function saveSeen(){ try{localStorage.setItem(KEY,JSON.stringify(seen))}catch(e){} }
function idsOf(code){ return data.items.filter(i=>i.coins.includes(code)).map(i=>i.id) }
function countNew(c){ return newByCoin[c]?newByCoin[c].size:0 }
function totalNew(){ const u=new Set(); for(const s of Object.values(newByCoin)) for(const id of s) u.add(id); return u.size }

function detect(){
  // returns the coins whose unseen new items grew since the last detection
  const before={}; for(const c of Object.keys(data.coins)) before[c]=countNew(c);
  if(seen){ // coin newly added to the site: baseline, so its whole history is not counted as "new"
    let init=false;
    for(const c of Object.keys(data.coins)) if(!seen.coins[c]){seen.coins[c]={ids:idsOf(c).slice(0,MAX_IDS),t:Date.now()};init=true}
    if(init) saveSeen();
  }
  if(!seen){ // first visit: baseline, nothing is marked as new
    seen={v:1,coins:{}};
    for(const c of Object.keys(data.coins)) seen.coins[c]={ids:idsOf(c).slice(0,MAX_IDS),t:Date.now()};
    saveSeen(); return [];
  }
  const changed=[];
  for(const c of Object.keys(data.coins)){
    const known=new Set((seen.coins[c]||{}).ids||[]);
    const set=newByCoin[c]||(newByCoin[c]=new Set());
    for(const id of idsOf(c)) if(!known.has(id)){ if(!set.has(id)){set.add(id);freshIds.add(id)} }
    // if an item left the feed, drop it from the count
    const present=new Set(idsOf(c)); for(const id of [...set]) if(!present.has(id)) set.delete(id);
    if(set.size>before[c]) changed.push(c);
  }
  return changed;
}
function ack(code){
  // marks a coin's news as seen (or every coin if code==='')
  if(!seen) return;
  const codes=code?[code]:Object.keys(data.coins);
  for(const c of codes){
    const cur=idsOf(c), old=(seen.coins[c]||{}).ids||[];
    const merged=[...new Set([...cur,...old])].slice(0,MAX_IDS);
    seen.coins[c]={ids:merged,t:Date.now()};
    if(newByCoin[c]) newByCoin[c].clear();
  }
  saveSeen(); syncBadges3D(); syncAlerts();
}

/* ---- effects and badges ---- */
function announce(codes){
  const parts=codes.map(c=>countNew(c)+' for '+data.coins[c]);
  if(parts.length) $('live').textContent='New news: '+parts.join(', ');
}
function syncAlerts(){
  // the effect stays on while the coin has unseen new items
  if(!data) return;
  for(const c of Object.keys(data.coins)){
    const on=countNew(c)>0;
    if(scene&&scene.setAlert) scene.setAlert(c,on);
  }
}
const glows={};
function overlayGlow(c){
  if(!document.body.classList.contains('three-on')) return null;
  if(!glows[c]){const g=document.createElement('div');g.className='glow';g.style.setProperty('--gc',COLORS[c][0]);$('overlay').appendChild(g);glows[c]=g}
  return glows[c];
}
const badges3d={};
function syncBadges3D(){
  const ov=$('overlay'); if(!ov||!data) return;
  if(!document.body.classList.contains('three-on')){ for(const c of Object.keys(badges3d)){badges3d[c].remove();delete badges3d[c]} return; }
  for(const c of Object.keys(data.coins)){
    const n=countNew(c);
    let b=badges3d[c];
    if(n){
      if(!b){b=document.createElement('span');b.className='badge pop';ov.appendChild(b);badges3d[c]=b}
      b.textContent=n>99?'99+':n;
    } else if(b){b.remove();delete badges3d[c]}
  }
}
function placeOverlay(pos){
  for(const [c,p] of Object.entries(pos)){
    const b=badges3d[c]; if(b){b.style.left=(p.x+p.r*.75)+'px';b.style.top=(p.y-6)+'px'}
    const g=glows[c]; if(g){g.style.left=p.x+'px';g.style.top=(p.y+p.r*1.05)+'px';const d=p.r*2*160;g.style.width=g.style.height=d+'px'}
  }
}
/* ---- sentiment meter per coin ---- */
function coinSentiment(code){
  const list=data.items.filter(i=>i.coins.includes(code));   // newest first
  const now=Date.now(), day=864e5;
  const dir=i=>i.sentiment==='bullish'||i.sentiment==='bearish';
  let pool=list.filter(i=>now-new Date(i.published)<=day&&dir(i)), basis='24h';
  if(pool.length<3){ pool=list.slice(0,20).filter(dir); basis='latest20'; }
  const bull=pool.filter(i=>i.sentiment==='bullish').length, n=pool.length;
  return {bull,bear:n-bull,n,basis,pct:n?Math.round(bull/n*100):null};
}
function allSentiment(){ const o={}; for(const c of Object.keys(data.coins)) o[c]=coinSentiment(c); return o; }
function meterLabel(m){
  if(!m||m.pct==null) return 'No bullish or bearish news';
  return m.pct+'% bullish · '+m.bull+' bullish / '+m.bear+' bearish ('+(m.basis==='24h'?'last 24h':'latest 20')+')';
}
function syncMeters(){
  if(!data) return;
  const all=allSentiment();
  if(scene&&scene.setSentiment) scene.setSentiment(all);
  for(const b of document.querySelectorAll('#coinrow .coin')){
    const m=all[b.dataset.code]; let bar=b.querySelector('.meter');
    if(!bar){bar=document.createElement('span');bar.className='meter';bar.setAttribute('aria-hidden','true');
      bar.innerHTML='<span class="meterbar"><span class="mg"></span></span><span class="meterlbl"></span>';b.appendChild(bar)}
    bar.classList.toggle('nodata',!m||m.pct==null);
    b.dataset.mood=!m||m.pct==null?'none':m.pct>=50?'bull':'bear';
    bar.querySelector('.mg').style.width=(m&&m.pct!=null?m.pct:0)+'%';
    bar.querySelector('.meterlbl').textContent=!m||m.pct==null?'no data':m.pct+'% bullish';
    const name=data.coins[b.dataset.code];
    b.setAttribute('aria-label','Filter news for '+name+(countNew(b.dataset.code)?', '+countNew(b.dataset.code)+' new':'')+'. Sentiment: '+meterLabel(m));
  }
}

/* ---- live TradingView chart for the selected coin ---- */
const TV_SYMBOLS={BTC:'COINBASE:BTCUSD',SOL:'COINBASE:SOLUSD',ZEC:'COINBASE:ZECUSD',ALGO:'COINBASE:ALGOUSD',MON:'COINBASE:MONUSD',GRASS:'COINBASE:GRASSUSD',ENA:'COINBASE:ENAUSD',ZRO:'COINBASE:ZROUSD'};
let chartCoin='', chartHidden=false;
function clearChart(){ $('chartbox').replaceChildren(); chartCoin=''; }
function mountChart(code){
  clearChart();
  const wrap=document.createElement('div'); wrap.className='tradingview-widget-container';
  const inner=document.createElement('div'); inner.className='tradingview-widget-container__widget';
  const s=document.createElement('script'); s.type='text/javascript'; s.async=true;
  s.src='https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
  s.textContent=JSON.stringify({autosize:true,symbol:TV_SYMBOLS[code],interval:'60',timezone:'Etc/UTC',theme:'dark',style:'1',locale:'en',
    backgroundColor:'rgba(0, 0, 0, 1)',gridColor:'rgba(255, 255, 255, 0.06)',allow_symbol_change:false,hide_top_toolbar:false,save_image:false,
    withdateranges:true,support_host:'https://www.tradingview.com'});
  wrap.append(inner,s); $('chartbox').appendChild(wrap); chartCoin=code;
}
function syncChart(userAction){
  const panel=$('chartpanel');
  if(!coin||!TV_SYMBOLS[coin]){ panel.hidden=true; clearChart(); chartHidden=false; return; }
  if(userAction) chartHidden=false;          // picking a coin shows its chart again
  if(chartHidden){ panel.hidden=true; clearChart(); return; }
  panel.hidden=false;
  $('charttitle').textContent=coin+' · Live Chart';
  if(chartCoin!==coin) mountChart(coin);
}
$('charthide').onclick=()=>{ chartHidden=true; syncChart(false); };

function refreshAll(){ chips(); coinRow(); render(); syncBadges3D(); syncMeters(); syncChart(false); }

document.addEventListener('visibilitychange',()=>document.body.classList.toggle('tab-hidden',document.hidden));

/* ---- desktop layout: keep the sticky chart below the sticky filter bar ---- */
(function(){
  const ctl=document.querySelector('.controls'); if(!ctl) return;
  const set=()=>document.documentElement.style.setProperty('--ctrl-h', Math.ceil(ctl.getBoundingClientRect().height)+'px');
  set();
  if(window.ResizeObserver) new ResizeObserver(set).observe(ctl); else window.addEventListener('resize',set);
})();

function startPolling(){
  const poll=()=>{
    if(document.hidden) return;
    fetch('data/news.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{
      if(!d||!d.items) return;
      if(d.updated===data.updated) return;
      data=d; $('updated').textContent=fmtFull.format(new Date(d.updated));
      const changed=detect();
      refreshAll();
      syncAlerts();
      if(changed.length){announce(changed)}
    }).catch(()=>{});
  };
  setInterval(poll,POLL_MS);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
  window.addEventListener('pageshow',e=>{if(e.persisted)poll()});   // page restored from back/forward cache
}

/* ---- lazy 3D: only if the device and preferences allow it ---- */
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
  const go=()=>import('./coins3d.js?v=zro1').then(m=>m.init({
    canvas:$('c3d'),stage:$('stage'),coins:Object.keys(data.coins),names:data.coins,colors:COLORS,
    onPick:c=>setCoin(c),
    onProject:placeOverlay,
    onReady:api=>{scene=api;api.select(coin);document.body.classList.add('three-on');$('stage').hidden=false;syncBadges3D();
      syncAlerts();syncMeters();},
    onFail:()=>{scene=null;document.body.classList.remove('three-on');$('stage').hidden=true}
  })).catch(()=>{document.body.classList.remove('three-on');$('stage').hidden=true});
  (window.requestIdleCallback||(f=>setTimeout(f,300)))(go,{timeout:2000});
}

fetch('data/news.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.json()).then(d=>{
  data=d; $('updated').textContent=fmtFull.format(new Date(d.updated));
  seen=loadSeen();
  const changed=detect();
  chips(); coinRow(); render();
  syncAlerts(); syncMeters();
      if(changed.length){announce(changed)}
  $('q').addEventListener('input',()=>{shown=PAGE;render()});
  $('lang').addEventListener('change',()=>{shown=PAGE;render()});
  $('more').onclick=()=>{shown+=PAGE;render()};
  $('back').onclick=()=>{coin='';shown=PAGE;chips();coinRow();render();$('back').hidden=true;if(scene)scene.select('');syncChart(true)};
  startPolling();
  start3D();
}).catch(()=>{$('updated').textContent='error loading data'});
})();
