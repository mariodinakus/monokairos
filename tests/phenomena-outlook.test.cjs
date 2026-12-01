const test=require('node:test'),assert=require('node:assert/strict'),O=require('../phenomena-outlook.js');
const H=3600e3,times=Array.from({length:30},(_,i)=>i*H);
const types=['','','light','rain','rain','heavy','',''];
test('episodes group contiguous wet hours and keep the peak',()=>{
 const rows=O.hourly(i=>({precip:i>=2&&i<=5?i:0,snow:0}),s=>s.precip>=5?'heavy':s.precip>=3?'rain':s.precip>=2?'light':'dry',times,0,7);
 const eps=O.episodes(rows);assert.equal(eps.length,1);assert.equal(eps[0].from,2*H);assert.equal(eps[0].to,5*H);assert.equal(eps[0].peak,5);
});
test('missing samples are not treated as dry',()=>{const rows=O.hourly(()=>null,()=>'dry',times,0,3);assert.ok(rows.every(r=>!r.ok));assert.equal(O.episodes(rows).length,0);});
test('approach compares first and last distance',()=>{const d=(a,b)=>Math.abs(a.lon-b.lon);const t={points:[{lon:20},{lon:6}]};assert.equal(O.approach(t,{lon:0},d).closing,true);});
test('html escapes and states uncertainty',()=>{const rows=O.hourly(()=>({precip:0,snow:0}),()=>'dry',times,0,6);const h=O.html({rows,eps:[],tracks:[],city:{name:'<b>X</b>',lat:0,lon:0},lang:'el',zone:'UTC',dir:()=> 'Β',dist:()=>0});assert.doesNotMatch(h,/<b>X<\/b>/);assert.match(h,/όχι ραντάρ/);});
