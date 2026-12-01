const test=require('node:test'),assert=require('node:assert/strict'),O=require('../outside-brief.js');
const H=3600e3,now=1e12,row=(i,x)=>({t:now+i*H,temp:10,pop:0,uv:0,isDay:1,gust:20,...x});
test('summary needs enough rows',()=>{assert.equal(O.summarize([row(0)],now),null);assert.ok(O.summarize([row(0),row(1),row(2)],now));});
test('layers by minimum temperature',()=>{assert.equal(O.layer(-2),0);assert.equal(O.layer(5),1);assert.equal(O.layer(30),5);});
test('umbrella and uv tiles',()=>{const s=O.summarize([row(0),row(1,{pop:.7}),row(2,{uv:7})],now),t=O.tiles(s,'en',x=>'t',v=>String(Math.round(v)));assert.match(t[1].v,/umbrella/i);assert.match(t[2].v,/High/);});
test('html is empty without data and escapes',()=>{assert.equal(O.html([],{now}),'');assert.match(O.html([row(0),row(1),row(2)],{now,lang:'el'}),/Πώς θα νιώσεις έξω/);});
