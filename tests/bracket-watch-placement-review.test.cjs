'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const e=require('../mbb-engine.js');
const root=process.env.BRACKET_TEST_DATA||path.join(__dirname,'../data');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8'));
const pods=[[1,16,8,9],[4,13,5,12],[3,14,6,11],[2,15,7,10]];
const setup=women=>{
 const p='ncaa'+(women?'w':'m')+'-2026-27-';
 const retro=read(p+'retro-primary'),games=e.verifiedGames(retro,read(p+(women?'verified-games':'game-ledger')));
 const f=e.field(retro.rankings,games,women?{women}:{venueUsage:read('mbb-bracket-venue-usage')});
 return {f,games};
};
function assertMeetingDetails(f){
 const meeting=f.audit.find(x=>x.label==='Conference placement and known early rematch checks');
 assert.ok(meeting);
 assert.equal(meeting.pass,f.meetingIssues.length===0);
 assert.ok(f.meetingIssues.every(m=>f.violations.includes(m)&&!m.startsWith('Audit:')));
 assert.ok(f.placementNotes.every(m=>!f.violations.includes(m)));
 assert.equal(new Set(f.selected.map(t=>t.team_id)).size,76);
 assert.deepEqual(f.selected.map(t=>t.trueSeed),Array.from({length:76},(_,i)=>i+1));
 for(const slot of f.opening.filter(x=>x.bid==='AQ')){
  assert.ok(slot.trueSeed>=65&&slot.trueSeed%2===1);
  assert.deepEqual(slot.teams.map(t=>t.trueSeed),[slot.trueSeed,slot.trueSeed+1]);
 }
}
test('men preserve true seed order and the strongest same-league teams get separate-region priority',()=>{
 const {f}=setup(false);assertMeetingDetails(f);
 if(!f.meetingIssues.length){
  const seen=new Map(),leaders=new Map();
  for(const t of f.selected.slice(0,16)){
   const list=leaders.get(t.conference)||[];if(list.length<4)list.push(t.team_id);leaders.set(t.conference,list);
  }
  for(const r of f.regions)for(let n=1;n<=4;n++)for(const t of f.bracket[r][n].teams){
   if(!leaders.get(t.conference)?.includes(t.team_id))continue;
   const key=r+'|'+t.conference;
   assert.ok(!seen.has(key),'Regional placement of the first four needs review');
   seen.set(key,t.team_id);
  }
 }
});
test('women preserve the top S-curve, and a passing meeting check independently clears all site pods',()=>{
 const {f,games}=setup(true); assertMeetingDetails(f);
 for(const [i,r] of f.regions.entries())
  assert.deepEqual([1,2,3,4].map(n=>f.bracket[r][n].trueSeed),[i+1,8-i,9+i,16-i]);
 assert.equal(new Set(f.opening.map(game=>game.site?.hostId)).size,12);
 const meetings=new Set(games.map(g=>[g.away_id||g.away,g.home_id||g.home].map(String).sort().join('|')));
 if(!f.meetingIssues.length)for(const r of f.regions)for(const seeds of pods){
  const slots=seeds.map(seed=>f.bracket[r][seed]);
  assert.ok(slots.filter(s=>s.opening).length<=1);
  for(const [i,slot] of slots.entries())for(const other of slots.slice(0,i))for(const a of slot.teams)for(const b of other.teams){
   assert.notEqual(a.conference,b.conference);
   assert.ok(!meetings.has([a.team_id,b.team_id].map(String).sort().join('|')));
  }
 }
});
