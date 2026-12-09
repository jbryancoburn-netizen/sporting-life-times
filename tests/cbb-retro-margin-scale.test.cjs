const test=require('node:test'),assert=require('node:assert/strict');
require('../mbb-retro.js');const engine=globalThis.MBB_RETRO;
const movement=require('../cbb-gamefile-movement.js');
const historical=[
 {id:'01',date:'2026-12-01',home_id:'sam',away_id:'third',home_score:83,away_score:70},
 {id:'02',date:'2026-12-02',home_id:'den',away_id:'third',home_score:62,away_score:72,neutral:true},
 {id:'03',date:'2026-12-09',home_id:'third',away_id:'fourth',home_score:52,away_score:49}
];
const match={id:'game',date:'2026-12-09',home_id:'den',away_id:'sam',neutral:true};
const teams={away:{id:'sam',name:'Sam Houston'},home:{id:'den',name:'Denver'}};
const opts={baseline:1500,passes:20,homeEdge:100};
test('90 is the first saturated integer; an 11-point pregame line is its own band',()=>{
 assert.equal(engine.maximumImpactMargin,90);
 assert(engine.marginWeight(89)<engine.marginWeight(90));
 assert.equal(engine.marginWeight(90),engine.marginWeight(160));
 assert.deepEqual(movement.scaleBands(11,90).map(x=>x.label),['1–10','11','12–20','21–89','90+']);
 assert.deepEqual(movement.scaleBands(11,90).filter(x=>x.pregame).map(x=>x.label),['11']);
});
test('dense calculations are identical to the model with every integer margin and either winner',()=>{
 const events=[...historical,{...match,home_score:70,away_score:71}];
 const batch=engine.prepareMarginReplay(events,3,opts,['sam','den']);
 for(const homeWon of [true,false])for(let m=1;m<=90;m++){
  const single=engine.calculate([...historical,{...match,home_score:homeWon?70+m:70,away_score:homeWon?70:70+m}],opts);
  const fast=batch(homeWon,m);
  assert.equal(fast.ratings.sam,single.ratings.sam);
  assert.equal(fast.ratings.den,single.ratings.den);
 }
});
test('two-team ranges reproduce the exact anchor, evaluate all 180 outcomes, and preserve inputs',()=>{
 const baseline=engine.calculate(historical,opts).ratings;
 const base={away:Number(baseline.sam.toFixed(3)),home:Number(baseline.den.toFixed(3))};
 const p={events:historical,match,options:opts,places:3,pregame:11,teams,base};
 const original=JSON.stringify(p);let count=0;
 const a=movement.computeScale(p,engine,done=>{count=done;});
 const b=movement.computeScale(p,{calculate:engine.calculate,maximumImpactMargin:engine.maximumImpactMargin});
 assert.deepEqual(a,b);
 assert.equal(count,180);assert.equal(JSON.stringify(p),original);
 const away=a.sides.find(x=>x.winner==='away');
 assert.equal(away.bands.find(x=>x.pregame).away.min,away.bands.find(x=>x.pregame).away.max);
 assert.match(movement.renderScale(a),/Sam Houston wins · Elo change/);
 assert.match(movement.renderScale(a),/90\+/);
});
