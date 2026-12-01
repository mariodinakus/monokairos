/* MONO climate stage — local warming vs 1961–1990 from ERA5 daily data. Descriptive, not event attribution. */
(function(root){
'use strict';
const fin=Number.isFinite;
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tr=(o,a,b)=>o.lang==='en'?b:a;
const fmt=(o,n,d=1)=>fin(n)?n.toLocaleString(o.lang==='en'?'en-GB':'el-GR',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
const sgn=(o,n,d=1)=>fin(n)?(n>0?'+':n<0?'−':'')+fmt(o,Math.abs(n),d):'—';
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const q=(a,p)=>{const b=[...a].sort((x,y)=>x-y),i=(b.length-1)*p;return b[Math.floor(i)]+(b[Math.ceil(i)]-b[Math.floor(i)])*(i%1);};
/* annual means from daily series; years with <330 valid days are dropped */
function annual(d){
 const by=new Map();
 (d?.time||[]).forEach((t,i)=>{const y=+t.slice(0,4),m=d.temperature_2m_mean?.[i],x=d.temperature_2m_max?.[i];if(!by.has(y))by.set(y,{m:[],x:[]});if(fin(m))by.get(y).m.push(m);if(fin(x))by.get(y).x.push(x);});
 return [...by].map(([y,v])=>({y,n:v.m.length,mean:v.m.length>=330?mean(v.m):null,max:v.x}));
}
function slope(pts){const n=pts.length,mx=mean(pts.map(p=>p[0])),my=mean(pts.map(p=>p[1]));let a=0,b=0;for(const [x,y] of pts){a+=(x-mx)*(y-my);b+=(x-mx)**2;}return b?a/b:null;}
function stats(d){
 const yrs=annual(d).filter(r=>r.mean!==null).sort((a,b)=>a.y-b.y);
 const base=yrs.filter(r=>r.y>=1961&&r.y<=1990);
 if(base.length<25||yrs.length<40)return null;
 const bm=mean(base.map(r=>r.mean)),recent=yrs.slice(-10),delta=mean(recent.map(r=>r.mean))-bm;
 const tr30=yrs.filter(r=>r.y>=1981),s=tr30.length>=30?slope(tr30.map(r=>[r.y,r.mean])):null;
 const bx=base.flatMap(r=>r.max).filter(fin),p95=bx.length>3000?q(bx,.95):null;
 const rec=recent.flatMap(r=>r.max).filter(fin),hot=p95!==null&&rec.length?rec.filter(v=>v>p95).length/rec.length*100:null;
 const warm=yrs.reduce((a,r)=>r.mean>a.mean?r:a);
 return {base:bm,delta,trend:s===null?null:s*10,hot,hotX:hot===null?null:hot/5,warm,bars:yrs.map(r=>({y:r.y,a:r.mean-bm})),from:yrs[0].y,to:yrs.at(-1).y};
}
function stage(delta){return !fin(delta)?-1:delta<.3?0:delta<.8?1:delta<1.3?2:3;}
const LABELS=[['Ήπια απόκλιση','Mild departure'],['Εμφανής θέρμανση','Clear warming'],['Έντονη θέρμανση','Strong warming'],['Πολύ έντονη θέρμανση','Very strong warming']];
function bars(o,s){
 const W=720,Hh=120,m=Math.max(1,...s.bars.map(b=>Math.abs(b.a))),mid=Hh/2,bw=W/s.bars.length;
 return '<svg class="cs-bars" viewBox="0 0 '+W+' '+Hh+'" role="img" aria-label="'+esc(tr(o,'Ετήσιες αποκλίσεις θερμοκρασίας '+s.from+'–'+s.to,'Annual temperature departures '+s.from+'–'+s.to))+'" preserveAspectRatio="none"><line x1="0" x2="'+W+'" y1="'+mid+'" y2="'+mid+'" stroke="currentColor" opacity=".25"/>'
  +s.bars.map((b,i)=>{const h=Math.abs(b.a)/m*(mid-4);return '<rect x="'+(i*bw+.6).toFixed(1)+'" width="'+Math.max(1,bw-1.2).toFixed(1)+'" y="'+(b.a>=0?mid-h:mid).toFixed(1)+'" height="'+h.toFixed(1)+'" rx="1" fill="'+(b.a>=0?'#e5603d':'#4aa3df')+'"><title>'+b.y+' · '+sgn(o,b.a)+'°C</title></rect>';}).join('')+'</svg>';
}
function html(o,s){
 const st=stage(s.delta),pos=Math.max(0,Math.min(100,s.delta/2*100));
 return '<section class="cs-card" data-stage="'+st+'"><div class="cs-head"><div><p>'+esc(tr(o,'ΣΕ ΤΙ ΣΤΑΔΙΟ ΕΙΜΑΣΤΕ · ΤΟΠΙΚΟ ΚΛΙΜΑ','WHERE WE STAND · LOCAL CLIMATE'))+'</p><h3>'+esc(tr(o,...LABELS[st]))+'</h3><span>'+esc(tr(o,'Τελευταία 10 έτη έναντι 1961–1990 · '+(o.city||''),'Last 10 years vs 1961–1990 · '+(o.city||'')))+'</span></div><strong class="cs-delta">'+esc(sgn(o,s.delta))+'<small>°C</small></strong></div>'
  +'<div class="cs-gauge" role="img" aria-label="'+esc(sgn(o,s.delta)+'°C')+'"><i style="left:'+pos.toFixed(1)+'%"></i><span style="left:25%">+0,5</span><span style="left:50%">+1,0</span><span style="left:75%">+1,5</span></div>'
  +'<div class="cs-stats"><div><small>'+esc(tr(o,'Τάση από το 1981','Trend since 1981'))+'</small><b>'+esc(sgn(o,s.trend))+' °C</b><em>'+esc(tr(o,'ανά δεκαετία','per decade'))+'</em></div>'
  +'<div><small>'+esc(tr(o,'Πολύ θερμές ημέρες','Very hot days'))+'</small><b>'+esc(s.hotX===null?'—':'×'+fmt(o,s.hotX,1))+'</b><em>'+esc(tr(o,'έναντι 1961–1990 (πάνω από το 95ο εκατοστημόριο)','vs 1961–1990 (above 95th percentile)'))+'</em></div>'
  +'<div><small>'+esc(tr(o,'Θερμότερο έτος','Warmest year'))+'</small><b>'+s.warm.y+'</b><em>'+esc(sgn(o,s.warm.mean-s.base))+' °C</em></div></div>'
  +bars(o,s)+'<p class="cs-note">'+esc(tr(o,'Τοπικά δεδομένα ERA5 ('+s.from+'–'+s.to+'). Η κλίμακα είναι τοπική και δεν ταυτίζεται με τον παγκόσμιο στόχο του 1,5°C. Περιγράφει τάση, δεν αποδίδει ένα μεμονωμένο ακραίο φαινόμενο στην κλιματική αλλαγή.','Local ERA5 data ('+s.from+'–'+s.to+'). The scale is local and not the global 1.5°C target. It describes a trend and does not attribute any single extreme event to climate change.'))+'</p></section>';
}
const cache=new Map();
async function load(o){
 const key=[o.lat,o.lon].join(':'),old=cache.get(key);if(old&&Date.now()-old.at<12*3600e3)return old.p;
 const end=(new Date().getUTCFullYear()-1)+'-12-31';
 const p=fetch('/proxy/mono-archive?'+new URLSearchParams({latitude:o.lat.toFixed(2),longitude:o.lon.toFixed(2),daily:'temperature_2m_mean,temperature_2m_max',timezone:'UTC',models:'era5',start_date:'1961-01-01',end_date:end}),{signal:AbortSignal.timeout(60000)}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(!d.daily?.time?.length)throw Error(d.reason||'No daily data');return stats(d.daily);});
 cache.set(key,{at:Date.now(),p});p.catch(()=>cache.delete(key));return p;
}
async function mount(host,o){
 if(!host)return;host.innerHTML='<section class="cs-card cs-loading"><p>'+esc(tr(o,'Ανάλυση 60 ετών κλιματικών δεδομένων…','Analysing 60 years of climate data…'))+'</p></section>';
 try{const s=await load(o);if(!host.isConnected)return;host.innerHTML=s?html(o,s):'<section class="cs-card"><p class="cs-note">'+esc(tr(o,'Ανεπαρκή ιστορικά στοιχεία για αυτό το σημείο.','Not enough historical data for this location.'))+'</p></section>';}
 catch(e){if(host.isConnected)host.innerHTML='<section class="cs-card"><p class="cs-note">'+esc(tr(o,'Μη διαθέσιμα κλιματικά δεδομένα: ','Climate data unavailable: ')+e.message)+'</p></section>';}
}
const api={annual,stats,stage,mount};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.MONOClimateStage=api;
})(typeof globalThis==='undefined'?this:globalThis);
