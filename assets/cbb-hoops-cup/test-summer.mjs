import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildSummer,buildNational,summerQualifiers,summerSeed} from './engine-summer.mjs';
const local=new URL('./',import.meta.url);
const base=process.argv[2]?new URL(pathToFileURL(process.argv[2]+'/')):existsSync(new URL('field.json',local))?local:pathToFileURL('/tmp/hoops-cbb-stage/');
const read=p=>JSON.parse(readFileSync(new URL(p,base),'utf-8'));
const {play,gameSeed}=await import(new URL('simulation.mjs',base));
const field=read('field.json');
const day=d=>Date.parse(d+'T00:00:00Z')/86400000;
const winners=new Set();
for(const edition of ['men','women']){
 const teams=field.editions[edition].teams, model=read('model-'+edition+'.json');
 const seed=edition==='men'?2379445939:3890262751,cup=buildSummer({teams,edition,seed});
 assert.equal(cup.regional.length,teams.length-64);
 assert.deepEqual(cup.regional,buildSummer({teams:[...teams].reverse(),edition,seed}).regional);
 assert.notDeepEqual(cup.regional,buildSummer({teams,edition,seed:seed-1}).regional);
 assert.equal(cup.calendar.length,21);
 assert.equal(cup.calendar.filter(d=>d.stage==='draw').length,1);
 assert(cup.regions.every(r=>r.rounds<=5));
 const last={}, results={};let totalPlayed=0;
 function playGame(g){
  const resolve=ref=>cup.teams[ref]?.id??results[ref]?.winner;
  const a=resolve(g.home),b=resolve(g.away);assert(a&&b&&a!==b);
  for(const id of [a,b]){assert(!Object.hasOwn(last,id)||day(g.date)-last[id]>=2,'Player scheduled on consecutive dates');last[id]=day(g.date);}
  if(g.region!==null) assert(cup.teams[a].r===g.region&&cup.teams[b].r===g.region);
  const gameRandom=gameSeed(summerSeed(seed,edition,'summer-2027-results'),g.id,a,b);
  const final=play(model,cup.teams[a],cup.teams[b],gameRandom);
  assert.deepEqual(play(model,cup.teams[a],cup.teams[b],gameRandom),final);
  assert(final.pts[0]!==final.pts[1]);assert([a,b].includes(final.winner));
  results[g.id]=final;totalPlayed++;
 }
 for(const g of cup.regional)playGame(g);
 const qualifying=summerQualifiers(cup,results);
 assert.deepEqual(qualifying.map(ids=>ids.length),[16,16,16,16]);
 assert.equal(new Set(qualifying.flat()).size,64);
 const national=buildNational(cup,qualifying);
 assert.deepEqual(national,buildNational(cup,qualifying.map(ids=>[...ids].reverse())));
 assert.throws(()=>buildNational(cup,qualifying.map((ids,r)=>r===0?ids.slice(1):ids)));
 assert.throws(()=>buildNational(cup,qualifying.map((ids,r)=>r===0?Array(16).fill(ids[0]):ids)));
 assert.equal(national.drawDate,'2027-07-28');
 assert.deepEqual(national.games.map(g=>g.round).reduce((o,k)=>(o[k]=(o[k]||0)+1,o),{}),{1:32,2:16,3:8,4:4,5:2,6:1});
 const r64=national.games.filter(g=>g.round===1);
 assert(r64.every(g=>cup.teams[g.home].r!==cup.teams[g.away].r));
 assert.equal(new Set(r64.flatMap(g=>[g.home,g.away])).size,64);
 assert.deepEqual(national.pods.map(x=>x.teams.length),[8,8,8,8,8,8,8,8]);
 for(const pod of national.pods)assert(national.games.filter(g=>g.pod===pod.id).every(g=>g.city===pod.city));
 for(const g of national.games)playGame(g);
 assert.equal(totalPlayed,teams.length-1);
 assert.equal(Object.keys(last).length,teams.length);
 assert.equal(national.championRef,'SCN-6-1');
 assert(results[national.championRef].winner);
 assert.equal(national.games.at(-1).date,'2027-08-08');
 assert.equal(national.games.at(-1).city,'Indianapolis');
 console.log(edition,teams.length,'schools;',cup.regional.length,'regional games;',national.games.length,'national games; 4×16 qualify; 8 pods; no consecutive days; reproducible.');
 winners.add(results[national.championRef].winner);
}
assert(winners.size>=1);
