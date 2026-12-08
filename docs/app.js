(function(){
const PAGE=40;
const $=id=>document.getElementById(id);
let data=null, coin='', shown=PAGE;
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
function chips(){
  const box=$('chips'); box.innerHTML='';
  const mk=(code,label,n)=>{
    const b=document.createElement('button'); b.className='chip'; b.type='button';
    b.setAttribute('aria-pressed',String(coin===code));
    b.innerHTML=label+'<small>'+n+'</small>';
    b.onclick=()=>{coin=code;shown=PAGE;chips();render()};
    box.appendChild(b);
  };
  mk('','Todas',data.items.length);
  for(const [c,name] of Object.entries(data.coins)) mk(c,name+' ('+c+')',data.counts[c]||0);
}
function filtered(){
  const q=norm($('q').value.trim()), lang=$('lang').value;
  return data.items.filter(i=>(!coin||i.coins.includes(coin))&&(!lang||i.lang===lang)&&(!q||norm(i.title+' '+i.source).includes(q)));
}
function render(){
  const list=filtered(), ul=$('list'); ul.innerHTML='';
  $('count').textContent=list.length+' noticias';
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
fetch('data/news.json',{cache:'no-cache'}).then(r=>r.json()).then(d=>{
  data=d; $('updated').textContent=fmtFull.format(new Date(d.updated));
  chips(); render();
  $('q').addEventListener('input',()=>{shown=PAGE;render()});
  $('lang').addEventListener('change',()=>{shown=PAGE;render()});
  $('more').onclick=()=>{shown+=PAGE;render()};
}).catch(()=>{$('updated').textContent='error al cargar los datos'});
})();
