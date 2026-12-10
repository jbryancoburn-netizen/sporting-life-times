const test=require('node:test');
const assert=require('node:assert/strict');
const {lookup,slot}=require('../d2-boxscore.js');
const standings=require('../d2-conference-standings.js');
const VUU='virginia-union', WSSU='winston-salem-state';
const boxUrl='https://vuusports.com/sports/mens-basketball/stats/2026-27/winston-salem-state-university/boxscore/5339';
const orientation='d2-two-school-site-orientation-v1';
const box={id:'6664847',date:'2026-11-21',away:WSSU,home:VUU,away_score:36,home_score:65,
  source_type:'school',official_url:boxUrl,away_stats:{points:36},home_stats:{points:65},
  away_players:[{name:'WSSU player',points:36}],home_players:[{name:'VUU player',points:65}]};
const payload={schema:1,season:'2026-27',division:'II',gender:'men',date:box.date,games:{[box.id]:box}};
const corrected={id:box.id,date:box.date,away:VUU,home:WSSU,away_score:65,home_score:36,gender:'men',
  status:'final',verified:true,elo_eligible:true,neutral:false,conference_game:true};

test('Gamefile keeps the complete archived box through the scores-first orientation change',()=>{
  const match={...corrected,siteOrientation:orientation};
  const g=lookup(payload,match);
  assert.ok(g);
  assert.deepEqual(g.away_players,box.home_players);
  assert.deepEqual(g.home_players,box.away_players);
  assert.equal(g.official_url,boxUrl);
  assert.equal(box.away,WSSU);
  assert.equal(lookup(payload,corrected),null);
  assert.equal(lookup({...payload,games:{[box.id]:{...box,official_url:'https://bad.example/unknown'}}},match),null);
  assert.equal(lookup({...payload,games:{[box.id]:{...box,home_stats:{points:36}}}},match),null);
  const html=slot({...corrected,site_orientation_correction:{method:orientation}},
   {name:'Virginia Union',slug:VUU},{name:'Winston-Salem State',slug:WSSU},'men');
  assert.match(html,/siteOrientation/);
});

test('CIAA standings still count the exact same winner and loser once',()=>{
  const teams=[VUU,WSSU].map(id=>({id,name:id,conference:'CIAA',d2_confirmed:true,w:0,l:0}));
  const reversed={...corrected,away:WSSU,home:VUU,away_score:36,home_score:65};
  const a=standings.board(teams,[reversed],'CIAA');
  const b=standings.board(teams,[corrected,reversed],'CIAA');
  assert.equal(b.verifiedFinals,1);
  assert.deepEqual(a.rows,b.rows);
  assert.equal(b.rows.find(r=>r.id===VUU).leagueWins,1);
});
