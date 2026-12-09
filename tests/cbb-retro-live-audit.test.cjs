'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {audit}=require('../cbb-retro-live-audit.js');

function captured(label){
 const source=require('./fixtures/retro-live-audit-'+label+'.json');
 const raw=structuredClone(source),m=raw.header.competitions[0];
 raw.plays=raw.rows.map(([id,sequenceNumber,period,clock,type,text,awayScore,homeScore,team,
  scoreValue,scoringPlay,description,wallclock,athlete])=>
  ({id,sequenceNumber,period:{number:period},clock:{displayValue:clock},type:{id:type,text},awayScore,homeScore,
    team:team?{id:team}:undefined,scoreValue,scoringPlay,text:description,wallclock,
    participants:athlete?[{athlete:{id:athlete}}]:undefined}));
 const game={id:m.id,date:m.date,phase:m.status.type.completed?'final':'live',status:m.status.type.shortDetail};
 for(const t of m.competitors)game[t.homeAway]={id:t.team.id,score:t.score};
 const women=label.startsWith('women');
 const now=Date.parse(raw.plays.at(-1).wallclock)+1000;
 return {raw,game,women,now,m};
}

const men='mens-401925951',women='womens-401920011';

test('actual D-I men: recent scoring, turnovers and player foul trouble reflect the matchup, not header defaults',()=>{
 const {raw,game,m,now}=captured(men);
 const result=audit(raw,game,false,{now});
 assert.equal(m.competitors[0].fouls.teamFoulsCurrent,0); // known false default
 assert.equal(result.state,'current');
 assert.equal(result.asOf,Date.parse('2026-12-09T20:15:06Z'));
 assert.deepEqual(result.score,{away:37,home:44});
 assert.equal(result.latest.text,'Foul on Augustine Ekwe.');
 assert.deepEqual(result.recent,{durationSeconds:180,away:{points:4,turnovers:2},home:{points:2,turnovers:2}});
 assert.deepEqual(result.trajectory.away,{margin:-7,bestLead:0,worstDeficit:13});
 assert.deepEqual(result.fouls.home,{committed:5,bonus:'none',players:[{name:'Augustine Ekwe',committed:4}]});
 assert.equal(result.fouls.away.committed,1);
 assert.equal(result.fouls.scope,'H2');
});

test('actual D-I women: Q3 count resets, incorrect DOUBLE placeholder ignored, and clock order beats backfill sequence',()=>{
 const {raw,game,m,now}=captured(women);
 assert.equal(m.competitors[0].fouls.bonusState,'DOUBLE'); // contradicted by reconciled PBP
 assert.ok(raw.plays.some((p,i)=>i&&Number(p.sequenceNumber)<Number(raw.plays[i-1].sequenceNumber)));
 const result=audit(raw,game,true,{now});
 assert.equal(result.state,'current');
 assert.equal(result.periodLabel,'Q3');
 assert.equal(result.latest.text,'Southern Illinois Defensive Rebound.');
 assert.deepEqual(result.recent,{durationSeconds:180,away:{points:3,turnovers:1},home:{points:0,turnovers:0}});
 assert.deepEqual(result.run,{side:'away',points:3});
 assert.deepEqual(result.trajectory.away,{margin:-6,bestLead:4,worstDeficit:9});
 assert.deepEqual(result.fouls.away,{committed:2,bonus:'none',players:[]});
 assert.deepEqual(result.fouls.home,{committed:0,bonus:'none',players:[]});
 assert.equal(result.possession,null);
});

