const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path');
const read=(p)=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const manifest=JSON.parse(read('data/cbb-reviewed-tournament-fixtures-2026-27.json'));
for(const [division,gender] of [['d2','men'],['d3','men'],['d3','women']]){
 const code=read(division+'-basketball.js').split('function applyTournamentFixtureChecks(')[1].split('\nasync function ')[0];
 const apply=vm.runInNewContext('(function applyTournamentFixtureChecks('+code+')',{URL});
 const own=manifest.fixtures.filter(r=>r.division===division&&r.gender===gender);
 const base=own.map(r=>({id:r.id,date:r.date,away:r.away,home:r.home,status:'scheduled',start_time:r.prior_start_time,neutral:division==='d3',elo_eligible:true,retro_mens_pick:{neutral:false,captured_at:'2026-12-17T06:01:05Z'}}));
 test(division+' '+gender+' applies exact verified listings without altering any score or receipt',()=>{
  const updated=apply(base,manifest,division,gender);
  for(let i=0;i<base.length;i++){
   const g=updated[i],r=own[i];
   a.equal(g.id,base[i].id);a.equal(g.start_time,r.start_time);a.equal(g.venue,r.venue);a.equal(g.neutral,true);
   a.equal(g.reviewed_schedule_note,r.schedule_note||'');a.equal(g.retro_mens_pick,base[i].retro_mens_pick);a.equal(g.elo_eligible,base[i].elo_eligible);
   if(division==='d2'){a.equal(g.venue_city,'Tampa, FL');a.equal(g.retro_mens_pick.neutral,false);}
  }
 });
 test(division+' '+gender+' preserves final/changed games, duplicate IDs and other editions',()=>{
  const origin=base[0];
  for(const patch of [{status:'final',away_score:5,home_score:4},{away:'wrong'},{date:'2026-12-25'},{start_time:'8:31 AM ET'},{conference_game:true},{home_away_unresolved:true}]){
   const x={...origin,...patch};a.equal(apply([x],manifest,division,gender)[0],x);
  }
  a.equal(apply([origin,{...origin}],manifest,division,gender)[0],origin);
  a.equal(apply([origin],manifest,division,'invalid')[0],origin);
 });
}
