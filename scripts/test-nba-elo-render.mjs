#!/usr/bin/env node
// Verify the deployed NBA newspaper's Elo movement contract and published data.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const page=read('nba.html'),js=read('nba-newspaper.js');
const live=JSON.parse(read('data/nba-2026-27-current-provisional.json'));
assert.match(page,/id="app"/);
assert.match(page,/nba-newspaper\.js/);
assert.doesNotMatch(js,/nba-power-history|Compare historical rating baselines|data\/nba-2025-26-final\.json|data\/nba-2026-27-preseason-provisional\.json/,'Show only the current-season Elo ranking');
const active=JSON.parse(read('data/nba-elo-active.json'));
const earned=JSON.parse(read('data/nba-elo-shadow-2026-27.json'));
assert.equal(active.public_rankings_models,1);
assert.equal(active.primary_rankings_path,'data/nba-elo-shadow-2026-27.json');
assert.equal(earned.parameters.season_start_elo,1500);
assert.equal(earned.rankings.length,30);
assert.equal(earned.events.length,earned.games_played);
assert.equal(live.rankings.length,30,'Expected exactly 30 NBA Elo teams');
assert.equal(live.events.length,live.games_played,'Every published final must appear exactly once');
const teams=new Set(live.rankings.map(r=>r.team));
assert.equal(teams.size,30,'Duplicate NBA rating teams');
const moves=live.movement?.daily_change;
assert.ok(moves&&Object.keys(moves).length===30,'Missing NBA daily movement snapshot');
for(const [team,v] of Object.entries(moves)){
 assert.ok(teams.has(team),'Unknown team in movement: '+team);
 assert.ok(Number.isFinite(v),'Nonfinite daily Elo for '+team);
}
const sum=Object.values(moves).reduce((a,b)=>a+b,0);
assert.ok(Math.abs(sum)<0.0001,'Daily Elo must be zero sum');
const ids=live.events.map(g=>String(g.id||g.game_id||''));
assert.ok(ids.every(Boolean),'Missing final game IDs');
assert.equal(new Set(ids).size,ids.length,'Duplicate final game IDs');
// Run the real reader renderer, not a regex for a retired variable name.
async function render(pageKind){
 const app={innerHTML:''};
 const browser={
  URL,URLSearchParams,AbortSignal,location:{href:'https://nba.test/nba-'+pageKind+'.html',pathname:'/nba-'+pageKind+'.html',search:''},
  document:{body:{dataset:{page:pageKind}},querySelector:s=>s==='#app'?app:null,addEventListener(){}},
  window:{SLTBasketballDeskLayout:{rankingTable:rows=>rows.map(row=>'<article data-href="'+row.href+'">'+row.extra+'</article>').join('')}},
  fetch:async path=>{
   const file=path.split('?')[0];
   if(file==='data/nba-2026-27-current-provisional.json')return {ok:true,json:async()=>live};
   if(file==='data/nba-elo-shadow-2026-27.json')return {ok:true,json:async()=>earned};
   return {ok:false};
  },
  setInterval(){},console
 };
 await vm.runInNewContext(js,browser,{filename:'nba-newspaper.js'});
 return app.innerHTML;
}
const standings=await render('standings');
assert.match(standings,/<th class="num">Daily Δ<\/th>/);
const eastDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const latest=eastDate.format(new Date(earned.events.at(-1).date));
const lastDay=earned.events.filter(g=>eastDate.format(new Date(g.date))===latest);
const ranking=await render('rankings');
for(const {team,elo} of earned.rankings){
 const delta=lastDay.reduce((total,g)=>total+(g.home===team?g.home_elo_change:g.away===team?-g.home_elo_change:0),0);
 const expected=(delta>0?'▲ +':delta<0?'▼ -':'— ')+Math.abs(delta).toFixed(3);
 const tableRow=standings.split('<tr>').find(r=>r.includes('data-team-code="'+team+'"'));
 assert.ok(tableRow?.includes('>'+expected+'</span>'),team+' daily change must render last verified Eastern date earned movement: '+expected);
 const season=elo-1500,seasonText=(season>0?'+':'')+season.toFixed(1);
 const rankRow=ranking.split('<article ').find(r=>r.includes('?team='+team+'"'));
 assert.ok(rankRow?.includes('<small>Since 1500</small><b>'+seasonText+'</b>'),team+' season movement must render against the fixed 1500 start: '+seasonText);
}
console.log('NBA newspaper Elo PASS: 30 displayed season and daily movements, '+ids.length+' unique finals, zero-sum daily movement; no alternate baseline rankings');
