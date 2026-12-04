'use strict';

const {guard,coordinates,bounded,limitedText}=require('../server.cjs');
const {days,members,calculate,ensembleQuery}=require('../../daily-risk.js');
const {createForecastCache,upstreamError,retryResponse}=require('../forecast-cache.cjs');
const cache=createForecastCache({maxEntries:12});

module.exports=async function dailyRisk(req,res){
  if(!guard(req,res))return;
  res.setHeader('Cache-Control','no-store');

  const city=coordinates(req);
  if(!city)return res.status(400).json({error:'Invalid coordinates'});

  const now=Date.now()/1000;
  const at=bounded(city.params,'at',Math.floor(now),now-7200,now+7200);
  const zone=city.params.get('zone')||'UTC';
  let dayList;
  try{
    if(!Number.isInteger(at)||zone.length>64)throw Error('Invalid forecast window');
    dayList=days(at,zone);
  }catch{
    return res.status(400).json({error:'Invalid forecast window'});
  }

  const query=new URLSearchParams(ensembleQuery(city.lat,city.lon));
  try{
    const cached=await cache.load(query.toString(),async()=>{
      const upstream=await fetch('https://ensemble-api.open-meteo.com/v1/ensemble?'+query,{signal:AbortSignal.timeout(18000)});
      if(!upstream.ok)throw upstreamError(upstream);
      const {hourly}=JSON.parse(await limitedText(upstream,4000000));
      if(!hourly?.time?.length||!members(hourly).length)throw Error('Missing ensemble data');
      return hourly;
    });
    const data=calculate(cached.data,dayList);
    res.setHeader('Cache-Control',cached.stale?'no-store':'public, s-maxage=300');
    return res.status(200).json({data,fetchedAt:cached.fetchedAt,stale:cached.stale});
  }catch(error){
    console.warn('Daily risk ensemble unavailable:',error.message);
    return retryResponse(res,error);
  }
};
