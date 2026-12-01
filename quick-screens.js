/* MONO Quick Screens: 4 tactile pages, backed by the application's actual feeds. */
(function(root){
'use strict';
const fin=Number.isFinite;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const mean=a=>{const v=a.filter(fin);return v.length?v.reduce((x,y)=>x+y,0)/v.length:null;};
const total=a=>a.length&&a.every(fin)?a.reduce((x,y)=>x+y,0):null;
const max=a=>{const v=a.filter(fin);return v.length?Math.max(...v):null;};
function render(data={},screen=0,lang='el'){
 const el=lang!=='en',X=(g,e)=>el?g:e,locale=el?'el-GR':'en-GB';
 const num=(v,d=0)=>fin(v)?v.toLocaleString(locale,{maximumFractionDigits:d}):'—';
 const pct=p=>fin(p)?num(p*100)+'%':'—';
 const hour=t=>fin(t)?new Date(t).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',timeZone:data.zone||'UTC'}):'—';
 const w=data.current||{},f=(data.future||[]).slice(0,24),six=f.slice(0,6);
 const today=data.daily?.[0]||{},tomorrow=data.daily?.[1]||{};
 const obs=data.gauge||null,live=data.live||{kind:'unverified'};
 const mm24=f.length===24?total(f.map(r=>r.amount)):null, mm6=six.length===6?total(six.map(r=>r.amount)):null;
 const cloud6=six.length===6?mean(six.map(r=>r.cloud)):null;
 const cloudWord=fin(cloud6)?cloud6>=80?X('Συννεφιά','Overcast'):cloud6>=45?X('Αρκετά σύννεφα','Mostly cloudy'):X('Αραιή νέφωση','Few clouds'):X('Δεν υπάρχουν στοιχεία','No readings');
 const nearest=live.name?live.name+' · '+num(live.dist,1)+' km · '+hour(live.t):X('Χωρίς πρόσφατο κοντινό σταθμό','No fresh nearby station');
 const liveText=live.kind==='rain'?X('Βρέχει στον κοντινό σταθμό','Raining at nearby station'):
  live.kind==='snow'?X('Χιονίζει στον κοντινό σταθμό','Snow at nearby station'):
  live.kind==='recent_report'?X('Πρόσφατη αναφορά βροχής','Recent rain report'):
  live.kind==='not_reported'?X('Δεν αναφέρεται βροχή','Rain not reported'):
  live.kind==='recent_gauge'?live.wet?X('Έβρεξε την τελευταία ώρα','Rained in the past hour'):X('Καμία βροχή την τελευταία ώρα','No rain over the past hour'):
  X('Δεν υπάρχει κοντινή επιβεβαίωση','No nearby verification');
 const gaugeNote=obs?(obs.name+' · '+(fin(obs.dist)?num(obs.dist,1)+' km · ':'')+
   (obs.type==='Netatmo'?X('κυλιόμενο 24ωρο','rolling 24 hours'):num(obs.covered,0)+'/24 h')):X('Δεν υπάρχει διαθέσιμο βροχόμετρο','No reporting rain gauge');
 const rainSkill=data.rainSkill??null,cloudSkill=data.cloudSkill??null;
 const kp=data.kp?.fresh?data.kp.value:null;
 const tabs=[['🌤',X('Τώρα','Now'),fin(w.temp)?num(Math.round(w.temp))+'°':''],['🌧',X('Έρχεται','Next'),fin(max(six.map(r=>r.pop)))?'☂ '+pct(max(six.map(r=>r.pop))):''],['🌍',X('Γη & ουρανός','Earth & sky'),fin(data.aqi)?'AQI '+num(data.aqi):''],['🎯',X('Αξιοπιστία','Trust'),fin(data.members)?num(data.members)+' '+X('σενάρια','runs'):'']];
 const index=Math.max(0,Math.min(3,Number.isInteger(+screen)?+screen:0));
 const tile=(icon,label,value,note,page,wide=false)=>{
  const asset=['rain','sun','cloud','thermometer','wind','humidity','pressure','uv','snow','sunrise','moon','storm','visibility'].includes(icon)?'icons/'+icon+'.svg':null;
  return '<article class="card qs-tile'+(wide?' qs-wide':'')+'">'+
   '<span class="qs-pict" aria-hidden="true">'+(asset?'<img src="'+asset+'" alt="">':'<span>◈</span>')+'</span>'+
   '<span class="qs-label">'+esc(label)+'</span><strong class="qs-value">'+esc(value)+'</strong>'+
   '<span class="qs-note">'+esc(note||'')+'</span>'+
   (page?'<button type="button" data-action="goto" data-page="'+esc(page)+'" class="qs-link">'+X('Άνοιγμα','Open')+' ↗</button>':'')+'</article>';
 };
 const links=items=>'<div class="qs-shortcuts">'+items.map(([ico,title,page])=>
  '<button type="button" data-action="goto" data-page="'+esc(page)+'" class="qs-shortcut"><span aria-hidden="true">'+ico+'</span><b>'+esc(title)+'</b><span aria-hidden="true">↗</span></button>').join('')+'</div>';
 const headline=(icon,heading,note)=>'<div class="qs-headline"><div class="qs-headline-ico">'+icon+'</div><div><h2>'+esc(heading)+'</h2><p>'+esc(note)+'</p></div></div>';
 const hi=today.hi,lo=today.lo,feels=fin(w.feels)?w.feels:null;
 const rain6=fin(mm6)?mm6:null,popMax=max(six.map(r=>r.pop)),wind=fin(w.wind)?w.wind:null;
 const verdict=rain6!=null&&rain6>=0.2?X('Πάρε ομπρέλα — βροχή τις επόμενες 6 ώρες','Take an umbrella — rain in the next 6 hours'):
  fin(popMax)&&popMax>=.35?X('Πιθανή βροχή· ομπρέλα για ασφάλεια','Rain possible — umbrella to be safe'):
  fin(rain6)?X('Χωρίς βροχή τις επόμενες 6 ώρες','No rain in the next 6 hours'):X('Η πρόγνωση βροχής δεν είναι διαθέσιμη','Rain forecast unavailable');
 const wear=fin(feels??w.temp)?((feels??w.temp)<8?X('Βαρύ μπουφάν','Heavy coat'):(feels??w.temp)<15?X('Ζακέτα ή μπουφάν','Jacket'):(feels??w.temp)<23?X('Ελαφριά ζακέτα','Light layer'):X('Καλοκαιρινά ρούχα','Summer clothes')):'—';
 const uvTxt=fin(data.uv)?(data.uv>=6?X('Αντηλιακό','Sunscreen'):data.uv>=3?X('Γυαλιά ηλίου','Sunglasses'):X('Χαμηλό UV','Low UV')):'—';
 const strip=(()=>{const rs=f.filter(r=>fin(r.temp));if(rs.length<6)return '';
  const W=480,H=96,pad=6,tv=rs.map(r=>r.temp),tmin=Math.min(...tv),tmax=Math.max(...tv),rg=Math.max(2,tmax-tmin),n=rs.length;
  const x=i=>pad+i*(W-2*pad)/(n-1),y=v=>pad+14+(H-2*pad-34)*(1-(v-tmin)/rg);
  const line=rs.map((r,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(r.temp).toFixed(1)).join('');
  const bars=rs.map((r,i)=>fin(r.amount)&&r.amount>0?'<rect x="'+(x(i)-3).toFixed(1)+'" y="'+(H-pad-Math.min(22,r.amount*10)).toFixed(1)+'" width="6" height="'+Math.min(22,Math.max(2,r.amount*10)).toFixed(1)+'" rx="2" class="qs-gbar"/>':'').join('');
  const lab=[0,Math.floor(n/2),n-1].map(i=>'<text x="'+x(i).toFixed(1)+'" y="11" text-anchor="'+(i===0?'start':i===n-1?'end':'middle')+'" class="qs-gtxt">'+hour(rs[i].t)+' · '+num(rs[i].temp)+'°</text>').join('');
  return '<svg class="qs-gstrip" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+X('Θερμοκρασία και βροχή 24 ωρών','24-hour temperature and rain')+'"><path d="'+line+'" class="qs-gline"/>'+bars+lab+'</svg>';})();
 const glance='<section class="qs-hero"><div class="qs-hero-main"><div class="qs-hero-temp">'+(fin(w.temp)?num(Math.round(w.temp)):'—')+'<span>°</span></div><div class="qs-hero-side"><b>'+esc(verdict)+'</b><span>'+
  (fin(hi)&&fin(lo)?X('Σήμερα ','Today ')+num(hi)+'° / '+num(lo)+'°':'')+(feels!=null?' · '+X('αίσθηση ','feels ')+num(Math.round(feels))+'°':'')+'</span></div></div>'+strip+
  '<div class="qs-hero-chips"><span><i>☂</i>'+esc(fin(popMax)?pct(popMax):'—')+'<small>'+X('βροχή 6ω','rain 6h')+'</small></span><span><i>👕</i>'+esc(wear)+'</span><span><i>☀</i>'+esc(uvTxt)+'</span><span><i>≈</i>'+esc(wind!=null?num(wind)+' km/h':'—')+'<small>'+X('άνεμος','wind')+'</small></span></div></section>';
 const screens=[
  ()=>headline(live.kind==='rain'?'🌧️':live.kind==='snow'?'🌨️':'📍',liveText,nearest)+
    '<div class="qs-tiles">'+
    tile('thermometer',X('Θερμοκρασία τώρα','Temperature now'),fin(w.temp)?num(w.temp)+'°C':'—',w.source==='obs'?X('Μέτρηση σταθμού','Station measurement'):X('Εκτίμηση μοντέλου','Model estimate'),'now')+
    tile('rain',X('Βροχή που καταγράφηκε','Recorded rainfall'),obs?num(obs.mm,1)+' mm':'—',gaugeNote,'stations')+
    tile('wind',X('Άνεμος','Wind'),fin(w.wind)?num(w.wind)+' km/h':'—',X('Ριπές','Gusts')+': '+(fin(w.gust)?num(w.gust)+' km/h':'—'),'hourly')+
    tile('cloud',X('Σύννεφα','Clouds'),fin(data.nowCloud)?num(data.nowCloud)+'%':'—',X('Τωρινή εκτίμηση','Current estimate'),'environment')+
    tile('humidity',X('Υγρασία','Humidity'),fin(w.rh)?num(w.rh)+'%':'—',X('Τωρινή ένδειξη','Current conditions'),'environment')+
    tile('pressure',X('Πίεση','Pressure'),fin(w.pres)?num(w.pres)+' hPa':'—',X('Ατμοσφαιρική πίεση','Air pressure'),'environment')+
    '</div>'+links([['☂',X('Βροχή','Rain'),'rain'],['📍',X('Σταθμοί','Stations'),'stations'],['◎',X('Ραντάρ','Radar'),'radar']]),
  ()=>headline('🌦️',X('Οι επόμενες ώρες','The hours ahead'),X('Προβλέψεις, όχι πραγματικές μετρήσεις.','Forecasts, not direct measurements.'))+
    '<div class="qs-tiles">'+
    tile('rain',X('Βροχή 24ώρου','Rain next 24h'),fin(mm24)?num(mm24,1)+' mm':'—',X('Εκτίμηση μοντέλων','Model forecast'),'rain')+
    tile('rain',X('Βροχή 6ώρου','Rain next 6h'),fin(mm6)?num(mm6,1)+' mm':'—',X('Εκτίμηση μοντέλων','Model forecast'),'rain')+
    tile('sun',X('Αύριο','Tomorrow'),fin(tomorrow.hi)?num(tomorrow.hi)+'°C':'—',X('Ελάχιστη','Low')+': '+(fin(tomorrow.lo)?num(tomorrow.lo)+'°C':'—'),'hourly')+
    tile('rain',X('Πιθανότητα βροχής','Rain chance'),pct(max(six.map(r=>r.pop))),X('Μέγιστη στο 6ωρο','Maximum within 6h'),'rain')+
    tile('storm',X('Καταιγίδα','Thunderstorm'),pct(max(f.map(r=>r.pStorm))),X('Μέγιστη ένδειξη 24ώρου','Peak 24h estimate'),'phen')+
    tile('cloud',X('Νέφωση','Cloud cover'),fin(cloud6)?num(cloud6)+'%':'—',cloudWord,'environment')+
    '</div>'+ (data.warning?'<p class="qs-alert">⚠ '+esc(data.warning)+'</p>':'')+
    links([['▱',X('Χάρτες πρόγνωσης','Forecast maps'),'maps'],['⚡',X('Φαινόμενα','Weather events'),'phen'],['◷',X('Ανά ώρα','Hourly'),'hourly']]),
  ()=>headline('🌍',X('Όσα συμβαίνουν γύρω μας','What happens around us'),X('Αέρας, θάλασσα, Ήλιος και ζωντανή Γη.','Air, sea, Sun and the living Earth.'))+
    '<div class="qs-tiles">'+
    tile('sun',X('Ποιότητα αέρα','Air quality'),fin(data.aqi)?'EAQI '+num(data.aqi):'—',X('Όσο μικρότερο τόσο καλύτερα','Lower generally means better'),'environment')+
    tile('uv',X('Δείκτης UV','UV index'),fin(data.uv)?num(data.uv,1):'—',X('Μέγιστη σημερινή πρόγνωση','Today’s forecast maximum'),'environment')+
    tile('cloud',X('Θερμοκρασία θάλασσας','Sea temperature'),fin(data.seaTemp)?num(data.seaTemp,1)+'°C':'—',X('Όπου υπάρχουν δεδομένα','Where data are available'),'environment')+
    tile('wind',X('Ύψος κύματος','Wave height'),fin(data.wave)?num(data.wave,1)+' m':'—',X('Πρόγνωση στη θάλασσα','Marine forecast'),'environment')+
    tile('sun',X('Διαστημικός καιρός','Space weather'),fin(kp)?'Kp '+num(kp,1):'—',X('Παγκόσμια μέτρηση NOAA','Global NOAA measurement'),'space')+
    tile('sunrise',X('Ανατολή','Sunrise'),hour(data.sunrise),X('Τοπική ώρα','Local time'),'environment')+
    '</div>'+links([['◍',X('3D υδρόγειος','3D Earth'),'globe'],['◈',X('Γήινα φαινόμενα','Earth signals'),'earth'],['☄',X('Διάστημα','Space'),'space'],['▦',X('Κλίμα','Climate'),'climate']]),
  ()=>headline('🎯',X('Τα δεδομένα πίσω από τον καιρό','Weather intelligence'),X('Όταν δεν υπάρχουν μετρήσεις, δεν εμφανίζουμε ψεύτικα νούμερα.','Missing measurements are never fabricated.'))+
    '<div class="qs-tiles">'+
    tile('thermometer',X('Μοντέλα σε χρήση','Active models'),fin(data.models)?num(data.models):'—',X('Για την επιλεγμένη τοποθεσία','For this location'),'models')+
    tile('cloud',X('Μέλη ensemble','Ensemble members'),fin(data.members)?num(data.members):'—',X('Πολλαπλά σενάρια','Multiple scenarios'),'models')+
    tile('rain',X('Σφάλμα βροχής','Rain forecast error'),fin(rainSkill)?num(rainSkill,2)+' mm':'—',X('Ιστορικός έλεγχος έναντι ERA5 · mm/ώρα','Held-out ERA5 check · mm/hour'),'lab')+
    tile('cloud',X('Σφάλμα νέφωσης','Cloud forecast error'),fin(cloudSkill)?num(cloudSkill,1)+(el?' π.μ.':' pp'):'—',X('Ποσοστιαίες μονάδες · ERA5','Percentage points · ERA5'),'lab')+
    tile('storm',X('Τοπικές προειδοποιήσεις','Local warnings'),fin(data.warnings)?num(data.warnings):'—',X('Διαθέσιμες επίσημες αναφορές','Available official notices'),'phen')+
    tile('sun',X('Ειδήσεις καιρού','Weather news'),fin(data.news)?num(data.news):'—',X('Διαθέσιμες ειδήσεις','Loaded articles'),'news')+
    '</div>'+links([['≋',X('Μοντέλα','Models'),'models'],['✳',X('Ακρίβεια','Accuracy'),'lab'],['¶',X('Ειδήσεις','News'),'news'],['⊞',X('Πόλεις','Cities'),'cities'],['📍',X('Σταθμοί','Stations'),'stations'],['◷',X('Όλες οι ώρες','Full hourly'),'hourly']])
 ];
 return '<section id="mono-quick" class="qs" aria-label="'+X('Ο καιρός σε τέσσερις οθόνες','Weather in four screens')+'">'+glance+
 '<div class="qs-progress"><span>MONO / SNAPSHOTS</span><b>'+(index+1)+' / 4</b></div>'+
 '<div class="qs-tabs" role="tablist" aria-label="'+X('Οθόνες','Screens')+'">'+tabs.map((tab,i)=>
 '<button type="button" role="tab" aria-selected="'+(index===i)+'" aria-controls="qs-panel" class="'+(index===i?'selected':'')+'" data-action="quickScreen" data-index="'+i+'"><span>'+tab[0]+'</span><b>'+tab[1]+'</b>'+(tab[2]?'<em>'+esc(tab[2])+'</em>':'')+'</button>').join('')+'</div>'+
 '<div id="qs-panel" class="qs-panel" role="tabpanel">'+screens[index]()+'</div>'+
 '<div class="qs-next"><button type="button" data-action="quickScreen" data-index="'+Math.max(0,index-1)+'" '+(index===0?'disabled':'')+' aria-label="'+X('Προηγούμενη οθόνη','Previous screen')+'">‹</button>'+
 '<div class="qs-dots">'+tabs.map((t,i)=>'<button data-action="quickScreen" data-index="'+i+'" aria-label="'+X('Οθόνη','Screen')+' '+(i+1)+'" class="'+(i===index?'on':'')+'"></button>').join('')+'</div>'+
 '<button type="button" data-action="quickScreen" data-index="'+Math.min(3,index+1)+'" '+(index===3?'disabled':'')+' aria-label="'+X('Επόμενη οθόνη','Next screen')+'">›</button></div>'+
 '<p class="qs-disclaimer">'+X('Πηγή κάθε ένδειξης: πραγματικός σταθμός όπου επισημαίνεται, αλλιώς πρόγνωση/δεδομένα της αντίστοιχης ενότητας.','Source: ground stations where labeled, otherwise the linked forecast/data section.')+'</p></section>';
}
root.MONOQuickScreens={render};
if(typeof module!=='undefined'&&module.exports)module.exports={render};
})(typeof window!=='undefined'?window:globalThis);
