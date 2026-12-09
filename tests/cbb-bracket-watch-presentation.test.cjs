'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'cbb-bracket-watch-layout.js'), 'utf8'), context);
const { render } = context.window.SLTBracketWatch;

function field() {
  const regions = ['South', 'East', 'West', 'Midwest'];
  const ordered = ['East', 'West', 'Midwest', 'South'];
  const bracket = Object.fromEntries(regions.map(region => [region, {}]));
  const selected = [];
  const addTeam = (opening) => {
    const trueSeed = selected.length + 1;
    const team = {
      trueSeed,
      team_id: 'team' + trueSeed,
      conference: 'Sample Conference',
      wins: 10, losses: 2, elo: 1500, rank: trueSeed,
      bid: opening ? 'At-large' : 'Automatic',
    };
    selected.push(team);
    return team;
  };
  for (let seed = 1; seed <= 16; seed++) {
    for (const region of ordered) {
      const opening = seed >= 14;
      bracket[region][seed] = {
        seed, opening, teams: [addTeam(opening)], site: { city: 'Sample' },
      };
      if (opening) bracket[region][seed].teams.push(addTeam(opening));
    }
  }
  return {
    selected: selected.reverse(), bracket, regions, ordered,
    pairs: [[1,16], [8,9], [5,12], [4,13], [6,11], [3,14], [7,10], [2,15]],
  };
}
const name = (team) => `<a href="/team/${team.team_id}" class="team-name"><img src="/crest/${team.team_id}.svg" alt=""><span>School ${team.trueSeed}</span></a>`;

test('regional seed board preserves all four columns, sixteen lines and every crest', () => {
  const f = field();
  const { seedList } = render(f, name);
  const board = seedList.match(/<table class="seed-board-table">([\s\S]+?)<\/table>/)[1];
  const regionOrder = [...board.matchAll(/<th scope="col"><span>([A-Za-z]+) region<\/span>/g)].map(match => match[1]);
  assert.deepEqual(regionOrder, f.ordered);
  const body = board.match(/<tbody>([\s\S]+?)<\/tbody>/)[1];
  const rows = [...body.matchAll(/<tr>([\s\S]+?)<\/tr>/g)];
  assert.equal(rows.length, 16);
  rows.forEach(([, row], index) => {
    const cells = [...row.matchAll(/<td>([\s\S]+?)<\/td>/g)];
    assert.equal(cells.length, 4);
    assert.ok(row.includes(`<th scope="row" class="seed-board-line"><span>#${index + 1}</span></th>`));
    cells.forEach(([, cell], col) => {
      const slot = f.bracket[f.ordered[col]][index + 1];
      assert.deepEqual(
        [...cell.matchAll(/<img src="\/crest\/(team\d+).svg"/g)].map(match => match[1]),
        slot.teams.map(team => team.team_id),
      );
      assert.equal(cell.includes('Opening Round'), slot.opening);
    });
  });
  assert.equal((body.match(/seed-board-slot--opening/g) || []).length, 12);
  assert.match(seedList, /role="region" aria-labelledby="seed-board-title" aria-describedby="seed-board-scroll-hint" tabindex="0"/);
});

test('seed list is ordered by true seed and still rejects contradictory field identities', () => {
  const f = field();
  const { seedList } = render(f, name);
  const order = [...seedList.matchAll(/Overall seed <\/span>#(\d+)/g)].map(match => Number(match[1]));
  assert.deepEqual(order, Array.from({ length: 76 }, (_, index) => index + 1));
  assert.equal((seedList.match(/class="seed-order-row"/g) || []).length, 76);
  assert.match(seedList, /RETRO rating <\/span>1500/);

  f.selected[0] = f.selected[1];
  assert.match(render(f, name).seedList, /failed identity or placement validation/);
  assert.doesNotMatch(render(f, name).seedList, /class="seed-board-table"/);
});

test('tournament entry point applies the scoped bracket redesign stylesheet', () => {
  const html = fs.readFileSync(path.join(root, 'ncaam-tournament.html'), 'utf8');
  assert.match(html, /<body[^>]+data-page="tournament"/);
  const cssStamp = html.match(/cbb-bracket-watch\.css\?v=([^"]+)/);
  const scriptStamp = html.match(/cbb-bracket-watch-layout\.js\?v=([^"]+)/);
  assert.ok(cssStamp && scriptStamp);
  assert.equal(cssStamp[1], scriptStamp[1]);
});
