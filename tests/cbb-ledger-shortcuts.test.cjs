const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../cbb-edition-navigation.js'), 'utf8');
class Element {
  constructor() {
    this.children = [];
    this.attributes = {};
    this.classList = {add() {}};
    this.dataset = {};
  }
  append(...children) { this.children.push(...children); }
  prepend(child) { this.children.unshift(child); }
  after() {}
  addEventListener() {}
  querySelector() { return null; }
  setAttribute(name, value) { this.attributes[name] = value; }
}
function visit(path, storage) {
  const body = new Element();
  const location = new URL(path, 'https://example.test');
  vm.runInNewContext(source, {
    location, URL, URLSearchParams, localStorage: storage, setTimeout() {},
    MutationObserver: class { observe() {} },
    document: {body, documentElement: new Element(), createElement: () => new Element(), getElementById() {}}
  });
  return body.children[0].children;
}
const links = group => group.children[1].children;

test('ledger groups fixed destinations and ranks visited destinations by edition', () => {
  const values = new Map();
  const storage = {getItem: key => values.get(key), setItem: (key, value) => values.set(key, value)};
  visit('ncaam-players.html?gender=women', storage);
  visit('ncaam-conference.html?gender=men', storage);
  visit('ncaam-conference.html?gender=men&conference=Big+Ten', storage);
  visit('ncaam-rankings.html?gender=men&poll=retro', storage);
  const [, nav, shortcuts] = visit('ncaam-slate.html?gender=men&date=2026-12-09', storage);
  assert.equal(nav.children.find(link => link.textContent === 'Conferences').href, 'ncaam-conference.html?gender=men');
  assert.deepEqual(shortcuts.children.map(node => node.attributes['aria-label']), ['Ledger tools', 'Most visited']);
  assert.deepEqual(links(shortcuts.children[0]).map(link => link.textContent),
    ['NCAA NET', 'Forecast Ledger', 'Conference projections']);
  assert.deepEqual(links(shortcuts.children[0]).map(link => link.href), [
    'ncaam-rankings.html?gender=men&poll=net', 'retro-forecast-ledger.html?gender=men',
    'cbb-conference-championship.html?gender=men'
  ]);
  assert.equal(links(shortcuts.children[0]).at(-1).attributes['aria-label'], 'Conference championship projections');
  assert.deepEqual(links(shortcuts.children[1]).map(link => link.textContent), ['Conferences', 'Rankings']);
  const women = visit('ncaam-slate.html?gender=women', storage)[2];
  assert.equal(links(women.children.at(-1))[0].href, 'ncaam-players.html?gender=women');
  assert.equal(links(women.children[0]).at(-1).href, 'cbb-conference-championship.html?gender=women');
});
test('ledger links remain available if visits cannot be stored', () => {
  const [, , shortcuts] = visit('ncaam-slate.html?gender=women', {getItem() { throw new Error(); }});
  assert.equal(shortcuts.children.length, 1);
  assert.equal(links(shortcuts.children[0]).length, 3);
  assert.match(links(shortcuts.children[0])[0].href, /gender=women&poll=net/);
});
test('other basketball pages do not pick up Daily Ledger shortcuts', () => {
  const storage = {getItem: () => '{"Conference":2}', setItem() {}};
  for (const page of ['ncaam-tournament.html', 'ncaam-conference.html', 'd2-mens-basketball.html?view=ledger']) {
    assert.ok(!visit(page, storage).some(node => node.className === 'cbb-ledger-shortcuts'));
  }
});
