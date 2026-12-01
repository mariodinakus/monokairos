/* MONO — "Φαινόμενα στο χρόνο": hourly forecast timeline for the selected city plus indicative movement of
 * nearby forecast precipitation areas. Model forecast only; never radar and never an individual storm track. */
(function(root){
'use strict';
const fin=Number.isFinite,H=3600e3;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KIND={storm:['Καταιγίδα','Thunderstorm'],snow:['Χιόνι','Snow'],heavy:['Ισχυρή βροχή','Heavy rain'],rain:['Βροχή','Rain'],light:['Ασθενής βροχή','Light rain']};
const cls=t=>KIND[t]?t:'';
function hourly(sampleAt,typeAt,times,start,hours=24){
 const out=[];
 for(let i=start;i<=Math.min(times.length-1,start+hours);i++){
  const s=sampleAt(i),ok=!!s&&fin(s.precip)&&fin(s.snow),type=ok?typeAt(s):'unknown';
  out.push({i,t:times[i],ok,type:type==='dry'?'':type,mm:ok?(s.snow>=.3&&s.snow*2>=s.precip?s.snow:s.precip):null});
 }
 return out;
}
function episodes(rows){
 const eps=[];let cur=null;
 for(const r of rows){
  if(r.ok&&KIND[r.type]){if(!cur)cur={from:r.t,to:r.t,peak:r.mm,kinds:new Set([r.type])};else{cur.to=r.t;cur.peak=Math.max(cur.peak,r.mm);cur.kinds.add(r.type);}}
  else if(cur){eps.push(cur);cur=null;}
 }
 if(cur)eps.push(cur);
 return eps;
}
const rank=['light','rain','heavy','snow','storm'];
const top=k=>[...k].sort((a,b)=>rank.indexOf(b)-rank.indexOf(a))[0];
function approach(track,city,dist){
 const a=dist(track.points[0],city),b=dist(track.points[track.points.length-1],city);
 return {from:a,to:b,closing:b<a-5};
}
function html(o){
 const {rows,eps,tracks,city,lang,zone,dir,dist}=o,el=lang!=='en',X=(a,b)=>el?a:b;
 const f=(t,w)=>{try{return new Intl.DateTimeFormat(el?'el-GR':'en-GB',{timeZone:zone||undefined,...(w?{weekday:'short'}:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t));}catch{return '';}};
 const known=rows.filter(r=>r.ok);
 if(!known.length)return '<p class="po-empty">'+esc(X('Δεν υπάρχουν επαρκή τοπικά δεδομένα.','Not enough local data.'))+'</p>';
 const strip='<div class="po-strip" data-po-strip role="img" aria-label="'+esc(X('Ωριαία κατάσταση 24 ωρών','24-hour hourly status'))+'">'+rows.map(r=>'<i class="'+(r.ok?cls(r.type):'na')+'" data-r="'+esc(f(r.t,true)+' · '+(r.ok?(KIND[r.type]?X(...KIND[r.type])+' '+r.mm.toLocaleString('el-GR',{maximumFractionDigits:1})+' mm/h':X('Χωρίς υετό','Dry')):'—'))+'"></i>').join('')+'</div>';
 const axis='<div class="po-axis" aria-hidden="true">'+rows.filter((r,k)=>k%6===0).map(r=>'<span style="left:'+(rows.indexOf(r)/rows.length*100).toFixed(2)+'%">'+esc(f(r.t))+'</span>').join('')+'</div>';
 const epHtml=eps.length?eps.map(e=>{const k=top(e.kinds);return '<li class="po-ep '+k+'"><b>'+esc(X(...KIND[k]))+'</b><span>'+esc(f(e.from,true)+' → '+f(e.to+H))+'</span><em>'+esc(X('έως ','up to ')+e.peak.toLocaleString('el-GR',{maximumFractionDigits:1})+' mm/h')+'</em></li>';}).join(''):'<li class="po-ep calm"><b>'+esc(X('Χωρίς αξιόλογο υετό','No notable precipitation'))+'</b><span>'+esc(X('στις επόμενες 24 ώρες','in the next 24 hours'))+'</span></li>';
 const trHtml=tracks.length?tracks.map(t=>{const a=approach(t,city,dist),name=X(...(t.type==='snow'?['Ζώνη χιονιού','Snow area']:t.type==='storm'?['Ζώνη καταιγίδας','Storm area']:['Ζώνη βροχής','Rain area']));
  return '<li class="po-track '+t.type+'"><span class="po-arrow" style="--b:'+Math.round(t.bearing)+'deg" aria-hidden="true">↑</span><div><b>'+esc(name)+' → '+esc(dir(t.bearing,el))+'</b><span>'+esc((t.speedKmh?'~'+t.speedKmh+' km/h · ':'')+t.distanceKm+' km / '+Number(t.hours.toFixed(1))+X('ω',' h'))+'</span><em>'+esc(a.closing?X('Πλησιάζει τη '+(city.name||'πόλη')+' · ~'+Math.round(a.to)+' km μακριά','Approaching '+(city.name||'the city')+' · ~'+Math.round(a.to)+' km away'):X('Απομακρύνεται από τη '+(city.name||'πόλη')+' · ~'+Math.round(a.to)+' km','Moving away from '+(city.name||'the city')+' · ~'+Math.round(a.to)+' km'))+'</em></div></li>';}).join('')
  :'<li class="po-track none"><div><b>'+esc(X('Καμία τεκμηριωμένη πορεία','No reliable track'))+'</b><span>'+esc(X('Οι ζώνες δεν παραμένουν ίδιες για 3 διαδοχικές ώρες.','Areas do not persist for 3 consecutive hours.'))+'</span></div></li>';
 return '<div class="po-head"><h3>'+esc(X('Φαινόμενα στο χρόνο','Weather over time'))+' · '+esc(city.name||'')+'</h3><span>'+esc(X('Από την επιλεγμένη ώρα · +24ω','From selected hour · +24h'))+'</span></div>'
  +strip+axis+'<output class="po-read" data-po-read aria-live="polite">'+esc(X('Άγγιξε ή πέρασε το δείκτη πάνω από τις ώρες','Touch or hover the hours'))+'</output>'
  +'<div class="po-cols"><section><h4>'+esc(X('Επεισόδια','Episodes'))+'</h4><ul>'+epHtml+'</ul></section><section><h4>'+esc(X('Πορεία ζωνών','Area movement'))+'</h4><ul>'+trHtml+'</ul></section></div>'
  +'<small class="po-note">'+esc(X('Ενδεικτικά από προγνωστικό πλέγμα Open-Meteo · όχι ραντάρ ή πορεία συγκεκριμένης καταιγίδας.','Indicative, from the Open-Meteo forecast grid · not radar or an individual storm track.'))+'</small>';
}
function wire(host){
 const s=host.querySelector('[data-po-strip]'),out=host.querySelector('[data-po-read]');if(!s||!out)return;
 const pick=e=>{const c=s.children,b=s.getBoundingClientRect();if(!c.length||!b.width)return;const i=Math.max(0,Math.min(c.length-1,Math.floor((e.clientX-b.left)/b.width*c.length)));for(const x of s.querySelectorAll('.pick'))x.classList.remove('pick');c[i].classList.add('pick');out.textContent=c[i].dataset.r||'';};
 s.onpointermove=pick;s.onpointerdown=pick;
}
function render(host,o){
 if(!host)return;
 const F=root.MONOWeatherField,T=root.MONOPhenomenaTracks;
 if(!o?.field||!F||!T||!o.times?.length){host.innerHTML='';return;}
 const rows=hourly(i=>o.field.getSample(o.city.lat,o.city.lon,i),F.typeAt,o.times,o.idx,24);
 host.innerHTML=html({rows,eps:episodes(rows),tracks:o.tracks||[],city:o.city,lang:o.lang,zone:o.zone,dir:T.direction,dist:T.distance});
 wire(host);
}
const api={hourly,episodes,approach,html,render};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.MONOPhenomenaOutlook=api;
})(typeof globalThis==='undefined'?this:globalThis);
