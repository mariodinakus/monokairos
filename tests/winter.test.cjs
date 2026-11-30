const test=require('node:test'),assert=require('node:assert/strict'),W=require('../winter.js');
test('missing snowfall is not zero',()=>{assert.equal(W.sum([0,null]),null);assert.equal(W.sum([0,2]),2);});
test('ensemble probability uses complete members only',()=>{const h={time:[0,3600]};for(let i=0;i<12;i++)h['snowfall_member'+i]=i===11?[null,0]:[i<5?2:0,0];const a=W.ensemble(h,0,3,1);assert.equal(a.n,11);assert.equal(a.prob,5/11);});
test('regional grid is 25 points and north first',()=>{const p=W.grid(40,23);assert.equal(p.length,25);assert.equal(p[12].lat,40);assert.ok(p[0].lat>p[24].lat);});
test('grid missing coverage does not report accumulation',()=>{assert.deepEqual(W.gridValues([{hourly:{time:[0],snowfall:[1]}}],0,0),[null]);});
test('winter days count available frost hours, not missing',()=>{const r=W.windows({time:[0,3600,7200],snowfall:[1,0,0],temperature_2m:[-1,null,3]},0,'UTC')[0];assert.equal(r.frostHours,1);assert.equal(r.tempHours,2);assert.equal(r.snow,1);});
