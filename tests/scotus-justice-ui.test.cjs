const assert=require('node:assert/strict');
const {test}=require('node:test');
const {official,citationKey,recordLink,totals,filtered}=require('../politics-justices.js');
test('only formal government court text hosts are accepted',()=>{
  for (const url of ['https://supremecourt.gov.example.test/op.pdf','http://www.supremecourt.gov/op.pdf','https://other.test/doc','https://user@www.supremecourt.gov/op.pdf']) assert.equal(official(url),null);
  assert.equal(official('https://www.govinfo.gov/content/pkg/test.pdf#page=3'),'https://www.govinfo.gov/content/pkg/test.pdf#page=3');
});
test('published index dates guard duplicate or reused docket matches',()=>{
  const row={citation:'585 U.S. 878',term:2017,docket:'16-1466',decided:'2018-06-27'};
  const report='https://www.govinfo.gov/content/pkg/report.pdf';
  const slip='https://www.supremecourt.gov/opinions/slip.pdf#page=9';
  const idx={byCitation:{'585-878':report},byTermDocket:{'2017:16-1466':{date:'2018-06-27',url:slip}}};
  assert.equal(citationKey(row.citation),'585-878');
  assert.equal(recordLink(row,idx),slip);
  assert.equal(recordLink({...row,decided:'2018-06-01'},idx),report);
  assert.equal(recordLink({...row,citation:null,decided:'2018-06-01'},idx),null);
});
test('immigration and vote-role filters use topic codes not political inference',()=>{
  const rows=[{case:'D.V.D.',issue:20110,issueArea:2,position:'dissent',authorship:'none'},
      {case:'Example',issue:40010,issueArea:4,position:'majority',authorship:'court_opinion_or_judgment'},
      {case:'Other DHS',issue:20310,issueArea:2,position:'nonparticipation'}];
  assert.deepEqual(filtered(rows,{issue:'immigration',role:'dissent'}).map(i=>i.case),['D.V.D.']);
  assert.deepEqual(filtered(rows,{role:'authors'}).map(i=>i.case),['Example']);
  const t=totals(rows);assert.equal(t.dissent+t.majority,2);assert.equal(t.nonparticipation,1);
});
