const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'cbb-player-leader-pills.js'), 'utf8');

async function leaders(search, badSeason) {
  const els = new Map(), calls = [];
  const element = id => {
    if (!els.has(id)) els.set(id, {
      value:'', textContent:'', innerHTML:'', options:[{}], listeners:{}, setAttribute(){}, add(){},
      addEventListener(event, fn){ this.listeners[event] = fn; }
    });
    return els.get(id);
  };
  const player = (name, team_id, pts, reb, games = 15) => ({name,team_id,pts,reb,games,ast:2,fg:50});
  const team = {id:'ncaa:1',name:'Charleston',espn_id:'1'};
  const files = {
    'data/ncaam-2026-27-espn-team-crosswalk.json':{season:'2026-27', teams:[team]},
    'data/mbb-current-player-stats.json':{
      season:badSeason ? '2025-26' : '2026-27',
      players:[player('Avery Guard',team.id,22,3),player('Drew Forward',team.id,13,12)],
      games:{g:[{name:'Avery Guard',team_id:team.id,player_id:'33'}]}
    },
    'data/mbb-newspaper-archive.json':{
      historical_season:'2025-26',players:[player('Archive Forward',team.id,21,10),player('Small Sample',team.id,32,6,2)]
    },
    'data/cbb-stats-players-women.json':{
      season:2027,gender:'women',minimumGames:3,
      metrics:['avgPoints','avgRebounds','avgAssists','avgSteals','avgBlocks','fieldGoalPct','trueShootingPct'],
      teams:{9:['9','Women’s School','Conference']},players:{123:['9','Women’s Leader',8,20,4,1,4,1,55,58]}
    }
  };
  class FixedDate extends Date {
    constructor(...args){ super(...(args.length ? args : ['2026-12-03T16:00:00Z'])); }
  }
  const mark = '<span class="mbb-mark" data-watermark-art="assets/school.png"></span>';
  vm.runInNewContext(source, {
    URL,URLSearchParams,Intl,Date:FixedDate,AbortSignal,Option:function(){},location:new URL('https://example.test/ncaam-players.html'+search),
    history:{replaceState(){}},document:{getElementById:element},
    window:{MBBLogos:{ready:Promise.resolve(),byNCAA:()=>mark,byESPN:()=>mark,colorForESPN:()=>({primary:'#851b33'})}},
    fetch:async file=>{calls.push(file);return {ok:!!files[file],json:async()=>files[file]};}
  });
  await new Promise(r=>setImmediate(r));
  return {element,calls};
}

test('opens current season and sorts and searches new pillbugs', async()=>{
  const {element,calls} = await leaders('?gender=men');
  assert.equal(element('stat-season').value,'current');
  assert.match(element('stat-note').textContent,/2026–27/);
  assert.equal(calls.includes('data/mbb-newspaper-archive.json'),false);
  const list = element('player-table');
  assert.match(list.innerHTML,/Avery Guard.*Drew Forward/);
  assert.match(list.innerHTML,/player-pill-watermark/);
  assert.match(list.innerHTML,/cbb-player\.html\?gender=men&amp;season=2027&amp;player=33/);
  const sort = element('player-sort');
  sort.value = 'reb';sort.listeners.change();
  assert.match(list.innerHTML,/Drew Forward.*Avery Guard/);
  const search = element('player-search');
  search.value = 'Avery';search.listeners.input();
  assert.match(list.innerHTML,/Avery Guard/);
  assert.doesNotMatch(list.innerHTML,/Drew Forward/);
});

test('honors an explicit archive and does not load it as current', async()=>{
  const previous = await leaders('?gender=men&season=2025-26');
  assert.equal(previous.element('stat-season').value,'archive');
  assert.match(previous.element('player-table').innerHTML,/Archive Forward/);
  assert.doesNotMatch(previous.element('player-table').innerHTML,/Small Sample|cbb-player\.html/);
  const stale = await leaders('?gender=men',true);
  assert.match(stale.element('player-count').textContent,/not available/);
  assert.equal(stale.element('player-table').innerHTML,'');
  const invalid = await leaders('?gender=men&season=2024-25');
  assert.equal(invalid.calls.length,0);
});

test('women’s leaderboard uses matching pillbugs and only women’s stats', async()=>{
  const {element,calls} = await leaders('?gender=women');
  assert.deepEqual(calls,['data/cbb-stats-players-women.json']);
  assert.match(element('player-table').innerHTML,/Women’s Leader.*Women’s School/);
  assert.match(element('player-table').innerHTML,/ncaaw-team\.html\?team=9/);
  assert.match(element('player-table').innerHTML,/cbb-player\.html\?gender=women&amp;season=2027&amp;player=123/);
});
