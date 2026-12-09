'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const model=require('../cbb-retro-live');
const {audit}=require('../cbb-retro-live-audit');
const originalEstimate=(config)=>{ // Existing score/clock/possession formula.
 const {status,away,home,prior,possession,women}=config;
 const [,min,sec,period]=status.match(/(\d+):(\d+) - (\d)(?:st|nd|rd|th)/);
 const remaining=((women?4:2)-Number(period))*(women?600:1200)+Number(min)*60+Number(sec);
 const fraction=remaining/2400;
 const p=Math.max(.005,Math.min(.995,prior));
 const margin=home-away+(possession==='home'?.55:possession==='away'?-.55:0);
 return Math.max(.01,Math.min(.99,1/(1+Math.exp(-(Math.log(p/(1-p))*Math.sqrt(fraction)+
  margin/Math.max(.9,7*Math.sqrt(fraction)))))));
};

function capture(label){
 const packet=structuredClone(require('./fixtures/retro-live-audit-'+label+'.json'));
 const {rows,...raw}=packet;
 raw.plays=rows.map(([id,sequenceNumber,period,clock,typeId,typeText,awayScore,homeScore,teamId,
  scoreValue,scoringPlay,text,wallclock,athlete])=>({id,sequenceNumber,period:{number:period},
   clock:{displayValue:clock},type:{id:typeId,text:typeText},awayScore,homeScore,
   team:teamId?{id:teamId}:undefined,scoreValue,scoringPlay,text,wallclock,
   participants:athlete?[{athlete:{id:athlete}}]:undefined}));
 const women=label.startsWith('women'),m=raw.header.competitions[0];
 const game={id:m.id,date:m.date,status:m.status.type.shortDetail,phase:m.status.type.completed?'final':'live',retroLivePrior:.61};
 for(const t of m.competitors)game[t.homeAway]={id:t.team.id,score:t.score};
 const now=Date.parse(raw.plays.at(-1).wallclock)+1000;
 return {raw,m,game,now,women};
}
const from=({raw,game,now,women},extra={})=>audit(raw,game,women,{now,...extra}).explanation;
const expectTelescope=a=>{
 assert.ok(a);
 const tenth=n=>Math.round(n*10);
 assert.equal(tenth(a.score)+tenth(a.clockChange)+tenth(a.possession??0),tenth(a.total));
 assert.equal(tenth(a.after)-tenth(a.prior),tenth(a.total));
};

