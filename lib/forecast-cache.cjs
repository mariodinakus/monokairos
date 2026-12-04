'use strict';
// Bounded, per-instance cache. Provider-wide cooldown prevents a request storm across cities.
function createForecastCache({freshMs=30*60e3,maxAgeMs=6*3600e3,cooldownMs=5*60e3,maxEntries=24,clock=Date.now}={}){
 const entries=new Map(),pending=new Map();let blockedUntil=0,failures=0;
 const valid=e=>e&&clock()-e.at<=maxAgeMs;
 const result=(e,stale)=>({data:e.data,fetchedAt:e.at,stale});
 const unavailable=()=>Object.assign(Error('Forecast provider cooling down'),{status:503,retryAt:blockedUntil});
 async function load(key,fetchData){
  const old=entries.get(key);
  if(valid(old)&&clock()-old.at<freshMs)return result(old,false);
  if(pending.has(key))return pending.get(key);
  if(clock()<blockedUntil){if(valid(old))return result(old,true);throw unavailable();}
  if(pending.size>=4){if(valid(old))return result(old,true);throw Object.assign(Error('Forecast requests busy'),{status:503,retryAt:clock()+60000});}
  const job=Promise.resolve().then(fetchData).then(data=>{
   const e={data,at:clock()};entries.delete(key);entries.set(key,e);
   while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
   failures=0;return result(e,false);
  }).catch(error=>{
   failures=Math.min(5,failures+1);
   const delay=error.status===429?cooldownMs*Math.pow(2,failures-1):Math.min(cooldownMs,60000*Math.pow(2,failures-1));
   blockedUntil=Math.max(blockedUntil,clock()+delay,error.retryAt||0);
   if(valid(old))return result(old,true);
   throw unavailable();
  }).finally(()=>pending.delete(key));
  pending.set(key,job);return job;
 }
 return {load};
}
function upstreamError(response,clock=Date.now){
 const value=response.headers.get('Retry-After');
 const retryAt=value?(/^\d+$/.test(value)?clock()+Number(value)*1000:Date.parse(value)):0;
 return Object.assign(Error('Upstream HTTP '+response.status),{status:response.status,retryAt:Number.isFinite(retryAt)?retryAt:0});
}
function retryResponse(res,error){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Retry-After',String(Math.max(60,Math.ceil(((error.retryAt||Date.now()+60000)-Date.now())/1000))));
 return res.status(503).json({error:'Forecast temporarily unavailable'});
}
module.exports={createForecastCache,upstreamError,retryResponse};
