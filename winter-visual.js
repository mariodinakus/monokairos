/* MONO Snow Tracker — visual layer.
 * Presentation only: every number comes from the same Open-Meteo hourly series winter.js already
 * fetches. The falling-snow effect is driven by the forecast total (no snow forecast = no snow). */
(function(root){
'use strict';
const fin=Number.isFinite,H=3600;
const val=(h,k,i)=>fin(h?.[k]?.[i])?h[k][i]:null;
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tr=(o,a,b)=>o.lang==='en'?b:a;
const fmt=(o,n,d=1)=>fin(n)?n.toLocaleString(o.lang==='en'?'en-GB':'el-GR',{maximumFractionDigits:d}):'—';

/* ---------- pure helpers (unit-tested) ---------- */
function hourly(h,now,hours=72){
 return (h?.time||[]).map((t,i)=>({t,i})).filter(x=>fin(x.t)&&x.t>=now&&x.t<now+hours*H)
  .map(({t,i})=>({t,snow:val(h,'snowfall',i),temp:val(h,'temperature_2m',i)}));
}
/* 0 none · 1 flurries · 2 light · 3 moderate · 4 heavy (72 h total, cm) */
function level(total){return !fin(total)||total<.1?0:total<1?1:total<5?2:total<15?3:4;}
/* hourly snowfall cell class */
function snowClass(v){return !fin(v)?'na':v<.05?'':v<.2?'s1':v<.5?'s2':v<1?'s3':v<2?'s4':'s5';}
function frostClass(v){return !fin(v)?'na':v<=0?'on':'';}
function peak(rows){const a=rows.map(r=>r.snow).filter(fin);return a.length?Math.max(...a):null;}
function flakeCount(lv,width){const base=[0,38,80,130,200][lv]||0;return Math.round(base*(width<680?.5:1));}

/* ---------- markup ---------- */
const strip=(rows,cls,o,loc,unit)=>'<div class="sw-strip" data-sw-strip role="img" aria-label="'+esc(unit)+'">'+rows.map(r=>{
 const c=cls(r),txt=cls===frostCls?(fin(r.temp)?fmt(o,r.temp)+'°C':'—'):(fin(r.snow)?fmt(o,r.snow,2)+' cm':'—');
 return '<i class="'+c+'" data-r="'+esc(loc(r.t)+' · '+txt)+'"></i>';}).join('')+'</div>';
const snowCls=r=>snowClass(r.snow),frostCls=r=>frostClass(r.temp);
function axis(rows,loc){
 const idx=[0,12,24,36,48,60].filter(i=>rows[i]);
 return '<div class="sw-axis" aria-hidden="true">'+idx.map(i=>'<span style="left:'+(i/Math.max(1,rows.length)*100).toFixed(2)+'%">'+esc(loc(rows[i].t))+'</span>').join('')+'</div>';
}
function hero(o,d){
 const lv=level(d.snow),city=o.city||'';
 let kicker=tr(o,'SNOW TRACKER · ΕΠΟΜΕΝΕΣ 72 ΩΡΕΣ','SNOW TRACKER · NEXT 72 HOURS'),title,sub;
 if(!fin(d.snow)){
  title=tr(o,'Μη διαθέσιμα στοιχεία χιονόπτωσης','Snowfall data unavailable');
  sub=tr(o,'Το μοντέλο δεν επέστρεψε πλήρη ωριαία χιονόπτωση για '+city+'.','The model did not return a complete hourly snowfall series for '+city+'.');
 }else if(lv>0){
  title=tr(o,'Χιονόπτωση περίπου '+fmt(o,d.snow)+' cm','About '+fmt(o,d.snow)+' cm of snowfall');
  sub=(d.snowAt?tr(o,'Πρώτη ώρα χιονιού '+d.loc(d.snowAt.t),'First snow hour '+d.loc(d.snowAt.t))+' · ':'')
   +(fin(d.peak)?tr(o,'μέγιστη ένταση '+fmt(o,d.peak,2)+' cm/ώρα','peak '+fmt(o,d.peak,2)+' cm/h'):'')
   +(fin(d.temp)?' · '+tr(o,'ελάχιστη ','min ')+fmt(o,d.temp)+'°C':'');
 }else if(fin(d.temp)&&d.temp<=0){
  title=tr(o,'Χωρίς χιονόπτωση · παγετός στην πρόγνωση','No snowfall · frost in the forecast');
  sub=tr(o,'Ελάχιστη θερμοκρασία '+fmt(o,d.temp)+'°C'+(d.cold?' · πρώτη ώρα ≤0°C '+d.loc(d.cold.t):''),'Minimum '+fmt(o,d.temp)+'°C'+(d.cold?' · first hour ≤0°C '+d.loc(d.cold.t):''));
 }else{
  title=tr(o,'Δεν προβλέπεται χιονόπτωση','No snowfall forecast');
  sub=tr(o,city+' · ελάχιστη '+fmt(o,d.temp)+'°C · υψόμετρο 0°C από '+fmt(o,d.freeze,0)+' m','City '+city+' · minimum '+fmt(o,d.temp)+'°C · freezing level from '+fmt(o,d.freeze,0)+' m');
 }
 return '<section class="sw-hero" data-sw-hero data-level="'+lv+'" data-fx="on">'
  +'<canvas class="sw-fx" data-sw-canvas aria-hidden="true"></canvas>'
  +(lv>0?'<button type="button" class="sw-fx-toggle" data-sw-fx aria-pressed="true" title="'+esc(tr(o,'Εφέ χιονιού','Snow effect'))+'"><span aria-hidden="true">❄</span><b>'+esc(tr(o,'Εφέ','Effect'))+'</b></button>':'')
  +'<div class="sw-hero-copy"><p>'+esc(kicker)+'</p><h3>'+esc(title)+'</h3><span>'+esc(sub)+'</span></div>'
  +'<div class="sw-total"><strong>'+esc(fin(d.snow)?fmt(o,d.snow):'—')+'</strong><small>cm · 72h</small></div>'
  +'</section>';
}
function strips(o,rows,loc){
 if(!rows.length)return '';
 return '<section class="sw-strips mo-panel"><div class="sw-strip-row"><span>'+esc(tr(o,'Χιονόπτωση ανά ώρα','Hourly snowfall'))+'</span>'+strip(rows,snowCls,o,loc,tr(o,'Ωριαία χιονόπτωση 72 ωρών','72-hour hourly snowfall'))+'</div>'
  +'<div class="sw-strip-row"><span>'+esc(tr(o,'Παγετός (≤ 0°C)','Frost (≤ 0°C)'))+'</span>'+strip(rows,frostCls,o,loc,tr(o,'Ώρες θερμοκρασίας ≤0°C','Hours at or below 0°C'))+'</div>'
  +'<div class="sw-strip-row axis"><span></span>'+axis(rows,loc)+'</div>'
  +'<output class="sw-read" data-sw-read aria-live="polite">'+esc(tr(o,'Άγγιξε ή πέρασε το δείκτη πάνω από τις ώρες','Touch or hover the hours for values'))+'</output>'
  +'<div class="sw-key"><span><i class="s1"></i>&lt;0,2</span><span><i class="s2"></i>0,2–0,5</span><span><i class="s3"></i>0,5–1</span><span><i class="s4"></i>1–2</span><span><i class="s5"></i>≥2 cm/h</span><span><i class="on"></i>≤0°C</span></div></section>';
}
function top(o,d,metricsHtml){
 const rows=d.rows;
 return '<div class="sw-top">'+hero(o,d)+metricsHtml+strips(o,rows,d.loc)+'</div>';
}
function days(o,list){
 if(!list?.length)return '';list=list.slice(0,7);
 const scale=Math.max(5,...list.map(r=>fin(r.snow)?r.snow:0));
 const lang=o.lang==='en'?'en-GB':'el-GR',zone=o.zone||'UTC';
 const wd=new Intl.DateTimeFormat(lang,{timeZone:zone,weekday:'short'}),dm=new Intl.DateTimeFormat(lang,{timeZone:zone,day:'numeric',month:'numeric'});
 const cards=list.map(r=>{
  const d=new Date(r.t*1000),has=fin(r.snow)&&r.snow>=.1,frost=r.frostHours>0,partial=r.hours<24;
  const pct=fin(r.snow)?Math.max(has?4:0,Math.min(100,r.snow/scale*100)):0;
  return '<article class="sw-day'+(has?' has':frost?' frost':'')+(partial?' partial':'')+'" style="--p:'+pct.toFixed(1)+'%">'
   +'<header><b>'+esc(wd.format(d))+'</b><small>'+esc(dm.format(d))+(partial?' · '+esc(tr(o,'μερική','partial')):'')+'</small></header>'
   +'<span class="sw-day-ico" aria-hidden="true">'+(has?'❄':frost?'◇':'·')+'</span>'
   +'<div class="sw-day-bar" aria-hidden="true"><i></i></div>'
   +'<strong>'+esc(fmt(o,r.snow))+'<small> cm</small></strong>'
   +'<dl><div><dt>'+esc(tr(o,'Ελάχ.','Min'))+'</dt><dd>'+esc(fmt(o,r.min))+'°</dd></div>'
   +'<div><dt>0°C</dt><dd>'+esc(fmt(o,r.freeze,0))+' m</dd></div>'
   +'<div><dt>'+esc(tr(o,'Παγετός','Frost'))+'</dt><dd>'+esc(r.frostHours+'/'+r.tempHours)+'h</dd></div></dl></article>';
 }).join('');
 return '<section class="mo-panel sw-panel sw-days-panel"><header class="mo-panel-head"><div><h2>'+esc(tr(o,'Επταήμερη χειμερινή εικόνα','7-day winter outlook'))+'</h2><p>'+esc(tr(o,'Χιόνι σε cm ανά τοπική ημέρα · η μπάρα κλιμακώνεται στο 5 cm ή στο μέγιστο της εβδομάδας','Snowfall in cm per local day · bars scale to 5 cm or the week maximum'))+'</p></div></header><div class="sw-days">'+cards+'</div></section>';
}
function dayChips(o,now,n=5){
 const f=new Intl.DateTimeFormat(o.lang==='en'?'en-GB':'el-GR',{timeZone:o.zone||'UTC',weekday:'short'});
 return '<div class="sw-chips" role="group" aria-label="'+esc(tr(o,'Ημέρα πρόγνωσης','Forecast day'))+'">'+Array.from({length:n},(_,i)=>'<button type="button" data-sw-chip="'+i+'" aria-pressed="'+(i===0)+'">'+esc(i===0?tr(o,'Σήμερα','Today'):f.format(new Date((now+i*86400)*1000)))+'</button>').join('')+'</div>';
}
function legend(o){
 const L=[['#ffffff','< 1'],['#cfe6fa','1–5'],['#8cc4f0','5–10'],['#4a90d9','10–20'],['#2b4fb5','≥ 20']];
 return '<div class="mo-map-legend sw-legend">'+L.map(([c,t])=>'<span><i style="background:'+c+'"></i>'+esc(t+' cm')+'</span>').join('')+'<span>— N/A</span></div>';
}
const SNOW_FILL=['#ffffff','#cfe6fa','#8cc4f0','#4a90d9','#2b4fb5'];
function markerStyle(v,center){
 const limits=[1,5,10,20],n=fin(v)?limits.filter(t=>v>=t).length:-1;
 return {radius:n<0?4:6+n*3,color:center?'#1d4ed8':'#3b5b82',weight:center?3:1.2,fillColor:n<0?'#fff':SNOW_FILL[n],fillOpacity:n<0?.15:.9,dashArray:n<0?'3 3':null};
}

/* ---------- interaction ---------- */
function wire(el){
 for(const s of el.querySelectorAll('[data-sw-strip]')){
  const out=el.querySelector('[data-sw-read]');if(!out||s.dataset.swReady)continue;s.dataset.swReady='1';
  const pick=e=>{const cells=s.children,b=s.getBoundingClientRect();if(!cells.length||!b.width)return;const i=Math.max(0,Math.min(cells.length-1,Math.floor((e.clientX-b.left)/b.width*cells.length)));
   for(const x of el.querySelectorAll('.sw-strip i.pick'))x.classList.remove('pick');cells[i].classList.add('pick');
   const sib=[...el.querySelectorAll('[data-sw-strip]')].map(st=>st.children[i]?.dataset.r).filter(Boolean);out.textContent=sib.join('  |  ');};
  s.addEventListener('pointermove',pick);s.addEventListener('pointerdown',pick);
 }
}
const instances=new Set();
function mountFx(el){
 const host=el.querySelector('[data-sw-hero]'),canvas=host?.querySelector('[data-sw-canvas]');
 if(!host||!canvas)return null;
 const lv=+host.dataset.level||0,ctx=canvas.getContext?.('2d');
 if(!lv||!ctx)return null;
 const mq=root.matchMedia?.('(prefers-reduced-motion: reduce)'),coarse=!!root.matchMedia?.('(pointer: coarse)').matches;
 let w=1,h=1,flakes=[],raf=0,last=0,vis=true,on=true,dead=false;
 const wind=6+lv*4;
 const make=(fresh)=>{const z=Math.random();return {x:Math.random()*w,y:fresh?-8:Math.random()*h,z,r:.7+z*2.1,v:(16+z*48)*(.75+lv*.14),ph:Math.random()*6.283,sw:5+Math.random()*14,a:.3+z*.6};};
 function resize(){const b=host.getBoundingClientRect();w=Math.max(1,b.width);h=Math.max(1,b.height);const dpr=Math.min(root.devicePixelRatio||1,coarse?1.5:2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);flakes=Array.from({length:flakeCount(lv,w)},()=>make(false));}
 function paint(step,dt){ctx.clearRect(0,0,w,h);ctx.fillStyle='#fff';for(const f of flakes){if(step){f.y+=f.v*dt;f.ph+=dt*(.6+f.z);f.x+=wind*dt*(.4+f.z);if(f.x>w+10)f.x=-10;if(f.y>h+8)Object.assign(f,make(true));}
  ctx.globalAlpha=f.a;ctx.beginPath();ctx.arc(f.x+(step?Math.sin(f.ph)*f.sw*.05:0),f.y,f.r,0,6.283);ctx.fill();}ctx.globalAlpha=1;}
 function frame(ts){raf=0;if(dead||!canvas.isConnected||!vis||!on||document.hidden)return;const dt=Math.min(.05,(ts-last)/1000||.016);last=ts;paint(true,dt);raf=root.requestAnimationFrame(frame);}
 function sync(){if(raf){root.cancelAnimationFrame(raf);raf=0;}if(dead)return;if(!on||!canvas.isConnected){ctx.clearRect(0,0,w,h);return;}if(mq?.matches){paint(false,0);return;}if(!vis||document.hidden)return;last=root.performance.now();raf=root.requestAnimationFrame(frame);}
 const ro=root.ResizeObserver?new ResizeObserver(()=>{resize();sync();}):null;ro?.observe(host);
 const io=root.IntersectionObserver?new IntersectionObserver(es=>{vis=es[es.length-1].isIntersecting;sync();},{threshold:0}):null;io?.observe(host);
 const onVis=()=>sync(),onMq=()=>sync();
 document.addEventListener('visibilitychange',onVis);mq?.addEventListener?.('change',onMq);
 const btn=host.querySelector('[data-sw-fx]');
 if(btn)btn.onclick=()=>{on=!on;btn.setAttribute('aria-pressed',String(on));host.dataset.fx=on?'on':'off';sync();};
 resize();sync();
 const inst={sync,destroy(){dead=true;if(raf)root.cancelAnimationFrame(raf);ro?.disconnect();io?.disconnect();document.removeEventListener('visibilitychange',onVis);mq?.removeEventListener?.('change',onMq);instances.delete(inst);}};
 instances.add(inst);return inst;
}

const api={hourly,level,snowClass,frostClass,peak,flakeCount,hero,strips,top,days,dayChips,legend,markerStyle,wire,mountFx};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.MONOWinterVisual=api;
})(typeof globalThis==='undefined'?this:globalThis);
