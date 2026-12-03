import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import projections from '../cbb-peegs.js';
const {records, projectEntry, actualWinPct, compareStandings} = projections;
const dataset = games => ({teams: {a: {}, b: {}, c: {}}, games});
const pick = (id, games) => ({id, games});

test('rounds an entry once and preserves exact realized results', () => {
  const rows = records(dataset([
    {home: 'a', away: 'c', homeScore: 70, awayScore: 65},
    {home: 'a', away: 'c', p: .6}, {home: 'b', away: 'c', p: .6}
  ]));
  const {schools, total} = projectEntry({teams: [pick('b', 1), pick('a', 2)]}, rows);
  assert.deepEqual([total.projectedWins, total.projectedLosses, total.planned], [2, 1, 3]);
  assert.deepEqual([schools.a.projectedWins, schools.b.projectedWins], [2, 0]);
  assert.equal(schools.a.winPct, .8);
  assert.equal(schools.b.winPct, .6);
  assert.ok(Math.abs(total.winPct - 2.2 / 3) < 1e-9);
});

test('includes only named tournament fixtures and isolates unmodeled games', () => {
  const rows = records(dataset([
    {home: 'a', away: 'c', p: .45},
    {home: 'a', away: 'b'},
    {home: 'a', away: 'b', tournament: 'Quarterfinal', homeScore: 61, awayScore: 73},
    {home: 'b', away: 'c', tournament: 'Semifinal', p: .7}
  ]));
  const {schools, total} = projectEntry({teams: [pick('a', 3), pick('b', 1)]}, rows);
  assert.deepEqual([schools.a.planned, schools.a.covered, schools.b.planned, schools.b.covered], [4, 2, 3, 2]);
  assert.equal(total.planned - total.covered, 3);
  assert.deepEqual([total.wins, total.losses, total.projectedWins, total.projectedLosses], [1, 1, 2, 2]);
});

test('never turns unknown probabilities into losses; flags extra listings', () => {
  const rows = records(dataset([{home: 'a', away: 'b', p: null}]));
  const {total} = projectEntry({teams: [pick('a', 0)]}, rows);
  assert.deepEqual([total.excess, total.winPct, total.projectedLosses], [1, null, 0]);
});

test('orders by exact actual win percentage, independent of RETRO projections or games played', () => {
  const entry = (name, wins, losses, expected) => ({name, current: {total: {wins, losses, expected}}});
  const rows = [
    entry('No results', 0, 0, 20), entry('Lower', 6, 6, 10), entry('Bravo', 4, 2, 0),
    entry('No wins', 0, 3, 15), entry('Alpha', 2, 1, 1), entry('Undefeated', 1, 0, 0),
    entry('Larger but lower percentage', 666, 334, 0)
  ];
  assert.deepEqual(rows.sort(compareStandings).map(row => row.name), [
    'Undefeated', 'Bravo', 'Alpha', 'Larger but lower percentage', 'Lower', 'No wins', 'No results'
  ]);
  assert.equal(actualWinPct(rows.at(-2).current.total), 0);
  assert.equal(actualWinPct(rows.at(-1).current.total), null);
});

test('breaks actual percentage ties by record, with alphabetical order only for identical records', () => {
  const entry = (name, wins, losses) => ({name, current: {total: {wins, losses}}});
  const rows = [
    entry('DMartin75', 1, 0), entry('rwatts83', 2, 0),
    entry('abe2016', 0, 3), entry('Daxtox', 0, 1),
    entry('No games', 0, 0), entry('Alsie32', 2, 0),
    entry('A .500', 1, 1), entry('B .500', 2, 2)
  ];
  assert.deepEqual(rows.sort(compareStandings).map(row => row.name), [
    'Alsie32', 'rwatts83', 'DMartin75', 'B .500', 'A .500', 'Daxtox', 'abe2016', 'No games'
  ]);
});

const fixtureDir = process.env.PEEGS_FIXTURES;
if (fixtureDir) test('all baseline and live school and entry totals match schedule coverage', () => {
  const read = name => JSON.parse(readFileSync(fixtureDir + '/cbb-peegs-' + name + '-2027.json', 'utf8'));
  const owners = read('rosters');
  for (const d of [read('dec03'), read('live')]) {
    const rows = records(d);
    for (const owner of owners) {
      const {total, schools} = projectEntry(owner, rows);
      assert.equal(total.excess, 0);
      assert.equal(total.covered, total.planned);
      for (const name of ['projectedWins', 'projectedLosses', 'covered', 'planned']) {
        assert.equal(Object.values(schools).reduce((sum, team) => sum + team[name], 0), total[name]);
      }
      for (const {id, games} of owner.teams) {
        const school = schools[id];
        assert.equal(school.projectedWins + school.projectedLosses, games + school.tournament);
        assert.ok(school.winPct >= 0 && school.winPct <= 1);
      }
    }
  }
});
