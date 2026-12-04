const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const js=fs.readFileSync('d2-basketball.js','utf8');
const css=fs.readFileSync('d2-gamefile.css','utf8');
const markup=fs.readFileSync('d2-game.html','utf8');
const section=js.slice(js.indexOf('function gamefileScore('),js.indexOf('async function init()'));

test('DII dedicated Gamefile uses the same scorebug and verified box loader',()=>{
 assert.match(markup,/d2-gamefile\.css\?v=di-pill-gamefile/);
 assert.match(markup,/d2-boxscore\.js/);
 assert.match(section,/leanLedger:true/);
 assert.match(section,/watermarkArt:rawD2Watermark/);
 assert.match(section,/SLTD2BoxScore\?\.slot/);
 assert.match(section,/game_id_aliases\.includes\(id\)/);
 assert.match(section,/mensPickLine\(pick,away,home\)/);
 assert.doesNotMatch(section,/class="gamefile-box"|game\(g,false\)/);
});

test('Gamefile tabs preserve panel identity and have arrow and end navigation',()=>{
 assert.match(section,/role="tablist"/);
 assert.match(section,/role="tabpanel"/);
 assert.match(section,/aria-controls=/);
 for(const key of ['ArrowRight','ArrowLeft','Home','End'])assert.ok(section.includes("'"+key+"'"));
 assert.match(section,/history\.replaceState/);
 assert.match(css,/\.d2gf-panel\[hidden\]/);
});
