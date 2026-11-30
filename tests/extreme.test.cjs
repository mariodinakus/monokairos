const test=require('node:test'),assert=require('node:assert/strict'),E=require('../extreme.js');
test('vector shear includes direction and missing fields',()=>{assert.equal(E.shear(36,0,36,0),0);assert.ok(Math.abs(E.shear(36,0,36,180)-20)<1e-8);assert.equal(E.shear(null,0,36,0),null);});
test('CAPE and shear must coincide',()=>{const h={time:[0,3600],cape:[1500,100],wind_speed_10m:[0,0],wind_direction_10m:[0,0],wind_speed_500hPa:[10,90],wind_direction_500hPa:[0,0]};assert.deepEqual(E.stormRows(h,0).map(r=>r.overlap),[false,false]);});
test('heat ensemble excludes incomplete members',()=>{const h={time:Array.from({length:72},(_,i)=>i*3600)};for(let i=0;i<11;i++)h['temperature_2m_member'+i]=Array(72).fill(i===10?null:i<3?40:32);assert.equal(E.heatEnsemble(h,0,40).prob,.3);});
test('partial day cannot count as full hot day',()=>{const r=E.heatDays({time:[0,3600],temperature_2m:[36,40]},0,'UTC')[0];assert.equal(r.run,0);assert.equal(r.hotNight,null);});
test('regional missing data stays null',()=>{assert.equal(E.regionalPoints(40,23).length,25);assert.equal(E.regionalValue({time:[0],cape:[1500]},0,0,'cape'),null);});
