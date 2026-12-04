const assert = require('node:assert/strict');
const test = require('node:test');
require('../mbb-retro.js');
const {calculate} = globalThis.MBB_RETRO;

test('a lopsided season can move ratings past both former limits', () => {
 const fixtures=Array.from({length:24}, (_,i)=>'opponent-'+i).flatMap(id=>[
  {home_id:'winner',away_id:id,home_score:105,away_score:48,neutral:true},
  {home_id:id,away_id:'loser',home_score:105,away_score:48,neutral:true}
 ]);
 const out=calculate(fixtures,{baseline:1500,passes:160});
 assert.equal(out.games,fixtures.length);
 assert.ok(out.ratings.winner > 1900);
 assert.ok(out.ratings.loser < 1100);
 assert.ok(Object.values(out.ratings).every(Number.isFinite));
 assert.ok(Math.abs(out.ratings.winner + out.ratings.loser - 3000) < 1e-8);
});

test('equal neutral results stay at 1500; game order does not change the solution', () => {
 const games=[{home_id:'a',away_id:'b',home_score:80,away_score:60,neutral:true},
              {home_id:'b',away_id:'a',home_score:80,away_score:60,neutral:true}];
 assert.deepEqual(calculate(games).ratings,{a:1500,b:1500});
 assert.deepEqual(calculate(games).ratings,calculate(games.slice().reverse()).ratings);
});
