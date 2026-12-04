/* Daily member fractions: no calibrated event probabilities or fake zeroes. */
(function(root){
'use strict';
const H=3600,fin=Number.isFinite,rad=Math.PI/180;
const F=['temperature_2m','snowfall','precipitation','wind_gusts_10m','weather_code','cape','relative_humidity_2m','wind_speed_10m','wind_direction_10m','wind_speed_925hPa','wind_direction_925hPa','wind_speed_500hPa','wind_direction_500hPa','freezing_level_height','pressure_msl'];
const definitions=[
 ['snow',['Χιονόπτωση ≥1 cm','Snowfall ≥1 cm'],'event'],['snow5',['Χιονόπτωση ≥5 cm','Snowfall ≥5 cm'],'event'],
 ['heat35',['Θερμοκρασία ≥35°C','Temperature ≥35°C'],'event'],['heat40',['Θερμοκρασία ≥40°C','Temperature ≥40°C'],'event'],
 ['thunder',['Κωδικός καταιγίδας 95–99','Thunderstorm code 95–99'],'model'],['gust',['Ριπές ≥90 km/h','Gusts ≥90 km/h'],'event'],
 ['supercell',['Συνθήκες supercell','Supercell ingredients'],'proxy'],['tornado',['Συνθήκες διάτμησης / αστάθειας','Shear / instability ingredients'],'proxy'],
 ['hail',['Συνθήκες χαλαζόπτωσης','Hail ingredients'],'proxy'],['rain',['Έντονος υετός','Heavy rain thresholds'],'proxy'],
 ['fire',['Θερμός / ξηρός / ανεμώδης καιρός','Hot / dry / windy weather'],'proxy'],['pressure',['Τοπική πίεση ≤1000 hPa','Local pressure ≤1000 hPa'],'proxy'],
 ['dust',['Σκόνη · μέγιστη συγκέντρωση','Dust · peak concentration'],'deterministic']
];
const byTab={winter:['snow','snow5'],heat:['heat35','heat40'],severe:['thunder','gust','supercell'],tornado:['tornado'],hail:['hail'],flood:['rain'],fire:['fire'],lightning:['thunder'],cyclone:['pressure'],dust:['dust'],storm:['thunder','gust','rain'],overview:definitions.map(x=>x[0]),radar:definitions.map(x=>x[0])};
function dayKey(t,zone){return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t*1000));}
function days(now,zone){const start=Math.ceil(now/H)*H,first=dayKey(now,zone),map=new Map([[first,[]]]);for(let t=start;t<start+8*24*H;t+=H){const k=dayKey(t,zone);if(!map.has(k)){if(map.size>=7)break;map.set(k,[]);}map.get(k).push(t);}return [...map].map(([key,times])=>({key,times}));}
function members(h){return [...new Set(Object.keys(h||{}).map(k=>k.match(/_member\d+$/)?.[0]).filter(Boolean))].sort();}
function shear(a,b,c,d){return [a,b,c,d].every(fin)?Math.hypot(a*Math.sin(b*rad)-c*Math.sin(d*rad),a*Math.cos(b*rad)-c*Math.cos(d*rad))/3.6:null;}
function testSeries(h,suffix,ts,index,key){const v=(f,t)=>{const i=index.get(t);const n=i===undefined?null:h[f+suffix]?.[i];return fin(n)?n:null;};
 if(!ts.length)return null;
 if(key==='snow'||key==='snow5'){const a=ts.map(t=>v('snowfall',t));return a.every(fin)?a.reduce((s,n)=>s+n,0)>=(key==='snow'?1:5):null;}
 const tests=ts.map(t=>{
  const c=v('cape',t),g=v('wind_gusts_10m',t),w=v('wind_speed_10m',t),dir=v('wind_direction_10m',t),temp=v('temperature_2m',t),rh=v('relative_humidity_2m',t),code=v('weather_code',t),p=v('pressure_msl',t),fr=v('freezing_level_height',t);
  const deep=shear(w,dir,v('wind_speed_500hPa',t),v('wind_direction_500hPa',t)),low=shear(w,dir,v('wind_speed_925hPa',t),v('wind_direction_925hPa',t));
  switch(key){case 'heat35':case 'heat40':return fin(temp)?temp>=(key==='heat35'?35:40):null;
   case 'gust':return fin(g)?g>=90:null;case 'thunder':return fin(code)?code>=95&&code<=99:null;
   case 'supercell':return [c,deep].every(fin)?c>=1000&&deep>=20:null;
   case 'tornado':return [c,low,deep].every(fin)?c>=500&&low>=10&&deep>=20:null;
   case 'hail':return [c,deep,fr].every(fin)?c>=1000&&deep>=15&&fr>=1000&&fr<=4000:null;
   case 'fire':return [temp,rh,w].every(fin)?temp>=30&&rh<=30&&w>=25:null;
   case 'pressure':return fin(p)?p<=1000:null;
   case 'rain':{const a=Array.from({length:6},(_,i)=>v('precipitation',t-i*H));return a.every(fin)?a[0]>=20||a.slice(0,3).reduce((s,n)=>s+n,0)>=40||a.reduce((s,n)=>s+n,0)>=60:null;}
   default:return null;
  }});
 return tests.every(x=>x!==null)?tests.some(Boolean):null;
}
function calculate(h,dayList){const mem=members(h),idx=new Map((h?.time||[]).map((t,i)=>[t,i])),out={};for(const [key,,type] of definitions){if(type==='deterministic')continue;out[key]=dayList.map(d=>{const values=mem.map(m=>testSeries(h,m,d.times,idx,key)).filter(x=>x!==null),n=values.length,k=values.filter(Boolean).length;return {n,total:mem.length,k,p:n>=10&&n>=Math.ceil(mem.length*.8)?k/n:null};});}return out;}
function dustDaily(h,ds){const idx=new Map((h?.time||[]).map((t,i)=>[t,i]));return ds.map(d=>{const a=d.times.map(t=>h?.dust?.[idx.get(t)]);return {value:a.length&&a.every(fin)?Math.max(...a):null,n:a.filter(fin).length,total:a.length};});}
function ensembleQuery(lat,lon){
 return {latitude:lat.toFixed(2),longitude:lon.toFixed(2),models:'gfs_seamless',forecast_days:8,past_days:1,timeformat:'unixtime',timezone:'UTC',hourly:F.join(',')};
}
const core={days,members,calculate,dustDaily,byTab,definitions,testSeries,ensembleQuery};if(typeof module!=='undefined'&&module.exports){module.exports=core;return;}
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),tr=(o,a,b)=>o.lang==='en'?b:a;
const cache=new Map();
async function get(path,p,timeout=45000){
 const r=await fetch(path+'?'+new URLSearchParams(p),{signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const d=await r.json();
 if(d?.error||!d.hourly?.time?.length)throw Error(d.reason||'No hourly data');
 return d.hourly;
}
async function fetchDailyRisk(o,at,zone){
 const query=new URLSearchParams({lat:o.lat.toFixed(2),lon:o.lon.toFixed(2),at,zone});
 const response=await fetch('/api/daily-risk?'+query,{signal:AbortSignal.timeout(28000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const result=await response.json();
 if(!result.data?.heat35?.some(day=>day.total>0))throw Error('No ensemble members');
 return result;
}
function load(o){
 const now=Date.now()/1000,zone=o.zone||'UTC';
 const hour=Math.floor(now/H)*H+1;
 const at=dayKey(hour,zone)===dayKey(now,zone)?hour:Math.floor(now/60)*60+1;
 const key=[o.lat,o.lon,zone,dayKey(now,zone),Math.floor(now/H)].join(':');
 const old=cache.get(key);
 if(old&&Date.now()-old.at<15*60e3)return old;
 const ds=days(at,zone);
 const entry={at:Date.now(),ds,ensemble:null,dust:null};
 entry.getEnsemble=()=>entry.ensemble??=fetchDailyRisk(o,at,zone).catch(()=>null);
 cache.clear();
 cache.set(key,entry);
 return entry;
}
function dust(entry,o){return entry.dust||=(get('https://air-quality-api.open-meteo.com/v1/air-quality',{latitude:o.lat.toFixed(2),longitude:o.lon.toFixed(2),forecast_days:7,timeformat:'unixtime',timezone:'UTC',hourly:'dust'}).then(h=>dustDaily(h,entry.ds)).catch(()=>null));}
function render(host,entry,result,dustValues,o,tab){
 const data=result?.data;
 const keys=byTab[tab]||[],ds=entry.ds,locale=o.lang==='en'?'en-GB':'el-GR',multi=keys.length>3;let selected=0,expanded=false;
 const dayLabel=(d,i)=>i===0?tr(o,'Σήμερα','Today'):new Intl.DateTimeFormat(locale,{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'}).format(new Date(d.key+'T12:00:00Z'));
 const def=k=>definitions.find(x=>x[0]===k);
 const getCell=(key,i)=>{const d=def(key),a=data?.[key]?.[i],v=dustValues?.[i];return d[2]==='deterministic'?{text:fin(v?.value)?v.value.toLocaleString(locale,{maximumFractionDigits:1})+' μg/m³':'—',p:null,sub:'CAMS'}:{text:fin(a?.p)?Math.round(a.p*100)+'%':'—',p:a?.p,sub:a?.n?a.k+'/'+a.n+' '+tr(o,'μέλη','members'):'—'};};
 const kind=k=>def(k)[2]==='proxy'?tr(o,'Συνθήκες','Ingredients'):def(k)[2]==='model'?tr(o,'Κωδικός μοντέλου','Model code'):def(k)[2]==='deterministic'?'CAMS':tr(o,'Όριο','Threshold');
 const metric=(k,i)=>{const c=getCell(k,i);return '<article class="ml-risk-tile'+(c.p===0?' zero':'')+'" style="--p:'+(fin(c.p)?(c.p*100).toFixed(1):0)+'"><div><small>'+esc(kind(k))+'</small><h4>'+esc(tr(o,...def(k)[1]))+'</h4></div><strong>'+esc(c.text)+'</strong><div class="ml-risk-track"><i style="width:'+(fin(c.p)?c.p*100:0)+'%"></i></div><span>'+esc(c.sub)+'</span></article>';};
 const ensembleUnavailable=tab!=='dust'&&!data;
 const status=ensembleUnavailable
  ?'<p class="mo-note" role="status">'+esc(tr(o,'Η πρόγνωση GFS δεν φορτώθηκε. Πάτησε Ανανέωση για νέα προσπάθεια.','The GFS forecast could not load. Select Refresh to try again.'))+'</p>'
  :result?.fetchedAt?'<p class="mo-note" role="status">'+esc((result.stale||Date.now()-result.fetchedAt>=30*60e3?tr(o,'Αποθηκευμένη πρόγνωση · ','Saved forecast · '):tr(o,'Τελευταία λήψη · ','Last download · '))+new Intl.DateTimeFormat(locale,{timeZone:o.zone||'UTC',dateStyle:'short',timeStyle:'short'}).format(new Date(result.fetchedAt)))+'</p>':'';
 function draw(){host.innerHTML='<section class="ml-risk-desk"><header class="ml-risk-header"><div><p>FORECAST CONSENSUS / GFS ENS</p><h3>'+esc(tr(o,'Επταήμερη εκτίμηση','Seven-day outlook'))+'</h3></div><span>'+esc(tr(o,'Τοπική ώρα · σήμερα υπόλοιπο ημέρας','Local time · today remaining hours'))+'</span></header>'+status+'<div class="ml-day-strip">'+ds.map((d,i)=>{const primary=keys[0],v=getCell(primary,i);return '<button type="button" data-risk-day="'+i+'" '+(selected===i?'aria-pressed="true"':'aria-pressed="false"')+'><span>'+esc(dayLabel(d,i))+'</span><small>'+d.times.length+'h</small>'+(!multi?'<strong class="'+(v.p===0?'zero':'')+'" style="--p:'+(fin(v.p)?(v.p*100).toFixed(1):0)+'">'+esc(v.text)+'</strong>':'')+'</button>';}).join('')+'</div><div class="ml-risk-selection"><span>'+esc(dayLabel(ds[selected],selected))+'</span><small>'+esc(ds[selected].key)+'</small></div><div class="ml-risk-grid">'+keys.map(k=>metric(k,selected)).join('')+'</div>'+(!multi?'<div class="ml-risk-week">'+keys.map(k=>'<div><span>'+esc(tr(o,...def(k)[1]))+'</span><div>'+ds.map((d,i)=>{const c=getCell(k,i);return '<div title="'+esc(dayLabel(d,i)+': '+c.text)+'"><small>'+esc(dayLabel(d,i))+'</small><i style="height:'+(fin(c.p)?Math.max(2,c.p*58):2)+'px"></i><b>'+esc(c.text)+'</b></div>';}).join('')+'</div></div>').join('')+'</div>':'')+'<details class="ml-risk-details" '+(expanded?'open':'')+'><summary>'+esc(tr(o,'Πλήρης πίνακας 7 ημερών και μεθοδολογία','Full 7-day matrix and methodology'))+'</summary><div class="mo-table-wrap"><table class="ml-prob-table"><thead><tr><th>'+esc(tr(o,'Κριτήριο','Criterion'))+'</th>'+ds.map((d,i)=>'<th>'+esc(dayLabel(d,i))+'</th>').join('')+'</tr></thead><tbody>'+keys.map(k=>'<tr><th scope="row">'+esc(tr(o,...def(k)[1]))+'</th>'+ds.map((d,i)=>'<td>'+esc(getCell(k,i).text)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p class="mo-note">'+esc(tr(o,'Ποσοστά πλήρων μελών ensemble, όχι βαθμονομημένες πιθανότητες. Οι ενδείξεις συνθηκών δεν είναι πιθανότητες εμφάνισης ανεμοστρόβιλου, χαλαζιού, πλημμύρας, πυρκαγιάς ή κυκλώνα. — = ανεπαρκή δεδομένα.','Fractions of complete ensemble members, not calibrated probabilities. Ingredient screens are not event probabilities for tornado, hail, flood, fire or cyclone. — = insufficient data.'))+'</p></details><p class="mo-note">'+esc(tr(o,'Ποσοστό μελών που πληρούν το κριτήριο · όχι επίσημη προειδοποίηση.','Member fraction meeting criterion · not an official warning.'))+'</p></section>';
 host.querySelectorAll('[data-risk-day]').forEach(b=>b.onclick=()=>{selected=+b.dataset.riskDay;draw();host.querySelector('[data-risk-day="'+selected+'"]')?.focus();});host.querySelector('details').ontoggle=e=>{expanded=e.currentTarget.open;};}
 draw();
}
async function mount(host,o,tab){if(!host||!byTab[tab])return;host.innerHTML='<section class="ml-prob"><h3>'+esc(tr(o,'Ημερήσια προγνωστική εκτίμηση','Daily forecast outlook'))+'</h3><p class="mo-note">'+esc(tr(o,'Υπολογισμός μελών ensemble…','Calculating ensemble members…'))+'</p></section>';try{const entry=load(o),needsDust=byTab[tab].includes('dust'),[data,dv]=await Promise.all([tab==='dust'?Promise.resolve(null):entry.getEnsemble(),needsDust?dust(entry,o):Promise.resolve(null)]);if(host.isConnected)render(host,entry,data,dv,o,tab);}catch(e){if(host.isConnected)host.textContent=tr(o,'Μη διαθέσιμη ημερήσια εκτίμηση','Daily outlook unavailable');}}
root.MONODailyRisk={mount,clear:()=>{ /* refresh respects the shared 15-minute request budget */ }};
})(typeof globalThis==='undefined'?this:globalThis);
