'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {indexMenFrozenForecasts,menFrozenPregame,applyMenFrozenPregame}=require('../ncaam-slate.js');
const movement=require('../cbb-gamefile-movement.js');
const archiveRow={id:'espn:401921882',date:'2026-12-07',tipoff_at_utc:'2026-12-08T00:00:00Z',
 away_id:'ncaa:609574',home_id:'ncaa:609577',captured_at_utc:'2026-12-04T09:48:14Z',
 projected_home_margin:-5,home_win_probability:0.379018,venue_verification:'verified_home'};
const archive=predictions=>indexMenFrozenForecasts({season:'2026-27',predictions});
const game={id:'401921882',day:archiveRow.date,date:archiveRow.tipoff_at_utc,kind:'regular',
 phase:'upcoming',home:{canonical:archiveRow.home_id},away:{canonical:archiveRow.away_id},
 neutral:false,site_verified:false,projectedHomeMargin:-11.364,probability:.240224};
const published={model:'retro-clean-slate',starting_elo:1500,parameters:{home_edge:65,passes:1},
 rankings:[{team_id:archiveRow.home_id,team:'Iowa'},{team_id:archiveRow.away_id,team:'Indiana'}]};
test('Indiana–Iowa Movement uses the locked 5 points and verified home court, even if the rolling projection says 11',()=>{
 const calls=[], events=[];
 const engine={calculate(rows){calls.push(...rows);return {games:rows.length,ratings:{}}}};
 const raw=movement.analyse(game,published,events,[],engine,false);
 assert.deepEqual(raw.scenarios,['Indiana wins by 11','Iowa wins by 11']);
 const frozen=menFrozenPregame(game,archive([archiveRow]));
 const selected=applyMenFrozenPregame(game,frozen);
 assert.equal(selected.projectedHomeMargin,-5);
 assert.equal(selected.probability,.379018);
 assert.equal(game.projectedHomeMargin,-11.364);
 for(const phase of ['upcoming','live']){
  const before=calls.length;
  const model=movement.analyse({...selected,phase},published,events,[],engine,false);
  assert.deepEqual(model.scenarios,['Indiana wins by 5','Iowa wins by 5']);
  assert.match(movement.render(model),/same frozen pregame RETRO margin as the Daily Ledger/);
  assert.equal(calls.length-before,2);
  for(const row of calls.slice(before)){
   assert.equal(row.neutral,false);
   assert.equal(Math.abs(row.home_score-row.away_score),5);
  }
 }
});
test('late or mismatched archive rows cannot replace a forecast, and completed games are not changed',()=>{
 const late={...archiveRow,captured_at_utc:'2026-12-08T00:01:00Z'};
 assert.equal(menFrozenPregame(game,archive([late])),null);
 const verified=archive([archiveRow]);
 assert.equal(menFrozenPregame({...game,home:{canonical:'ncaa:123456'}},verified),null);
 const final={...game,phase:'final'};
 assert.equal(applyMenFrozenPregame(final,menFrozenPregame(final,verified)),final);
});
