'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=path=>fs.readFileSync(path,'utf8');

test('women’s mobile rank badges reserve room for the whole number before the logo',()=>{
 const page=source('ncaam-rankings.html');
 const css=source('basketball-ranking-layout.css');
 assert.match(page,/rankBadge\(t\.rank\?\?i\+1\)/);
 assert.match(css,/td:nth-child\(1\)\{grid-column:1;grid-row:1 \/ 3;width:39px/);
 assert.match(css,/td:nth-child\(2\)\{grid-column:2;grid-row:1 \/ 3/);
 assert.match(css,/\.rank-number\{box-sizing:border-box;min-width:37px/);
});

test('men’s national register gives three-digit ranks their own mobile place cell',()=>{
 const css=source('mbb-elo-primary.css');
 const page=source('ncaam-elo.html');
 assert.match(css,/\.cbb-elo-table th:nth-child\(1\),\.cbb-elo-table td:nth-child\(1\)\{width:16%\}/);
 assert.match(css,/\.cbb-elo-table td\.cbb-elo-rank \.victorian-number\{box-sizing:border-box;width:100%;max-width:40px/);
 assert.match(page,/mbb-elo-primary\.css\?v=ranking-readable-20261114/);
});
