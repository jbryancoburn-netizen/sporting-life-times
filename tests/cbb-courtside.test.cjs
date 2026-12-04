/* Independent Courtside contract: zero-cost inputs; never fabricate live or USRS. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const js=fs.readFileSync(path.join(root,'cbb-live-center.js'),'utf8');
const sharedScorebug=fs.readFileSync(path.join(root,'cbb-ledger-scorebug.js'),'utf8');
const sharedCSS=fs.readFileSync(path.join(root,'cbb-ledger-scorecard.css'),'utf8');
const shell=fs.readFileSync(path.join(root,'cbb-game-center.html'),'utf8');
const courtsideRedirect=(search,hash='')=>vm.runInNewContext(
  shell.match(/<script>([\s\S]+)<\/script>/)[1],
  {
    URL, URLSearchParams,
    document:{getElementById:()=>({})},
    location:{
      href:'https://example.test/cbb-game-center.html',
      search,hash,
      replace(url){return url;}
    }
  }
);
assert.equal(courtsideRedirect('?gender=women&day=2026-11-15&game=401926959'),'https://example.test/ncaam-slate.html?gender=women&game=401926959&date=2026-11-15',
  'Retired Game Center links must preserve the edition, date, and matchup');
assert.equal(courtsideRedirect('?gender=women'),
  'https://example.test/ncaam-slate.html?gender=women&view=live');
assert.equal(courtsideRedirect('?gender=men&view=final&date=2026-11-15','#slate-root'),
  'https://example.test/ncaam-slate.html?gender=men&view=final&date=2026-11-15#slate-root');
const navScript=fs.readFileSync(path.join(root,'cbb-edition-navigation.js'),'utf8');
assert.match(navScript,/label === 'Scores' \? 'Daily Ledger' : label/);
assert.doesNotMatch(navScript,/Courtside Desk/i);
for(const page of ['ncaam-conference.html','ncaam-slate.html','college-basketball.html']){
  const html=fs.readFileSync(path.join(root,page),'utf8');
  assert.match(html,/>Daily Ledger<\/a>/);
  assert.doesNotMatch(html,/>Live Game Center<\/a>|Courtside Desk/i);
}
const hubScript=fs.readFileSync(path.join(root,'mbb-newspaper.js'),'utf8');
assert.match(hubScript,/frame.title='Daily Ledger and Recent Finals'/);
assert.doesNotMatch(fs.readFileSync(path.join(root,'ncaam-slate.js'),'utf8'),/Courtside Desk/i);
const css=fs.readFileSync(path.join(root,'cbb-live-center.css'),'utf8');
const brand=fs.readFileSync(path.join(root,'slt-courtside-network.js'),'utf8');
const read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8'));
assert(js.includes('The Daily Ledger')&&css.includes('SLT COURTSIDE EDITION'));
assert(!shell.includes('slt-courtside-network.js'),'retired duplicate network must not load in Courtside');
assert(brand.includes('Retired 2026-11-03'),'duplicate network asset must remain retired');
function load(gender){
  const patch=js.replace(/\s+boot\(\);\s*\}\)\(\);\s*$/,'\n globalThis.SLTTest={state,normalizeEvent,normalizeSnapshot,modelFor,gameEditorial,statEditorial,gamefileStatStrip,storyNote,usrsLine,scorebug,radarBar,gameLink,courtDayFeed,certifiedArchivedFinals};\n})();');
  assert(patch.includes('globalThis.SLTTest'),'test harness injection');
  const sandbox={
    console,Date,Intl,URL,URLSearchParams,Number,Map,Set,Math,String,Array,RegExp,Promise,
    location:{search:gender==='women'?'?gender=women':'',pathname:'/cbb-game-center.html',href:'https://example.test/cbb-game-center.html'},
    window:{},
    document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]}
  };
  vm.runInNewContext(sharedScorebug,sandbox,{filename:'cbb-ledger-scorebug.js'});
  vm.runInNewContext(patch,sandbox,{filename:'cbb-live-center.js'});
  return sandbox.SLTTest;
}
const men=load('men'),women=load('women');
const rawLive={
  id:'401920982',date:'2026-11-01T14:30:00Z',
  status:{type:{state:'in',shortDetail:'Halftime'},displayClock:'0:00',period:1},
  competitions:[{competitors:[
    {homeAway:'home',team:{id:'222',displayName:'Villanova Wildcats',abbreviation:'VILL'},score:'35'},
    {homeAway:'away',team:{id:'87',displayName:'Notre Dame Fighting Irish',abbreviation:'ND'},score:'31'}
  ],venue:{fullName:'Palazzo dello Sport'},neutralSite:true,broadcasts:[{names:['Fox']}]}]
};
const live=men.normalizeEvent(rawLive);
assert.equal(live.phase,'live');
assert.equal(live.away.team.id,'87');
assert.equal(live.home.team.id,'222');
assert.match(men.gameEditorial(live),/Villanova Wildcats leads by 4/);
assert(!men.gameEditorial(live).includes('9–2 run'));
const unified=men.scorebug(live);
assert.match(unified,/ledger26-scorebug/,'Courtside must use the same canonical scorebug as the Ledger');
assert.match(unified,/ledger26-monogram/,'one newspaper insignia, not separate scorebug artwork');
assert.equal((unified.match(/ledger26-scorebug/g)||[]).length,1,'exactly one scorebug per game');
assert(!unified.includes('cbb-gamefile.html?'),'do not duplicate inline Gamefile with a second link');
assert.match(unified,/data-cbb-details/,'the scorebug must open its native inline Gamefile');
assert.match(unified,/data-cbb-toggle/,'scorebug remains expandable');
assert(!men.scorebug(live).includes('cbb-usrs-module'),'full model ratings must not crowd game cards');
assert(!men.scorebug(live).includes('cbb-story-note'),'no repetitive editorial prose under every scorecard');
// Live Gamefile must show named schools and sourced totals, never generic
// home/away text or invented values.
assert(!men.scorebug(live).includes('>AWAY</span>'));
assert(!men.scorebug(live).includes('>HOME</span>'));
const verifiedBox={boxscore:{teams:[
 {team:{id:'87'},statistics:[{name:'totalRebounds',displayValue:'10'},
   {name:'fieldGoalPct',displayValue:'41.2'}, {name:'turnovers',displayValue:'5'}]},
 {team:{id:'222'},statistics:[{name:'totalRebounds',displayValue:'16'},
   {name:'fieldGoalPct',displayValue:'48.5'}, {name:'turnovers',displayValue:'7'}]}
]}};
const statRail=men.gamefileStatStrip(live,verifiedBox);
assert.match(statRail,/GAME NUMBERS/);
assert.match(statRail,/10/);
assert.match(statRail,/16/);
assert.match(statRail,/41.2/);
assert.match(statRail,/48.5/);
assert(!statRail.includes('3PT%'),'missing metrics must not be fabricated');
men.state.summaryCache.set(live.id,{at:Date.now(),data:verifiedBox});
assert.match(men.statEditorial(live),/Villanova Wildcats leads the rebounding battle 16–10/);
assert(!men.statEditorial(live).includes('away–home'));
assert.equal(men.gamefileStatStrip({...live,statsDisputed:true},verifiedBox),'',
 'disputed box figures may not enter the live gamefile');
assert(!js.includes('id="cbb-radar-host"'),'remove decorative zero-value watch dashboard');
assert(!js.includes('data-cbb-close'),'scoreboard no longer creates inline box score');
const legacyGame=fs.readFileSync(path.join(root,'cbb-gamefile.html'),'utf8');
assert(legacyGame.includes("location.replace('ncaam-slate.html?' + next)")&&!legacyGame.includes('cbb-gamefile-root'),
 'Saved game URLs must forward to native Daily Ledger details');
assert.match(men.gameLink({id:'401920982'}),/^ncaam-slate\.html\?date=[^&]+&game=401920982$/);
// The cross-sport logo navigation was intentionally removed; it must stay absent.
assert(!shell.includes('slt-courtside-network.css'),'retired duplicate logo network CSS must not load');
const snapshot=men.normalizeSnapshot({id:'401920982',date:'2026-11-01T14:30Z',state:'in',status:'Halftime',teams:[
 {id:'87',home_away:'away',name:'Notre Dame Fighting Irish',score:'31'},
 {id:'222',home_away:'home',name:'Villanova Wildcats',score:'35'}
]});
assert.equal(snapshot.phase,'upcoming','stale snapshots must not be LIVE');

assert(js.includes("fetchJSON('data/mbb-retro-live-finals.json')"),'verified historical finals must be loaded for prior game dates');

const xref=read('data/ncaam-2026-27-espn-team-crosswalk.json');
const ratings=read('data/ncaam-2026-27-retro-primary.json');
assert.equal(ratings.starting_elo,1500);
const byNCAA=new Map(xref.teams.map(t=>[String(t.id),String(t.espn_id)]));
for(const t of ratings.rankings){const id=byNCAA.get(String(t.team_id));if(id)men.state.ratings.set(id,t);}
men.state.ratingsReady=men.state.ratings.size===365;

for(const t of xref.teams){
  men.state.crosswalk.set(String(t.espn_id),String(t.id));
  men.state.schoolNames.set(String(t.espn_id),String(t.name).replace(/\bSt\.$/,'State'));
}
// Editorial scorebugs must identify the school, never use first-letter
// provider codes such as FS / FA / B / OS / QUC.
const schoolSamples=[
 ['52','Florida State Seminoles','Florida State','Seminoles'],
 ['50','Florida A&M Rattlers','Florida A&M','Rattlers'],
 ['252','BYU Cougars','BYU','Cougars'],
 ['194','Ohio State Buckeyes','Ohio State','Buckeyes'],
 ['2737','Winthrop Eagles','Winthrop','Eagles'],
 ['2511','Queens University Royals','Queens (NC)','Royals']
];
for(const [id,full,school] of schoolSamples){
  const sample={id:'school-test-'+id,phase:'upcoming',date:'2026-11-02T18:00:00Z',
    away:{team:{id,displayName:full,abbreviation:full.split(' ').map(w=>w[0]).join('')},homeAway:'away'},
    home:{team:{id:'87',displayName:'Notre Dame Fighting Irish',abbreviation:'ND'},homeAway:'home'},
    source:'Verified sample'};
  const markup=men.scorebug(sample);
  const safeSchool=school.replace(/&/g,'&amp;');
  assert(markup.includes('class="ledger26-name">'+safeSchool),
    'Full canonical school name missing for '+full);
  assert(!new RegExp('class="ledger26-name">(?:FS|FA|B|OS|WIN|QUC)<').test(markup),
    'No home-brew first-letter abbreviation may appear as main label');
}
assert(sharedCSS.includes('.ledger26-name')&&sharedCSS.includes('white-space:normal'),
 'School names must wrap on mobile rather than be abbreviated or truncated');
const ledger=read('data/mbb-retro-live-finals.json');
const historical=men.certifiedArchivedFinals('2026-11-01',ledger);
assert(historical.some(g=>g.id==='401920982'&&Number(g.away.score)===74&&Number(g.home.score)===72),
  'independent historical final must remain available after crosscheck data becomes stale');
const outdated={...rawLive,status:{type:{state:'post',shortDetail:'Final'},displayClock:'0:00',period:2},
 competitions:[{...rawLive.competitions[0],competitors:rawLive.competitions[0].competitors.map(t=>({
   ...t,score:t.team.id==='87'?'74':'70'
 }))}]};
const archived=men.courtDayFeed('2026-11-01',{events:[outdated]},null,ledger);
const certified=archived.games.find(g=>g.id==='401920982');
assert(certified&&certified.phase==='final'&&Number(certified.away.score)===74&&Number(certified.home.score)===72,
  'NCAA 74-72 final must supersede stale ESPN 74-70 on historical dates');
assert.equal(certified.statsDisputed,true,'conflicting ESPN box and play stats must be quarantined');
assert(!men.scorebug(certified).includes('cbb-micro-statline'),'disputed stats cannot pollute score card');

// The newspaper scorebug standard is shared across sports. These are actual
// source integrations, not overlays placed over mismatched old cards.
const master=fs.readFileSync(path.join(root,'cbb-ledger-scorebug.js'),'utf8');
assert(master.includes('root.SLTSportsScorebug=')&&master.includes('root.SLTBasketballScorebug=root.SLTSportsScorebug'),
 'One sport-agnostic master renderer must serve the existing basketball desks');
const migrated=[
 ['nba-game-center.js','nba-game-center.html'],
 ['d2-basketball.js','d2-mens-basketball.html'],
 ['d3-basketball.js','d3-mens-basketball.html'],
 ['euroleague-live.js','euroleague.html'],
 ['nfl-edition-v3.js','nfl.html'],
 ['cfb-desk.js','cfb-scoreboard.html']
];
// The football newspaper front page is news-only. Its scoreboard lives at a dedicated URL.
const footballFront=fs.readFileSync(path.join(root,'college-football.html'),'utf8');
const cfbFrontRenderer=fs.readFileSync(path.join(root,'cfb-front-page.js'),'utf8');
assert(footballFront.includes('cfb-front-page.js')&&cfbFrontRenderer.includes("fetch('articles.json?cfb_news="),
  'news-only football landing page must load its attributed college football article feed');
assert(footballFront.includes('id="cfb-news"')&&footballFront.includes('id="cfb-departments"')&&
  (footballFront.match(/class="slt-front-byline"/g)||[]).length>=6,
  'football front page must provide sourced headlines and working departments before scripts run');
assert(cfbFrontRenderer.includes('grid.replaceChildren')&&cfbFrontRenderer.includes('Live refresh temporarily unavailable'),
  'football edition must refresh articles without clearing sourced fallback on errors');
assert(footballFront.includes('href="cfb-scoreboard.html"'),'football landing page links to its dedicated scoreboard');
assert(!footballFront.includes('src="cfb-desk.js'),'football landing page must not load the score renderer');
for(const [renderer,page] of migrated){
 const js=fs.readFileSync(path.join(root,renderer),'utf8');
 const html=fs.readFileSync(path.join(root,page),'utf8');
 assert(js.includes('SLTSportsScorebug?.render'),renderer+' must use the master scorebug');
 assert(html.includes('cbb-ledger-scorebug.js')&&html.includes('cbb-ledger-scorecard.css'),
  page+' must load its real shared renderer and stylesheet');
 assert(html.indexOf('cbb-ledger-scorebug.js')<html.indexOf(renderer),
  page+' must load master before its score renderer');
}

assert(!js.includes('function featuredGame('),'retired featured layout must not return');
assert(!js.includes('function row(t,phase,winning'),'retired scorebug renderer must not return');
assert(js.includes('letterpressMarkup(g)')&&js.includes('cbb-gamefile-letterpress'),
 'Full Gamefile and Courtside must share their letterpress scorebug');
assert(js.includes("for(const kind of ['coaches','ap'])"),
 'Both polls must feed the common scorebug');
assert(js.includes("SLTBasketballScorebug?.formatRetro(profile,state.rankTies") &&
  sharedScorebug.includes("function formatRetro(profile,tieCounts,maxRank)"),
 'Published RETRO Elo and tied national rank must come from the shared renderer');
for(const page of ['ncaam.html','college-basketball.html','ncaam-slate.html']){
 const html=fs.readFileSync(path.join(root,page),'utf8');
 assert(html.includes('cbb-ledger-scorebug.js')&&html.includes('cbb-ledger-scorecard.css'),
  page+' must load the same renderer and stylesheet');
}


men.state.preseason=true;
const first=men.modelFor(live);
assert(first&&first.available===false,'preseason cannot invent a favorite');
assert.equal(first.probability,undefined);
assert.match(men.usrsLine(live),/NO POWER EDGE UNTIL VERIFIED FINALS/);
const forecasts=read('data/ncaam-2026-27-upcoming-forecasts.json');
for(const f of forecasts.games)men.state.forecast.set(String(f.id).replace(/^espn:/,''),f);
men.state.forecastDate=forecasts.as_of;
men.state.preseason=false;
assert.equal(men.modelFor(live)?.probability,undefined,'neutral site probability suppressed');
const nonneutral={...live,neutral:false};
if(men.state.forecast.has(live.id)){
  assert(Number.isFinite(men.modelFor(nonneutral)?.probability),'active same-ID forecast can display');
}else{
  assert.equal(men.modelFor(nonneutral)?.probability,undefined,'a completed final must not retain a stale forecast');
}
// Exercise the forecast lookup with a fixed fixture even when the feed has no upcoming games.
const forthcoming={...nonneutral,id:'forecast-fixture',phase:'upcoming',date:'2026-11-21T19:00:00Z'};
const homeRating=men.state.ratings.get(String(forthcoming.home.team.id));
const awayRating=men.state.ratings.get(String(forthcoming.away.team.id));
men.state.forecastDate='2026-11-20';
men.state.forecast.set(forthcoming.id,{
  home_id:homeRating.team_id,away_id:awayRating.team_id,home_win_probability:0.63
});
assert.equal(men.modelFor(forthcoming)?.probability,0.63,'matching upcoming game uses its dated forecast');
const stale={...forthcoming,date:'2027-05-01T14:30:00Z'};
assert.equal(men.modelFor(stale)?.probability,undefined,'stale forecast suppressed');
const wbb=read('data/ncaaw-2026-27-retro-primary.json');
assert.equal(wbb.rankings.length,363);
for(const t of wbb.rankings)women.state.ratings.set(String(t.team_id),t);
women.state.ratingsReady=true;women.state.preseason=true;
const wEvent=women.normalizeEvent({...rawLive,id:'401920983'});
assert(women.modelFor(wEvent)&&women.modelFor(wEvent).probability===undefined);
assert(!women.usrsLine(wEvent).includes('pregame</strong>'),'women cannot inherit men probability');
assert(!css.includes('.cbb-team-identity .mbb-mark::after'),'no extra logo bands');
for(const page of ['nba.html','ncaam.html','college-basketball.html','euroleague.html','nbl.html']){
 const html=fs.readFileSync(path.join(root,page),'utf8');
 assert(!html.includes('slt-courtside-network.js')&&!html.includes('slt-courtside-network.css'),page+' must not revive retired navigation');
}
// The Retro clean-slate newspaper must not pretend the first alphabetical teams are leaders.
const mbbHome=fs.readFileSync(path.join(root,'mbb-newspaper.js'),'utf8');
const mbbCSS=fs.readFileSync(path.join(root,'mbb-newspaper.css'),'utf8');
assert(!mbbHome.includes('teams.slice(0,4).map(t=>'), 'preseason hero cannot present first 4 alphabetically');
assert(!mbbHome.includes("League leader by Elo: '+esc(members[0].team)"), 'conference leader must not be the first listed school');
assert(mbbCSS.includes('.hero-facts'), 'homepage uses compact factual editorial figures');
assert(!mbbCSS.includes("content:'USRS PRESEASON · TOP FOUR'"),'no stale Top Four pseudoelement');
assert(mbbHome.includes('Scores, standings and independent ratings'),'homepage has clear news-focused intro');
const helperStart=mbbHome.indexOf('function featuredRatings(){');
const helperEnd=mbbHome.indexOf('function home(){',helperStart);
assert(helperStart>=0&&helperEnd>helperStart, 'preseason editorial helpers are bundled');
const alpha={team:'A School',team_id:'a',elo:1500,rank:1};
const zulu={team:'Z School',team_id:'z',elo:1500,rank:1};
const edition={
  location:{pathname:'/ncaam.html'},cross:{teams:[]},
  live:false,retroPreseason:true,teams:[alpha,zulu],esc:x=>String(x),number:(x)=>Number(x).toFixed(0),
  teamURL:t=>'team.html?team='+t.team_id,logo:()=>'<i>logo</i>'
};
vm.runInNewContext(mbbHome.slice(helperStart,helperEnd)+
 '\nglobalThis.editorial={featuredRatings,preseasonPowerboard,conferenceLeaderText}',edition);
assert.match(edition.editorial.featuredRatings(),/365/);
assert(!edition.editorial.featuredRatings().includes('A School'), 'all-tied hero cannot arbitrarily name school A');
assert.match(edition.editorial.conferenceLeaderText([alpha,zulu]),/Every team begins at 1500/);
edition.retroPreseason=false;
assert.match(edition.editorial.featuredRatings(),/not currently verified/, 'unavailable rating sources must not invent preseason ties');
assert.match(edition.editorial.conferenceLeaderText([alpha,zulu]),/not verified/, 'conference leaders withheld when rating source fails');
edition.retroPreseason=true;
edition.live=true;edition.teams=[alpha,{...zulu,elo:1560,rank:1}];
const rated=edition.editorial.featuredRatings();
assert(rated.indexOf('Z School')<rated.indexOf('A School'), 'once games exist the higher rated team leads');
assert.match(edition.editorial.conferenceLeaderText(edition.teams),/Z School/);
assert.match(edition.editorial.conferenceLeaderText([alpha,zulu]),/2 schools tied/);
const season0=read('data/ncaam-2026-27-retro-primary.json');
if(season0.games_played===0){
  assert.equal(new Set(season0.rankings.map(x=>x.elo)).size,1,'real preseason rating file is tied');
  assert.equal(season0.rankings[0].elo,1500);
}
// 2027 Bracket Watch: the official 76-team structure, not a two-column 152-row wall.
const bracketJS=fs.readFileSync(path.join(root,'mbb-newspaper.js'),'utf8');
const bracketLayout=fs.readFileSync(path.join(root,'cbb-bracket-watch-layout.js'),'utf8');
const womenBracket=fs.readFileSync(path.join(root,'wbb-bracket-watch.js'),'utf8');
const bracketPage=fs.readFileSync(path.join(root,'ncaam-tournament.html'),'utf8');
assert(bracketPage.includes('cbb-bracket-watch-layout.js')&&bracketJS.includes('SLTBracketWatch.render')&&womenBracket.includes('SLTBracketWatch.render'),'both editions render the shared bracket layout');
const compareJS=fs.readFileSync(path.join(root,'mbb-selection-comparison.js'),'utf8');
const bracketCSS=fs.readFileSync(path.join(root,'mbb-newspaper.css'),'utf8');
assert(bracketJS.includes('tournament-dek')&&bracketLayout.includes('bracket-region-tabs'),'regional brackets precede model analysis');
assert(bracketLayout.includes('data-bracket-panel')&&bracketLayout.includes('aria-selected'),'four regions are selectable without scrolling through four brackets');
assert(bracketLayout.includes('bracket-pod-feed')&&bracketLayout.includes('match(pairs[2*i+1],game+1)'),'first-round games stay grouped in advancement order');
assert(bracketJS.includes('<dt>Projected AQs</dt><dd>32</dd>')&&bracketJS.includes('<dt>At-large bids</dt><dd>44</dd>'),'official field structure is shown');
assert(compareJS.includes("const method=app.querySelector('#method')"),'supplemental model comparison belongs after the field and opening-round bracket');
assert(compareJS.includes('selection-all')&&compareJS.includes('<details'),'full 76-team lists must collapse by default');
assert(compareJS.includes('No verified 2026–27 résumé exists yet'),'preseason poll illustration must not be marketed as a committee forecast');
assert(bracketCSS.includes('.selection-compare-intro')&&bracketCSS.includes('.bracket-grid--selectable'),'bracket UI has mobile rules');
assert(!compareJS.includes('<h3>Committee-style field · 76 teams</h3>'),'remove uncollapsed 76-item committee list');
// CourtCast: only source-reported play events may move the schematic ball.
const courtSource=fs.readFileSync(path.join(root,'cbb-live-court.js'),'utf8');
const courtCSS=fs.readFileSync(path.join(root,'cbb-live-court.css'),'utf8');
const courtFile=fs.readFileSync(path.join(root,'ncaam-slate.html'),'utf8');
const courtWorld={window:{},setInterval:()=>0,clearInterval:()=>{},requestAnimationFrame:fn=>fn()};
vm.runInNewContext(courtSource,courtWorld,{filename:'cbb-live-court.js'});
const court=courtWorld.window.SLTCourt;
assert(court&&typeof court.parsePlays==='function'&&typeof court.mount==='function');
const playRows=[
 {id:'100',text:'Notre Dame made three point jumper',shootingPlay:true,scoringPlay:true,
  coordinate_x:15,coordinate_y:22,coordinate_system:'halfcourt_feet_v1',team:{id:'87'},period:{number:1},clock:{displayValue:'12:20'}},
 {id:'101',text:'Villanova defensive rebound',team:{id:'222'},period:{number:1},clock:{displayValue:'12:15'}},
 {id:'102',text:'Villanova turnover',team:{id:'222'},period:{number:1},clock:{displayValue:'12:07'}}
];
assert.equal(court.parsePlays({plays:playRows}).length,3);
assert.equal(court.parsePlays({}).length,0,'no fabricated play data');
assert.equal(court.parsePlays({plays:{items:playRows}}).length,3,'ESPN item container supported');
const fakeGame={id:'401920982',phase:'final',away:{team:{id:'87',abbreviation:'ND'}},
 home:{team:{id:'222',abbreviation:'VILL'}}};
assert(court.location(court.parsePlays({plays:playRows})[0])?.x>50,'approved normalized shot coordinates may generate a point');
assert.equal(court.location(court.parsePlays({plays:[{text:'Made shot',shootingPlay:true,coordinate_x:15,coordinate_y:22}]})[0]),null,
 'unlabeled coordinates cannot be guessed as court coordinates');
assert.equal(court.location(court.parsePlays({plays:playRows})[1]),null,'a rebound cannot have an invented ball coordinate');
assert.equal(court.location(court.parsePlays({plays:playRows})[2]),null,'a turnover cannot have an invented ball coordinate');
assert.equal(court.location(court.parsePlays({plays:[{id:'103',text:'Player substitution',team:{id:'222'}}]})[0]),null,'substitutions never move a ball');
assert.equal(court.location(court.parsePlays({plays:[{id:'104',text:'Made jumper',shootingPlay:true,coordinate_x:-100,coordinate_y:99}]})[0]),null,'invalid coordinates are discarded');
const fakeNode={innerHTML:'',isConnected:true,addEventListener:()=>{},querySelector:()=>null};
court.mount(fakeNode,fakeGame,{plays:playRows});
assert.match(fakeNode.innerHTML,/COURTCAST/);
assert.match(fakeNode.innerHTML,/SOURCE-REPORTED SHOT LOCATIONS/);
assert.match(fakeNode.innerHTML,/slc-shot-made/);
assert(!fakeNode.innerHTML.includes('slc-ball'), 'no fictitious basketball marker is rendered');
assert.match(fakeNode.innerHTML,/Notre Dame Radio Network/);
assert.match(fakeNode.innerHTML,/thevarsitynetwork.com/);
assert(!fakeNode.innerHTML.includes('<audio'), 'do not rebroadcast rights-held radio');

const realScorePlays=[
 {id:'a',text:'Away jumper',awayScore:2,homeScore:0,period:{number:1}},
 {id:'b',text:'Home made three',awayScore:2,homeScore:3,period:{number:1}},
 {id:'c',text:'Away dunk',awayScore:4,homeScore:3,period:{number:1}}
];
const flowPlays=court.parsePlays({plays:realScorePlays});

const finalConflict={...fakeGame,away:{...fakeGame.away,score:'74'},home:{...fakeGame.home,score:'72'}};
const staleFinalPlays=court.parsePlays({plays:[
 {id:'z1',text:'Foul',awayScore:70,homeScore:70,clock:{displayValue:'0:30'},period:{number:2}},
 {id:'z2',text:'Away 3PT',awayScore:73,homeScore:70,clock:{displayValue:'0:10'},period:{number:2}},
 {id:'z3',text:'Away free throw',awayScore:74,homeScore:70,clock:{displayValue:'0:00'},period:{number:2}}
]});
assert.match(court.verifyPlayScores(staleFinalPlays,finalConflict).reason,/disagree with the verified final/);
assert.equal(court.gameFlow(staleFinalPlays,finalConflict),'','70-point stale final must not produce a source-conflicting chart');
const wrongNode={innerHTML:'',isConnected:true,addEventListener:()=>{},querySelector:()=>null};
court.mount(wrongNode,finalConflict,{plays:[
 {id:'z1',text:'Foul',awayScore:70,homeScore:70},
 {id:'z2',text:'Away scores',awayScore:73,homeScore:70},
 {id:'z3',text:'Away free throw',awayScore:74,homeScore:70}
]},{updatedAt:Date.now()});
assert.match(wrongNode.innerHTML,/GAME FLOW UNAVAILABLE/,'false scoring timeline must display a plain conflict notice');
assert(!wrongNode.innerHTML.includes('<polyline'),'no score curve drawn from disputed official final');
const reverse=court.parsePlays({plays:[
 {id:'r1',text:'End play',awayScore:74,homeScore:72,period:{number:2},clock:{displayValue:'0:01'}},
 {id:'r2',text:'Middle play',awayScore:72,homeScore:70,period:{number:2},clock:{displayValue:'0:20'}},
 {id:'r3',text:'Earlier play',awayScore:70,homeScore:70,period:{number:2},clock:{displayValue:'0:40'}}
]});
assert.equal(reverse[0].id,'r3','reverse-ordered provider events must be chronological before replay');
assert.equal(reverse.at(-1).id,'r1','last play must actually be most recent');
assert.equal(court.verifyPlayScores(reverse,{...finalConflict,away:{...finalConflict.away,score:74},home:{...finalConflict.home,score:72}}).ok,true);
const rollback=court.parsePlays({plays:[
 {id:'1',text:'Score',awayScore:4,homeScore:2},
 {id:'2',text:'Data rollback',awayScore:2,homeScore:2},
 {id:'3',text:'Score',awayScore:5,homeScore:4}
]});
assert.equal(court.verifyPlayScores(rollback).ok,false,'score rollback must not be graphed');

assert.match(court.gameFlow(flowPlays),/GAME FLOW/,'source score progression renders live visual');
assert.match(court.gameFlow(flowPlays),/AWAY 4/,'curve uses actual final play scores');
assert.match(court.gameFlow(flowPlays),/HOME 3/,'does not invent score');
const namedGame={...fakeGame,away:{...fakeGame.away,team:{...fakeGame.away.team,shortDisplayName:'Merrimack',color:'135b84'}},
 home:{...fakeGame.home,team:{...fakeGame.home.team,shortDisplayName:'App State',color:'e0b43e'}}};
const teamFlow=court.gameFlow(flowPlays,namedGame);
assert.match(teamFlow,/MERRIMACK LEAD/);
assert.match(teamFlow,/APP STATE LEAD/);
assert.match(teamFlow,/MERRIMACK 4/); // Endpoint names use schools, not provider-made initials.
assert.match(teamFlow,/#135b84/);
assert.match(teamFlow,/#e0b43e/);
assert(!teamFlow.includes('AWAY LEAD'));
assert.match(teamFlow,/LATEST REPORTED MARGIN/);
assert.match(teamFlow,/MERRIMACK \+1 POINT/,'latest actual margin is clearly named');
assert.match(teamFlow,/MERRIMACK \+2/,'away largest reported lead is sourced');
assert.match(teamFlow,/APP STATE \+1/,'home largest reported lead is sourced');
assert.match(teamFlow,/slc-flow-zero/,'zero-point tie baseline must be visible');
assert.match(teamFlow,/slc-flow-tick/,'numerical point difference is labeled on vertical axis');
assert.match(teamFlow,/ACTUAL POINT MARGIN/,'chart is not a pregame betting spread');
const tiePlays=court.parsePlays({plays:[
 {id:'t1',text:'Away two',awayScore:2,homeScore:0},
 {id:'t2',text:'Home one',awayScore:2,homeScore:1},
 {id:'t3',text:'Home one',awayScore:2,homeScore:2}
]});
assert.match(court.gameFlow(tiePlays,namedGame),/TIED · 0 POINTS/,'ties must not incorrectly declare a leader');
const homeAhead=court.parsePlays({plays:[
 {id:'h1',text:'Away two',awayScore:2,homeScore:0},
 {id:'h2',text:'Home three',awayScore:2,homeScore:3},
 {id:'h3',text:'Home two',awayScore:2,homeScore:5}
]});
assert.match(court.gameFlow(homeAhead,namedGame),/APP STATE \+3 POINTS/,'home lead uses actual score margin');
const bigMargin=court.parsePlays({plays:[
 {id:'b1',text:'Away two',awayScore:2,homeScore:0},
 {id:'b2',text:'Away scores',awayScore:15,homeScore:3},
 {id:'b3',text:'Away scores',awayScore:35,homeScore:3}
]});
const bigChart=court.gameFlow(bigMargin,namedGame);
assert.match(bigChart,/MERRIMACK \+32 POINTS/,'large real margins must not be capped');
assert.match(bigChart,/slc-flow-tick/,'wide margins must still render scaled tick labels');

const namedNode={innerHTML:'',isConnected:true,addEventListener:()=>{},querySelector:()=>null};
court.mount(namedNode,{...namedGame,id:'named-match'}, {plays:realScorePlays});
assert.match(namedNode.innerHTML,/slc-away-name/);
assert.match(namedNode.innerHTML,/MERRIMACK/);
assert.match(namedNode.innerHTML,/APP STATE/);
assert.equal(court.gameFlow(court.parsePlays({plays:[{text:'Rebound'},{text:'Substitution'}]})),'','no fabricated scoring flow');
const flowNode={innerHTML:'',isConnected:true,addEventListener:()=>{},querySelector:()=>null};
court.mount(flowNode,{...fakeGame,id:'score-flow'}, {plays:realScorePlays});
assert.match(flowNode.innerHTML,/GAME FLOW/,'fallback replaces empty court when source score data exists');
assert(!flowNode.innerHTML.includes('slc-ball'),'flow visualization cannot show a fake ball');

assert.match(fakeNode.innerHTML,/Villanova turnover/);
assert(!fakeNode.innerHTML.includes('actual ball position'));
const missingNode={innerHTML:'',isConnected:true,addEventListener:()=>{},querySelector:()=>null};
court.mount(missingNode,{...fakeGame,id:'401920983'},null);
assert.match(missingNode.innerHTML,/No verified play-by-play/,'missing source shows no invented possessions');
assert.match(missingNode.innerHTML,/COURT VIEW NOT AVAILABLE/,'empty feed should not render a decorative hardwood court');
assert(!missingNode.innerHTML.includes('slc-floor'),'no source events means no mock basketball court');
assert(courtFile.includes('cbb-live-court.js')&&courtFile.includes('cbb-live-court.css'),
 'CourtCast JS and CSS must load with the inline game details in the Ledger');
// The safer single-source flow must reconcile live period totals before graphing.
assert(js.includes("window.SLTInlineGamefile?.periodScoreSnapshot"),
 'Game Center must reuse the canonical Gamefile period-score verifier');
assert(js.includes("flowMatches?raw:null") && js.includes("currentFlow?raw:null"),
 'CourtCast must withhold mismatched live feeds in full and inline Gamefiles');
assert(js.includes("SLTCourt.mount(document.getElementById('cbb-courtcast-root'),g,flowMatches?raw:null,{updatedAt:entry?.at||0})"),
 'Full Gamefile must mount sourced score-and-plays data only when verified');
assert(js.includes("SLTCourt.mount(court,g,currentFlow?raw:null,{updatedAt:entry?.at||0,inline:true})"),
 'Inline Gamefile must mount sourced score-and-plays data only when verified');
assert(courtCSS.includes('prefers-reduced-motion'),'accessible reduced-motion state is required');
assert(!courtSource.includes("function location(play,g)"), 'remove guessed team-side event positions');
assert(!courtCSS.includes('.slc-ball{'), 'CSS for invented moving ball must be eliminated');
console.log('PASS Courtside: live/snapshot separation, away/home, verified notes, gender-isolated Elo, neutral/site/stale model checks, navigation, no logo overlay.');
// The existing publisher runs this check; enforce the new functional slate contract as well.
require('./ncaam-slate.test.cjs');
