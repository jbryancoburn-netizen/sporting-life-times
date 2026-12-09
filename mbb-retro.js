/* Basketball RETRO: all-games network rating, independent of game order. */
(function(root){'use strict';
const MOV_LIMIT=2.5,MOV_LOG_FACTOR=3;
const marginWeight=margin=>Math.min(MOV_LIMIT,1+Math.log1p(margin)/MOV_LOG_FACTOR);
const maximumImpactMargin=Math.ceil(Math.expm1((MOV_LIMIT-1)*MOV_LOG_FACTOR));
function retro(games,opts={}){
 const base=opts.baseline??1500,edge=opts.homeEdge??100,passes=opts.passes??160;
 const events=[],counts=new Map(),ratings=new Map();
 for(const g of games){
  const a=String(g.home_id??g.home??''),b=String(g.away_id??g.away??'');
  const sa=Number(g.home_score),sb=Number(g.away_score);
  if(!a||!b||a===b||!Number.isFinite(sa)||!Number.isFinite(sb))continue;
  for(const id of [a,b]){if(!ratings.has(id))ratings.set(id,base);counts.set(id,(counts.get(id)||0)+1)}
  events.push({a,b,sa,sb,edge:g.site==='neutral'||g.neutral===true?0:edge});
 }
 const prob=(a,b,e)=>1/(1+10**((b-a-e)/400));
 for(let pass=0;pass<passes;pass++){
  const gradient=new Map([...ratings.keys()].map(id=>[id,0]));
  for(const g of events){
   const actual=g.sa===g.sb?.5:g.sa>g.sb?1:0;
   const margin=Math.abs(g.sa-g.sb);
   // Basketball MOV scales by possessions-like scoring environment, not football points.
   const scale=marginWeight(margin);
   const residual=scale*(actual-prob(ratings.get(g.a),ratings.get(g.b),g.edge));
   gradient.set(g.a,gradient.get(g.a)+residual);
   gradient.set(g.b,gradient.get(g.b)-residual);
  }
  for(const [id,old] of ratings){
   const next=old+18*((gradient.get(id)||0)-.006*(old-base))/(3+counts.get(id));
   // Regularization toward the baseline remains; neither tail is clipped.
   ratings.set(id,next);
  }
 }
 return {games:events.length,ratings:Object.fromEntries(ratings)};
}
// Exact batch form for the hypothetical margin tool. Shares the model's
// arithmetic and event order, but reuses dense buffers instead of rebuilding
// team maps and game weights up to 180 times. Does not publish a rating.
function prepareMarginReplay(games,scenarioIndex,opts={},selected=[]){
 if(!Number.isSafeInteger(scenarioIndex)||scenarioIndex<0||scenarioIndex>=games.length)return null;
 const base=opts.baseline??1500,edge=opts.homeEdge??100,passes=opts.passes??160;
 const ids=new Map(),counts=[];
 const ensure=id=>{
  if(!ids.has(id)){ids.set(id,ids.size);counts.push(0);}
  const i=ids.get(id);counts[i]++;return i;
 };
 const n=games.length,homes=new Uint32Array(n),aways=new Uint32Array(n),weights=new Float64Array(n),actual=new Float64Array(n),edges=new Float64Array(n);
 for(let i=0;i<n;i++){
  const g=games[i],a=String(g.home_id??g.home??''),b=String(g.away_id??g.away??'');
  const sa=Number(g.home_score),sb=Number(g.away_score);
  if(!a||!b||a===b||!Number.isFinite(sa)||!Number.isFinite(sb))return null;
  homes[i]=ensure(a);aways[i]=ensure(b);weights[i]=marginWeight(Math.abs(sa-sb));
  actual[i]=sa===sb?.5:sa>sb?1:0;edges[i]=g.site==='neutral'||g.neutral===true?0:edge;
 }
 const ratings=new Float64Array(ids.size),gradient=new Float64Array(ids.size),teamIds=selected.map(id=>[id,ids.get(id)]);
 if(teamIds.some(([,i])=>i===undefined))return null;
 return (homeWon,margin)=>{
  actual[scenarioIndex]=homeWon?1:0;weights[scenarioIndex]=marginWeight(margin);
  ratings.fill(base);
  for(let pass=0;pass<passes;pass++){
   gradient.fill(0);
   for(let i=0;i<n;i++){
    const a=homes[i],b=aways[i];
    const probability=1/(1+10**((ratings[b]-ratings[a]-edges[i])/400));
    const residual=weights[i]*(actual[i]-probability);
    gradient[a]+=residual;gradient[b]-=residual;
   }
   for(let i=0;i<ratings.length;i++){
    const old=ratings[i];
    ratings[i]=old+18*((gradient[i]||0)-.006*(old-base))/(3+counts[i]);
   }
  }
  return {games:n,ratings:Object.fromEntries(teamIds.map(([id,i])=>[id,ratings[i]]))};
 };
}
// Official school schedules override erroneous ESPN conferenceCompetition flags for Players Era.
// https://umterps.com/news/2026/11/27/mens-basketball-terps-face-oregon-in-players-era-finale
// https://baylorbears.com/news/2026/7/30/mens-basketball-mbb-releases-2026-27-non-conference-schedule
// https://kuathletics.com/news/2026/11/19/mens-basketball-no-11-kansas-to-face-no-8-houston-in-players-era-8-championship-thursday
function isNonconferenceGame(date,a,b){
 const pair=[String(a),String(b)].sort().join('|');
 return new Set([
 '2026-11-18|ncaa:609518|ncaa:609582',
 '2026-11-19|ncaa:609582|ncaa:609752',
 '2026-11-27|ncaa:609558|ncaa:609661',
 '2026-11-27|ncaa:609490|ncaa:609630'
 ]).has(date+'|'+pair);
}
root.MBB_RETRO={calculate:retro,isNonconferenceGame,marginWeight,maximumImpactMargin,prepareMarginReplay,version:'basketball-retro-unclamped-v2'};
})(typeof window!=='undefined'?window:globalThis);