test('actual D-I finals: correctly apply two-shot thresholds and withhold incomplete trajectory',()=>{
 const menEnd=captured('mens-401923326');
 const a=audit(menEnd.raw,menEnd.game,false,{now:menEnd.now});
 assert.equal(a.state,'ended');
 assert.equal(a.fouls.away.bonus,'two-shots');
 assert.equal(a.fouls.home.committed,11);
 assert.equal(a.possession,null);
 assert.equal(a.trajectory,null); // source score jumps on two non-scoring rows
 const womenEnd=captured('womens-401918471');
 const b=audit(womenEnd.raw,womenEnd.game,true,{now:womenEnd.now});
 assert.equal(b.state,'ended');
 assert.equal(b.fouls.scope,'Q4');
 assert.equal(b.fouls.away.committed,5);
 assert.equal(b.fouls.home.bonus,'two-shots');
 assert.equal(b.trajectory,null);
});

test('duplicate replay updates do not double count; conflicts fail closed',()=>{
 const {raw,game,now}=captured(men);
 const p=raw.plays.find(x=>x.type.text==='PersonalFoul'&&x.period.number===2);
 raw.plays.splice(raw.plays.indexOf(p),0,structuredClone(p));
 assert.equal(audit(raw,game,false,{now}).fouls.home.committed,5);
 const dup=structuredClone(p);
 dup.text='Foul on a different player.';
 raw.plays.push(dup);
 assert.match(audit(raw,game,false,{now}).reason,/conflicting copies/);
});

test('reversed packets produce the same audit; unmatched, stale or regressed data is withheld',()=>{
 const {raw,game,now}=captured(women);
 const expected=audit(raw,game,true,{now});
 raw.plays.reverse();
 assert.deepEqual(audit(raw,game,true,{now}),expected);
 assert.equal(audit(raw,game,true,{now:now+120000}).state,'stale');
 const offClock={...game,status:'5:37 - 3rd'};
 assert.equal(audit(raw,offClock,true,{now}).state,'stale');
 assert.equal(audit(raw,{...game,home:{...game.home,score:37}},true,{now}).state,'stale');
 assert.equal(audit(raw,{...game,id:'123'},true,{now}).state,'unavailable');
 assert.equal(audit(raw,game,false,{now}).state,'unavailable');
 raw.header.competitions[0].status.type.state='post';
 assert.equal(audit(raw,game,true,{now}).state,'stale');
});

test('ambiguous technical fouls and mismatched team totals suppress bonus but not known score context',()=>{
 const {raw,game,now}=captured(women);
 const group=raw.boxscore.teams[0];
 group.statistics.find(s=>s.name==='technicalFouls').displayValue='1';
 assert.equal(audit(raw,game,true,{now}).fouls,null);
 assert.ok(audit(raw,game,true,{now}).recent);
 group.statistics.find(s=>s.name==='technicalFouls').displayValue='0';
 group.statistics.find(s=>s.name==='fouls').displayValue='9';
 assert.equal(audit(raw,game,true,{now}).fouls,null);
});

test('recent known score can still be reported when older sequence is missing; no full-game trajectory or bonus',()=>{
 const {raw,game,now}=captured(men);
 raw.plays=raw.plays.filter(x=>x.period.number===2);
 const result=audit(raw,game,false,{now});
 assert.equal(result.state,'current');
 assert.equal(result.trajectory,null);
 assert.equal(result.fouls,null);
 assert.ok(result.recent);
});

test('a reported steal/turnover confirms possession, while the following shot erases the inference',()=>{
 const {raw,game,now,m}=captured(men);
 const play=raw.plays.findLastIndex(p=>p.type.text==='Steal');
 raw.plays=raw.plays.slice(0,play+1);
 const last=raw.plays.at(-1);
 last.wallclock=new Date(now-1000).toISOString();
 m.status.displayClock=last.clock.displayValue;
 game.status=last.clock.displayValue+' - 2nd';
 for(const side of ['away','home']){
  game[side].score=last[side+'Score'];
  m.competitors.find(x=>x.homeAway===side).score=last[side+'Score'];
 }
 assert.deepEqual(audit(raw,game,false,{now}).possession,{side:'home',reason:'Latest reported steal and turnover'});
 assert.equal(audit(raw,game,false,{now:now+50000}).possession,null);
});

