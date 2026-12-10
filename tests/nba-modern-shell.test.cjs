const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const views = {
  'nba.html':'home', 'nba-game-center.html':'ledger', 'nba-rankings.html':'rankings',
  'nba-standings.html':'standings', 'nba-predictions.html':'predictions', 'nba-players.html':'players',
  'nba-team-desk.html':'team', 'nba-conference.html':'conference', 'nba-playoffs.html':'playoffs',
  'nba-cup.html':'cup', 'nba-matchups.html':'matchups', 'nba-live-game.html':'game',
};
const requiredRoutes = [
  'nba.html', 'nba-game-center.html', 'nba-standings.html', 'nba-rankings.html',
  'nba-predictions.html', 'nba-players.html', 'nba.html#teams', 'nba-conference.html?conference=East',
  'nba-playoffs.html', 'nba-cup.html', 'nba-matchups.html', 'sports.html',
];
for (const [file, view] of Object.entries(views)) {
  test(file + ' uses the shared NBA navigation and keeps the content anchor', () => {
    const html = read(file);
    const header = html.match(/<header class="nba-shell">[\s\S]+?<\/header>/g);
    assert.equal(header?.length, 1);
    for (const route of requiredRoutes) assert.ok(header[0].includes('href="' + route + '"'), route);
    assert.match(header[0], /<details(?: data-active)?><summary>More/);
    if (view !== 'game' && view !== 'team') assert.match(header[0], /aria-current="page"/);
    assert.match(html, /href="nba-modern\.css\?v=/);
    assert.match(html, new RegExp('data-nba-view="' + view + '"'));
    assert.doesNotMatch(html, /(?:src|href)="(?:slt-sections-nav|nba-detail-nav)\./);
    const skip = html.match(/class="(?:nba-skip|sl-skip)" href="#([^"]+)"/);
    assert.ok(skip);
    assert.ok(html.includes('id="' + skip[1] + '"'), 'skip destination is retained');
  });
}
test('score, identity and forecast render mounts survive the redesign', () => {
  const ledger = read('nba-game-center.html');
  const forecast = read('nba-predictions.html');
  for (const id of ['nba-filters','nba-live-feed','nba-game-date','nba-selected-game']) assert.ok(ledger.includes('id="' + id + '"'), id);
  for (const id of ['day','sort','status','games']) assert.ok(forecast.includes('id="' + id + '"'), id);
  assert.match(forecast, /src="nba-game-predictions\.js/);
  assert.match(ledger, /src="nba-game-predictions\.js/);
  assert.match(read('nba-newspaper.js'), /id="nba-team-search"/);
  assert.match(read('nba-front-register.js'), /id="nba-at-a-glance"/);
  assert.match(read('nba-live-game.html'), /id="score"/);
});
test('heritage galleries remain isolated from modern live pages', () => {
  for (const file of ['nba-heritage-preview.html','nba-vintage-logo-gallery.html','ncaam.html']) assert.doesNotMatch(read(file), /nba-modern\.css/);
});
