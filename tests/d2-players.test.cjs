const test=require('node:test'),assert=require('node:assert/strict');
const player=require('../d2-players.js'),box=require('../d2-boxscore.js');

test('DII player archive must match edition, season, team shard, and unique identity',()=>{
 const row={id:'sam-smith',name:'Sam Smith',team_id:'away'};
 const payload={schema:1,division:'II',season:'2026-27',gender:'women',team_id:'away',players:[row]};
 assert.deepEqual(player.rowList(payload,'women','away'),[row]);
 assert.equal(player.rowList(payload,'men','away'),null);
 assert.equal(player.rowList(payload,'women','home'),null);
 assert.equal(player.rowList({...payload,players:[row,row]},'women','away'),null);
 assert.equal(player.pick([row],null,' sam  smith '),row);
 assert.equal(player.pick([row],null,'sam'),null);
 assert.equal(player.pick([row,{...row,id:'second'}],null,'Sam Smith'),null);
 assert.equal(player.pick([row],'sam-smith',null),row);
});

test('stat formatting retains real zeroes without inventing missing lines',()=>{
 assert.equal(player.stat({},'points'),'—');assert.equal(player.stat({points:0},'points'),'0');
 assert.equal(player.stat({orb:1.4},'orb',true),'1.4');
 assert.equal(player.stat({fgm:2,fga:5},'fg'),'2–5');
 assert.equal(player.stat({fgm:2},'fg'),'—');
 assert.equal(player.shotPct({tpm:2,tpa:5},'three'),'40.0%');
 assert.equal(player.shotPct({ftm:0,fta:0},'ft'),'—');
 assert.equal(player.portrait('javascript:alert(1)'),'');
 assert.equal(player.portrait('assets/../private.png'),'');
 assert.equal(player.portrait('https://user:secret@example.org/photo.png'),'');
 assert.equal(player.portrait('assets/roster/photo.webp'),'assets/roster/photo.webp');
});

test('player navigation is season-edition scoped and links from verified box rows',()=>{
 assert.equal(player.playerHref('women','home','one'),'d2-players.html?gender=women&team=home&player=one');
 const game={id:'sample',date:'2026-12-04',away:'away',home:'home',away_score:59,home_score:60,
  away_stats:{points:59},home_stats:{points:60},away_players:[{name:'Alex O’Reilly'}],home_players:[]};
 const markup=box.render(game,{away:'away',home:'home',awayName:'Away',homeName:'Home',gender:'women'});
 assert.match(markup,/href="d2-players\.html\?gender=women&amp;team=away&amp;name=Alex\+O%E2%80%99Reilly"/);
});
