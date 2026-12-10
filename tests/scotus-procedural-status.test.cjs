'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {caseStatus,relatedEmergencyRows,matches}=require('../politics-supreme-court.js');
const term=require('../data/scotus-term-2026.json');
const evidence=require('../data/scotus-procedural-status-2026.json');
const index=Object.fromEntries(term.cases.map(c=>[c.id,{...c,procedural_record:evidence.cases[c.id]}]));
test('all 36 tracked emergency outcomes carry separately verified Court source and date',()=>{
  const emergency=Object.values(index).filter(c=>c.kind==='emergency');
  assert.equal(emergency.length,36);
  for(const c of emergency){
    const result=caseStatus(c);
    assert.ok(['granted','denied'].includes(result.state),c.id);
    assert.match(result.source,/^https:\/\/www\.supremecourt\.gov\//i,c.id);
    assert.match(result.date,/^\d{4}-\d{2}-\d{2}$/);
    assert.match(result.context,/not a ruling on the underlying merits/i);
  }
});
test('26A701 denies the overall injunction request; the two disclosed positions are only as to Childs',()=>{
  const row=caseStatus(index['26A701']);
  assert.equal(row.state,'denied');
  assert.equal(row.detail,'Writ of injunction');
  assert.equal(row.date,'2026-12-03');
  assert.match(row.source,/120326zr_bqm1\.pdf$/);
  assert.match(row.position,/Alito and Gorsuch.*James Childs only/);
  const lower=evidence.cases['26A701'].lowerCourtRecords;
  assert.equal(lower.length,3);
  assert.deepEqual(lower.slice(1).map(x=>new URL(x.url).hash),['#page=7','#page=39']);
  assert.ok(matches(index['26A701'],{state:'denied',query:'patriots'}));
  assert.ok(!matches(index['26A701'],{state:'decided',query:'patriots'}));
});
test('D.V.D. merits remain pending despite two granted stays; Salazar is decided and Genalo dismissed',()=>{
  assert.equal(caseStatus(index['26-426']).state,'pending');
  assert.deepEqual(relatedEmergencyRows(index['26-426'],Object.values(index)).map(r=>[r.case.id,r.status.state,r.status.date]),[
    ['26A406','granted','2026-09-29'],['24A1153','granted','2025-06-23']
  ]);
  assert.equal(caseStatus(index['25-459']).state,'decided');
  assert.equal(caseStatus(index['25-459']).detail,'Reversed and remanded');
  assert.equal(caseStatus(index['25-886']).state,'dismissed');
  assert.equal(caseStatus(index['25-886']).detail,'Rule 46');
});
test('A denied petition is not a merits ruling; partial, withdrawn and unknown outcomes remain distinct',()=>{
  const cert=caseStatus({kind:'certiorari',status:'Petition for a writ of certiorari denied'});
  assert.equal(cert.state,'cert-denied');
  assert.match(cert.context,/not a Supreme Court ruling/);
  assert.equal(caseStatus({kind:'emergency',status:'Application granted in part and denied in part'}).state,'partial');
  assert.equal(caseStatus({kind:'emergency',status:'Application withdrawn'}).state,'withdrawn');
  assert.equal(caseStatus({kind:'emergency',status:'Application pending'}).state,'pending');
  assert.equal(caseStatus({kind:'emergency',status:'Case over'}).state,'unknown');
  assert.equal(caseStatus({kind:'merits',status:'Granted; date not announced'}).state,'pending');
  const later={...index['26-426'],status:'Decided',opinion_date:'2027-06-01',latest_date:'2027-06-01'};
  assert.equal(caseStatus(later).state,'decided');
  assert.equal(caseStatus(later).date,'2027-06-01');
});
