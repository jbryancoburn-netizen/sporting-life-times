const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('DII watermarks never use baked or unverified foreground buttons',()=>{
 const official='https://vanguardlions.com/images/logos/site/site.png';
 const renderer=fs.readFileSync('d2-basketball.js','utf8');
 const resolve=vm.runInNewContext('('+renderer.match(/function rawD2Watermark\(t\)\{[^}]+\}/)[0]+')',{state:{watermarks:new Map([['vanguard',official],['vanguard-university',official]])}});
 const raw='https://www.ncaa.com/sites/default/files/images/logos/schools/bgl/gannon.svg';
 const baked='https://example.com/precomposed-crest.png';
 assert.equal(resolve({schedule_logo:baked,slug:'gannon'}),raw);
 assert.equal(resolve({schedule_logo:baked}),'');
 assert.equal(resolve({schedule_logo:raw,slug:'other'}),raw);
 assert.equal(resolve({slug:'../bad'}),'');
 for(const id of ['vanguard','vanguard-university'])assert.equal(resolve({id,schedule_logo:baked}),official);
 assert.equal(resolve({id:'uncurated',schedule_logo:official}),'');
 for(const [start,end] of [['function ledgerGame','function game('],['function game(','function renderLedger'],['function gamefileScore','function gamefileTabs']]){
  const scope=renderer.slice(renderer.indexOf(start),renderer.indexOf(end,renderer.indexOf(start)+1));
  assert.match(scope,/watermarkArt:rawD2Watermark\(t\)/);
 }
 assert.match(renderer,/data-ring-count="2"/);
});
