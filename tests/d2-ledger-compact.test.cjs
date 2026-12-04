const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('compact DII Ledger is scoped to scoreboard cards, keeps disclosures and moves Gamefile into the same top line',()=>{
 const js=fs.readFileSync('d2-basketball.js','utf8');
 const css=fs.readFileSync('d2-ledger-compact.css','utf8');
 assert.match(js,/leanD2=page==='home'&&desk==='scores'&&!conferenceCard/);
 assert.match(js,/d2-ledger-topline.*header.*d2-ledger-gamefile/);
 assert.match(js,/sl-game-expansion ledger26-expand/);
 assert.match(js,/leanD2&&final\?status:''/);
 assert.match(css,/\[data-d2-ledger-compact\][^{]+\.sl-game-expansion\{margin:0\}/);
 assert.doesNotMatch(css,/--ledger26-crest-size:|--mbb-size:/);
 for(const league of ['mens','womens']){
  assert.match(fs.readFileSync('d2-'+league+'-basketball.html','utf8'),/d2-ledger-compact\.css\?v=short-scorebugs/);
 }
});
