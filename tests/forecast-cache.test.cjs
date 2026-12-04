const test=require('node:test'),assert=require('node:assert/strict');
const {createForecastCache,upstreamError}=require('../lib/forecast-cache.cjs');
test('simultaneous users and refreshes share one upstream request',async()=>{
 let time=0,calls=0;const c=createForecastCache({clock:()=>time});
 const fetcher=async()=>{calls++;return {forecast:1};};
 const r=await Promise.all([c.load('city',fetcher),c.load('city',fetcher),c.load('city',fetcher)]);
 assert.equal(calls,1);assert.equal(r[0].fetchedAt,0);
 time=29*60e3;assert.equal((await c.load('city',fetcher)).stale,false);assert.equal(calls,1);
});
test('rate limit returns dated last good data and blocks repeat requests across cities',async()=>{
 let time=0,calls=0;const c=createForecastCache({clock:()=>time});
 await c.load('a',async()=>42);time=31*60e3;
 const fail=async()=>{calls++;throw Object.assign(Error('429'),{status:429,retryAt:time+10*60e3});};
 const old=await c.load('a',fail);assert.deepEqual(old,{data:42,fetchedAt:0,stale:true});
 await assert.rejects(c.load('b',fail),{status:503});assert.equal(calls,1);
 await c.load('a',fail);assert.equal(calls,1);
 time=7*3600e3;await assert.rejects(c.load('a',fail),{status:503});assert.equal(calls,2);
});
test('Retry-After seconds are preserved',()=>{assert.equal(upstreamError(new Response('',{status:429,headers:{'Retry-After':'120'}}),()=>1000).retryAt,121000);});
