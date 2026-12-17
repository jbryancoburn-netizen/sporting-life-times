import fs from 'node:fs';import assert from 'node:assert/strict';import {build,resolve} from './engine.mjs';import {estimate,gameSeed,play} from './simulation.mjs';
const field=JSON.parse(fs.readFileSync('field.json'));
for(const [g,ed] of Object.entries(field.editions)){
 const m=JSON.parse(fs.readFileSync('model-'+g+'.json'));
 assert.equal(Object.keys(m.teams).length,ed.teams.length);
 assert(Object.values(m.teams).every(t=>t.n>0&&Number.isFinite(t.o)&&Number.isFinite(t.d)));
 assert(m.holdout.margin_mae<m.holdout.neutral_mae);
 for(const div of [2,3]){
  const ts=ed.teams.filter(t=>t.div<=div),cup=build(ts,g==='men'?2379445939:3890262751);
  const picks={};let ot=0;
  for(const gm of cup.games){
   const who=r=>cup.teams[r.type==='team'?r.id:picks[r.id]],a=who(gm.a),b=who(gm.b);
   const seed=gameSeed(8,gm.id,a.id,b.id),d=play(m,a,b,seed),nd=play(m,a,b,seed,{detail:false});
   assert.deepEqual(nd.pts,d.pts);assert(d.pts[0]!==d.pts[1]&&d.pts.every(x=>x>=0&&Number.isSafeInteger(x)));
   assert.equal(d.sections.reduce((n,s)=>n+s[1],0),d.pts[0]);assert.equal(d.sections.reduce((n,s)=>n+s[2],0),d.pts[1]);
   assert(d.leaders.every((l,i)=>l.reduce((s,p)=>s+p[1],0)<=d.pts[i]));
   if(d.ot)ot++;picks[gm.id]=d.winner;
  }
  assert.equal(Object.keys(picks).length,ts.length-1);assert.equal(resolve(cup,picks).champion,picks.Title);
  console.log(g,div,ts.length,'teams',cup.games.length,'valid finals',ot,'OT');
 }
 const a=ed.teams.find(t=>m.teams[t.id].players.length>0),b=ed.teams.find(t=>t.div===a.div&&t.id!==a.id),player=m.teams[a.id].players[0][0];
 const no=estimate(m,a,b,{[a.id]:player}),full=estimate(m,a,b);
 assert(no.scores[0]<full.scores[0]);assert(no.scores[1]===full.scores[1]);
 const win=Array.from({length:500},(_,i)=>play(m,a,b,i+100).winner).filter(w=>w===a.id).length;
 console.log(g,'holdout',m.holdout,'test wins',win);
}
