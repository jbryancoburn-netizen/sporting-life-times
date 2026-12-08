const test = require('node:test');
const assert = require('node:assert/strict');
const {sorted, leagueKey, netEdition, netRanks, netAverage} = require('../cbb-conference-standings.js');
const source = 'https://www.ncaa.com/rankings/basketball-women/d1/ncaa-womens-basketball-net-rankings';
const snapshot = {
  season:'2026-27', as_of:'2026-12-06', source_url:source,
  rankings:[
    {team:'Texas', conference:'SEC', rank:3},
    {team:'Texas A&M', conference:'SEC', rank:21},
    {team:'Ole Miss', conference:'SEC', rank:62},
    {team:'Texas St.', conference:'Sun Belt', rank:88},
    {team:'Penn', conference:'Ivy League', rank:176}
  ]
};
test('requires the correct edition and valid official ranks', () => {
  assert.equal(netEdition(snapshot, 'men'), null);
  assert.equal(netEdition({...snapshot, as_of:''}, 'women'), null);
  assert.equal(netEdition({...snapshot, rankings:[snapshot.rankings[0], snapshot.rankings[0]]}, 'women'), null);
  assert.equal(netEdition(snapshot, 'women').asOf, '2026-12-06');
});
test('matches names only within the conference, including nicknames and known NCAA abbreviations', () => {
  assert.equal(leagueKey('Sun Belt Conference'), 'sunbelt');
  const schools = [
    {id:'a', school:'Texas A&M Aggies'}, {id:'b', school:'Texas Longhorns'},
    {id:'c', school:'Ole Miss Rebels'}, {id:'d', school:'Unknown D-I Team'}
  ];
  const matched = netRanks(schools, netEdition(snapshot, 'women'), 'Southeastern Conference');
  assert.deepEqual([...matched], [['a',21], ['b',3], ['c',62]]);
  assert.equal(netRanks([{id:'x',school:'Pennsylvania Quakers'}], netEdition(snapshot, 'women'), 'Ivy League').get('x'),176);
  const ambiguous = [...schools, {id:'e', school:'Texas Ringers'}];
  assert.equal(netRanks(ambiguous, netEdition(snapshot, 'women'), 'SEC').has('b'),false);
});
test('averages exclude unavailable teams; NET sorting always leaves those teams at the end', () => {
  assert.deepEqual(netAverage([33, null, 72]), {count:2, mean:52.5});
  assert.deepEqual(netAverage([null]), {count:0, mean:null});
  const rows = [null,21,3].map((net,index) => ({net,index}));
  assert.deepEqual(sorted(rows,'net',false).map(x=>x.net), [3,21,null]);
  assert.deepEqual(sorted(rows,'net',true).map(x=>x.net), [21,3,null]);
});
test('women’s RETRO cards attach every official NET rank exactly once', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const browser = {
    window:{},
    document:{readyState:'loading', addEventListener() {}}
  };
  for (const script of ['cbb-conference-standings.js', 'cbb-net-resume.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', script), 'utf8'), browser);
  }
  const net = require('../data/ncaa-net-women-2026-27.json');
  const retro = require('../data/ncaaw-2026-27-retro-primary.json');
  const {byTeam} = browser.window.SLTCBBNet.build('women', net, retro);
  assert.equal(byTeam.size, 363);
  assert.equal(new Set([...byTeam.values()].map(team => team.rank)).size, 363);
  const southCarolina = net.rankings.find(team => team.team === 'South Carolina');
  assert.equal(byTeam.get('2579').rank, southCarolina.rank);
});
