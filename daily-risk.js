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
const core={days,members,calculate,dustDaily,byTab,definitions,testSeries};if(typeof module!=='undefined'&&module.exports){module.exports=core;return;}
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),tr=(o,a,b)=>o.lang==='en'?b:a;
const cache=new Map();
async function get(path,p){const r=await fetch(path+'?'+new URLSearchParams(p),{signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(d?.error||!d.hourly?.time?.length)throw Error(d.reason||'No hourly data');return d.hourly;}
function load(o){const now=Date.now()/1000,zone=o.zone||'UTC',key=[o.lat,o.lon,zone,dayKey(now,zone),Math.floor(now/H)].join(':'),old=cache.get(key);if(old&&Date.now()-old.at<10*60e3)return old;const ds=days(now,zone),p={latitude:o.lat.toFixed(2),longitude:o.lon.toFixed(2),forecast_days:8,timeformat:'unixtime',timezone:'UTC'};
 const entry={at:Date.now(),ds,ensemble:get('/proxy/mono-ensemble',{...p,models:'gfs_seamless',hourly:F.join(','),past_days:1}).then(h=>calculate(h,ds)).catch(()=>null),dust:null};cache.clear();cache.set(key,entry);return entry;
}
function dust(entry,o){return entry.dust||=(get('https://air-quality-api.open-meteo.com/v1/air-quality',{latitude:o.lat.toFixed(2),longitude:o.lon.toFixed(2),forecast_days:7,timeformat:'unixtime',timezone:'UTC',hourly:'dust'}).then(h=>dustDaily(h,entry.ds)).catch(()=>null));}
function render(host,entry,data,dustValues,o,tab){const keys=byTab[tab]||[],ds=entry.ds,locale=o.lang==='en'?'en-GB':'el-GR';const dayLabel=(d,i)=>i===0?tr(o,'Σήμερα','Today'):new Intl.DateTimeFormat(locale,{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'}).format(new Date(d.key+'T12:00:00Z'));
 const row=(key)=>{const def=definitions.find(x=>x[0]===key),type=def[2],label=tr(o,...def[1]),tag=type==='proxy'?tr(o,'Συνθήκες','Ingredients'):type==='model'?tr(o,'Κωδικός μοντέλου','Model code'):type==='deterministic'?'CAMS':tr(o,'Όριο','Threshold');
 return '<tr><th scope="row"><span>'+esc(label)+'</span><small>'+esc(tag)+'</small></th>'+ds.map((d,i)=>{if(type==='deterministic'){const v=dustValues?.[i];return '<td><strong>'+esc(fin(v?.value)?v.value.toLocaleString(locale,{maximumFractionDigits:1}):'—')+'</strong><small>μg/m³</small></td>';}const a=data?.[key]?.[i],p=a?.p,known=fin(p);return '<td title="'+esc(a?a.k+'/'+a.n+' · '+a.total+' members':'No data')+'"><strong>'+esc(known?Math.round(p*100)+'%':'—')+'</strong><div class="ml-prob-bar"><i style="width:'+(known?p*100:0)+'%"></i></div><small>'+esc(a?.n?a.k+'/'+a.n:'—')+'</small></td>';}).join('')+'</tr>';};
 host.innerHTML='<section class="ml-prob"><header><div><h3>'+esc(tr(o,'Ημερήσια προγνωστική εκτίμηση','Daily forecast outlook'))+'</h3><p>'+esc(tr(o,'Σήμερα (υπόλοιπο ημέρας) + 6 ημέρες · τοπική ώρα','Today (remaining hours) + 6 days · local time'))+'</p></div><span>GFS ENS / CAMS</span></header><div class="mo-table-wrap"><table class="ml-prob-table"><thead><tr><th>'+esc(tr(o,'Φαινόμενο / κριτήριο','Event / criterion'))+'</th>'+ds.map((d,i)=>'<th>'+esc(dayLabel(d,i))+'<small>'+d.times.length+'h</small></th>').join('')+'</tr></thead><tbody>'+keys.map(row).join('')+'</tbody></table></div><p class="mo-note">'+esc(tr(o,'% = ποσοστό πλήρων μελών ensemble που πληρούν το κριτήριο τουλάχιστον μία ώρα ή το ημερήσιο άθροισμα χιονιού. Δεν είναι βαθμονομημένη πιθανότητα. Οι συνθήκες δεν ισοδυναμούν με πιθανότητα ανεμοστρόβιλου, χαλαζιού, πλημμύρας, πυρκαγιάς ή κυκλώνα. Η σκόνη δίνεται ως συγκέντρωση, όχι %. — = ανεπαρκή δεδομένα.','% = fraction of complete ensemble members meeting a criterion at least one hour, or daily snowfall total. Not calibrated probabilities. Ingredients are not tornado, hail, flood, fire or cyclone probabilities. Dust is concentration, not %. — = insufficient data.'))+'</p></section>';
}
async function mount(host,o,tab){if(!host||!byTab[tab])return;host.innerHTML='<section class="ml-prob"><h3>'+esc(tr(o,'Ημερήσια προγνωστική εκτίμηση','Daily forecast outlook'))+'</h3><p class="mo-note">'+esc(tr(o,'Υπολογισμός μελών ensemble…','Calculating ensemble members…'))+'</p></section>';try{const entry=load(o),needsDust=byTab[tab].includes('dust'),[data,dv]=await Promise.all([tab==='dust'?Promise.resolve(null):entry.ensemble,needsDust?dust(entry,o):Promise.resolve(null)]);if(host.isConnected)render(host,entry,data,dv,o,tab);}catch(e){if(host.isConnected)host.textContent=tr(o,'Μη διαθέσιμη ημερήσια εκτίμηση','Daily outlook unavailable');}}
root.MONODailyRisk={mount,clear:()=>cache.clear()};
})(typeof globalThis==='undefined'?this:globalThis);
