import fs from 'node:fs';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const read=p=>fs.readFileSync(p,'utf8');
const index=read('sports.html');
const js=read('league-desks.js');
const css=read('league-desk.css');
assert(index.includes('id="league-search"'),'directory search missing');
assert(css.includes('@media(max-width:650px)'),'mobile layout missing');
const found=[...index.matchAll(/class="league-directory-link" href="([^"]+\.html)"/g)].map(m=>m[1]);
assert.equal(new Set(found).size,found.length,'duplicate desk links');
const expected=[
 ['nba','euroleague','nbl','bbl','ncaam','d2-mens-basketball','d2-womens-basketball','d3-mens-basketball','d3-womens-basketball'],
 ['nfl','cfl','college-football','fcs-football','d2-football','d3-football'],
 ['mlb','college-baseball'],
 ['nhl','ahl','echl','college-hockey'],
 ['epl','english-championship','mls','champions-league','europa-league','conference-league','college-soccer']
].flat().map(slug=>slug+'.html');
assert.deepEqual(found,expected,'the curated Sports Desks links or department order changed');
for(const page of found){
 assert(fs.existsSync(page),'missing dedicated page: '+page);
 const html=read(page);
 assert(/sporting life/i.test(html),'masthead missing: '+page);
 // DIII newspapers use a complete inter-division nav linking the main front page,
 // not the later, post-overhaul sports.html return chip.
 assert(html.includes('sports.html')||html.includes('cbb-edition-navigation.js')||
   (['d3-mens-basketball.html','d3-womens-basketball.html'].includes(page)&&html.includes('index.html')),
   'return navigation missing: '+page);
 if(page==='college-soccer.html'){
  assert(html.includes('college-soccer-visual-desk.css'),'Soccer visual edition stylesheet missing');
  assert(html.includes('college-soccer-unified.css'),'Soccer unified layout missing');
  assert(html.includes('college-soccer-men.html'),"Soccer men's edition navigation missing");
 }else if(['d2-mens-basketball.html','d2-womens-basketball.html'].includes(page)){
  assert(html.includes('d2-basketball.js'),'DII newspaper renderer missing: '+page);
  assert(html.includes('d2-basketball.css'),'DII newspaper stylesheet missing: '+page);
  // DII uses one shared mount for the conference list and selected league.
  // The interactive standings board is constructed only on a league route.
  for(const id of ['game-grid','elo-board','team-directory','conferences'])
   assert(html.includes('id="'+id+'"'),'DII desk '+id+' missing: '+page);
  assert(/<script\b[^>]*\bsrc=["']d2-conference-desk\.js(?:\?[^"']*)?["']/.test(html),
   'DII conference desk script missing: '+page);
  const renderer=read('d2-conference-desk.js');
  for(const id of ['conference-board','d2-conference-pill-list','d2-conf-sort'])
   assert(renderer.includes('id="'+id+'"'),'DII rendered desk '+id+' missing: '+page);
 }else if(['d3-mens-basketball.html','d3-womens-basketball.html'].includes(page)){
  assert(html.includes('d3-basketball.js'),'DIII newspaper renderer missing: '+page);
  assert(html.includes('d3-basketball.css'),'DIII newspaper stylesheet missing: '+page);
  for(const id of ['game-grid','elo-board','team-directory','conference-board'])
   assert(html.includes('id="'+id+'"'),'DIII desk '+id+' missing: '+page);
 }else if(page==='ncaam.html'){
  assert(html.includes('cbb-edition-navigation.js'),'college basketball edition navigation missing');
  assert(html.includes('chronicle-main'),'college basketball Chronicle missing');
 }else if(page==='nfl.html'){
  assert(/nfl-edition(?:-v3)?\.js/.test(html),'NFL edition loader missing');
  assert(html.includes('id="nfl-app"'),'NFL edition mount missing');
 }else if(!['nba.html','epl.html','euroleague.html','college-basketball.html','college-football.html'].includes(page)){
  for(const id of ['league-news-grid','league-standings-table','league-final-lines','league-result-ledger','league-upcoming-games','league-snapshot'])assert(html.includes('id="'+id+'"'),id+' missing from '+page);
  assert(html.includes('league-desks.js'),'shared data loader missing: '+page);
 }
 if(page==='college-football.html'){
  assert(html.includes('cfb-front-page.js'),'College football newspaper loader missing');
  assert(html.includes('href="cfb-rankings.html"'),'College football ratings section missing');
 }
 if(page==='college-basketball.html'){
  assert(html.includes('mbb-newspaper.js'),'College basketball newspaper loader missing');
  assert(html.includes('id="app"'),'College basketball newspaper app missing');
 }
 if(page==='euroleague.html'){
  assert(html.includes('euroleague-edition.js'),'EuroLeague edition loader missing');
  assert(html.includes('standings-panel'),'EuroLeague standings panel missing');
 }
}
for(const page of ['euroleague.html','nbl.html','ncaam.html','nfl.html','mlb.html','nhl.html','champions-league.html'])assert(found.includes(page),'important league absent: '+page);
const scores=JSON.parse(read('multi_scoreboards.json'));for(const l of scores.leagues){
 const escaped=JSON.stringify(l.league).slice(1,-1);
 assert(js.includes(escaped),'published scoreboard league not mapped to desk: '+l.league);
}
for(const p of ['league-desks.js']){const check=spawnSync(process.execPath,['--check',p],{encoding:'utf8'});assert.equal(check.status,0,p+' syntax invalid: '+check.stderr)}
console.log('PASS: '+found.length+' unique league desks, navigation, page sections, scoreboard mapping, mobile CSS, and shared JS syntax');
