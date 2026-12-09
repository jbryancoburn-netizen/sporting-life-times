const test=require('node:test');
const assert=require('node:assert/strict');
const {indexLedgerAffiliations,ledgerRatingContext}=require('../ncaam-slate.js');
require('../cbb-ledger-scorebug.js');
const {render}=globalThis.SLTBasketballScorebug;
const data=require('../data/cbb-ledger-affiliations-2026-27.json');
const men=indexLedgerAffiliations(data,'men'), women=indexLedgerAffiliations(data,'women');
test('official IDs, campuses and associations stay distinct',()=>{
 assert.equal(men.size,16);assert.equal(women.size,7);
 assert.equal(men.get('2176').nickname,'Bleu Devils');
 assert.equal(men.get('131614').kind,'uscaa-di');
 assert.equal(men.get('2129').kind,'outside');
 assert.equal(women.get('7994').division_team_id,'wilmington-university-delaware');
 assert.equal(women.get('3229').kind,'nccaa-di');
});
test('Division I ratings are untouched and an unverified source never becomes a level',()=>{
 assert.equal(ledgerRatingContext({canonical:'x'},true,men.get('2176')),null);
 assert.equal(ledgerRatingContext({canonical:'x'},false,men.get('2176')).label,'DI RETRO unavailable');
 assert.equal(ledgerRatingContext({},false,null,null).label,'Affiliation unverified');
 assert.equal(indexLedgerAffiliations({season:'2025-26'},'men'),null);
 assert.equal(indexLedgerAffiliations({...data,men:{'2176':{...data.men['2176'],source_url:'javascript:hi'}}},'men').size,0);
});
test('a known NAIA opponent gets an affiliation, no unrated DI badge; DII retains its own score',()=>{
 const opp={id:'2176',name:'Dillard Bleu Devils',record:'Record unavailable',affiliation:ledgerRatingContext({id:'2176'},false,men.get('2176'))};
 const Tulane={id:'2655',name:'Tulane',record:'4–6',retroSnapshot:{rank:200,elo:1490}};
 const s={gameId:'1',phase:'upcoming',showThreeRetroRanks:true,omitUnavailableRatings:true,away:opp,home:Tulane};
 const html=render(s);
 assert.match(html,/ledger26-affiliation[^>]*>NAIA · HBCUAC/);
 assert.doesNotMatch(html,/Overall RETRO — rating —/);
 const dii={rank:129,elo:1502.3};
 const barry={...opp,id:'2053',name:'Barry',affiliation:ledgerRatingContext({id:'2053'},false,men.get('2053'),{division:'d2',divisionRetro:dii}),divisionRetro:dii};
 const d2=render({...s,away:barry});
 assert.match(d2,/NCAA DII · Sunshine State/);
 assert.match(d2,/DII RETRO/);
 assert.match(d2,/1502\.3/);
 const d3=render({...s,away:{...opp,affiliation:ledgerRatingContext({},false,men.get('111242'))}});
 assert.match(d3,/NCAA DIII · NEWMAC/);
 assert.doesNotMatch(d3,/DII RETRO/);
});
