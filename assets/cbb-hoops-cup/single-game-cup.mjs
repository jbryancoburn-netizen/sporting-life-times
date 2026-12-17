import {buildSummer,buildNational,summerQualifiers,summerSeed} from './engine-summer.mjs';
import {play as playV1, gameSeed} from './simulation.mjs';
import {play as playV2} from './simulation-v2.mjs';

const versionedPlay=Object.freeze({1:playV1,2:playV2});
export function createSingleCup({field,model,edition,seed,engineVersion=2,played=[],revealed=false}){
 if(!['men','women'].includes(edition)||model?.edition!==edition)throw Error('Mismatched Cup edition');
 if(!Number.isSafeInteger(seed)||seed<1||seed>0xffffffff)throw RangeError('Use a draw number from 1 to 4,294,967,295');
 if(!Object.hasOwn(versionedPlay,engineVersion))throw RangeError('Unknown game engine version');
 if(!Array.isArray(played)||typeof revealed!=='boolean')throw Error('Invalid saved Cup progress');
 const teams=field?.editions?.[edition]?.teams;
 if(!Array.isArray(teams)||!teams.length||teams.some(t=>!model.teams?.[t.id]))throw Error('Incomplete Cup team profiles');
 const rootSeed=summerSeed('PERSONAL REHEARSAL ONLY',edition,seed);
 const cup=buildSummer({teams,edition,seed:rootSeed}), regional=cup.regional.map(game=>Object.freeze({...game}));
 const templates=new Map(regional.map(g=>[g.id,g]));
 const results=Object.create(null), sequence=[];
 let national=null, nationalTemplates=[], regionalPlayed=0;
 const resolve=ref=>Object.hasOwn(cup.teams,ref)?ref:results[ref]?.winner??null;
 const visible=()=>national?[...regional,...nationalTemplates]:regional;
 const readyGame=g=>!results[g.id]&&resolve(g.away)&&resolve(g.home);
 function view(g){
  const result=results[g.id];
  return {...g,awayRef:g.away,homeRef:g.home,away:resolve(g.away),home:resolve(g.home),result:result?structuredClone(result):null};
 }
 function execute(id){
  const g=templates.get(id);
  if(!g||!readyGame(g))return null;
  const away=resolve(g.away),home=resolve(g.home);
  if(away===home)throw Error('Duplicate school in matchup');
  // Exactly one engine invocation, and only for the selected, dependency-ready game.
  const out=versionedPlay[engineVersion](model,cup.teams[away],cup.teams[home],gameSeed(rootSeed,g.id,away,home));
  if(out.ids?.[0]!==away||out.ids?.[1]!==home||out.pts?.[0]===out.pts?.[1]||out.winner!==(out.pts[0]>out.pts[1]?away:home))throw Error('Invalid simulation outcome');
  const final={...g,away,home,awayRef:g.away,homeRef:g.home,winner:out.winner,scoreAway:out.pts[0],scoreHome:out.pts[1],overtime:out.ot,possessions:out.possessions,periods:out.sections,leaders:out.leaders,box:out.box??null};
  // Compatibility with the date-based rehearsal's score field names.
  final.awayScore=final.scoreAway;final.homeScore=final.scoreHome;final.ot=final.overtime;
  results[id]=final;sequence.push(id);
  if(g.region!==null)regionalPlayed++;
  return structuredClone(final);
 }
 const canReveal=()=>!national&&regionalPlayed===regional.length;
 function reveal(){
  if(!canReveal())return false;
  national=buildNational(cup,summerQualifiers(cup,results));
  nationalTemplates=national.games.map(game=>Object.freeze({...game}));
  for(const game of nationalTemplates)templates.set(game.id,game);
  return true;
 }
 for(const item of played){
  const id=typeof item==='string'?item:item?.id;
  if(typeof id!=='string')throw Error('Missing saved Cup game ID');
  if(id.startsWith('SCN-')&&!national&&revealed&&!reveal())throw Error('Saved national game before completed regionals');
  if(!execute(id))throw Error('Invalid or out-of-order saved Cup game: '+id);
 }
 if(revealed&&!national&&!reveal())throw Error('National draw marked revealed before qualifiers finished');
 return {
  cup:structuredClone(cup),
  games:()=>visible().map(view),
  ready:()=>visible().filter(readyGame).map(view),
  played:()=>sequence.map(id=>structuredClone(results[id])),
  play:execute,
  reveal,
  canReveal,
  champion:()=>national&&results[national.championRef]?structuredClone(cup.teams[results[national.championRef].winner]):null,
  isRevealed:()=>!!national,
 };
}
