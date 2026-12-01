/* MONO storm sky banner — storm / hail / supercell-ingredient screening overhead.
 * Uses the same hourly GFS screening rows as the Extreme Weather Lab. Not radar, not an official warning. */
(function(root){
'use strict';
const fin=Number.isFinite,H=3600;
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tr=(o,a,b)=>o.lang==='en'?b:a;
const fmt=(o,n,d=0)=>fin(n)?n.toLocaleString(o.lang==='en'?'en-GB':'el-GR',{maximumFractionDigits:d}):'—';
const kindOf=r=>{const k=[];if(r.thunder===true)k.push('storm');if(r.hail===true)k.push('hail');if(fin(r.cape)&&fin(r.deep)&&r.cape>=1000&&r.deep>=20)k.push('super');return k;};
/* level 3: within 2 h · 2: within 6 h · 1: later in 72 h · 0: none */
function assess(rows,now){
 const hit=rows.filter(r=>r.t>=now-H&&kindOf(r).length);
 if(!hit.length)return {level:0,kinds:[],first:null,cape:null,gust:null};
 const first=hit[0],d=first.t-now,level=d<=2*H?3:d<=6*H?2:1;
 const win=hit.filter(r=>r.t<=first.t+6*H),kinds=[...new Set(win.flatMap(kindOf))];
 const mx=k=>{const a=win.map(r=>r[k]).filter(fin);return a.length?Math.max(...a):null;};
 return {level,kinds,first,cape:mx('cape'),gust:mx('gust')};
}
const NAME={storm:['καταιγίδα','thunderstorm'],hail:['χαλαζόπτωση','hail'],super:['υπερκύτταρο (supercell)','supercell']};
function html(o,a,loc){
 const city=o.city||'',names=a.kinds.map(k=>tr(o,...NAME[k]));
 let title,sub;
 if(a.level===0){title=tr(o,'Καμία ένδειξη καταιγίδας, χαλαζιού ή supercell στις 72 ώρες','No storm, hail or supercell signal in the next 72 hours');sub=tr(o,'Ωριαία φίλτρα GFS για '+city,'Hourly GFS screens for '+city);}
 else{
  title=a.level>=2?tr(o,'Ενδείξεις: '+names.join(' · ')+' πάνω από '+city,'Signals: '+names.join(' · ')+' over '+city):tr(o,'Ήρεμα το επόμενο 6ωρο · πρώτο παράθυρο '+loc(a.first.t),'Calm for the next 6 hours · first window '+loc(a.first.t));
  sub=(a.level>=2?tr(o,'Πρώτη ώρα '+loc(a.first.t),'First hour '+loc(a.first.t))+' · ':'')+'CAPE '+fmt(o,a.cape)+' J/kg · '+tr(o,'ριπές ','gusts ')+fmt(o,a.gust)+' km/h';
 }
 const live=a.level>=2;
 return '<section class="ss-hero" data-ss-hero data-level="'+a.level+'" data-kind="'+(a.kinds.includes('hail')?'hail':'storm')+'" data-fx="on">'
  +(live?'<canvas class="ss-fx" data-ss-canvas aria-hidden="true"></canvas><button type="button" class="ss-toggle" data-ss-fx aria-pressed="true" title="'+esc(tr(o,'Εφέ','Effect'))+'"><span aria-hidden="true">⚡</span></button>':'')
  +'<div class="ss-copy"><p>'+esc(tr(o,'ΟΥΡΑΝΟΣ ΠΑΝΩ ΑΠΟ ΕΜΑΣ · ΦΙΛΤΡΑ ΜΟΝΤΕΛΟΥ','SKY OVERHEAD · MODEL SCREENING'))+'</p><h3>'+esc(title)+'</h3><span>'+esc(sub)+'</span></div>'
  +'<small class="ss-foot">'+esc(tr(o,'Δεν είναι ραντάρ ή επίσημη προειδοποίηση','Not radar or an official warning'))+'</small></section>';
}
const instances=new Set();
function mountFx(el){
 const host=el.querySelector('[data-ss-hero]'),canvas=host?.querySelector('[data-ss-canvas]'),ctx=canvas?.getContext?.('2d');
 if(!host||!ctx)return null;
 const lv=+host.dataset.level,hail=host.dataset.kind==='hail',mq=root.matchMedia?.('(prefers-reduced-motion: reduce)');
 const coarse=!!root.matchMedia?.('(pointer: coarse)').matches;
 let w=1,h=1,drops=[],raf=0,last=0,vis=true,on=true,dead=false,flash=0,nextFlash=2.5;
 const make=fresh=>({x:Math.random()*w,y:fresh?-20:Math.random()*h,v:(hail?260:520)+Math.random()*260,l:hail?0:10+Math.random()*14,r:hail?1.3+Math.random()*1.8:0,a:.25+Math.random()*.45});
 function resize(){const b=host.getBoundingClientRect();w=Math.max(1,b.width);h=Math.max(1,b.height);const dpr=Math.min(root.devicePixelRatio||1,coarse?1.5:2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);const n=Math.round((hail?70:120)*(lv===3?1:.6)*(w<680?.5:1));drops=Array.from({length:n},()=>make(false));}
 function paint(step,dt){ctx.clearRect(0,0,w,h);
  if(flash>0){ctx.fillStyle='rgba(200,220,255,'+(flash*.28).toFixed(3)+')';ctx.fillRect(0,0,w,h);if(step)flash=Math.max(0,flash-dt*1.6);}
  for(const d of drops){if(step){d.y+=d.v*dt;d.x+=d.v*dt*.12;if(d.y>h+10||d.x>w+10){Object.assign(d,make(true));d.x=Math.random()*w*.9-20;}}
   ctx.globalAlpha=d.a;if(hail){ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,6.283);ctx.fill();}else{ctx.strokeStyle='#bcd6f2';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(d.x,d.y);ctx.lineTo(d.x-d.l*.12,d.y-d.l);ctx.stroke();}}
  ctx.globalAlpha=1;}
 function frame(ts){raf=0;if(dead||!canvas.isConnected||!vis||!on||document.hidden)return;const dt=Math.min(.05,(ts-last)/1000||.016);last=ts;
  if(lv===3){nextFlash-=dt;if(nextFlash<=0){flash=1;nextFlash=4+Math.random()*5;}} /* at most one soft flash every 4 s */
  paint(true,dt);raf=root.requestAnimationFrame(frame);}
 function sync(){if(raf){root.cancelAnimationFrame(raf);raf=0;}if(dead)return;if(!on||!canvas.isConnected){ctx.clearRect(0,0,w,h);return;}if(mq?.matches){paint(false,0);return;}if(!vis||document.hidden)return;last=root.performance.now();raf=root.requestAnimationFrame(frame);}
 const ro=root.ResizeObserver?new ResizeObserver(()=>{resize();sync();}):null;ro?.observe(host);
 const io=root.IntersectionObserver?new IntersectionObserver(es=>{vis=es[es.length-1].isIntersecting;sync();}):null;io?.observe(host);
 const onVis=()=>sync();document.addEventListener('visibilitychange',onVis);mq?.addEventListener?.('change',onVis);
 const btn=host.querySelector('[data-ss-fx]');if(btn)btn.onclick=()=>{on=!on;btn.setAttribute('aria-pressed',String(on));host.dataset.fx=on?'on':'off';sync();};
 resize();sync();
 const inst={destroy(){dead=true;if(raf)root.cancelAnimationFrame(raf);ro?.disconnect();io?.disconnect();document.removeEventListener('visibilitychange',onVis);mq?.removeEventListener?.('change',onVis);instances.delete(inst);}};
 instances.add(inst);return inst;
}
const api={kindOf,assess,html,mountFx};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.MONOStormSky=api;
})(typeof globalThis==='undefined'?this:globalThis);
