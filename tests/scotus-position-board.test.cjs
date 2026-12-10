const test = require('node:test');
const assert = require('node:assert/strict');
const {officialUrl,rows,assemble} = require('../politics-court-position-board.js');
const evidence = require('../data/scotus-position-evidence-2026.json');
const full = {docketId:'25-459',classification:'merits', date:'2026-12-09',title:'Salazar',opinionUrl:'https://www.supremecourt.gov/opinions/26pdf/25-459_2d83.pdf',
 opinions:[{role:'court-opinion',author:'gorsuch',joined:['roberts','thomas','alito','sotomayor','kagan','kavanaugh','barrett','jackson']},
 {role:'concurrence',author:'barrett',joined:[]}]};
test('Court opinion and concurrence are not competing votes', () => {
 const roles=rows(full);
 assert.equal(roles.length,9);
 assert.equal(roles.filter(x=>x.tags.some(q=>q.tone==='court')).length,9);
 assert.deepEqual(roles.find(x=>x.id==='barrett').tags.map(x=>x.tone),['court','concur']);
});
test('Childs order discloses only two positions and no vote by referring justice', () => {
 const child=evidence.supplementalOrders.find(x=>x.docketId==='26A701');
 const roles=rows(child);
 assert.deepEqual(roles.filter(x=>x.tags.length).map(x=>x.id),['alito','gorsuch']);
 assert.ok(roles.find(x=>x.id==='alito').tags[0].text.endsWith('James Childs only'));
 assert.equal(roles.find(x=>x.id==='jackson').tags.length,0);
});
test('distinct proceedings, approved official sources and duplicate protection', () => {
 const item={id:'25-459',kind:'merits'};
 const evil={...full,opinionUrl:'https://supremecourt.gov.example.org/'};
 assert.equal(officialUrl(evil.opinionUrl),'');
 assert.equal(officialUrl('https://foo@www.supremecourt.gov/'),'');
 assert.equal(assemble({cases:[full,full,evil]},evidence,[item]).length,1);
 assert.equal(assemble({cases:[full]},evidence,[{...item,kind:'emergency'}]).length,0);
});
test('forecast is not stored as actual vote', () => {
 const f=evidence.forecasts['26-426'];
 assert.ok(f.lean.includes('Lean DHS') && officialUrl(f.questionsUrl));
 assert.equal(assemble({cases:[]},evidence,[{id:'26-426',kind:'merits'}]).length,0);
 assert.ok(evidence.excerpts['26-426'][0].role.includes('not a vote'));
});
