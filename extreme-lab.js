/* Extreme Weather Lab — one workspace, separate observations and model screening. */
(function(root){
'use strict';
const fin=Number.isFinite,H=3600,D=24*H,R=Math.PI/180;
const aliases={winter:'winter',heat:'heat',severe:'severe'};
const ids=['overview','climate','winter','heat','severe','tornado','hail','flood','fire','lightning','cyclone','dust','radar','evolution','route','championship','storm','archive','global'];
const val=(h,k,i)=>fin(h?.[k]?.[i])?h[k][i]:null;
const max=a=>a.some(fin)?Math.max(...a.filter(fin)):null;
const min=a=>a.some(fin)?Math.min(...a.filter(fin)):null;
function shear(a,b,c,d){return [a,b,c,d].every(fin)?Math.hypot(a*Math.sin(b*R)-c*Math.sin(d*R),a*Math.cos(b*R)-c*Math.cos(d*R))/3.6:null;}
function rolling(h,k,i,n){const a=Array.from({length:n},(_,j)=>val(h,k,i-j));return a.every(fin)?a.reduce((s,v)=>s+v,0):null;}
function analyze(h,now){return (h?.time||[]).map((t,i)=>({t,i})).filter(r=>fin(r.t)&&r.t>=now&&r.t<now+72*H).map(({t,i})=>{const cape=val(h,'cape',i),cin=val(h,'convective_inhibition',i),freeze=val(h,'freezing_level_height',i),low=shear(val(h,'wind_speed_10m',i),val(h,'wind_direction_10m',i),val(h,'wind_speed_925hPa',i),val(h,'wind_direction_925hPa',i)),deep=shear(val(h,'wind_speed_10m',i),val(h,'wind_direction_10m',i),val(h,'wind_speed_500hPa',i),val(h,'wind_direction_500hPa',i)),rain=val(h,'precipitation',i),r3=rolling(h,'precipitation',i,3),r6=rolling(h,'precipitation',i,6),temp=val(h,'temperature_2m',i),rh=val(h,'relative_humidity_2m',i),wind=val(h,'wind_speed_10m',i),gust=val(h,'wind_gusts_10m',i),code=val(h,'weather_code',i),pressure=val(h,'pressure_msl',i),t925=val(h,'geopotential_height_925hPa',i);return {t,cape,cin,freeze,low,deep,rain,r3,r6,temp,rh,wind,gust,code,pressure,t925,tornado:[cape,low,deep,t925].every(fin)?cape>=500&&low>=10&&deep>=20&&t925>0:null,hail:[cape,deep,freeze].every(fin)?cape>=1000&&deep>=15&&freeze>=1000&&freeze<=4000:null,flood:[rain,r3,r6].every(fin)?rain>=20||r3>=40||r6>=60:null,fire:[temp,rh,wind].every(fin)?temp>=30&&rh<=30&&wind>=25:null,thunder:fin(code)?code>=95&&code<=99:null};});}
function pressureGrid(lat,lon){const pts=[];for(let y=2;y>=-2;y--)for(let x=-2;x<=2;x++)pts.push({lat:Math.max(-85,Math.min(85,lat+y*3)),lon:((lon+x*3/Math.max(.35,Math.cos(lat*R))+540)%360)-180});return pts;}
function minima(data,pts,t){const vv=data.map(d=>{const i=d?.hourly?.time?.indexOf(t)??-1;return val(d?.hourly,'pressure_msl',i);});let result=[];for(let y=1;y<4;y++)for(let x=1;x<4;x++){const i=y*5+x,neighbors=[i-6,i-5,i-4,i-1,i+1,i+4,i+5,i+6];if(fin(vv[i])&&neighbors.every(j=>fin(vv[j])&&vv[j]>vv[i]))result.push({...pts[i],p:vv[i]});}return result.sort((a,b)=>a.p-b.p);}
const forecastProxy='/proxy/mono-forecast';
const forecastDirect='https://api.open-meteo.com/v1/forecast';
async function get(path,p,fetcher=fetch){
 const r=await fetcher(path+'?'+new URLSearchParams(p),{signal:AbortSignal.timeout(12000)});
 if(!r.ok){
  const retry=r.headers.get('Retry-After');
  const retryAt=retry&&(/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry));
  throw Object.assign(Error('HTTP '+r.status),{status:r.status,retryAt});
 }
 const d=await r.json();
 if(d?.error)throw Error(d.reason||'Provider error');
 return d;
}
async function loadGfs(params,valid,fetcher=fetch){
 const checked=async path=>{
  const data=await get(path,params,fetcher);
  if(!valid(data))throw Error('No usable GFS forecast data');
  return data;
 };
 try{return await checked(forecastProxy);}
 catch(proxyError){
  if(proxyError.status&&![404,429,500,502,503,504].includes(proxyError.status))throw proxyError;
  try{return await checked(forecastDirect);}
  catch(directError){
   if(proxyError.status!==429&&directError.status!==429)throw directError;
   const retryAt=Math.max(proxyError.retryAt||0,directError.retryAt||0);
   throw Object.assign(Error('HTTP 429'),{status:429,retryAt});
  }
 }
}
const usableForecast=d=>Array.isArray(d?.hourly?.time)&&d.hourly.time.some(fin)
 &&Array.isArray(d.hourly.temperature_2m)&&d.hourly.temperature_2m.some(fin);
function createForecastLoader(params,storage,fetcher=fetch,clock=Date.now){
 const key='mono:extreme-gfs:'+new URLSearchParams(params);
 let saved,pending,rateLimit;
 try{
  const cached=JSON.parse(storage?.getItem(key)||'null');
  if(fin(cached?.at)&&usableForecast(cached.data))saved=cached;
 }catch{}
 function result(stale){
  if(!saved||clock()-saved.at>3*60*60e3)return null;
  const now=Math.ceil(clock()/3600000)*H;
  const rows=analyze(saved.data.hourly,now);
  return rows.some(row=>fin(row.temp))?{rows,now,stale,at:saved.at}:null;
 }
 return function load(refresh=false){
  if(pending)return pending;
  if(rateLimit?.retryAt>clock()){
   const cached=result(true);
   return cached?Promise.resolve(cached):Promise.reject(rateLimit);
  }
  if(!refresh&&saved&&clock()-saved.at<10*60e3){
   const cached=result(false);
   if(cached)return Promise.resolve(cached);
  }
  pending=loadGfs(params,usableForecast,fetcher).then(data=>{
   const at=clock(),now=Math.ceil(at/3600000)*H;
   const rows=analyze(data.hourly,now);
   if(!rows.some(row=>fin(row.temp)))throw Error('No forecast for the next 72 hours');
   saved={data,at};
   rateLimit=null;
   try{storage?.setItem(key,JSON.stringify(saved));}catch{}
   return {rows,now,stale:false,at};
  }).catch(error=>{
   if(error.status===429){
    error.retryAt=Math.max(error.retryAt||0,clock()+60e3);
    rateLimit=error;
   }
   const cached=result(true);
   if(cached)return cached;
   throw error;
  }).finally(()=>{pending=null;});
  return pending;
 };
}
function fallbackForecast(o,clock=Date.now){
 const at=o?.fallbackAt, now=Math.ceil(clock()/3600000)*H;
 if(!fin(at)||at>clock()||clock()-at>3*3600000||!usableForecast({hourly:o.fallbackHourly}))return null;
 const rows=analyze(o.fallbackHourly,now);
 if(!rows.some(row=>fin(row.temp)))return null;
 return {rows,now,at,stale:false,fallback:true};
}
function sessionCache(){try{return root.sessionStorage;}catch{return null;}}
const hazards=[
 ['tornado','tornado','Ανεμοστρόβιλος','Tornado'],
 ['hail','hail','Χαλάζι','Hail'],
 ['flood','flood','Έντονος υετός','Heavy rain'],
 ['fire','fire','Πυρομετεωρολογία','Fire weather'],
 ['lightning','thunder','Καταιγίδα','Thunderstorm']
];
function hazardSummary(rows,start,hours){
 const byTime=new Map(rows.map(row=>[row.t,row]));
 const slots=Array.from({length:hours},(_,i)=>{
  const t=start+i*H;
  return byTime.get(t)||{t};
 });
 const coverage=hazards.map(([id,key])=>{
  let known=0,window=null;
  const windows=[];
  for(const slot of slots){
   const value=slot[key];
   if(value===true||value===false)known++;
   if(value!==true){window=null;continue;}
   if(!window){window={id,start:slot.t,hours:0};windows.push(window);}
   window.hours++;
  }
  return {id,key,known,windows};
 });
 const windows=coverage.flatMap(hazard=>hazard.windows).sort((a,b)=>a.start-b.start);
 return {slots,coverage,windows};
}
const core={analyze,rolling,shear,pressureGrid,minima,ids,aliases,loadGfs,createForecastLoader,hazardSummary,fallbackForecast};if(typeof module!=='undefined'&&module.exports){module.exports=core;return;}
const O=()=>root.MONOObservatory,esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),tr=(o,a,b)=>o.lang==='en'?b:a,fmt=(n,d=1)=>fin(n)?n.toLocaleString('el-GR',{maximumFractionDigits:d}):'—';
const local=(t,o)=>new Intl.DateTimeFormat(o.lang==='en'?'en-GB':'el-GR',{timeZone:o.zone||'UTC',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t*1000));
const ll=o=>({latitude:o.lat.toFixed(2),longitude:o.lon.toFixed(2)}),base={forecast_days:4,timeformat:'unixtime',timezone:'UTC',models:'ncep_gfs_seamless'};
const fields='temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_speed_925hPa,wind_direction_925hPa,geopotential_height_925hPa,wind_speed_500hPa,wind_direction_500hPa,wind_gusts_10m,cape,convective_inhibition,freezing_level_height,precipitation,pressure_msl,weather_code';
const names={climate:['Climate Extremes','Climate Extremes'],overview:['Επισκόπηση','Overview'],winter:['Snow Tracker','Snow Tracker'],heat:['Heatwave Tracker','Heatwave Tracker'],severe:['Severe Weather','Severe Weather'],tornado:['Tornado Monitor','Tornado Monitor'],hail:['Hail Tracker','Hail Tracker'],flood:['Flash Flood Monitor','Flash Flood Monitor'],fire:['Fire Weather Index','Fire Weather Index'],lightning:['Lightning Tracker','Lightning Tracker'],cyclone:['Cyclone Tracker','Cyclone Tracker'],dust:['Dust Tracker','Dust Tracker'],radar:['Extreme Weather Radar','Extreme Weather Radar'],evolution:['Forecast Evolution','Forecast Evolution'],route:['Weather Route','Weather Route'],championship:['Model Championship','Model Championship'],storm:['Storm Tracker','Storm Tracker'],archive:['Weather Time Machine','Weather Time Machine'],global:['Global Weather Watch','Global Weather Watch']};
const groups=[['Ανάλυση','Analysis',['overview','climate','winter','heat','severe']],['Κίνδυνοι','Hazards',['tornado','hail','flood','fire','lightning','cyclone','dust','radar']],['Προγνωστικά εργαλεία','Forecast tools',['evolution','route','championship','storm','archive','global']]];
const desc={climate:['Εποχικές ανωμαλίες και ιστορικό πλαίσιο','Seasonal anomalies and historical context'],tornado:['Χαμηλή και βαθιά διάτμηση, αστάθεια','Low-level and deep wind shear, instability'],hail:['Αστάθεια, διάτμηση και επίπεδο παγοποίησης','Instability, shear and freezing level'],flood:['Συσσώρευση υετού 1 / 3 / 6 ωρών','1 / 3 / 6-hour precipitation accumulation'],fire:['Θερμοκρασία, υγρασία, άνεμος · επίσημο FWI','Temperature, humidity, wind · official FWI'],lightning:['Προγνωστικοί κωδικοί και παρατηρήσεις κεραυνών','Thunder codes and lightning observations'],cyclone:['Περιφερειακά ελάχιστα ατμοσφαιρικής πίεσης','Regional sea-level pressure minima'],dust:['Συγκέντρωση σκόνης και PM10 · CAMS','Dust and PM10 concentration · CAMS'],radar:['Ενιαίος πίνακας φαινομένων και παρατηρήσεων','Unified hazards and observations desk']};
const title=(o,k)=>tr(o,...names[k]);
const link=(url,label)=>'<a class="outline-btn ml-external" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';
const go=(page,label)=>'<button type="button" class="outline-btn" data-action="goto" data-page="'+page+'">'+esc(label)+' ↗</button>';
const note=s=>O().note(s),panel=(...x)=>O().panel(...x),metrics=(...x)=>O().metrics(...x),table=(...x)=>O().table(...x);
const chart=(rows,series,o,unit)=>O().timeseries(rows,series,o,unit);
const loading=o=>panel(tr(o,'Ανάκτηση δεδομένων…','Loading data…'),'');
let active=null,selected='overview',leafletReady=null;
function leaflet(){if(root.L)return Promise.resolve(root.L);return leafletReady||=new Promise((resolve,reject)=>{if(!document.querySelector('link[href="vendor/leaflet.css"]')){const css=document.createElement('link');css.rel='stylesheet';css.href='vendor/leaflet.css';document.head.append(css);}const s=document.createElement('script');s.src='vendor/leaflet.js';s.onload=()=>resolve(root.L);s.onerror=()=>{leafletReady=null;reject(Error('Map library unavailable'));};document.head.append(s);});}
function choose(k){selected=ids.includes(k)?k:'overview';if(active?.el?.isConnected)render(active);}
function mount(node,o){if(!node)return;const key=[o.lat,o.lon,o.lang,o.zone].join(':');if(active?.key===key){active.o=o;if(!node.contains(active.el)){node.append(active.el);for(const n of active.el.querySelectorAll('.leaflet-container'))n.dispatchEvent(new Event('resize'));if(active.radarMap)requestAnimationFrame(()=>active?.radarMap?.invalidateSize());}if(active.shown!==selected)render(active);return;}if(active?.radarMap)active.radarMap.remove();const el=document.createElement('div');el.className='ml-workspace';const ctx={key,el,o,shown:null,forecast:createForecastLoader({...base,...ll(o),hourly:fields,past_days:1},sessionCache()),now:Math.ceil(Date.now()/3600000)*H,seq:0};active=ctx;node.append(el);el.innerHTML='<div class="ml-command"><div class="ml-brand"><span class="ml-mark">M.</span><div><strong>EXTREME WEATHER LAB</strong><small>'+esc(tr(o,'Μετεωρολογική και κλιματική ανάλυση','Weather & climate intelligence'))+'</small></div></div><div class="ml-command-groups">'+groups.map(([a,b,kk],j)=>'<div class="ml-command-group" data-ml-group="'+j+'"><span>'+esc(tr(o,a,b))+'</span><div>'+kk.map(k=>'<button type="button" data-ml-tab="'+k+'">'+esc(title(o,k))+'</button>').join('')+'</div></div>').join('')+'</div></div><main class="ml-content mo-desk" data-ml-content></main>';el.querySelectorAll('[data-ml-tab]').forEach(b=>b.onclick=()=>choose(b.dataset.mlTab));render(ctx);}
function render(c,refresh=false){const o={...c.o},k=selected;const content=c.el.querySelector('[data-ml-content]');if(!content)return;root.MONOForecastDesk?.dispose();c.sky?.destroy();c.sky=null;if(c.radarMap){c.radarMap.remove();c.radarMap=null;}c.shown=k;const seq=++c.seq;c.el.dataset.tab=k;c.el.querySelectorAll('[data-ml-tab]').forEach(b=>{if(b.dataset.mlTab===k)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});content.innerHTML='<header class="ml-heading"><div><p>MONO LAB / EXTREME WEATHER</p><h2>'+esc(title(o,k))+'</h2>'+(desc[k]?'<p>'+esc(tr(o,...desc[k]))+'</p>':'')+'</div><div class="ml-links"><span class="mo-source">'+esc(o.city)+'</span><button type="button" class="outline-btn" data-ml-refresh>'+esc(tr(o,'Ανανέωση','Refresh'))+'</button></div></header><div data-ml-daily aria-live="polite"></div><div data-ml-panel class="mo-desk"></div>';content.querySelector('[data-ml-refresh]').onclick=()=>{root.MONOForecastDesk?.clear();if(k==='climate')root.MONOClimateExtremes?.clear();root.MONODailyRisk?.clear();c.now=Math.ceil(Date.now()/3600000)*H;if(k==='winter'||k==='heat'||k==='severe'){const b=content.querySelector('[data-winter-refresh],[data-ext-refresh]');if(b){root.MONODailyRisk?.mount(content.querySelector('[data-ml-daily]'),o,k);b.click();return;}}render(c,true);};root.MONODailyRisk?.mount(content.querySelector('[data-ml-daily]'),o,k);const host=content.querySelector('[data-ml-panel]');const current=()=>active===c&&seq===c.seq;
if(k==='climate'){host.innerHTML='<div data-cs></div><div data-ce></div>';root.MONOClimateStage?.mount(host.querySelector('[data-cs]'),o);root.MONOClimateExtremes?.mount(host.querySelector('[data-ce]'),o);return;}
if(k==='winter'){root.MONOWinter?.mount(host,o);return;}if(k==='heat'||k==='severe'){root.MONOExtreme?.mount(host,{...o,page:k});return;}
if(['evolution','route','championship','storm','archive','global'].includes(k)){root.MONOForecastDesk?.mount(host,o,k);return;}
host.innerHTML=loading(o);(async()=>{try{if(k==='dust'){await dust(host,c,current);return;}if(k==='cyclone'){await cyclone(host,c,current);return;}const {rows:r,now,stale,at,fallback}=await c.forecast(refresh).catch(error=>{const alternate=fallbackForecast(c.o);if(alternate)return alternate;throw error;});if(!current())return;c.now=now;o.labSource=fallback?tr(o,'Κύρια πρόγνωση MONO','MONO primary forecast'):'GFS';if(k==='overview'||k==='radar'){overview(host,r,o,now);if(k==='overview'){const sky=root.MONOStormSky;if(sky&&!fallback){const wrap=document.createElement('div');wrap.innerHTML=sky.html(o,sky.assess(r,c.now),t=>local(t,o));host.prepend(wrap.firstChild);c.sky=sky.mountFx(host);}const cs=document.createElement('div');cs.dataset.cs='';host.append(cs);root.MONOClimateStage?.mount(cs,o);const climateLink=document.createElement('section');climateLink.className='ml-climate-cta';climateLink.innerHTML='<div><p>CLIMATE INTELLIGENCE</p><h3>'+esc(tr(o,'Πέρα από την πρόγνωση','Beyond the forecast'))+'</h3><span>'+esc(tr(o,'Σύγκριση με 30 χρόνια κλιματικών δεδομένων','Compare with 30 years of climate data'))+'</span></div><button type="button" class="outline-btn" data-climate-jump>Climate Extremes ↗</button>';climateLink.querySelector('[data-climate-jump]').onclick=()=>choose('climate');host.append(climateLink);}}else diagnostic(host,r,o,k);
if(fallback)host.insertAdjacentHTML('afterbegin',panel(tr(o,'Εναλλακτική ωριαία πρόγνωση','Alternative hourly forecast'),note(tr(o,'Η εξειδικευμένη πηγή GFS δεν είναι διαθέσιμη. Χρησιμοποιείται η κύρια πρόγνωση MONO που έχει ήδη φορτωθεί. Τα πεδία που λείπουν παραμένουν άγνωστα. Τελευταία λήψη: ','The dedicated GFS feed is unavailable. Using the already loaded MONO primary forecast. Missing fields remain unknown. Last download: ')+local(at/1000,o))));
if(stale)host.insertAdjacentHTML('afterbegin',panel(tr(o,'Αποθηκευμένη ωριαία πρόγνωση','Saved hourly forecast'),note(tr(o,'Τελευταία επιτυχής λήψη: ','Last successful download: ')+local(at/1000,o)+'. '+tr(o,'Η ενημέρωση της πηγής απέτυχε προσωρινά.','The source could not be refreshed.'))));
O().enhance(host);xenhance(host);if(k==='radar')await radar(host,c,current);}catch(e){if(current())host.innerHTML=panel(tr(o,'Μη διαθέσιμα δεδομένα','Data unavailable'),note(e.status===429?tr(o,'Η πηγή περιορίζει προσωρινά τα αιτήματα. Δοκίμασε ξανά σε λίγο.','The source is temporarily rate-limiting requests. Try again shortly.'):e.message));}})();}
function count(rows,k){const a=rows.filter(r=>r[k]!==null);return a.length?a.filter(r=>r[k]).length+'/'+a.length:'—';}
function peakMetric(rows,o,label,key,unit,digits=1,lowest=false){
 const values=rows.map(row=>row[key]);
 const value=(lowest?min:max)(values);
 const peak=rows.find(row=>row[key]===value);
 return [label,peak?fmt(value,digits)+' '+unit:'—',peak?local(peak.t,o):tr(o,'Χωρίς δεδομένα','No data')];
}
function mountTimeline(host,rows,o,now){
 const rangeButtons=[...host.querySelectorAll('[data-xl-range]')];
 const output=host.querySelector('[data-xl-timeline]');
 const hazardName=id=>tr(o,...hazards.find(hazard=>hazard[0]===id).slice(2));
 function show(button){
  for(const control of rangeButtons)control.setAttribute('aria-pressed',String(control===button));
  const [offset,hours]=button.dataset.xlRange.split(':').map(Number);
  const {slots,coverage,windows}=hazardSummary(rows,now+offset*H,hours);
  const full=coverage.every(hazard=>hazard.known===hours);
  const hasData=coverage.some(hazard=>hazard.known>0);
  const renderWindow=({id,start,hours:length})=>{
   const time=length===1?local(start,o):local(start,o)+' – '+local(start+(length-1)*H,o);
   return '<li><button type="button" class="xl-window-link" data-xl-hazard="'+id+'" style="--c:'+HZ[id]+'">'
    +'<span class="xl-window-name"><span aria-hidden="true">'+ICON[id]+'</span> '+esc(hazardName(id))+'</span>'
    +'<span class="xl-window-time">'+esc(time)+'</span>'
    +'<span class="xl-window-length">'+length+' h ↗</span></button></li>';
  };
  const windowList=windows.length
   ?'<ol class="xl-window-list">'+windows.slice(0,4).map(renderWindow).join('')+'</ol>'
    +(windows.length>4?'<details class="xl-more-windows"><summary>'
     +esc(tr(o,'Άλλα παράθυρα','More windows'))+' ('+(windows.length-4)+')</summary><ol class="xl-window-list" start="5">'
     +windows.slice(4).map(renderWindow).join('')+'</ol></details>':'')
   :note(full?tr(o,'Κανένα ενδεικτικό παράθυρο σε αυτό το διάστημα.','No flagged windows in this period.')
    :hasData?tr(o,'Καμία ένδειξη στις ώρες με δεδομένα. Μέρος του διαστήματος δεν καλύπτεται.','No flags in the hours with data. Coverage is incomplete.')
    :tr(o,'Δεν υπάρχουν επαρκή δεδομένα για τα κριτήρια σε αυτό το διάστημα.','No usable screening data in this period.'));
  const strip=coverage.map(({id,key,known})=>'<div class="xl-tl-row">'
   +'<div class="xl-tl-hazard"><span>'+ICON[id]+' '+esc(hazardName(id))+'</span>'
   +'<small>'+esc(tr(o,'Κάλυψη','Coverage'))+' '+known+'/'+hours+' h</small></div>'
   +xstrip(slots,key,o,HZ[id])+'</div>').join('');
  output.innerHTML='<p class="xl-range-dates">'+esc(local(slots[0].t,o)+' – '+local(slots.at(-1).t,o))+'</p>'
   +windowList+'<div class="xl-timeline">'+strip+'</div>'
   +'<div class="xl-tl-legend">'
   +'<span><i class="flag"></i>'+esc(tr(o,'Πληροί το κριτήριο','Meets criterion'))+'</span>'
   +'<span><i></i>'+esc(tr(o,'Εκτός κριτηρίου','Below criterion'))+'</span>'
   +'<span><i class="missing"></i>'+esc(tr(o,'Χωρίς δεδομένα','Missing data'))+'</span></div>'
   +note(tr(o,'Κάθε κελί αντιστοιχεί σε μία ώρα πρόγνωσης. Οι ενδείξεις είναι φίλτρα του μοντέλου, όχι επίσημες προειδοποιήσεις.','Each cell is one forecast hour. Highlights are model screening flags, not official warnings.'));
  output.querySelectorAll('[data-xl-hazard]').forEach(control=>control.onclick=()=>choose(control.dataset.xlHazard));
 }
 rangeButtons.forEach(button=>button.onclick=()=>show(button));
 show(rangeButtons[0]);
}
function overview(host,r,o,now){
 const {slots,coverage}=hazardSummary(r,now,72);
 const act=coverage.filter(hazard=>hazard.windows.length).length;
 const full=coverage.every(hazard=>hazard.known===72);
 const headline=act?tr(o,act+' από 5 κριτήρια με ενδεικτικό παράθυρο','Screening windows for '+act+' of 5 hazards')
  :full?tr(o,'Κανένα ενδεικτικό παράθυρο ακραίου φαινομένου','No flagged extreme-weather window')
  :coverage.some(hazard=>hazard.known>0)?tr(o,'Καμία ένδειξη στις ώρες με δεδομένα','No flags in the hours with data')
  :tr(o,'Ανεπαρκή δεδομένα για εκτίμηση','Insufficient data for screening');
 const hero='<section class="xl-hero"><div class="xl-hero-copy"><p>'
  +esc(tr(o,'ΠΑΡΑΚΟΛΟΥΘΗΣΗ · ΕΠΟΜΕΝΕΣ 72 ΩΡΕΣ','MONITORING · NEXT 72 HOURS'))+'</p><h3>'+esc(headline)
  +'</h3><span>'+esc(tr(o,'Ωριαία φίλτρα ','Hourly screens · ')+(o.labSource||'GFS')+' · '+o.city
   +(full?'':tr(o,' · Μερική κάλυψη',' · Partial coverage')))+'</span></div>'
  +xring(act/5,act?'#e5484d':full?'#2fa36b':'#6b7a90',act+'/5')+'</section>';
 const cards='<div class="xl-cards">'+coverage.map(({id,key,known,windows})=>{
  const on=windows.reduce((sum,window)=>sum+window.hours,0),first=windows[0],c=HZ[id];
  const status=first?tr(o,'Πρώτο παράθυρο · ','First window · ')+local(first.start,o)
   :known===72?tr(o,'Δεν εντοπίστηκε παράθυρο','No flagged window')
   :tr(o,'Ελλιπής κάλυψη','Incomplete coverage');
  return '<button type="button" class="xl-card'+(on?' hot':'')+'" data-ml-jump="'+id+'" style="--c:'+c+'">'
   +'<header><span class="xl-ico">'+ICON[id]+'</span><b>'+esc(title(o,id))+'</b><em>↗</em></header>'
   +'<div class="xl-card-main"><strong>'+(known?on:'—')+'<small>/'+known+'h</small></strong>'
   +xring(known?on/known:0,c,known?Math.round(on/known*100)+'%':'—')+'</div>'
   +xstrip(slots,key,o,c)+'<small>'+esc(status)+'</small></button>';
 }).join('')+'</div>';
 const tl=panel(tr(o,'Παράθυρα κινδύνου','Hazard windows'),
  '<div class="xl-ranges" role="group" aria-label="'+esc(tr(o,'Διάστημα πρόγνωσης','Forecast period'))+'">'
  +[['0:72','72 h'],['0:24','0–24 h'],['24:24','24–48 h'],['48:24','48–72 h']].map(([value,label])=>
   '<button type="button" data-xl-range="'+value+'">'+label+'</button>').join('')
  +'</div><div class="xl-timeline-output" data-xl-timeline></div>');
 const charts='<div class="mo-analytics xl-grid">'+panel(tr(o,'CAPE · αστάθεια','CAPE · instability'),xchart(r,[{key:'cape',label:'CAPE',color:HZ.hail}],o,'J/kg',{thr:1000}))+panel(tr(o,'Ριπές ανέμου','Wind gusts'),xchart(r,[{key:'gust',label:'Gusts',color:HZ.cyclone}],o,'km/h',{thr:60}))+panel(tr(o,'Υετός 6 ωρών','6-hour rain'),xchart(r,[{key:'r6',label:'6h',color:HZ.flood}],o,'mm',{thr:60}))+panel(tr(o,'Πίεση στάθμης θάλασσας','Sea-level pressure'),xchart(r,[{key:'pressure',label:'MSLP',color:HZ.overview}],o,'hPa',{tight:true}))+'</div>';
 host.innerHTML=hero+tl+metrics([
  peakMetric(r,o,tr(o,'Μέγιστος CAPE','Peak CAPE'),'cape','J/kg',0),
  peakMetric(r,o,tr(o,'Μέγιστες ριπές','Peak gusts'),'gust','km/h',0),
  peakMetric(r,o,tr(o,'Μέγιστος υετός 6h','Peak 6h rain'),'r6','mm'),
  peakMetric(r,o,tr(o,'Ελάχιστη πίεση','Min pressure'),'pressure','hPa',1,true)
 ])+cards+charts+panel(tr(o,'Παρατηρήσεις και επίσημες πηγές','Observations and official sources'),'<div class="ml-links">'+go('radar',tr(o,'Πραγματικό ραντάρ','Observed radar'))+go('phen','Meteoalarm')+link('https://www.lightningmaps.org/','LightningMaps')+link('https://www.eumetsat.int/real-time-imagery/earth-view','EUMETSAT')+link('https://forest-fire.emergency.copernicus.eu/apps/effis.csv/','EFFIS / FWI')+'</div>'+note(tr(o,'Ο χάρτης ραντάρ ανοίγει στην υπάρχουσα ενότητα MONO. Τα εξωτερικά παρατηρητήρια ανοίγουν στην πηγή τους.','Radar opens the existing MONO radar; external observatories open at their source.')));mountTimeline(host,r,o,now);host.querySelectorAll('[data-ml-jump]').forEach(b=>b.onclick=()=>choose(b.dataset.mlJump));}
