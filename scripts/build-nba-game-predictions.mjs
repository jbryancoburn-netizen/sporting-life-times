// Build the mutable reader edition. Do not read, generate, or grade the immutable Rabby archive.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {canonical,ident,TEAM_CODES,SCHEMA}=require('../nba-game-predictions.js');
const rabby=require('../nba-rabby-possession.js');
const HOUR=3_600_000;
const sourcePaths={
 schedule:'data/nba-upcoming-schedule.json',earned:'data/nba-elo-shadow-2026-27.json',
 stats:'data/nba-possession-inputs.json',priors:'data/nba-2025-26-team-advanced.json'
};
const date=(value)=>/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(value||'')?Date.parse(value):NaN;
const half=(v)=>Math.sign(v)*Math.round(Math.abs(v)*2)/2||0;
const sourceIds=g=>[ident(g.id),date(g.date),canonical(g.away),canonical(g.home)].join('|');
function scheduledGames(schedule,earneds,t){
 assert.ok(Array.isArray(schedule?.games),'Missing dated schedule games');
 assert.ok(typeof schedule.source==='string'&&schedule.source.trim()&&Array.isArray(schedule.dates_checked)&&schedule.dates_checked.length>0,'Missing dated schedule attribution or coverage');
 const groups=new Map();
 for(const g of schedule.games){
  const id=ident(g.id);
  const tip=date(g.date);
  const likelyUpcoming=g.state==='pre'&&(!Number.isFinite(tip)||tip>t);
  if(!id){assert.ok(!likelyUpcoming,'Invalid provider game ID on future fixture');continue;}
  const key=[id,tip,...(g.teams||[]).map(x=>x.home_away+':'+canonical(x.code)).sort(),g.state].join('|');
  const group=groups.get(id)||{byKey:new Map(),hasUpcoming:false};
  group.byKey.set(key,g);
  group.hasUpcoming||=likelyUpcoming;
  groups.set(id,group);
 }
 const finals=new Set(earneds.map(g=>ident(g.id)));
 const finalKey=(g)=>[g.away,g.home,date(g.date)].join('|');
 const finalFixtures=new Set(earneds.map(finalKey));
 const ready=[], readyFixtures=new Set(), clubTimes=new Map();
 for(const [id,group] of groups){
  if(!group.hasUpcoming)continue;
  assert.equal(group.byKey.size,1,'Conflicting published fixture '+id);
  const g=[...group.byKey.values()][0],when=date(g.date);
  assert.ok(Number.isFinite(when),'No exact scheduled tipoff for '+id);
  const sides=g.teams||[];
  const a=sides.find(x=>x.home_away==='away'),h=sides.find(x=>x.home_away==='home');
  const away=canonical(a?.code),home=canonical(h?.code);
  assert.ok(sides.length===2&&TEAM_CODES.has(away)&&TEAM_CODES.has(home)&&away!==home,'Invalid published team identity for '+id);
  // Guard against a stale scheduled card for an already-ratified final, even across provider IDs.
  assert.ok(!finals.has(id)&&!finalFixtures.has(finalKey({away,home,date:g.date})),'Known final still listed as pregame: '+id);
  const fixture=finalKey({away,home,date:g.date});
  assert.ok(!readyFixtures.has(fixture),'Duplicate published matchup identity: '+id);
  readyFixtures.add(fixture);
  for(const club of [away,home]){
   const prior=clubTimes.get(club)||[];
   assert.ok(prior.every(time=>Math.abs(time-when)>=5*HOUR),'Overlapping published games for '+club);
   clubTimes.set(club,[...prior,when]);
  }
  ready.push({id,date:new Date(when).toISOString(),away,home,away_name:a.name||away,home_name:h.name||home});
 }
 return ready.sort((a,b)=>date(a.date)-date(b.date)||a.id.localeCompare(b.id));
}
function modelInputs({earned,stats,priors},t){
 assert.equal(earned?.league,'NBA','Wrong RETRO league');
 assert.equal(earned.season,'2026-27','Wrong RETRO edition');
 assert.equal(earned.status,'primary_live_earned_elo','Uncertified RETRO snapshot');
 assert.equal(earned.parameters?.season_start_elo,1500,'NBA ratings must start at 1500');
 assert.equal(earned.parameters?.home_elo,40,'Unexpected RETRO home setting');
 assert.ok(Array.isArray(earned.events)&&earned.events.length>0&&earned.events.length===earned.games_played,'Invalid final-event ledger');
 const finals=new Map();
 for(const g of earned.events){
  assert.ok(ident(g.id)&&TEAM_CODES.has(g.home)&&TEAM_CODES.has(g.away)&&g.home!==g.away&&date(g.date)<t&&
   Number.isInteger(g.home_score)&&Number.isInteger(g.away_score)&&g.home_score!==g.away_score,'Invalid, untimed or future RETRO final '+g.id);
  assert.ok(!finals.has(ident(g.id)),'Duplicate RETRO final '+g.id);
  finals.set(ident(g.id),g);
 }
 const ratings=Object.fromEntries((earned.rankings||[]).map(r=>[r.team,r.elo]));
 assert.ok(earned.rankings?.length===30&&Object.keys(ratings).length===30&&[...TEAM_CODES].every(x=>Number.isFinite(ratings[x])),'Missing verified NBA team ratings');
 assert.ok(date(stats?.updated_at)<=t+5*60000,'Untimed or future box-score snapshot');
 const model=rabby.build(stats,4,priors);
 assert.ok(model?.coverage.teams===30&&[...TEAM_CODES].every(x=>model.teams[x]),'Incomplete validated possession coverage');
 const seen=new Set();
 const matches=(box,final)=>Math.abs(date(box.date)-date(final.date))<24*HOUR&&
  box.home.code===final.home&&box.away.code===final.away&&box.home.points===final.home_score&&box.away.points===final.away_score;
 for(const box of stats.games){
  assert.ok(date(box.date)<t,'Cannot use a future box score: '+box.id);
  const id=ident(box.id);
  const direct=finals.get(id);
  const candidates=direct?(matches(box,direct)?[direct]:[]):earned.events.filter(g=>matches(box,g));
  assert.equal(candidates.length,1,'Box score does not identify one verified final: '+box.id);
  const key=sourceIds(candidates[0]);
  assert.ok(!seen.has(key),'Duplicate box score for one verified final: '+box.id);
  seen.add(key);
 }
 return {model,ratings};
}
function buildEdition(inputs,now=new Date().toISOString()){
 const t=date(now);
 assert.ok(Number.isFinite(t),'Build time must be an exact zoned timestamp');
 const {schedule,earned,stats,priors}=inputs;
 const edition={schema:SCHEMA,league:'NBA',season:'2026-27',generated_at:new Date(t).toISOString(),
  status:'unavailable',reason:null,source:{schedule:schedule?.source||null,schedule_updated_at:schedule?.updated_at||null,
   boxscores_updated_at:stats?.updated_at||null,priors:priors?.source_url||null,retroscope:earned?.model||null},
  coverage:{scheduled_upcoming:null,projected_upcoming:0,settled_boxscores:null,teams:null},games:[]};
 try{
  const stamp=date(schedule?.updated_at);
  assert.ok(stamp<=t+5*60000&&t-stamp<=6*HOUR,'Dated NBA schedule is stale or has no trustworthy timestamp');
  const {model,ratings}=modelInputs(inputs,t);
  const candidates=scheduledGames(schedule,earned.events,t);
  edition.coverage={scheduled_upcoming:candidates.length,projected_upcoming:0,settled_boxscores:model.coverage.games,teams:model.coverage.teams};
  const rows=candidates.map(g=>{
   const p=rabby.project(g.home,g.away,model,ratings);
   assert.ok(p,'No qualified matchup projection for '+g.id);
   return {...g,home_score:p.homeScore,away_score:p.awayScore,home_win_probability:p.homeWin,
    home_margin:p.margin,spread_points:half(p.margin),total_points:p.total,possessions:p.possessions,
    home_efficiency:p.homeEfficiency,away_efficiency:p.awayEfficiency,
    home_sample_games:p.homeGames,away_sample_games:p.awayGames};
  });
  edition.games=rows;
  edition.coverage.projected_upcoming=rows.length;
  edition.status='ready';
 }catch(error){edition.reason=error.message;}
 return edition;
}
function read(root,name){return JSON.parse(readFileSync(path.join(root,name),'utf8'));}
function load(root){return Object.fromEntries(Object.entries(sourcePaths).map(([key,name])=>{
 try{return [key,read(root,name)];}catch(err){console.warn('NBA prediction input:',name,err.code||err.message);return [key,null];}
}));}
function verify(root){
 const saved=read(root,'data/nba-game-predictions.json');
 assert.deepEqual(saved,buildEdition(load(root),saved.generated_at),'Staged reader projection differs from the verified model and schedule');
 return saved;
}
export {buildEdition,verify};
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
 const root=process.argv[2]==='--check'?path.resolve(process.argv[3]||'.'):fileURLToPath(new URL('../',import.meta.url));
 if(process.argv[2]==='--check'){
  const edition=verify(root);
  console.log('Staged reader forecasts:',edition.status,edition.reason||edition.games.length+' upcoming fixtures');
 }else{
  const edition=buildEdition(load(root));
  const target=path.join(root,'data/nba-game-predictions.json');
  writeFileSync(target+'.tmp',JSON.stringify(edition,null,2)+'\n');
  renameSync(target+'.tmp',target);
  if(edition.status==='ready')console.log('Published reader forecasts:',edition.games.length,'upcoming fixtures');
  else console.log('::warning::NBA reader forecasts withheld: '+edition.reason);
 }
}
