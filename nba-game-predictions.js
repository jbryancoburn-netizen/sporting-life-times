/* Published NBA projections reader. This is not the immutable before-tipoff archive. */
(function(root){'use strict';
const SCHEMA='slt-nba-game-predictions-v1';
const TEAM_CODES=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
const codeMap={NY:'NYK',SA:'SAS',GS:'GSW',NO:'NOP',WSH:'WAS',UTAH:'UTA'};
const canonical=value=>codeMap[String(value||'').trim().toUpperCase()]||String(value||'').trim().toUpperCase();
const ident=value=>String(value||'').match(/^(?:espn-nba-)?(\d{7,12})$/)?.[1]||null;
const parse=value=>Date.parse(value||'');
const finite=Number.isFinite;
const half=v=>Math.sign(v)*Math.round(Math.abs(v)*2)/2||0;
const plausible=(g,generated)=>ident(g?.id)===g?.id&&TEAM_CODES.has(g.away)&&TEAM_CODES.has(g.home)&&g.away!==g.home&&
 parse(g.date)>generated&&[g.home_score,g.away_score].every(n=>Number.isInteger(n)&&n>=69&&n<=171)&&g.home_score!==g.away_score&&
 finite(g.home_win_probability)&&g.home_win_probability>0&&g.home_win_probability<1&&
 finite(g.home_margin)&&g.spread_points===half(g.home_margin)&&finite(g.total_points)&&g.total_points>0&&
 finite(g.possessions)&&g.possessions>=70&&g.possessions<=130&&[g.home_efficiency,g.away_efficiency].every(finite)&&
 [g.home_sample_games,g.away_sample_games].every(n=>Number.isInteger(n)&&n>=4)&&
 typeof g.away_name==='string'&&typeof g.home_name==='string';
function index(payload,now=Date.now()){
 const generated=parse(payload?.generated_at),source=parse(payload?.source?.schedule_updated_at);
 if(payload?.schema!==SCHEMA||payload.league!=='NBA'||payload.season!=='2026-27'||!finite(generated)||generated>now+300000)
  throw Error('Unrecognized NBA predictions edition');
 if(payload.status!=='ready')throw Error('The published NBA forecast is being withheld pending verified inputs');
 if(!finite(source)||source>generated+300000||now-source>6*3600000)
  throw Error('The published NBA forecast schedule is out of date');
 const counts=payload.coverage;
 if(!Array.isArray(payload.games)||counts?.scheduled_upcoming!==payload.games.length||
   counts.projected_upcoming!==payload.games.length||counts.teams!==30||!Number.isInteger(counts.settled_boxscores)||counts.settled_boxscores<20)
  throw Error('The NBA predictions edition has incomplete coverage');
 const ids=new Map(),fixtures=new Map();
 const fixture=(away,home,tip)=>[away,home,tip].join('|');
 for(const row of payload.games){
  if(!plausible(row,generated)||ids.has(row.id))throw Error('The NBA predictions edition contains an invalid or duplicate matchup');
  ids.set(row.id,row);
  const key=fixture(row.away,row.home,parse(row.date));
  if(fixtures.has(key))throw Error('The NBA predictions edition contains duplicate matchup identities');
  fixtures.set(key,row);
 }
 return {payload,
  upcoming:(time=Date.now())=>payload.games.filter(row=>parse(row.date)>time),
  match:(game,time=Date.now())=>{
   const away=canonical(game?.away?.code??game?.away),home=canonical(game?.home?.code??game?.home),tip=parse(game?.date);
   if(game?.state!=='pre'||!ident(game?.id)||!(tip>time)||!TEAM_CODES.has(away)||!TEAM_CODES.has(home))return null;
   // Some public scoreboards use a different provider ID. Only match that
   // fixture when both sides and the exact scheduled tipoff agree.
   const row=ids.get(ident(game.id))||fixtures.get(fixture(away,home,tip));
   return row&&row.away===away&&row.home===home&&parse(row.date)===tip?row:null;
  }
 };
}
let task=null;
function load(){
 if(!task)task=(async()=>{
  const response=await fetch('data/nba-game-predictions.json?edition='+Math.floor(Date.now()/30000),{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Published NBA forecast feed HTTP '+response.status);
  return index(await response.json());
 })().finally(()=>{task=null});
 return task;
}
const api={SCHEMA,TEAM_CODES,canonical,ident,index,load};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NBAPublishedPredictions=api;
})(typeof window!=='undefined'?window:globalThis);