const HZ={overview:'#4f6bed',tornado:'#e5484d',hail:'#8b5cf6',flood:'#2f80ed',fire:'#f08a24',lightning:'#e0a800',dust:'#c28b4a',cyclone:'#14a39a',radar:'#2f80ed'};
const ICON={tornado:'🌪',hail:'🧊',flood:'🌊',fire:'🔥',lightning:'⚡',cyclone:'🌀',dust:'🏜',radar:'📡'};
let xid=0;
function xring(p,color,txt){const R=26,C=2*Math.PI*R;return '<svg class="xl-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" class="bg"/><circle cx="32" cy="32" r="26" stroke="'+color+'" stroke-dasharray="'+(C*Math.max(0,Math.min(1,p))).toFixed(1)+' '+C.toFixed(1)+'" transform="rotate(-90 32 32)"/><text x="32" y="36" text-anchor="middle">'+esc(txt)+'</text></svg>';}
function xstrip(rows,key,o,color){
 return '<div class="xl-strip" style="--c:'+color+'" role="img" aria-label="'
  +esc(tr(o,'Ωριαία εξέλιξη','Hourly timeline'))+'">'+rows.map(r=>{
   const state=r[key]===true?'on':r[key]===false?'':'na';
   return '<i class="'+state+'" title="'+esc(local(r.t,o)+(state==='na'?' · —':state==='on'?' · ●':''))+'"></i>';
  }).join('')+'</div>';
}
function xdays(rows,o){const idx=[0,12,24,36,48,60].filter(i=>rows[i]);return '<div class="xl-days">'+idx.map(i=>'<span style="left:'+(i/Math.max(1,rows.length)*100).toFixed(2)+'%">'+esc(local(rows[i].t,o))+'</span>').join('')+'</div>';}
function xchart(rows,series,o,unit,opt={}){
 const W=760,Ht=250,l=46,r=14,t=24,b=30,n=rows.length,vals=series.flatMap(s=>rows.map(x=>x[s.key])).filter(fin);
 if(!n||!vals.length)return note(tr(o,'Δεν υπάρχουν διαθέσιμες τιμές.','No values available.'));
 let lo=opt.tight?Math.min(...vals):Math.min(0,...vals),hi=Math.max(...vals,fin(opt.thr)?opt.thr:-Infinity);
 const span=hi-lo||1,step=10**Math.floor(Math.log10(span/4)),nice=[1,2,2.5,5,10].map(v=>v*step).find(v=>v>=span/4)||step*10;
 lo=Math.floor(lo/nice)*nice;hi=Math.ceil(hi/nice)*nice;if(hi<=lo)hi=lo+nice;
 const x=i=>l+i/Math.max(1,n-1)*(W-l-r),y=v=>t+(hi-v)/(hi-lo)*(Ht-t-b),end=Ht-b,id='xg'+(++xid),f=(v,d=1)=>fmt(v,d),col0=series[0].color||opt.color||'#4f6bed';
 let g='';for(let v=lo;v<=hi+nice*.001;v+=nice)g+='<line x1="'+l+'" x2="'+(W-r)+'" y1="'+y(v).toFixed(1)+'" y2="'+y(v).toFixed(1)+'" class="g"/><text x="'+(l-8)+'" y="'+(y(v)+4).toFixed(1)+'" text-anchor="end" class="ax">'+esc(f(v,2))+'</text>';
 let flags='';if(opt.flag){let s0=null;for(let i=0;i<=n;i++){const on=i<n&&rows[i][opt.flag]===true;if(on&&s0===null)s0=i;if(!on&&s0!==null){flags+='<rect x="'+(x(s0)-(W-l-r)/Math.max(1,n-1)/2).toFixed(1)+'" y="'+t+'" width="'+(((i-s0)*(W-l-r)/Math.max(1,n-1))).toFixed(1)+'" height="'+(end-t)+'" fill="'+col0+'" opacity=".13" rx="3"/>';s0=null;}}}
 const xt=[0,12,24,36,48,60,n-1].filter((v,i,a)=>v<n&&a.indexOf(v)===i&&(v===n-1?n-1-60>6:true));
 const ax=xt.map((i,j)=>'<line x1="'+x(i).toFixed(1)+'" x2="'+x(i).toFixed(1)+'" y1="'+t+'" y2="'+end+'" class="g v"/><text x="'+x(i).toFixed(1)+'" y="'+(Ht-9)+'" text-anchor="'+(i===0?'start':i===n-1?'end':'middle')+'" class="ax">'+esc(local(rows[i].t,o))+'</text>').join('');
 const seg=s=>rows.map((row,i)=>fin(row[s.key])?((i&&fin(rows[i-1][s.key])?'L':'M')+x(i).toFixed(1)+' '+y(row[s.key]).toFixed(1)):'').join(' ');
 const area=s=>{let d='',run=[];const flush=()=>{if(run.length>1)d+='M'+x(run[0]).toFixed(1)+' '+end+' '+run.map(i=>'L'+x(i).toFixed(1)+' '+y(rows[i][s.key]).toFixed(1)).join(' ')+' L'+x(run[run.length-1]).toFixed(1)+' '+end+' Z ';run=[];};rows.forEach((row,i)=>{if(fin(row[s.key]))run.push(i);else flush();});flush();return d;};
 const defs='<defs>'+series.map((s,k)=>'<linearGradient id="'+id+k+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+(s.color||col0)+'" stop-opacity="'+(k?.12:.38)+'"/><stop offset="1" stop-color="'+(s.color||col0)+'" stop-opacity="0"/></linearGradient>').join('')+'</defs>';
 const layers=series.map((s,k)=>'<path d="'+area(s)+'" fill="url(#'+id+k+')"/><path d="'+seg(s)+'" fill="none" stroke="'+(s.color||col0)+'" stroke-width="'+(k?1.8:2.6)+'" stroke-linejoin="round" stroke-linecap="round"/>').join('');
 let thr='';if(fin(opt.thr)&&opt.thr>=lo&&opt.thr<=hi)thr='<line x1="'+l+'" x2="'+(W-r)+'" y1="'+y(opt.thr).toFixed(1)+'" y2="'+y(opt.thr).toFixed(1)+'" class="thr"/><text x="'+(W-r-4)+'" y="'+(y(opt.thr)-5).toFixed(1)+'" text-anchor="end" class="thr-t">'+esc(tr(o,'κατώφλι ','threshold ')+f(opt.thr,1))+'</text>';
 let peak='';{let pi=-1,pv=-Infinity;rows.forEach((row,i)=>{if(fin(row[series[0].key])&&row[series[0].key]>pv){pv=row[series[0].key];pi=i;}});if(pi>=0&&pv>0){const px=x(pi),py=y(pv),al=px>W-80?'end':px<l+50?'start':'middle';peak='<circle cx="'+px.toFixed(1)+'" cy="'+py.toFixed(1)+'" r="4.5" fill="var(--panel)" stroke="'+col0+'" stroke-width="2.5"/><text x="'+px.toFixed(1)+'" y="'+(py-10).toFixed(1)+'" text-anchor="'+al+'" class="pk" fill="'+col0+'">'+esc(f(pv,1)+' '+unit)+'</text>';}}
 const dots=series.map((s,k)=>'<circle data-xl-dot="'+k+'" r="4" fill="'+(s.color||col0)+'" stroke="var(--panel)" stroke-width="2" opacity="0"/>').join('');
 const data=esc(JSON.stringify({W,l,r,t,end,lo,hi,n,labels:rows.map(row=>({t:local(row.t,o),v:series.map(s=>fin(row[s.key])?f(row[s.key],2)+' '+unit:'—'),y:series.map(s=>fin(row[s.key])?+y(row[s.key]).toFixed(1):null)})),names:series.map(s=>s.label)}));
 return '<figure class="xl-chart" data-xl-chart="'+data+'"><div class="xl-chart-top"><span class="xl-unit">'+esc(unit)+'</span><output data-xl-out aria-live="polite">'+esc(tr(o,'Πέρασε τον κέρσορα πάνω στο γράφημα','Hover the chart for values'))+'</output></div><svg viewBox="0 0 '+W+' '+Ht+'" role="img" aria-label="'+esc(series.map(s=>s.label).join(', '))+'">'+defs+g+ax+flags+thr+layers+peak+'<line data-xl-cur x1="0" x2="0" y1="'+t+'" y2="'+end+'" class="cur" opacity="0"/>'+dots+'<rect data-xl-hit x="'+l+'" y="'+t+'" width="'+(W-l-r)+'" height="'+(end-t)+'" fill="transparent"/></svg>'+(series.length>1||opt.flag?'<figcaption class="xl-legend">'+series.map(s=>'<span><i style="background:'+(s.color||col0)+'"></i>'+esc(s.label)+'</span>').join('')+(opt.flag?'<span><i class="band" style="background:'+col0+'"></i>'+esc(tr(o,'Ώρες φίλτρου','Flagged hours'))+'</span>':'')+'</figcaption>':'')+'</figure>';
}
function xenhance(scope){for(const fig of scope.querySelectorAll('[data-xl-chart]')){if(fig.dataset.xlReady)continue;fig.dataset.xlReady='1';const d=JSON.parse(fig.dataset.xlChart),svg=fig.querySelector('svg'),cur=fig.querySelector('[data-xl-cur]'),out=fig.querySelector('[data-xl-out]'),dots=[...fig.querySelectorAll('[data-xl-dot]')];const show=i=>{i=Math.max(0,Math.min(d.n-1,i));const px=d.l+i/Math.max(1,d.n-1)*(d.W-d.l-d.r),L=d.labels[i];cur.setAttribute('x1',px);cur.setAttribute('x2',px);cur.setAttribute('opacity','1');dots.forEach((c,k)=>{if(L.y[k]===null)c.setAttribute('opacity','0');else{c.setAttribute('cx',px);c.setAttribute('cy',L.y[k]);c.setAttribute('opacity','1');}});out.textContent=L.t+' · '+L.v.map((v,k)=>(d.names.length>1?d.names[k]+' ':'')+v).join(' · ');};const move=e=>{const b=svg.getBoundingClientRect();if(!b.width)return;show(Math.round(((e.clientX-b.left)/b.width*d.W-d.l)/(d.W-d.l-d.r)*(d.n-1)));};svg.addEventListener('pointermove',move);svg.addEventListener('pointerdown',move);}}

