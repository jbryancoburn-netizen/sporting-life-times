const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');

test('DI men’s Team Desk roster uses a larger portrait frame without cropping the image',()=>{
 const css=fs.readFileSync('cbb-roster-pills.css','utf8');
 const men=fs.readFileSync('ncaam-team.html','utf8');
 assert.match(css,/#team-player-production-table \.mbb-player-image-wrap\{[^}]+--roster-portrait-width,52px[^}]+--roster-portrait-height,64px[^}]+border-radius:13px/s);
 assert.match(css,/#team-player-production-table\{--roster-portrait-width:50px;--roster-portrait-height:60px\}/);
 assert.match(css,/#team-player-production-table \.mbb-player-photo\{[^}]+object-fit:contain;object-position:center bottom/s);
 assert.match(men,/cbb-roster-pills\.css\?v=larger-headshots/);
});