function bonusPacket(women){
 const base=captured(women?'womens-401920011':'mens-401925951'),{raw,game,now,m}=base;
 const period=women?5:3,length=women?'10:00':'20:00',prior=women?4:2;
 const build=(p,c,team,kind,i)=>({id:String(100+i),sequenceNumber:String(100+i),period:{number:p},clock:{displayValue:c},
  type:{text:kind?'PersonalFoul':'Jumpball',id:kind?'519':'615'},
  text:kind?'Foul on Example Player.':'Start period',homeScore:0,awayScore:0,
  team:team?{id:team}:undefined,wallclock:new Date(now-2000).toISOString()});
 const plays=[];
 for(let p=1;p<=prior;p++)plays.push(build(p,length,null,false,plays.length));
 const needed=women?4:6;
 for(let i=0;i<needed;i++)plays.push(build(prior,'8:00',game.home.id,true,plays.length));
 plays.push(build(period,'4:10',game.home.id,true,plays.length));
 raw.plays=plays;
 game.status='4:10 - OT';
 for(const side of ['away','home']){
  const id=game[side].id;game[side].score=0;
  m.competitors.find(x=>x.homeAway===side).score=0;
  raw.boxscore.teams.find(x=>x.team.id===id).statistics.find(x=>x.name==='fouls').displayValue=side==='home'?String(needed+1):'0';
 }
 m.status.period=period;m.status.displayClock='4:10';
 return base;
}
test('both editions carry regulation-period foul counts into overtime (verified NCAA Rule 5-9.4)',()=>{
 for(const selected of [false,true]){
  const {raw,game,women,now}=bonusPacket(selected);
  const a=audit(raw,game,women,{now});
  assert.equal(a.periodLabel,'OT');
  assert.equal(a.fouls.scope,women?'Q4 + overtime':'H2 + overtime');
  assert.equal(a.fouls.home.committed,women?5:7);
  assert.equal(a.fouls.away.bonus,women?'two-shots':'one-and-one');
  assert.equal(a.fouls.home.bonus,'none');
 }
});

test('identical current deficits retain the distinct verified paths without claiming a different win probability',()=>{
 function fromScoring(path){
  const {raw,game,m,now}=captured(men);
  const score={away:0,home:0};
  raw.plays=['tip',...path].map((side,i)=>{
   if(side!=='tip')score[side]+=3;
   return {id:String(i+1),sequenceNumber:String(i+1),period:{number:1},
    clock:{displayValue:(20-i)+':00'},type:{id:side==='tip'?'615':'558',text:side==='tip'?'Jumpball':'JumpShot'},
    homeScore:score.home,awayScore:score.away,team:side==='tip'?undefined:{id:game[side].id},
    scoreValue:side==='tip'?0:3,scoringPlay:side!=='tip',text:side==='tip'?'Start game':'Made three-pointer',
    wallclock:new Date(now-2000).toISOString()};
  });
  game.status='8:00 - 1st';
  m.status.period=1;m.status.displayClock='8:00';
  for(const side of ['away','home']){
   game[side].score=score[side];
   m.competitors.find(x=>x.homeAway===side).score=score[side];
  }
  return audit(raw,game,false,{now});
 }
 const slide=fromScoring([...Array(4).fill('home'),...Array(8).fill('away')]);
 const recovery=fromScoring([...Array(8).fill('away'),...Array(4).fill('home')]);
 assert.deepEqual(slide.score,recovery.score);
 assert.deepEqual(slide.trajectory.home,{margin:-12,bestLead:12,worstDeficit:12});
 assert.deepEqual(recovery.trajectory.home,{margin:-12,bestLead:0,worstDeficit:24});
 assert.deepEqual(slide.run,{side:'away',points:24});
 assert.deepEqual(recovery.run,{side:'home',points:12});
 assert.ok(!('probability' in recovery));
});