const configs={
tornado:{key:'tornado',cols:[['cape','CAPE','J/kg'],['low','ΔV 10m–925hPa','m/s'],['deep','ΔV 10m–500hPa','m/s'],['t925','925 hPa height','m']],thr:{cape:500,low:10,deep:20},rule:'CAPE ≥500 J/kg · ΔV 10m–925hPa ≥10 m/s · ΔV 10m–500hPa ≥20 m/s · 925hPa height >0m',limit:['Δεν είναι πιθανότητα ανεμοστρόβιλου. Οι ισοβαρικές στάθμες δεν είναι ύψη AGL, δεν υπολογίζεται SRH ή περιστροφή.','Not tornado probability. Pressure levels are not AGL heights; no SRH or rotation detection.']},
hail:{key:'hail',cols:[['cape','CAPE','J/kg'],['deep','ΔV 10m–500hPa','m/s'],['freeze','Freezing level','m']],thr:{cape:1000,deep:15},rule:'CAPE ≥1000 J/kg · ΔV ≥15 m/s · freezing level 1000–4000 m',limit:['Ενδεικτική συνύπαρξη συνθηκών· δεν προβλέπει χαλάζι ή διάμετρο κόκκου.','Ingredient screen only; does not predict hail or hailstone size.']},
flood:{key:'flood',cols:[['rain','1h rain','mm'],['r3','3h rain','mm'],['r6','6h rain','mm']],thr:{rain:20,r3:40,r6:60},rule:'1h ≥20 mm OR 3h ≥40 mm OR 6h ≥60 mm',limit:['Φίλτρο έντονου υετού, όχι υδρολογική πρόγνωση. Δεν περιλαμβάνει κορεσμό εδάφους, λεκάνες ή απορροή.','Heavy-rain screen, not a hydrological forecast; excludes soil saturation, catchments and runoff.']},
fire:{key:'fire',cols:[['temp','Temperature','°C'],['rh','Humidity','%'],['wind','Wind','km/h']],thr:{temp:30,rh:30,wind:25},rule:'T ≥30°C · RH ≤30% · wind ≥25 km/h',limit:['Τοπικό φίλτρο θερμού, ξηρού και ανεμώδους καιρού· ΔΕΝ είναι ο καναδικός FWI. Ο επίσημος δείκτης παρέχεται από το EFFIS.','Local hot/dry/windy screen, NOT Canadian FWI. Official index is available from EFFIS.']},
lightning:{key:'thunder',cols:[['cape','CAPE','J/kg'],['rain','Rain','mm'],['code','WMO code','']],rule:'WMO weather code 95–99',limit:['Οι κωδικοί μοντέλου δεν είναι ανίχνευση κεραυνών. Δεν υπάρχει ενσωματωμένη επιβεβαιωμένη ροή strikes· χρησιμοποίησε τις πραγματικές παρατηρήσεις στις πηγές.','Model codes are not lightning detection. No verified integrated strike feed; use actual observations at the sources.']}
};
function diagnostic(host,r,o,k){const c=configs[k];if(!c)return;const hits=r.filter(x=>x[c.key]===true),first=hits[0],known=r.filter(x=>x[c.key]===true||x[c.key]===false).length;host.innerHTML='<section class="xl-hero" style="--c:'+HZ[k]+'"><div class="xl-hero-copy"><p>'+esc(ICON[k]+' '+title(o,k).toUpperCase())+'</p><h3>'+esc(hits.length?tr(o,hits.length+' ώρες πληρούν τα φίλτρα',hits.length+' hours pass the screen'):(known===72?tr(o,'Κανένα ενδεικτικό παράθυρο','No flagged window'):known?tr(o,'Καμία ένδειξη στις ώρες με δεδομένα','No flags in the hours with data'):tr(o,'Ανεπαρκή δεδομένα','Insufficient data')))+'</h3><span>'+esc(first?tr(o,'Πρώτο παράθυρο · ','First window · ')+local(first.t,o):tr(o,'Στις επόμενες 72 ώρες','Within the next 72 hours'))+'</span></div>'+xring(r.filter(x=>x[c.key]!==null).length?hits.length/r.filter(x=>x[c.key]!==null).length:0,HZ[k],known?hits.length+'h':'—')+'<div class="xl-hero-strip">'+xstrip(r,c.key,o,HZ[k])+xdays(r,o)+'</div></section>'+metrics([[tr(o,'Ώρες φίλτρου','Flagged hours'),count(r,c.key),'72h'],[tr(o,'Πρώτο παράθυρο','First window'),first?local(first.t,o):'—',o.labSource||'GFS'],...c.cols.slice(0,2).map(([key,n,u])=>[n,fmt(key==='rh'?min(r.map(x=>x[key])):max(r.map(x=>x[key])))+' '+u,key==='rh'?'min':'max'])])+panel(tr(o,'Κριτήρια και όρια','Screening criteria'),'<strong>'+esc(c.rule)+'</strong>'+note(tr(o,...c.limit)))+'<div class="mo-analytics">'+c.cols.slice(0,3).map(([key,n,u])=>panel(n,xchart(r,[{key,label:n,color:HZ[k]}],o,u,{thr:c.thr?.[key],flag:c.key,color:HZ[k]}))).join('')+'</div>'+panel(tr(o,'Ωριαία ανάλυση','Hourly detail'),table(['Time',...c.cols.map(x=>x[1]),'Screen'],r.filter((x,i)=>i%3===0||x[c.key]).map(x=>[local(x.t,o),...c.cols.map(([key])=>fmt(x[key])),x[c.key]===null?'—':x[c.key]?'YES':'—'])))+(k==='fire'?panel('EFFIS · Fire Weather Index',link('https://forest-fire.emergency.copernicus.eu/apps/effis.csv/',tr(o,'Επίσημος χάρτης FWI','Official FWI map'))):k==='lightning'?panel(tr(o,'Πραγματικοί κεραυνοί','Observed lightning'),'<div class="ml-links">'+link('https://www.lightningmaps.org/','LightningMaps / Blitzortung')+link('https://www.eumetsat.int/real-time-imagery/earth-view','EUMETSAT Lightning Imager')+'</div>'): '');}
async function dust(host,c,current){const o=c.o,d=await get('https://air-quality-api.open-meteo.com/v1/air-quality',{...ll(o),hourly:'dust,pm10,pm2_5',forecast_days:4,timeformat:'unixtime',timezone:'UTC'});if(!current())return;const h=d.hourly||{},r=(h.time||[]).map((t,i)=>({t,dust:val(h,'dust',i),pm10:val(h,'pm10',i),pm25:val(h,'pm2_5',i)})).filter(x=>x.t>=c.now&&x.t<c.now+72*H);host.innerHTML=metrics([['Dust',fmt(max(r.map(x=>x.dust)))+' μg/m³','72h max'],['PM10',fmt(max(r.map(x=>x.pm10)))+' μg/m³','72h max'],['PM2.5',fmt(max(r.map(x=>x.pm25)))+' μg/m³','72h max'],[tr(o,'Ώρες δεδομένων','Data hours'),r.filter(x=>fin(x.dust)).length+'/72','CAMS']])+panel(tr(o,'Συγκέντρωση σκόνης','Dust concentration'),xchart(r,[{key:'dust',label:'Dust',color:HZ.dust},{key:'pm10',label:'PM10',color:'#6b7a90'},{key:'pm25',label:'PM2.5',color:'#e5484d'}],o,'μg/m³'))+note(tr(o,'CAMS / Open-Meteo: πρόγνωση συγκέντρωσης, όχι μέτρηση ή επιβεβαίωση αφρικανικής προέλευσης.','CAMS / Open-Meteo forecast concentration, not observation or confirmed Saharan origin.'));O().enhance(host);xenhance(host);}
async function cyclone(host,c,current){const o=c.o,pts=pressureGrid(o.lat,o.lon),d=await get(forecastProxy,{...base,latitude:pts.map(p=>p.lat.toFixed(2)).join(','),longitude:pts.map(p=>p.lon.toFixed(2)).join(','),hourly:'pressure_msl'});if(!current())return;if(!Array.isArray(d)||d.length!==25)throw Error('Incomplete pressure grid');const times=(d[12]?.hourly?.time||[]).filter(t=>t>=c.now&&t<c.now+72*H).filter((_,i)=>i%6===0);const rr=times.map(t=>({t,points:minima(d,pts,t)})),at=t=>d.map(x=>{const i=x?.hourly?.time?.indexOf(t)??-1;return val(x?.hourly,'pressure_msl',i);}),frames=times.map(t=>({t,v:at(t),m:minima(d,pts,t)})),all=frames.flatMap(f=>f.v).filter(fin),lo=Math.min(...all),hi=Math.max(...all),col=v=>{const p=fin(v)?(v-lo)/((hi-lo)||1):.5;return 'hsl('+(268-228*p).toFixed(0)+' 62% '+(38+p*14).toFixed(0)+'%)';};
 const cells=f=>f.v.map((v,i)=>{const m=f.m.some(p=>p.lat===pts[i].lat&&p.lon===pts[i].lon),mid=i===12;return '<div class="xl-cell'+(m?' min':'')+(mid?' home':'')+'" style="background:'+col(v)+'" title="'+esc(fmt(pts[i].lat,2)+', '+fmt(pts[i].lon,2))+'"><b>'+esc(fin(v)?Math.round(v):'—')+'</b>'+(m?'<i>L</i>':'')+(mid?'<u>'+esc(tr(o,'ΕΣΥ','YOU'))+'</u>':'')+'</div>';}).join('');
 host.innerHTML='<section class="xl-hero" style="--c:'+HZ.cyclone+'"><div class="xl-hero-copy"><p>'+ICON.cyclone+' CYCLONE TRACKER</p><h3>'+esc(rr.some(x=>x.points.length)?tr(o,'Εντοπίστηκαν τοπικά ελάχιστα πίεσης','Local pressure minima detected'):tr(o,'Δεν εντοπίστηκε κέντρο χαμηλής πίεσης','No low-pressure centre detected'))+'</h3><span>'+esc(tr(o,'Πλέγμα 5×5 γύρω από την τοποθεσία σου · βήμα 6 ωρών','5×5 grid around your location · 6-hour steps'))+'</span></div>'+xring(rr.filter(x=>x.points.length).length/Math.max(1,rr.length),HZ.cyclone,rr.filter(x=>x.points.length).length+'/'+rr.length)+'</section>'+panel(tr(o,'Χάρτης πίεσης · 5×5','Pressure field · 5×5'),'<div class="xl-pgrid-wrap"><div class="xl-pgrid" data-xl-pgrid>'+cells(frames[frames.length?0:0]||{v:[],m:[]})+'</div><aside><output data-xl-pout></output><div class="xl-pscale"><span>'+esc(fmt(lo,0))+'</span><i></i><span>'+esc(fmt(hi,0))+' hPa</span></div></aside></div><input type="range" class="xl-slider" min="0" max="'+Math.max(0,frames.length-1)+'" value="0" data-xl-pslide aria-label="'+esc(tr(o,'Ώρα πρόγνωσης','Forecast time'))+'">'+note(tr(o,'Ανεξάρτητα τοπικά ελάχιστα στο εσωτερικό του πλέγματος 5×5 (L). Δεν συνδέονται ως επιβεβαιωμένη τροχιά κυκλώνα.','Independent interior minima of the 5×5 grid (L). Not linked as a confirmed cyclone track.')))+'<details class="mo-detail-box"><summary>'+esc(tr(o,'Αναλυτικά δεδομένα','Detailed data'))+'</summary>'+table(['Time','Lat','Lon','hPa'],rr.flatMap(x=>x.points.length?x.points.map(p=>[local(x.t,o),fmt(p.lat,2),fmt(p.lon,2),fmt(p.p)]):[[local(x.t,o),'—','—','—']]))+'</details>'+go('maps',tr(o,'Χάρτες πίεσης και τάσεις','Pressure maps and trends'));
 const grid=host.querySelector('[data-xl-pgrid]'),sl=host.querySelector('[data-xl-pslide]'),po=host.querySelector('[data-xl-pout]'),upd=()=>{const f=frames[+sl.value];if(!f)return;grid.innerHTML=cells(f);po.textContent=local(f.t,o)+' · '+(f.m.length?f.m.map(p=>'L '+fmt(p.p)+' hPa @ '+fmt(p.lat,1)+', '+fmt(p.lon,1)).join(' · '):tr(o,'χωρίς ελάχιστο','no minimum'));};sl.oninput=upd;upd();}

