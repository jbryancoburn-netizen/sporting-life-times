'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {normalizeMen,liveEvents,reconcileLive} = require('../ncaam-slate.js');

const day='2026-12-12',date=day+'T17:00:00Z',id='401920897';
const nova={id:'222',name:'Villanova Wildcats',score:'0'};
const wis={id:'275',name:'Wisconsin Badgers',score:'0'};
const registry={teams:[
 {espn_id:'222',id:'ncaa:609509',name:'Villanova'},
 {espn_id:'275',id:'ncaa:609526',name:'Wisconsin'},
]};
const [prematch]=normalizeMen({games:[{id,date,state:'pre',teams:[nova,wis]}]},null,registry);
const prior={...prematch,probability:0.25,projectedHomeMargin:-5.5,projectedAwayScore:72,projectedHomeScore:67};
const event={id,date,status:{type:{state:'in',shortDetail:'Halftime'}},competitions:[{neutralSite:true,competitors:[
 {homeAway:'home',team:{id:'222'},score:'31'},
 {homeAway:'away',team:{id:'275'},score:'29'},
]}]};
const [live]=liveEvents({events:[event]},day,registry);

test('the exact Wisconsin–Villanova neutral fixture goes live with correct score ownership',()=>{
 const [game]=reconcileLive([prior],[live]);
 assert.equal(game.phase,'live');
 assert.deepEqual([game.away.id,game.away.score,game.home.id,game.home.score],['275',29,'222',31]);
 assert.deepEqual([game.probability,game.projectedHomeMargin,game.projectedAwayScore,game.projectedHomeScore],[.75,5.5,67,72]);
 assert.equal(game.neutral,true);
 assert.equal(prior.away.id,'222');
});
test('wrong dates, opponents, and unverified or non-neutral reversals never overwrite',()=>{
 for(const wrong of [{...live,day:'2026-12-13'},{...live,neutral:false},
  {...live,site_verified:false},{...live,away:{...live.away,id:'123'}},{...live,phase:'upcoming'}]){
  assert.equal(reconcileLive([prior],[wrong])[0],prior);
 }
});
test('verified finals are kept, and a reversal cannot roll an in-game score backward',()=>{
 const final={...prior,phase:'final',completed:true};
 assert.equal(reconcileLive([final],[live])[0],final);
 const newer={...prior,phase:'live',away:{...prior.away,score:35},home:{...prior.home,score:29}};
 assert.equal(reconcileLive([newer],[live])[0],newer);
});
