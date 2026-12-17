import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSingleCup} from './single-game-cup.mjs';
import {rehearse} from './rehearsal-engine.mjs';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const field=read('field.json');
for(const edition of ['men','women'])for(const engineVersion of [1,2]){
 const model=read('model-'+edition+'.json'),seed=424271;
 const params={field,model,edition,seed,engineVersion};
 const expected=rehearse(params);
 const state=createSingleCup(params), total=field.editions[edition].teams.length-1;
 assert.equal(state.played().length,0);
 assert(state.games().every(g=>g.result===null));
 assert(!state.isRevealed()&&!state.canReveal()&&!state.champion());
 const blocked=state.games().find(g=>!g.away||!g.home);
 assert(blocked);
 assert.equal(state.play(blocked.id),null);
 assert.equal(state.play('SCN-6-1'),null);
 assert(!state.reveal());
 const id=state.ready()[0].id, first=state.play(id);assert.equal(first.id,id);
 assert.equal(state.games().filter(g=>g.result!==null).length,1);
 assert.equal(state.play(id),null);
 assert.equal(state.played().length,1);
 assert.equal(createSingleCup({...params,played:[{...first,winner:'forged'}]}).played()[0].winner,first.winner);
 assert.throws(()=>createSingleCup({...params,played:[blocked.id]}),/out-of-order/);
 assert.throws(()=>createSingleCup({...params,played:[id,id]}),/out-of-order/);
 assert.throws(()=>createSingleCup({...params,played:[id],revealed:true}),/before qualifiers finished/);
 let recorded=1;
 function rest(){
  for(;;){
   const choices=state.ready();if(!choices.length)break;
   const g=choices.at(-1),r=state.play(g.id);
   recorded++;
   if(recorded%31===0)assert.equal(state.played().length,recorded);
   assert.equal(r.away,g.away);assert.equal(r.home,g.home);
   const totalSide=(x)=>r.periods.reduce((a,k)=>a+k[x],0);
   assert.equal(totalSide(1),r.scoreAway);assert.equal(totalSide(2),r.scoreHome);
   if(r.box)for(const [j,row] of r.box.entries())assert.equal(row.other+row.players.reduce((a,[_,s])=>a+s,0),j?r.scoreHome:r.scoreAway);
  }
 }
 rest();
 assert.equal(state.played().length,total-63);
 assert(state.canReveal()&&!state.isRevealed());
 assert(state.games().every(g=>g.region!==null));
 assert(state.reveal()&&state.isRevealed());assert(!state.reveal());
 assert.equal(state.played().length,total-63);
 assert.equal(state.ready().filter(g=>g.region===null).length,32);
 assert(state.ready().filter(g=>g.region===null).every(g=>state.cup.teams[g.away].r!==state.cup.teams[g.home].r));
 rest();assert.equal(state.played().length,total);assert.equal(state.ready().length,0);
 assert.equal(state.champion().id,expected.champion.id);
 const ref=new Map(expected.games.map(g=>[g.id,g]));
 for(const g of state.played()){
  const e=ref.get(g.id);
  assert.deepEqual([g.winner,g.scoreAway,g.scoreHome],[e.winner,e.awayScore,e.homeScore]);
 }
 const saved=state.played().map(g=>g.id);
 assert.equal(createSingleCup({...params,played:saved,revealed:true}).champion().id,state.champion().id);
 assert.throws(()=>createSingleCup({...params,played:saved,revealed:false}),/out-of-order/);
 console.log(edition,'engine',engineVersion,total,'games, one score at a time; deterministic replay matches legacy; reveal mandatory');
}
