'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const load=p=>fs.readFileSync(path.join(root,p),'utf8');
test('the SUNY Canton Roos feed name resolves to the verified Stony Brook fixture crest',async()=>{
 const ctx={
  window:{},document:{readyState:'loading',addEventListener(){}},URL,console,
  fetch:async url=>({ok:true,json:async()=>JSON.parse(load(url.split('?')[0]))})
 };
 vm.runInNewContext(load('mbb-logo-system.js'),ctx);
 const {MBBLogos}=ctx.window;
 assert.equal(await MBBLogos.ready,true);
 const crest=(name,day='2026-12-08',opponentId='2619')=>MBBLogos.byESPN('111947','featured',name,{day,opponentId});
 const mark=crest('SUNY Canton Roos');
 assert.match(mark,/https:\/\/www\.ncaa\.com\/sites\/default\/files\/images\/logos\/schools\/bgl\/suny-canton\.svg/);
 assert.match(mark,/data-ring-count="2"/);
 assert.doesNotMatch(mark,/mbb-mark--missing/);
 assert.doesNotMatch(crest('SUNY Canton Roos','2026-12-09'),/suny-canton\.svg/);
 assert.doesNotMatch(crest('SUNY Canton Roos','2026-12-08','159'),/suny-canton\.svg/);
 assert.doesNotMatch(crest('SUNY Cobleskill Fighting Tigers'),/suny-canton\.svg/);
});
