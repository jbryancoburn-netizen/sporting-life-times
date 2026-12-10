const assert = require('node:assert/strict');
const { test } = require('node:test');
const data = require('../data/politics-campaign-promises.json');
const { stages, verdicts, reportCard, normalizeMember } = require('../politics-campaign-promises.js');
test('the audited seed is explicit, dated and evidence-backed', () => {
  assert.equal(data.schema, 1);
  const ids = new Set();
  for (const p of data.promises) {
    assert.ok(!ids.has(p.id)); ids.add(p.id);
    assert.equal(normalizeMember(p.member), p.member);
    assert.ok(Object.hasOwn(stages,p.stage));
    assert.ok(p.source.url.startsWith('https://'));
    assert.ok(p.source.date || p.source.date_label);
    assert.ok(p.quote.split(/\s+/).length<=25);
    assert.ok(p.criterion);
    for (const s of p.evidence) assert.ok(s.url.startsWith('https://'));
    if (p.resolution) assert.ok(Object.hasOwn(verdicts,p.resolution) && p.evidence.length);
  }
  assert.ok(ids.has('grothman-telephone-town-halls') && ids.has('andrews-stock-trading'));
});
test('unresolved records, different cycles and office commitments cannot be graded as campaign failures', () => {
  const p = (resolution, kind='campaign',cycle=2026)=>({kind,cycle,resolution});
  const rows=[p('kept'),p('partly-kept'),p(null),p('contradicted','office'),p('not-kept','campaign',2024)];
  assert.deepEqual(reportCard(rows,2026),{grade:null,resolved:2,audited:3});
  rows.push(p('kept'));
  assert.equal(reportCard(rows,2026).grade,'B');
  assert.equal(reportCard(rows,2026).resolved,3);
  assert.equal(reportCard(rows,2026).audited,4);
});
test('no aggregate grade for an individual in the pilot', () => {
  for (const member of new Set(data.promises.map(p=>p.member))) {
    assert.equal(reportCard(data.promises.filter(p=>p.member===member),2026).grade,null);
  }
});
test('untrusted member arguments are not used for links', () => {
  assert.equal(normalizeMember('javascript:alert(1)'), '');
  assert.equal(normalizeMember('../other'), '');
  assert.equal(normalizeMember('g000576'), 'G000576');
  assert.equal(normalizeMember('elect-s-70916'), 'elect-s-70916');
});
