'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),load=p=>fs.readFileSync(path.join(root,p),'utf8');
const fixtures=[
 ['111242','225','Wheaton (MA) WHEATON (MA)', /bgl\/wheaton-ma\.svg/],
 ['2053','2226','Barry Buccaneers', /bgl\/barry\.svg/],
 ['131614','172','Bryant & Stratton-Syracuse Bobcats', /cornellbigred\.com\/images\/logos\/BSCBobcats-Bobcat_200x200\.png/],
 ['2267','62','Hawaiʻi Hilo Vulcans', /bgl\/hawaii-hilo\.svg/]
];
test('Dec. 9 visiting school names use the verified two-ring crests', async()=>{
 const ctx={window:{},document:{readyState:'loading',addEventListener(){}},URL,console,
  fetch:async url=>({ok:true,json:async()=>JSON.parse(load(url.split('?')[0]))})};
 vm.runInNewContext(load('mbb-logo-system.js'),ctx);
 const {MBBLogos}=ctx.window;
 assert.equal(await MBBLogos.ready,true);
 for(const [away,home,name,asset] of fixtures){
  const fixture={day:'2026-12-09',opponentId:home};
  const crest=MBBLogos.byESPN(away,'featured',name,fixture);
  assert.match(crest,asset,name);
  assert.match(crest,/data-ring-count="2"/,name);
  assert.doesNotMatch(crest,/mbb-mark--missing/,name);
  assert.match(MBBLogos.byESPN(away,'featured',name),asset,'reusable exact feed alias');
 }
 assert.doesNotMatch(MBBLogos.byESPN('131669','featured','Bryant & Stratton-Albany Bobcats',
  {day:'2026-12-09',opponentId:'172'}),fixtures[2][3]);
});
