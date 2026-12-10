'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {recordScout}=require('../politics-supreme-court.js');
const official='https://www.supremecourt.gov/docket/docketfiles/html/public/26-426.html';
const audio='https://www.supremecourt.gov/oral_arguments/audio/2026/26-426';
const caseData={kind:'merits',docket_url:official,filing_count:40,status:'Argued',
 links:{questions:official,audio,transcript:official}};
test('record grade does not count an unpublished merits decision against an argued case',()=>{
 const r=recordScout(caseData);
 assert.equal(r.grade,'A');assert.equal(r.linked,5);assert.equal(r.steps.length,5);
 assert.match(r.pending,/merits decision isn’t indexed/);
});
test('expected items need a Court URL, not reporting or postulated releases',()=>{
 const r=recordScout({...caseData,links:{...caseData.links,transcript:'https://example.test/news'}});
 assert.equal(r.grade,'B');assert.equal(r.linked,4);
 assert.deepEqual(r.steps.find(x=>x[0]==='Argument transcript'),['Argument transcript',null]);
});
test('pending schedules and emergency orders are not marked as merits votes',()=>{
 const future=recordScout({...caseData,status:'Argument scheduled',links:{questions:official}});
 assert.equal(future.steps.length,3);
 const r=recordScout({...caseData,kind:'emergency',status:'Application granted',links:{order:official}});
 assert.equal(r.grade,'A');
 assert.deepEqual(r.steps.map(x=>x[0]),['Official docket','Indexed docket entries','Linked Court order']);
});
