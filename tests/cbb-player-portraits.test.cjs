const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('resolver fetches only indexed teams and never crosses team, gender or known athlete id', async () => {
  const data = {
    'index.json': {season:'2026-27',men:['238'],women:[]},
    'men/238.json': {baylorallen:{url:'https://example.edu/allen.jpg',id:'15'}, invalid:{url:'javascript:alert(1)'}}
  };
  const requested=[];
  const ctx={window:{},URL,AbortSignal,fetch:async url=>{
    const key=url.split('2026-27/')[1];requested.push(key);
    return {ok:!!data[key],json:async()=>data[key]};
  }};
  vm.runInNewContext(fs.readFileSync('cbb-player-portraits.js','utf-8'),ctx);
  const p=ctx.window.SLTCBBPlayerPortraits;
  await Promise.all([p.load('men',238),p.load('women',238),p.load('men',238),p.load('men','../../bogus')]);
  assert.deepEqual(requested,['index.json','men/238.json']);
  assert.equal(p.url('men',238,'Baylor Allén',15),'https://example.edu/allen.jpg');
  assert.equal(p.url('men',238,'Baylor Allen',16),'');
  assert.equal(p.url('women',238,'Baylor Allen',15),'');
  assert.equal(p.url('men',999,'Baylor Allen',15),'');
  assert.equal(p.url('men',238,'invalid'),'');
});
