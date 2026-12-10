'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {indexLedgerAffiliations,ledgerRatingContext,indexLedgerLowerDivision,resolveLedgerLowerDivision}=require('../ncaam-slate.js');
const data=require('../data/cbb-ledger-affiliations-2026-27.json');
require('../cbb-ledger-scorebug.js');
const render=globalThis.SLTSportsScorebug.render;
const team=(id,name,extra={})=>({id,name,...extra});
const school=(id,name,more={})=>({id,name,elo:1650,w:2,l:1,d2_confirmed:true,...more});
const publication=(teams,info={})=>({gender:'men',division:'II',season:'2026-27',as_of:'2026-12-10T12:00Z',teams,...info});
const d2Context={kind:'d2',label:'NCAA DII · SSC'};
const d3Context={kind:'d3',label:'NCAA DIII · NEWMAC'};
const fixture=(away,home)=>render({away,home,phase:'upcoming',showThreeRetroRanks:true,leanLedger:true});
test('every saved association is structurally valid and Dec. 10 mixed-division opponents are exact',()=>{
 for(const gender of ['men','women'])assert.equal(indexLedgerAffiliations(data,gender).size,Object.keys(data[gender]).length);
 assert.equal(indexLedgerAffiliations({...data,season:'2025-26'},'men'),null);
 const men=indexLedgerAffiliations(data,'men'),women=indexLedgerAffiliations(data,'women');
 for(const [id,kind] of Object.entries({495:'naia',2589:'d3',131646:'nccaa-di',130183:'nccaa-di',2053:'d2',2267:'d2',2027:'naia',111242:'d3',131614:'uscaa-di'}))assert.equal(men.get(id)?.kind,kind,id);
 for(const [id,kind] of Object.entries({3182:'d2',2407:'d2',3079:'naia',387:'naia',552:'naia',111961:'naia'}))assert.equal(women.get(id)?.kind,kind,id);
});
test('only unique, rated, confirmed matching-edition NCAA DII rows may supply Division II RETRO',()=>{
 const data=publication([school('a','A'),school('b','B',{w:0,l:0}),school('c','C',{d2_confirmed:false}),school('d','D',{not_eligible_for_dii_elo:true}),school('e','Duplicate'),school('e','Duplicate')]);
 const index=indexLedgerLowerDivision(data,'men','d2');
 assert.equal(index.get('d2|a').divisionRetro.elo,1650);
 assert.equal(index.get('d2|a').divisionRetro.rank,1);
 assert.equal(index.get('d2|a').divisionRetro.asOf,'2026-12-10');
 assert.equal(index.get('d2|b').divisionRetro,null);
 assert.equal(index.get('d2|d').divisionRetro,null);
 assert.equal(index.has('d2|c')||index.has('d2|e'),false);
 assert.equal(indexLedgerLowerDivision(data,'women','d2').size,0);
 assert.equal(indexLedgerLowerDivision({...data,season:'2025-26'},'men','d2').size,0);
});
test('tempting internal NCAA DIII ratings remain private',()=>{
 const internal=school('wheaton','Wheaton',{d3_confirmed:true});
 const index=indexLedgerLowerDivision(publication([internal],{division:'d3'}),'men','d3');
 assert.equal(index.get('d3|wheaton').divisionRetro,null);
 const html=fixture(team('1','Wheaton',{affiliation:d3Context,divisionRetro:{rank:1,elo:1550}}),team('2','Local',{affiliation:{kind:'naia',label:'NAIA'}}));
 assert.doesNotMatch(html,/ledger26-eff-label/);
 assert.match(html,/NCAA DIII · NEWMAC/);
 assert.doesNotMatch(html,/1550/);
});
test('identities are edition-specific and outside proof or canonical DI blocks misleading name fallback',()=>{
 const candidate={name:'School A',division:'d2'}, b={name:'School B',division:'d3'};
 const ids=new Map([['d2|a',candidate],['d3|b',b]]);
 const names=new Map([['school a',candidate],['school b',b]]);
 assert.equal(resolveLedgerLowerDivision(team('1','School B'),{kind:'d2',division_team_id:'a'},ids,names),candidate);
 assert.equal(resolveLedgerLowerDivision(team('1','School A',{canonical:'ncaa:1'}),{kind:'d2',division_team_id:'a'},ids,names),null);
 assert.equal(resolveLedgerLowerDivision(team('1','School A'),{kind:'naia'},ids,names),null);
 assert.equal(resolveLedgerLowerDivision(team('1','School A',{full:'School B'}),null,ids,names),null);
 assert.equal(ledgerRatingContext(team('1','Unknown'),false,null,null).kind,'unknown');
});
test('mixed scorebug shows specifically marked DII Elo without placeholder tiles and preserves NCAA DI metrics',()=>{
 const retroSnapshot={rank:2,elo:1720};
 const efficiency={adjO:111,adjD:95,offenseRank:4,defenseRank:5};
 const html=fixture(team('1','School A',{affiliation:d2Context,divisionRetro:{rank:33,elo:1550,asOf:'2026-12-10'}}),
   team('2','Division I',{retroSnapshot,efficiency}));
 assert.match(html,/DII RETRO/);assert.match(html,/Division II RETRO rank 33 rating 1550\.0/);
 assert.equal((html.match(/ledger26-eff-label/g)||[]).length,4);
 assert.match(html,/1720\.0/);
 const labelOnly=fixture(team('1','School A',{affiliation:d2Context}),team('2','Non-NCAA',{affiliation:{kind:'outside',label:'Non-NCAA'}}));
 assert.match(labelOnly,/NCAA DII · SSC/);assert.doesNotMatch(labelOnly,/ledger26-eff-label/);
});
