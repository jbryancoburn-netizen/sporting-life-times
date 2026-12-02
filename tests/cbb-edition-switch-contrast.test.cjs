'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=path=>fs.readFileSync(path,'utf8');

test('the shared rankings page visibly distinguishes the active edition',()=>{
 const css=read('cbb-edition.css'),nav=read('cbb-edition-navigation.js');
 assert.match(read('ncaam-rankings.html'),/cbb-edition\.css/);
 assert.match(read('ncaaw-rankings.html'),/params\.set\('gender','women'\)/);
 assert.match(read('ncaaw-rankings.html'),/location\.replace\('ncaam-rankings\.html\?/);
 assert.match(nav,/control\.setAttribute\('aria-current', 'true'\)/);
 assert.match(css,/\.cbb-site-switches \[aria-current\][^{]*\{\s*background: #e2f4f3;\s*color: #122d37/);
 assert.match(css,/\.cbb-site-header \{[^}]*color: #fff;\s*background: var\(--cbb-ink\)/);
 assert.match(css,/@media \(max-width: 760px\)[\s\S]*\.cbb-site-switches \{\s*flex-wrap: wrap/);
});
