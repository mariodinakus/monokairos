const test=require('node:test'),assert=require('node:assert/strict'),L=require('../extreme-lab.js');
test('unified lab includes previous and new instruments',()=>{for(const k of ['winter','heat','severe','tornado','hail','flood','fire','lightning','cyclone','dust','radar','evolution','championship','storm','archive','global'])assert.ok(L.ids.includes(k));});
test('rain sums do not treat absent data as zero',()=>{assert.equal(L.rolling({p:[4,null,2]},'p',2,3),null);assert.equal(L.rolling({p:[4,3,2]},'p',2,3),9);});
test('pressure minima need complete neighbors and strict interior minimum',()=>{const p=L.pressureGrid(40,23),d=p.map((_,i)=>({hourly:{time:[0],pressure_msl:[i===12?990:1010]}}));assert.equal(L.minima(d,p,0)[0].p,990);d[11].hourly.pressure_msl[0]=null;assert.equal(L.minima(d,p,0).length,0);});
test('missing diagnostics remain unknown',()=>{const r=L.analyze({time:[0],cape:[1500]},0)[0];assert.equal(r.tornado,null);assert.equal(r.hail,null);assert.equal(r.fire,null);assert.equal(r.flood,null);});

const sampleTime = Date.UTC(2026, 11, 4, 9);
const gfs = {hourly:{time:[sampleTime/1000,(sampleTime+14400000)/1000],temperature_2m:[8,10]}};
const json = (body,status=200,headers={}) => new Response(JSON.stringify(body),{status,headers});
const params = {latitude:'40.64',longitude:'22.94'};

test('a throttled proxy falls back to the same GFS query and coalesces refreshes',async()=>{
 const urls=[];
 const load=L.createForecastLoader(params,null,async url=>{
  urls.push(url);
  return url.startsWith('/')?json({},429):json(gfs);
 },()=>sampleTime);
 const pending=load();
 assert.equal(load(true),pending);
 const result=await pending;
 assert.equal(result.stale,false);
 assert.equal(result.rows[0].temp,8);
 assert.deepEqual(urls,[
  '/proxy/mono-forecast?latitude=40.64&longitude=22.94',
  'https://api.open-meteo.com/v1/forecast?latitude=40.64&longitude=22.94'
 ]);
});

test('a failed refresh uses recent saved data and honours the cooldown and expiry',async()=>{
 let time=sampleTime,calls=0;
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const first=L.createForecastLoader(params,storage,async()=>json(gfs),()=>time);
 await first();
 const reopened=L.createForecastLoader(params,storage,async()=>{calls++;return json({},429);},()=>time);
 time+=11*60000;
 assert.equal((await reopened()).stale,true);
 assert.equal((await reopened(true)).at,sampleTime);
 assert.equal(calls,2);
 time+=3*3600000;
 await assert.rejects(reopened(),{status:429});
 assert.equal(calls,4);
});

test('hazard windows split at missing or negative hours and include only the selected range',()=>{
 const hour=3600;
 const rows=[
  {t:0,hail:true,flood:false},
  {t:hour,hail:true,flood:true},
  {t:3*hour,hail:true,flood:null},
  {t:4*hour,hail:false,flood:true},
  {t:5*hour,hail:true,flood:false}
 ];
 const {slots,coverage,windows}=L.hazardSummary(rows,hour,4);
 assert.deepEqual(slots.map(row=>row.t),[hour,2*hour,3*hour,4*hour]);
 assert.deepEqual(coverage.map(({id,known})=>[id,known]),[
  ['tornado',0],['hail',3],['flood',2],['fire',0],['lightning',0]
 ]);
 assert.deepEqual(windows,[
  {id:'hail',start:hour,hours:1},{id:'flood',start:hour,hours:1},
  {id:'hail',start:3*hour,hours:1},{id:'flood',start:4*hour,hours:1}
 ]);
 assert.equal(L.hazardSummary(rows,0,2).windows[0].hours,2);
});


test('primary forecast fallback uses only actual recent hourly fields',()=>{
 const o={fallbackAt:sampleTime,fallbackHourly:gfs.hourly};
 const f=L.fallbackForecast(o,()=>sampleTime);
 assert.equal(f.fallback,true);assert.equal(f.rows[0].temp,8);
 assert.equal(f.rows[0].tornado,null);assert.equal(f.rows[0].hail,null);assert.equal(f.rows[0].flood,null);
 assert.equal(L.fallbackForecast(o,()=>sampleTime+4*3600000),null);
 assert.equal(L.fallbackForecast({...o,fallbackHourly:null},()=>sampleTime),null);
});