async function radar(host,c,current){
 const o=c.o,section=document.createElement('section');section.className='mo-panel';section.innerHTML='<header class="mo-panel-head"><div><h2>'+esc(tr(o,'Ραντάρ υετού · παρατηρήσεις','Observed precipitation radar'))+'</h2><p>RainViewer · '+esc(tr(o,'Προηγούμενες λήψεις, όχι πρόγνωση','Past frames, not forecast'))+'</p></div></header><div class="mo-map-tools"><label>'+esc(tr(o,'Λήψη','Frame'))+' <input type="range" min="0" max="0" value="0" data-ml-radar-slider disabled></label><output data-ml-radar-clock>—</output></div><div class="mo-map-host" data-ml-radar-map data-loading="'+esc(tr(o,'Ανάκτηση λήψεων…','Loading frames…'))+'"></div><p class="mo-note" data-ml-radar-status aria-live="polite"></p>';
 host.prepend(section);const mapHost=section.querySelector('[data-ml-radar-map]'),slider=section.querySelector('[data-ml-radar-slider]'),clock=section.querySelector('[data-ml-radar-clock]'),status=section.querySelector('[data-ml-radar-status]');
 try{const [L,res]=await Promise.all([leaflet(),get('https://api.rainviewer.com/public/weather-maps.json',{})]);if(!current()||!mapHost.isConnected)return;const frames=(res.radar?.past||[]).filter(f=>fin(f.time)&&typeof f.path==='string'&&/^\/[a-zA-Z0-9_/-]+$/.test(f.path));if(!frames.length)throw Error('No observed frames');const map=c.radarMap=L.map(mapHost,{scrollWheelZoom:false}).setView([o.lat,o.lon],7);L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:12,attribution:'Tiles © Esri, HERE, Garmin, USGS'}).addTo(map);let layer=null;function show(i){const f=frames[i];if(!f)return;if(layer)map.removeLayer(layer);layer=L.tileLayer('/proxy/rv'+f.path+'/256/{z}/{x}/{y}/2/1_1.png',{opacity:.72,maxNativeZoom:7,maxZoom:12,attribution:'RainViewer'}).addTo(map);clock.textContent=local(f.time,o);status.textContent=tr(o,'Χρόνος παρατήρησης · ','Observation time · ')+local(f.time,o);layer.on('tileerror',()=>{status.textContent=tr(o,'Ορισμένα πλακίδια ραντάρ δεν είναι διαθέσιμα.','Some radar tiles are unavailable.');});}slider.disabled=false;slider.max=String(frames.length-1);slider.value=String(frames.length-1);slider.oninput=()=>show(+slider.value);show(frames.length-1);map.invalidateSize();
 }catch(e){if(current()){mapHost.hidden=true;status.textContent=tr(o,'Δεν φορτώθηκε το ραντάρ: ','Radar unavailable: ')+e.message;}}
}

root.MONOExtremeLab={mount,choose};
})(typeof globalThis==='undefined'?this:globalThis);
