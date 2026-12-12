'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function loadRoute(name, {read, update, put}) {
  const module={exports:{}};
  const source=fs.readFileSync(path.join(__dirname,'../lib/routes',name+'.js'),'utf8');
  const imports={
    '../server.cjs':{guard:()=>true,coordinates:req=>({lat:40.6401,lon:22.9444,params:new URLSearchParams(req.query)})},
    '../station-rain-learning.cjs':{update,km:()=>0},
    '../station-verify.cjs':{nearestCity:()=>({id:'thessaloniki'}),update,summary:()=>({available:true})},
    '@vercel/blob':{get:read,put}
  };
  vm.runInNewContext(source,{module,require:key=>{if(!(key in imports))throw Error(key);return imports[key];},process:{env:{BLOB_READ_WRITE_TOKEN:'mock'}},console:{error(){}},Date,Response,URLSearchParams,fetch:()=>{throw Error('unexpected weather fetch');}});
  return module.exports;
}
function response(){return {setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;}};}
for(const [name,query] of [['rain-memory','mode=station'],['rain-memory',''],['verify','mode=update'],['verify','']]){
  test(name+' '+query+' fails closed on a suspended store',async()=>{
    let writes=0,updates=0;
    const route=loadRoute(name,{read:async()=>{throw Error('This store has been suspended.');},update:async()=>{updates++;return {available:true};},put:async()=>{writes++;}});
    const res=response();await route({query},res);
    assert.equal(res.code,503);
    assert.equal(res.body.reason,'storage_unavailable');
    assert.equal(updates,0);
    assert.equal(writes,0);
  });
}
for(const [name,query] of [['rain-memory','mode=station'],['verify','mode=update']]){
  test(name+' still initializes genuinely missing data',async()=>{
    let writes=0;
    const route=loadRoute(name,{read:async()=>null,update:async()=>({available:true}),put:async()=>{writes++;}});
    const res=response();await route({query},res);
    assert.equal(res.code,200);
    assert.equal(writes,1);
  });
}
