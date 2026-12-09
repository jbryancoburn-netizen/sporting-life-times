'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const live=require('../cbb-retro-live.js');
function capture(label,type) {
 const packet=structuredClone(require('./fixtures/retro-live-audit-'+label+'.json'));
 const {rows,...raw}=packet;
 raw.plays=rows.map(([id,sequenceNumber,period,clock,idType,textType,awayScore,homeScore,teamId,scoreValue,scoringPlay,text,wallclock])=>
   ({id,sequenceNumber,period:{number:period},clock:{displayValue:clock},type:{id:idType,text:textType},
   awayScore,homeScore,team:teamId?{id:teamId}:undefined,scoreValue,scoringPlay,text,wallclock}));
 const index=raw.plays.findIndex((p,i)=>i&&p.type.id===type&&p.clock.displayValue!=='0:00'&&
   p.awayScore===raw.plays[i-1].awayScore&&p.homeScore===raw.plays[i-1].homeScore);
 assert.ok(index>0,'real source timeout with a preceding scored-state');
 raw.plays=raw.plays.slice(0,index+1);
 const p=raw.plays[index], women=label.startsWith('women'), m=raw.header.competitions[0];
 const names=['','1st','2nd','3rd','4th'], clock=p.clock.displayValue;
 Object.assign(m.status,{period:p.period.number,displayClock:clock});
 for(const side of m.competitors)side.score=p[side.homeAway+'Score'];
 const g={id:m.id,date:m.date,day:m.date.slice(0,10),status:clock+' - '+names[p.period.number],phase:'live'};
 for(const t of m.competitors)g[t.homeAway]={id:t.team.id,score:t.score};
 return {raw,p,g,women,now:Date.parse(raw.header.competitions[0].date)+3600000};
}
for(const [label,type,kind] of [['mens-401925951','578','team'],['womens-401920011','580','media']]){
 test('verified '+kind+' timeout appears at exactly the source clock in '+label,()=>{
  const {raw,g,p,women,now}=capture(label,type);
  const first=live.playState(raw,g,women,now);
  assert.equal(first.timeout.kind,kind);
  assert.notEqual(live.withPlayState(g,live.acceptPlay(null,first,now),women,now).liveTimeout,true,'initial untimed timeout is not aged optimistically');
  const baselineRaw={...raw,plays:raw.plays.slice(0,-1)};
  const old=live.acceptPlay(null,live.playState(baselineRaw,g,women,now-8000),now-8000);
  const current=live.acceptPlay(old,first,now);
  assert.equal(current.timeout.kind,kind);
  assert.equal(current.timeout.playId,p.id);
  assert.equal(live.withPlayState(g,current,women,now).liveTimeout,true);
  assert.notEqual(live.withPlayState(g,current,women,now+76000).liveTimeout,true,'bounded stale timeout');
  assert.notEqual(live.withPlayState({...g,phase:'final'},current,women,now).liveTimeout,true);
  assert.notEqual(live.withPlayState({...g,status:'Halftime'},current,women,now).liveTimeout,true);
  assert.notEqual(live.withPlayState({...g,home:{...g.home,score:Number(g.home.score)+1}},current,women,now).liveTimeout,true);
  const admin={...p,id:p.id+'1',sequenceNumber:Number(p.sequenceNumber)+1000000,
   type:{id:'0',text:'Substitution'},text:'Example Player subbing in for Another Player',wallclock:new Date(now+1).toISOString()};
  raw.plays.push(admin);
  const sub=live.acceptPlay(current,live.playState(raw,g,women,now+1000),now+1000);
  assert.equal(sub.timeout.playId,p.id,'a same-clock lineup change does not resume play');
  assert.equal(sub.timeout.wall,current.timeout.wall,'administrative rows cannot restart the timeout clock');
  const action={...admin,id:admin.id+'1',sequenceNumber:admin.sequenceNumber+1,
   type:{id:'587',text:'DefensiveRebound'},text:'Player Defensive Rebound',wallclock:new Date(now+2000).toISOString()};
  raw.plays.push(action);
  const next=live.acceptPlay(sub,live.playState(raw,g,women,now+3000),now+3000);
  assert.equal(next.timeout,null,'same-clock basketball action clears the timeout');
  assert.notEqual(live.withPlayState(g,next,women,now+3000).liveTimeout,true);
 });
}
test('text describing a timeout without a typed timeout event does not set the flag',()=>{
 const {raw,g,p,women,now}=capture('mens-401925951','578');
 p.type={id:'216',text:"Coach's Challenge (Stands)"};p.text='School retains its timeout';
 assert.equal(live.playState(raw,g,women,now).timeout,null);
});
