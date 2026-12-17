import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {release,empty,verifyAppendOnly} from './release-core.mjs';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const field=read('field.json'),models={men:read('model-men.json'),women:read('model-women.json')};
const secret='this-is-a-public-test-seed-never-use-for-the-official-cup';
const at=(now,s=secret)=>release({field,models,secret:s,now});
const dates=(s,e)=>s.editions[e].games.map(x=>x.date);
const count=s=>Object.values(s.editions).reduce((n,x)=>n+x.games.length,0);
assert.deepEqual(at('2027-07-18T23:59:59Z'),empty());
const w0=at('2027-07-19T16:59:59Z'),w1=at('2027-07-19T17:00:00Z'),w2=at('2027-07-19T20:00:00Z'),w3=at('2027-07-19T23:00:00Z');
assert.equal(w0.editions.men.regionalDraw,null);
assert.equal(w1.editions.men.regionalDraw.length,1004);
assert.equal(w1.editions.women.regionalDraw.length,1011);
assert(w1.editions.men.regionalDraw.every(g=>!Object.hasOwn(g,'scoreHome')));
assert(count(w0)===0&&count(w0)<count(w1)&&count(w1)<count(w2)&&count(w2)<count(w3));
assert.deepEqual(at('2027-07-19T23:07:00Z'),w3);
assert(verifyAppendOnly(w1,w3));
const before=at('2027-07-28T22:59:59Z'),after=at('2027-07-28T23:00:00Z');
assert.equal(count(before),2015);
assert.equal(count(after),2015);
for(const g of ['men','women']){
 assert.equal(before.editions[g].draw,null);
 const d=after.editions[g].draw;
 assert.equal(d.length,63);
 assert.equal(d.filter(x=>x.home&&x.away&&x.date==='2027-07-29').length,32);
 for(const x of d) {
  assert(!Object.hasOwn(x,'winner')&&!Object.hasOwn(x,'scoreHome'));
  if(x.date!=='2027-07-29')assert(!x.home&&!x.away);
 }
}
const july29=at('2027-07-29T23:00:00Z'),final=at('2027-08-08T23:00:00Z');
assert(verifyAppendOnly(after,july29)&&verifyAppendOnly(july29,final));
assert.equal(count(july29),2079);
assert.equal(count(final),2141);
assert.equal(final.editions.men.games.length,1067);
assert.equal(final.editions.women.games.length,1074);
assert.deepEqual(at('2027-08-09T02:00:00Z'),final);
assert.throws(()=>verifyAppendOnly(final,before));
assert.throws(()=>verifyAppendOnly(before,at('2027-08-08T23:00:00Z','this-different-seed-must-not-rewrite-published-games')));
for(const g of ['men','women']){
 assert(dates(july29,g).every(d=>d<='2027-07-29'));
 assert.equal(final.editions[g].games.at(-1).round,'Championship');
 assert.equal(final.editions[g].games.at(-1).city,'Indianapolis');
}
console.log('No spoilers: three paced waves, no draw before July 28 at 7 p.m. ET, first round only on the draw, and no retroactive changes.');
console.log('Both full brackets release 2,015 regional finals + 126 national finals, dates unchanged on reruns.');
