const test=require('node:test');
const assert=require('node:assert/strict');
const {indexLedgerAffiliations,ledgerRatingContext}=require('../ncaam-slate.js');
const data=require('../data/cbb-ledger-affiliations-2026-27.json');
require('../cbb-ledger-scorebug.js');
const {render}=globalThis.SLTBasketballScorebug;
const home={id:'2348',name:'Louisiana Tech',score:65,record:'6–4',retroSnapshot:{rank:135,elo:1548.7},
 efficiency:{offenseRank:237,adjO:102.2,defenseRank:130,adjD:103.4}};
function team(gender,id,name,division=null){
 const registered=indexLedgerAffiliations(data,gender).get(id);
 return {id,name,score:60,affiliation:ledgerRatingContext({id,name},false,registered,division),
  divisionRetro:division?.divisionRetro};
}
function ledger(gender,away,phase='upcoming'){
 // The page sends showThreeRetroRanks, but not the omitUnavailableRatings flag.
 const html=render({gameId:'1234',gender,away,home,phase,status:'7:26 - 2nd',
  compactFinal:true,showRetroDesk:true,showThreeRetroRanks:true,leanLedger:true});
 return html.split(/<div class="ledger26-team ledger26-team--/).slice(1);
}
const ratings=html=>[...html.matchAll(/class="ledger26-eff-label">([^<]+)</g)].map(m=>m[1]);

for(const [gender,id,name,label] of [
 ['men','2027','Arkansas Baptist Buffaloes','NAIA · Continental'],
 ['men','2176','Dillard Bleu Devils','NAIA · HBCUAC'],
 ['men','131614','Bryant & Stratton–Syracuse','USCAA DI'],
 ['women','3229','Virginia University of Lynchburg Dragons','NCCAA DI · South'],
 ['women','512','Dakota State Trojans','NAIA · Frontier'],
 ['women','999999','Unverified opponent','Affiliation unverified']
]){
 for(const phase of ['upcoming','live','final']){
  test(gender+' '+phase+': '+name+' gets the affiliation without empty rating tiles',()=>{
   const [away,di]=ledger(gender,team(gender,id,name),phase);
   assert.ok(away.includes('>'+label+'</span>'));
   assert.deepEqual(ratings(away),[]);
   assert.doesNotMatch(away,/class="ledger26-efficiency"/);
   assert.deepEqual(ratings(di),['RETRO','OFF','DEF']);
   assert.match(di,/Overall RETRO #135 rating 1548\.7/);
  });
 }
}

test('the verified DII RETRO tile is distinct from the affiliation and never claims a DI rank',()=>{
 const [away]=ledger('men',team('men','2053','Barry Buccaneers',{division:'d2',divisionRetro:{rank:129,elo:1502.3}}));
 assert.match(away,/>NCAA DII · Sunshine State<\/span><span class="ledger26-efficiency"/);
 assert.deepEqual(ratings(away),['DII RETRO']);
 assert.match(away,/Division II RETRO rank 129 rating 1502\.3/);
 assert.doesNotMatch(away,/Current overall RETRO national ranking/);
});
test('the DIII certification and NCAA missing-rating behavior are unchanged',()=>{
 const [diii]=ledger('men',team('men','111242','Wheaton Lyons'));
 assert.match(diii,/>NCAA DIII · NEWMAC<\/span><span class="ledger26-efficiency"/);
 assert.deepEqual(ratings(diii),['RETRO','OFF','DEF']);
 assert.match(diii,/Overall RETRO — rating —/);
 const dii=ledger('women',team('women','7994','Wilmington Wildcats',{division:'d2'}))[0];
 assert.match(dii,/>NCAA DII · CACC<\/span>/);
 assert.deepEqual(ratings(dii),['RETRO','OFF','DEF']);
 const [di]=ledger('women',{id:'132',name:'School',affiliation:ledgerRatingContext({canonical:'ncaa:132'},false)});
 assert.match(di,/>DI RETRO unavailable<\/span>/);
 assert.deepEqual(ratings(di),['RETRO','OFF','DEF']);
});

test('typed association classification also handles label changes and cached labels',()=>{
 const cases=[['naia','Association will be announced',[]],
  ['unknown','Association will be announced',[]],['d3','NCAA DIII',['RETRO','OFF','DEF']],
  [undefined,'NAIA · Continental',[]]];
 for(const [kind,label,wanted] of cases){
  const [away]=ledger('men',{id:'2027',name:'Opponent',affiliation:{kind,label}});
  assert.deepEqual(ratings(away),wanted);
 }
});

test('the shared final desk keeps genuine NCAA ratings and omits empty outside fallback text',()=>{
 const away=team('men','2027','Arkansas Baptist Buffaloes');
 const g={gameId:'1234',away,home,phase:'final',showThreeRetroRanks:true,showRetroDesk:true,compactFinal:true};
 const html=render(g);
 const footer=html.split('aria-label="Current RETRO ratings and daily movement"')[1];
 assert.match(footer,/1548\.7/);
 assert.doesNotMatch(footer,/Arkansas Baptist|RETRO —/);
 const noRatings=render({...g,home:team('men','2176','Dillard Bleu Devils')});
 assert.doesNotMatch(noRatings,/aria-label="Current RETRO ratings and daily movement"/);
});
