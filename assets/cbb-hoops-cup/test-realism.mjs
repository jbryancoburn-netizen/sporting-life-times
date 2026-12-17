import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as old from './simulation.mjs';
import * as sim from './simulation-v2.mjs';
const load=(f)=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url)));
const field=load('field.json');const fmt=x=>+x.toFixed(2);
for(const share of [0,.12,.20,.33,.42,.55,.61,1])for(let i=0;i<=1960;i++){
 const expected=i/1000,q=sim.possessionProbabilities(expected,share);
 assert.ok(q.every(p=>p>=0&&p<=1));
 assert.ok(Math.abs(q.reduce((s,p)=>s+p,0)-1)<1e-12);
 assert.ok(Math.abs(q.reduce((s,p,i)=>s+i*p,0)-expected)<1e-12);
}
const stats=(x)=>[fmt(x.reduce((s,y)=>s+y,0)/x.length),fmt(Math.sqrt(x.reduce((s,y)=>s+y*y,0)/x.length-(x.reduce((s,y)=>s+y,0)/x.length)**2))];
for(const gender of ['men','women']){
 const m=load('model-'+gender+'.json'),ts=field.editions[gender].teams;
 const dv=d=>ts.filter(t=>t.div===d), pick=(a,b)=>[ts.find(t=>t.name.startsWith(a)),ts.find(t=>t.name.startsWith(b))];
 const tests=[pick('Indiana','Illinois'),[dv(1)[0],dv(2)[0]],[dv(1)[0],dv(3)[0]],[dv(2)[0],dv(3)[0]]];
 for(const [a,b] of tests){
  const estimates=sim.estimate(m,a,b).scores;
  const r1=[],r2=[],p1=[],p2=[],regDiff=[[],[]];let otOld=0,otNew=0;
  for(let i=1;i<=7000;i++){
   const out=a.id===b.id?{}:{[a.id]:m.teams[a.id].players[0]?.[0]}, seed=sim.gameSeed(123,1,a.id,b.id,i);
   const n=sim.play(m,a,b,seed,{out,detail:false}),o=old.play(m,a,b,seed,{out,detail:false});
   const p=n.sections.slice(0,gender==='women'?4:2);
   p1.push(p.reduce((s,r)=>s+r[1],0));p2.push(p.reduce((s,r)=>s+r[2],0));
   const pc=o.sections.slice(0,gender==='women'?4:2);
   regDiff[0].push(pc.reduce((s,r)=>s+r[1],0));
   regDiff[1].push(pc.reduce((s,r)=>s+r[2],0));
   r1.push(o.pts[0]-o.pts[1]);r2.push(n.pts[0]-n.pts[1]);otOld+=!!o.ot;otNew+=!!n.ot;
   assert.notEqual(n.pts[0],n.pts[1]);
   if(i<55){
    const d=sim.play(m,a,b,seed,{out,detail:true});
    assert.deepEqual(d,sim.play(m,a,b,seed,{out,detail:true}));
    assert.deepEqual(d.pts,n.pts);
    assert.deepEqual(d.sections,n.sections);
    d.box.forEach((box,j)=>{
     assert.equal(box.players.reduce((s,row)=>s+row[1],box.other),d.pts[j]);
     assert.equal(d.sections.reduce((s,row)=>s+row[j+1],0),d.pts[j]);
     assert.ok(box.players.every(p=>p[0]!==out[j?b.id:a.id]&&m.teams[j?b.id:a.id].players.some(q=>q[0]===p[0])));
    });
   }
  }
  console.log(gender,a.name,b.name,'projection without absence',estimates.map(fmt),'reg old',...regDiff.map(stats),'reg candidate',stats(p1),stats(p2),'final margin old/candidate',stats(r1),stats(r2),'OT% old/candidate',fmt(otOld/70),fmt(otNew/70));
 }
}