test('attribution adds up in display tenths; scores, time and possession use exactly the existing coefficients',()=>{
 const before={status:'6:43 - 2nd',home:61,away:62,possession:'away'};
 const after={status:'6:28 - 2nd',home:63,away:62,possession:'home'};
 const opts={prior:.61,women:false};
 const a=model.attribution(before,after,opts),away=model.attribution(before,after,{...opts,focus:'away'});
 expectTelescope(a);
 expectTelescope(away);
 assert.equal(a.after,Number(model.percentages(model.estimate({...after,...opts})).home));
 assert.equal(a.prior,Number(model.percentages(model.estimate({...before,...opts})).home));
 assert.equal(a.score,-away.score);
 assert.equal(a.clockChange,-away.clockChange);
 assert.equal(a.possession,-away.possession);
 assert.equal(a.total,-away.total);
 assert.equal(a.possessionKnown,true);
 assert.ok(a.score>0);
 assert.ok(a.possession>0);
 for(const women of [false,true])for(const prior of [.05,.5,.61,.95])for(const possession of [null,'away','home']){
  const input={...after,prior,women,possession};
  assert.equal(model.estimate(input),originalEstimate(input));
 }
});
test('model preserves fractional game clock seconds without changing integer-clock estimates',()=>{
 const base={home:72,away:72,prior:.85,women:true};
 const whole=model.estimate({...base,status:'0:03 - 4th'});
 assert.equal(whole,originalEstimate({...base,status:'0:03 - 4th'}));
 assert.equal(model.estimate({...base,status:'0:03.0 - 4th'}),whole);
 const fractional=model.estimate({...base,status:'0:03.9 - 4th'});
 assert.ok(fractional>whole);
 assert.notEqual(model.percentages(whole).home,model.percentages(fractional).home);
 assert.equal(model.estimate({...base,status:'0:63.9 - 4th'}),null);
});
test('missing possession is not asserted, and expiry is identified rather than filed under score or clock',()=>{
 const before={status:'4:20 - 3rd',away:47,home:49,possession:'away'};
 const after={status:'4:19 - 3rd',away:47,home:49};
 const opts={women:true,prior:.46};
 const change=model.attribution(before,after,opts);
 expectTelescope(change);
 assert.equal(change.score,0);
 assert.equal(change.possessionKnown,false);
 assert.ok(change.possession>0);
 assert.match(change.possessionReason,/expired.*unknown/);
 assert.equal(model.attribution({...before,possession:null},after,opts).possession,null);
});
test('captured mixed-gender replays expose exact observable swing components and neutral baselines',()=>{
 const men=capture('mens-401925951'),women=capture('womens-401920011');
 const a=from(men),b=from(women);
 for(const x of [a,b]){
  assert.equal(x.state,'verified');assert.equal(x.modelId,model.modelId);
  assert.equal(x.baseline.beforeTip,61);assert.equal(x.baseline.priorKnown,true);
  assert.equal(x.possessionKnown,false);assert.equal(x.baseline.scoreClock,x.baseline.live);
  assert.ok(x.timelineComplete&&x.timeline.length>100);
  assert.ok(x.timeline.every((p,i)=>!i||p.pos>=x.timeline[i-1].pos));
  assert.ok(x.timeline.every(p=>Math.round((p.away+p.home)*10)===1000));
  assert.ok(x.timeline.every(p=>p.away>0&&p.away<100&&p.home>0&&p.home<100));
  expectTelescope(x.latest);
 }
 assert.equal(a.latest.text,'Gavin Lowe makes 11-foot pullup jump shot');
 assert.deepEqual([a.latest.prior,a.latest.after,a.latest.score,a.latest.possession],[80.2,86.4,6.2,null]);
 assert.equal(b.latest.playId,'401920011122756378');
 assert.deepEqual([b.latest.prior,b.latest.after,b.latest.clockChange,b.latest.possession],[83.5,85.3,0.1,1.7]);
 const followed=b.timeline.findIndex(p=>p.playId===b.latest.playId);
 assert.equal(b.timeline[followed+1].clock,'6:09'); // same-clock steal doesn't create a fake counter-swing
 const away=from(men,{focus:'away'});
 assert.equal(away.focus,'away');
 assert.equal(away.baseline.beforeTip,39);
 assert.equal(away.latest.score,-a.latest.score);
});
test('changing a later scoreboard or possession never rewrites known earlier probabilities',()=>{
 const context=capture('womens-401920011');
 const original=from(context);
 const before=structuredClone(context);
 const event=before.raw.plays.findIndex(p=>p.id===original.latest.playId);
 before.raw.plays=before.raw.plays.slice(0,event+1);
 const play=before.raw.plays.at(-1);
 play.wallclock=new Date(before.now-1000).toISOString();
 before.m=before.raw.header.competitions[0];
 before.m.status.displayClock=play.clock.displayValue;
 for(const side of ['away','home']){
  before.game[side].score=play[side+'Score'];
  before.m.competitors.find(c=>c.homeAway===side).score=play[side+'Score'];
 }
 before.game.status=play.clock.displayValue+' - 3rd';
 const partial=from(before);
 assert.equal(partial.possessionKnown,true);
 assert.equal(partial.baseline.live,partial.timeline.at(-1).home);
 assert.deepEqual(partial.timeline,original.timeline.slice(0,partial.timeline.length));
 const other=structuredClone(context);
 other.game.possession='away';
 const withBoard=from(other);
 assert.equal(withBoard.possessionKnown,true);
 assert.equal(withBoard.possessionReason,'Matched live scoreboard reports possession.');
 assert.notEqual(withBoard.baseline.live,original.baseline.live);
 assert.deepEqual(withBoard.timeline.slice(0,-1),original.timeline);
});
test('finals do not leak their outcome into the model, and unavailable pregame/feeds are labeled',()=>{
 const context=capture('mens-401923326');
 context.game.retroLivePrior=null;
 const a=from(context);
 assert.equal(a.baseline.beforeTip,null);assert.equal(a.baseline.priorKnown,false);
 assert.equal(a.timelineComplete,false);
 assert.match(a.reason,/corrected/);
 assert.ok(a.timeline.every(p=>p.home>=1&&p.home<=99));
 assert.equal(a.possessionKnown,false);assert.equal(a.baseline.scoreClock,a.baseline.live);
 const live=capture('womens-401920011');
 assert.equal(from(live,{now:live.now+120000}).state,'unavailable');
 assert.match(from(live,{now:live.now+120000}).reason,/delayed/i);
 const broken=structuredClone(live);
 broken.raw.plays.push({...broken.raw.plays.at(-1),text:'conflict'});
 assert.equal(from(broken).state,'unavailable');
});
