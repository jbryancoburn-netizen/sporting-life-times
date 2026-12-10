const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const raw=name=>fs.readFileSync(path.join(base,name),'utf8');
const load=name=>JSON.parse(raw(name));
const doc=raw('politics-house.html');
const from=process.env.HOUSE_ROSTER_TEST_DATA || path.join(base,'data','politics-member-records.json');
const d=JSON.parse(fs.readFileSync(from,'utf8'));
const countSeats=()=>Object.values(d.house_offices).filter(x=>x.role==='Representative');

test('current roster first, archive separated and navigation retained',()=>{
  assert.ok(doc.indexOf('id="house-composition"')<doc.indexOf('id="house-returns"'));
  assert.ok(doc.includes('id="all-states"')&&doc.includes('id="state-tiles"'));
  assert.ok(doc.includes('politics-members.html?chamber=senate')&&doc.includes('politics-house-media.html'));
  assert.ok(!doc.includes('politics-2026-returns.js')&&!doc.includes('data-house-page="atlas"'));
});
test('exact official voting seat and historic archive links are not conflated',()=>{
  const seats=countSeats();
  assert.equal(seats.length,435);
  assert.equal(new Set(seats.map(s=>s.state)).size,50);
  assert.equal(new Set(seats.map(s=>s.seat)).size,435);
  assert.ok(seats.filter(s=>s.member).every(s=>d.members[s.member]?.seat===s.seat));
  assert.equal(Object.values(d.house_offices).filter(o=>o.role!=='Representative').length,6);
});
test('neutral, local map has actual projected shapes for all 50 state routes',()=>{
  const map=load('data/politics-house-state-shapes.json');
  assert.deepEqual(Object.keys(map.paths).sort(),[...new Set(countSeats().map(s=>s.state))].sort());
  assert.ok(Object.values(map.paths).every(v=>/^M[0-9.,ZLM-]+Z$/.test(v)));
  assert.equal(map.width,820);
  assert.equal(map.height,510);
});
