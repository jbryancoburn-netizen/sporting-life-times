const assert=require('node:assert/strict'),fs=require('node:fs'),{test}=require('node:test');
test('DII ledger and desk pages import the shared DI ring, glass, and scorebug systems',()=>{
 for(const file of ['d2-mens-basketball.html','d2-womens-basketball.html','d2-team.html','d2-game.html']){
  const page=fs.readFileSync(file,'utf8');
  for(const key of ['mbb-logo-system.css','cbb-logo-buttons.js','cbb-logo-buttons.css','cbb-ledger-scorebug.js','cbb-ledger-scorecard.css'])assert.ok(page.includes(key),file+' '+key);
 }
 const js=fs.readFileSync('d2-basketball.js','utf8');
 assert.match(js,/d2-crest mbb-mark mbb-mark--art-flat/);
 assert.match(js,/data-ring-count="2"/);
 assert.match(js,/data-logo-fallback/);
 assert.match(js,/watermarkArt/);
});
