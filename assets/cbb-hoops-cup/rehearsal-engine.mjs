import {buildSummer,buildNational,summerQualifiers,summerSeed,DRAW_DATE} from './engine-summer.mjs';
import {play as original,gameSeed} from './simulation.mjs';
import {play as calibrated} from './simulation-v2.mjs';
export const REHEARSAL_DATES=Object.freeze([
 ['2027-07-19','Regional opening'],['2027-07-21','Regional window 2'],
 ['2027-07-23','Regional window 3'],['2027-07-25','Regional window 4'],
 ['2027-07-27','Regional qualifiers'],['2027-07-28','National redraw'],
 ['2027-07-29','Round of 64'],['2027-07-31','Round of 32'],
 ['2027-08-02','Sweet 16'],['2027-08-04','Elite Eight'],
 ['2027-08-06','Final Four'],['2027-08-08','Championship']
].map(Object.freeze));
export function rehearse({field,model,edition,seed,through='2027-08-08',engineVersion=2}){
 if(!['men','women'].includes(edition)||model.edition!==edition)throw new Error('Mismatched edition.');
 if(!Number.isSafeInteger(seed)||seed<1||seed>4294967295)throw new Error('Use a draw number from 1 to 4,294,967,295.');
 if(!REHEARSAL_DATES.some(([d])=>d===through))throw new Error('Invalid rehearsal date.');
 const play=engineVersion===1?original:calibrated;
 const teams=field.editions[edition]?.teams??[];
 if(!teams.length||teams.some(t=>!model.teams[t.id]))throw new Error('The current snapshot is incomplete.');
 const rootSeed=summerSeed('PERSONAL REHEARSAL ONLY',edition,seed);
 const cup=buildSummer({teams,edition,seed:rootSeed});
 const results={},games=[];
 const start=id=>cup.teams[id]??cup.teams[results[id]?.winner];
 function run(g){
  if(g.date>through)return;
  const a=start(g.away),h=start(g.home);
  if(!a||!h)throw new Error('Rehearsal game prerequisites missing.');
  const info=play(model,a,h,gameSeed(rootSeed,g.id,a.id,h.id));
  const final={...g,home:h.id,away:a.id,winner:info.winner,homeScore:info.pts[1],awayScore:info.pts[0],ot:info.ot,periods:info.sections,leaders:info.leaders,box:info.box??null};
  results[g.id]=final;games.push(final);
 }
 cup.regional.forEach(run);
 let national=null, champion=null;
 if(through>=DRAW_DATE){
  national=buildNational(cup,summerQualifiers(cup,results));
  national.games.forEach(run);
  champion=cup.teams[results[national.championRef]?.winner]??null;
 }
 return {cup,games,national,champion,through};
}
