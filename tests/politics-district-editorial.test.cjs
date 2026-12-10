const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const raw=name=>fs.readFileSync(path.join(base,name),'utf8');
const state=raw('politics-house-state.html');
const district=raw('politics-house-district.html');
const css=raw('politics-district-editorial.css');

test('state: current chambers and original map are ahead of dated electoral research',()=>{
  const house=state.indexOf('id="state-house-records"');
  const senate=state.indexOf('id="state-senate-records"');
  const map=state.indexOf('id="geo-district-map"');
  const archive=state.indexOf('id="state-election-archive"');
  assert.ok(house>0 && house<senate && senate<map && map<archive);
  for(const id of ['state-desc','district-list','district-cards','coverage-section','coverage-board','state-history']){
    assert.ok(state.indexOf(`id="${id}"`)>archive);
  }
  assert.ok(state.includes('politics-2026-returns.js')&&state.includes('data-dpe-returns'));
});

test('district: current representative, original reporting, tabs, map and media stay available outside archived results',()=>{
  const member=district.indexOf('id="district-member-records"');
  const archive=district.indexOf('id="district-election-archive"');
  assert.ok(member>0 && member<district.indexOf('id="dossier-map"') && member<archive);
  for(const id of ['district-on-air','district-service-desk','district-deep-dive','desk-local-record','state-link','district-dossier']){
    const source=district.indexOf(`id="${id}"`);
    assert.ok(source>0 && source<archive, id);
  }
  for(const id of ['district-subtitle','district-almanac','district-front','district-research-archive','candidate-panel','fec-panel','result-panel']){
    assert.ok(district.indexOf(`id="${id}"`)>archive, id);
  }
  for(const view of ['news','polls','record'])assert.ok(district.includes(`data-desk-view="${view}"`));
  assert.ok(district.includes('politics-2026-returns.js')&&district.includes('data-dpe-returns'));
});

test('local scope, preserved interactive scripts, and no duplicate static anchors',()=>{
  for(const [doc,kind] of [[district,'district'],[state,'state']]){
    assert.ok(doc.includes(`data-house-page="${kind}"`));
    assert.match(doc,/class="dpe-profile/);
    assert.ok(doc.includes('politics-house.js?')&&doc.includes('politics-members.js?')&&doc.includes('leaflet@'));
    assert.ok(doc.includes('politics-district-editorial.css')&&doc.includes('politics-district-editorial.js'));
    const all=[...doc.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(all).size,all.length);
    assert.match(css,/body\.dpe-profile\[data-house-page\]/);
  }
});
