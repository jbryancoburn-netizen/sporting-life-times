'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const model=require('../cbb-retro-live.js');
const NOW=Date.parse('2026-12-09T20:15:06Z');
const game=(women=false, overrides={})=>({
 id:'401925951',day:'2026-12-09',date:'2026-12-09T19:00:00Z',phase:'live',
 status:women?'5:42 - 3rd':'16:06 - 2nd',away:{id:'265',score:37},home:{id:'2692',score:44},
 possession:null,retroLivePrior:.587,...overrides
});
const play=(women=false, patch={})=>({
 id:'401925951122756393',sequenceNumber:'122756393',period:{number:women?3:2},
 clock:{displayValue:women?'5:42':'16:06'},awayScore:37,homeScore:44,
 team:{id:'265'},type:{text:'Lost Ball Turnover'},shortDescription:'Turnover',
 text:'Guard bad pass turnover',scoringPlay:false,scoreValue:0,wallclock:'2026-12-09T20:15:04Z',...patch
});
const preceding=(women=false,patch={})=>play(women,{
 id:'401925951122756390',sequenceNumber:'122756390',type:{text:'Defensive Rebound'},
 shortDescription:'Rebound',text:'Defensive rebound',...patch
});
const source=(women=false,records=[preceding(women),play(women)],options={})=>{
 const [p]=records.slice(-1);
 return {header:{id:'401925951',competitions:[{id:'401925951',date:'2026-12-09T19:00:00Z',
  status:{period:women?3:2,displayClock:women?'5:42':'16:06',type:{
   name:'STATUS_IN_PROGRESS',state:'in',completed:false,...options.phase
  }},
  competitors:[{team:{id:'2692'},homeAway:'home',score:String(p?.homeScore??44)},
   {team:{id:'265'},homeAway:'away',score:String(p?.awayScore??37)}]}]},plays:records};
};
const probability=(card,women)=>model.estimate({home:card.home.score,away:card.away.score,
 prior:card.retroLivePrior,status:card.status,possession:card.possession,women});

test('men and women use the reported same-score turnover without touching frozen pregame',()=>{
 for(const women of [false,true]){
  const original=game(women),s=model.playState(source(women),original,women,NOW);
  const updated=model.withPlayState(original,s,women,NOW);
  assert.equal(updated.retroLivePlay.kind,'turnover');
  assert.equal(updated.possession,'home');
  assert.equal(updated.home.score,original.home.score);assert.equal(updated.away.score,original.away.score);
  assert.equal(updated.retroLivePrior,original.retroLivePrior);
  assert.ok(probability(updated,women)>probability(original,women));
  const opposite=play(women,{team:{id:'2692'}});
  const reversed=model.withPlayState(original,model.playState(source(women,[preceding(women),opposite]),original,women,NOW),women,NOW);
  assert.equal(reversed.possession,'away');
  assert.ok(probability(reversed,women)<probability(original,women));
 }
});
test('official made baskets update the score and probability, not assumed next possession',()=>{
 for(const women of [false,true]){
  const original=game(women),basket=play(women,{team:{id:'2692'},type:{text:'DunkShot'},shortDescription:'+2 Points',text:'Center makes dunk',scoringPlay:true,scoreValue:2,homeScore:46});
  const s=model.playState(source(women,[preceding(women),basket]),original,women,NOW);
  const updated=model.withPlayState(original,s,women,NOW);
  assert.equal(updated.retroLivePlay.kind,'basket');
  assert.equal(updated.home.score,46);assert.equal(updated.possession,null);
  assert.ok(probability(updated,women)>probability(original,women));
 }
});
test('duplicates, invalid score or sides, clock regressions and old possessions fail safely',()=>{
 const original=game(),raw=source(),s=model.playState(raw,original,false,NOW);
 assert.equal(model.acceptPlay(s,model.playState(raw,original,false,NOW + 500)),s);
 assert.equal(model.acceptPlay(s,{...s,progress:s.progress-1,sequence:s.sequence+1}),s);
 assert.equal(model.acceptPlay(s,{...s,home:s.home-1,sequence:s.sequence+1}),s);
 assert.equal(model.acceptPlay(s,{...s,awayId:'other',sequence:s.sequence+1}),s);
 assert.equal(model.withPlayState(original,s,false,NOW+46000).retroLivePlay,undefined);
 const later=game(false,{status:'16:05 - 2nd'});
 assert.equal(model.withPlayState(later,s,false,NOW),later);
 const stale=source(false,[preceding(),play(false,{wallclock:'2026-12-09T20:10:00Z'})]);
 assert.equal(model.playState(stale,original,false,NOW).possession,null);
 const wrong=source();wrong.header.id='505050505';
 assert.equal(model.playState(wrong,original,false,NOW),null);
 const disagree=source();disagree.header.competitions[0].competitors[0].score='43';
 assert.equal(model.playState(disagree,original,false,NOW),null);
 const duplicate=source(false,[preceding(),play(),play(false,{text:'disagree'})]);
 assert.equal(model.playState(duplicate,original,false,NOW),null);
 assert.equal(model.withPlayState(original,null,false,NOW),original);
});
test('fouls, incomplete feeds, halftime and final never claim a play swing',()=>{
 const original=game(), s=model.playState(source(),original,false,NOW);
 const foul=play(false,{type:{text:'Personal Foul'},shortDescription:'Foul'});
 assert.equal(model.playState(source(false,[preceding(),foul]),original,false,NOW).action,null);
 assert.equal(model.playState(source(false,[]),original,false,NOW),null);
 for(const change of [{status:'HALFTIME'}, {phase:'final',status:'FINAL'}]){
  const g=game(false,change);
  assert.equal(model.playState(source(),g,false,NOW),null);
  assert.equal(model.withPlayState(g,s,false,NOW),g);
 }
 const officialHalftime=source(false,[preceding(),play()],{phase:{name:'STATUS_HALFTIME'}});
 assert.equal(model.playState(officialHalftime,original,false,NOW),null);
 assert.equal(model.playState(source(false,[preceding(),play()],{phase:{state:'post',completed:true}}),original,false,NOW),null);
});
test('the live display shows fractional changes and exact complementary values',()=>{
 assert.deepEqual(model.percentages(.523),{home:'52.3',away:'47.7'});
 assert.deepEqual(model.percentages(.524),{home:'52.4',away:'47.6'});
 assert.deepEqual(model.percentages(.5735),{home:'57.4',away:'42.6'});
 assert.deepEqual(model.percentages(.5),{home:'50.0',away:'50.0'});
 assert.deepEqual(model.percentages(.99999),{home:'99.9',away:'0.1'});
 assert.equal(model.percentages(NaN),null);
 assert.equal(model.percentages(-1),null);
});
test('ESPN backfilled sequence numbers do not replace the actual last play or block a later clock',()=>{
 const early=preceding(false,{clock:{displayValue:'16:07'},sequenceNumber:'122756999'});
 const latest=play(false,{sequenceNumber:'122756201'});
 const g=game(),p=model.playState(source(false,[early,latest]),g,false,NOW);
 assert.equal(p.playId,latest.id);assert.equal(p.action,'turnover');assert.equal(p.possession,'home');
 const after={...p,playId:'401925951122756199',sequence:122756199,progress:p.progress+1};
 assert.equal(model.acceptPlay(p,after),after);
 const staleSameClock={...p,playId:'older',sequence:p.sequence+50,wall:p.wall-1};
 assert.equal(model.acceptPlay(p,staleSameClock),p);
});
