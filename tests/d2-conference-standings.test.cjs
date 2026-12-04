const {test}=require('node:test');
const assert=require('node:assert/strict');
const {board,sort,isLeagueGame}=require('../d2-conference-standings.js');
const teams=[
 {id:'a',name:'A',conference:'Test',d2_confirmed:true,elo:1550,w:4,l:4},
 {id:'b',name:'B',conference:'Test',d2_confirmed:true,elo:1620,w:7,l:2},
 {id:'c',name:'C',conference:'Other',d2_confirmed:true,elo:1650,w:8,l:2},
 {id:'d',name:'D',conference:'Test',d2_confirmed:true,not_eligible_for_dii_elo:true,elo:1700,w:1,l:0}];
const legit={id:'verified',date:'2026-12-05',home:'a',away:'b',conference_game:true,elo_eligible:true,status:'final',verified:true,home_score:73,away_score:70};
test('same-league membership is not evidence; nonleague, neutral, postseason and transition teams are excluded',()=>{
 const m=new Map(teams.map(t=>[t.id,t]));
 assert.ok(isLeagueGame(legit,m));
 for(const patch of [{conference_game:undefined},{neutral:true},{exhibition:true},{tournament:'Conference Tournament'},{away:'c'},{away:'d'},{status:'postponed'}])
   assert.ok(!isLeagueGame({...legit,...patch},m),JSON.stringify(patch));
});
test('counts source-verified league finals once; keeps standings place when re-sorting',()=>{
 const data=board(teams,[legit,{...legit,id:'mirror'},{...legit,date:'2026-12-09',status:'scheduled'},{...legit,date:'2026-12-08',verified:false}],'Test');
 assert.equal(data.verifiedFinals,1);
 assert.equal(data.fixtures.length,3);
 assert.deepEqual(data.rows.slice(0,2).map(t=>[t.id,t.leagueWins,t.leagueLosses,t.place]),[['a',1,0,1],['b',0,1,2]]);
 assert.deepEqual(sort(data.rows,'retro').map(t=>[t.id,t.place]),[['b',2],['a',1],['d',3]]);
 assert.equal(data.rows.find(t=>t.id==='d').rating,null);
});
test('before verified league finals no team is assigned a fictitious league record',()=>{
 const data=board(teams,[{...legit,status:'scheduled'}],'Test');
 assert.equal(data.rows[0].id,'b');
 assert.ok(data.rows.every(t=>t.leagueRate===null));
});
test('matchup preview follows published Elo and only applies the verified model home edge',()=>{
 const {preview}=require('../d2-conference-standings.js');
 assert.equal(preview(teams[0],{...teams[1],elo:1550},60,true).home,.5);
 const p=preview(teams[0],teams[1],60,false);
 assert.equal(p.home,1/(1+10**((1550-1620-60)/400)));
 assert.equal(p.away+p.home,1);
 assert.equal(preview(teams[0],teams[3],60,false),null);
 assert.equal(preview(teams[0],teams[0],60,false),null);
});
