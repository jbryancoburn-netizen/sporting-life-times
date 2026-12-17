import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rehearse} from './rehearsal-engine.mjs';
const json=f=>JSON.parse(readFileSync(new URL(f,import.meta.url)));
const field=json('field.json');
for(const gender of ['men','women']){
 const edition=gender,model=json('model-'+gender+'.json'),seed=2027;
 const at=through=>rehearse({field,model,edition,seed,through});
 const early=at('2027-07-27'),draw=at('2027-07-28'),first=at('2027-07-29'),all=at('2027-08-08');
 assert.equal(early.national,null);
 assert.equal(draw.national.games.length,63);
 assert.equal(draw.games.length,early.games.length);
 assert.equal(first.games.length,early.games.length+32);
 assert.equal(all.games.length,field.editions[edition].teams.length-1);
 assert.equal(all.games.at(-1).winner,all.champion.id);
 assert(all.games.every(g=>g.box.every((b,i)=>b.other+b.players.reduce((sum,x)=>sum+x[1],0)===(i?g.homeScore:g.awayScore))));
 const legacy=rehearse({field,model,edition,seed,through:'2027-07-29',engineVersion:1});
 assert.equal(legacy.games[0].home,first.games[0].home);
 assert.notDeepEqual(legacy.games,first.games);
 assert.equal(new Set(first.games.map(g=>g.id)).size,first.games.length);
 assert.deepEqual(all.games.slice(0,first.games.length),first.games);
 assert.deepEqual(at('2027-07-29').national.games,first.national.games);
 assert.notDeepEqual(rehearse({field,model,edition,seed:seed+1,through:'2027-07-28'}).national.games,draw.national.games);
 console.log(edition,all.games.length,'repeatable rehearsal games; redraw, final and incremental advancement verified');
}
