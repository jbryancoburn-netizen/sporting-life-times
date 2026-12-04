const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('DII conference watermarks are positioned against and clipped by their entire standings pill',()=>{
 const css=fs.readFileSync('d2-conference-desk.css','utf8');
 assert.match(css,/#conference-board \.cfp-pill\{\s*position:relative;isolation:isolate;overflow:hidden/);
 assert.match(css,/#conference-board \.cfp-school\{\s*position:static;isolation:auto;overflow:visible/);
 assert.match(css,/#conference-board \.cfp-watermark\{[^}]*height:94%/);
});

test('both editions load compact standings controls without reducing touch size',()=>{
 const css=fs.readFileSync('d2-conference-desk.css','utf8');
 assert.match(css,/#conference-board \.cfp-toolbar :is\(select,button\)\{[^}]*min-height:44px/);
 for(const edition of ['mens','womens']){
  const html=fs.readFileSync('d2-'+edition+'-basketball.html','utf8');
  assert.match(html,/d2-conference-desk\.css\?v=standings-watermark-20261204/);
 }
});
