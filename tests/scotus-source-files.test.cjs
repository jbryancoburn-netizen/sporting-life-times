'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {filingKind,filingDocs,caseDocs,certCase}=require('../politics-supreme-court.js');
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'..','data',name),'utf8'));
const packed=read('scotus-source-files-2026.json');
const supplement=JSON.parse(gunzipSync(Buffer.from(packed.payload,'base64')));
const writings=read('scotus-justice-current-term-2026.json');
test('Court’s separate certiorari writings are not classified as merits rulings',()=>{
  const cases=writings.cases.map(r=>certCase(r,supplement)).filter(Boolean);
  assert.equal(cases.length,7);
  assert.equal(cases.reduce((sum,c)=>sum+c.filing_count,0),122);
  for(const c of cases) {
    assert.equal(c.kind,'certiorari');
    assert.match(c.status,/denied/i);
    assert.ok(caseDocs(c).every(d=>d.kind==='order-writing'));
    assert.ok(filingDocs(c,c.filings).length);
  }
  const revised=cases.find(c=>c.id==='25-1240');
  assert.equal(caseDocs(revised).length,2);
  assert.match(caseDocs(revised)[0].url,/25-1240_new_i425\.pdf$/);
  assert.match(caseDocs(revised)[1].url,/25-1240_diff_c07d\.pdf$/);
});
test('Every indexed certiorari document and new appendix links to an original Court URL',()=>{
  for(const [id,c] of Object.entries(supplement.cases)) {
    assert.equal(id,c.id);
    for(const row of c.filings) for(const doc of row.links) {
      assert.match(doc.url,/^https:\/\/(?:www\.)?supremecourt\.gov\//i);
      assert.ok(doc.title);
    }
  }
  const incoming=supplement.cases['25-7026'];
  assert.equal(incoming.filings.length,23);
  assert.ok(incoming.filings.some(r=>r.date==='2026-12-09'&&r.title==='Joint Appendix submitted.'&&r.links.length));
});
test('Index keeps filing types separate and rejects untrusted or non-HTTPS source links',()=>{
  const row={title:'Brief amicus curiae filed.',date:'2026-12-07',links:[
    {title:'Main Document',url:'https://www.supremecourt.gov/DocketPDF/25/25-965/12/23.pdf'},
    {title:'Proof of Service',url:'https://www.supremecourt.gov/DocketPDF/25/25-965/12/24.pdf'},
    {title:'Fake',url:'https://www.supremecourt.gov.example.net/fake.pdf'},
    {title:'Fake',url:'http://www.supremecourt.gov/fake.pdf'}
  ]};
  assert.deepEqual(filingDocs({id:'25-965',title:'Grand v. City of University Heights',kind:'merits'},[row]).map(d=>d.kind),['brief','filing']);
  assert.equal(filingKind({title:'Application (26A001) for a stay submitted to Justice Thomas.'}),'petition');
  assert.equal(filingKind({title:'Application denied.'}),'filing');
  assert.equal(filingKind({title:'Joint Appendix submitted.'}),'record');
});
