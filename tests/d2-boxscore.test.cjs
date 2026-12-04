const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const box = require('../d2-boxscore.js');

const match={id:'g-123',date:'2026-12-02',gender:'men',away:'away',home:'home',away_score:78,home_score:81,
 awayName:'Away & Co',homeName:'Home School'};
const final={...match,verified:true,status:'final'};
const record={id:'g-123',date:'2026-12-02',away:'away',home:'home',away_score:78,home_score:81,
 away_stats:{points:78,fgm:29,fga:54},home_stats:{points:81},official_url:'https://www.ncaa.com/game/1234',
 away_players:[{name:'Sam <Away>',points:4,minutes:'12:30',fgm:2,fga:2}],home_players:null};
function shard(overrides={}){
 return {schema:1,division:'II',season:'2026-27',gender:'men',date:'2026-12-02',games:{'g-123':record},...overrides};
}

test('box score lookup rejects incorrect edition, partition, identifier, team, scores and totals',()=>{
 assert.equal(box.lookup(shard(),match),record);
 for(const opt of [{schema:2},{gender:'women'},{division:'I'},{season:'2025-26'},{date:'2026-12-03'}]){
  assert.equal(box.lookup(shard(opt),match),null);
 }
 for(const opt of [{id:'g-999'},{home:'other'},{away_score:77},{home_stats:{points:82}}]){
  assert.equal(box.lookup(shard({games:{'g-123':{...record,...opt}}}),match),null);
 }
});

test('only verified, dated finals can create an archive fetch slot',()=>{
 const slot=box.slot(final,{name:'Away <b>',slug:'away'},{name:'Home',slug:'home'},'men');
 assert.match(slot,/data-d2-boxscore=/);
 assert.match(slot,/Away &lt;b&gt;/);
 for(const opt of [{status:'live'},{verified:false},{date:'../x'},{away_score:-1},{home_score:78}]){
  assert.equal(box.slot({...final,...opt},{},{},'men'),'');
 }
});

test('team and player displays distinguish missing stats from zeros and escape names and sources',()=>{
 const html=box.render(record,match);
 assert.match(html,/Verified Box Score/);
 assert.match(html,/Away &amp; Co/);
 assert.match(html,/Sam &lt;Away&gt;/);
 assert.match(html,/29–54<\/td><td>—/);
 assert.match(html,/2–2/);
 assert.match(html,/12:30/);
 assert.match(html,/Verified player totals are not available/);
 assert.match(html,/<a href="https:\/\/www\.ncaa\.com\/game\/1234"/);
 assert.doesNotMatch(box.render({...record,official_url:'javascript:alert(1)'},match),/href="(?:javascript:|https?:)/i);
 const disjoint=box.render({...record,home_stats:{points:81,ast:0}},match);
 assert.match(disjoint,/Assists<\/th><td>—<\/td><td>0<\/td>/);
});

test('all DII edition entry points load the shared verified box implementation before their renderer',()=>{
 for(const file of ['d2-mens-basketball.html','d2-womens-basketball.html','d2-team.html','d2-game.html']){
  const html=fs.readFileSync(file,'utf8');
  assert.match(html,/d2-boxscore\.css\?v=verified-d2-boxes/);
  assert.match(html,/d2-boxscore\.js\?v=verified-d2-boxes[^]*d2-basketball\.js\?v=[\w-]+/);
 }
});
