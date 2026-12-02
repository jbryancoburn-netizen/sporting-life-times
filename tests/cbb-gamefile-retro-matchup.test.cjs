const test=require('node:test');
const assert=require('node:assert/strict');
const Matchup=require('../cbb-gamefile-retro.js');
const Movement=require('../cbb-gamefile-movement.js');
require('../mbb-retro.js');
const inline=require('../cbb-inline-gamefile.js');
const roster=['Vanderbilt','Notre Dame','Villanova','Temple','North'].map((team,i)=>({team_id:String(i+1),team}));
const model={model:'retro-clean-slate',starting_elo:1500,rankings:roster,parameters:{home_edge:100,passes:160}};
const event=(id,date,h,a,hs,as)=>({id,date,home_id:h,away_id:a,home_score:hs,away_score:as});
const past=[
 event('a','2026-11-22','3','1',73,70),
 event('b','2026-11-23','2','4',85,70),
 event('c','2026-11-24','1','4',74,68),
 event('d','2026-11-25','3','4',92,77)
];
const final=event('espn:401950000','2026-12-02','1','2',80,71);
const g={id:'401950000',day:final.date,phase:'upcoming',kind:'regular',status:'6:30 PM',site_verified:true,
 home:{canonical:'1',id:'110',name:'Vanderbilt'},away:{canonical:'2',id:'120',name:'Notre Dame'}};
const engine=globalThis.MBB_RETRO;

test('team player leaders are eligible, ranked per school and safely displayed',()=>{
 const players=Matchup.indexPlayers({teams:roster,players:[
  {team_id:'1',player_id:'14',games:8,name:'Jamie <Script>',offensive_impact:4,defensive_impact:1},
  {team_id:'1',player_id:'15',games:3,name:'Morgan',offensive_impact:2,defensive_impact:5},
  {team_id:'1',player_id:'16',games:2,name:'Not yet eligible',offensive_impact:10,defensive_impact:10},
  {team_id:'99',player_id:'19',games:8,name:'Wrong college',offensive_impact:10,defensive_impact:10}
 ]});
 assert.equal(players.get('1').offense[0].id,'14'); assert.equal(players.get('1').defense[0].id,'15');
 assert.equal(players.get('1').overall[0].id,'15');
 assert.equal(players.get('1').overall[0].value,7);
 assert.equal(players.has('99'),false);
 const markup=Matchup.render({home:{...g.home,adjO:115,adjD:95,players:players.get('1')},away:{...g.away,adjO:105},efficiencyDate:'2026-12-02'},null,false);
 assert.match(markup,/Jamie &lt;Script&gt;/);
 assert.match(markup,/cbb-player.html\?gender=men&amp;season=2027&amp;player=14/);
 assert.match(markup,/lower is better/);
 assert.match(markup,/Overall Impact \/ game/);
 assert.doesNotMatch(markup,/Not yet eligible|Wrong college/);
});
test('charted game statistics are from the matching completed box and not a future game',()=>{
 const match={...g,phase:'final',home:{...g.home,score:80},away:{...g.away,score:71}};
 const stats=(id,reb)=>({team:{id},statistics:[{name:'totalRebounds',displayValue:String(reb)}]});
 const mk=(name,id,score)=>({homeAway:name,team:{id},score:String(score)});
 const raw={header:{competitions:[{competitors:[mk('home','110',80),mk('away','120',71)]}]},
  boxscore:{teams:[stats('110',40),stats('120',32)]}};
 const game={...match,retroMatchup:{away:g.away,home:g.home}};
 const html=inline.renderHTML(game,raw,{},false,'fixture',true);
 assert.match(html,/RETRO matchup/);assert.match(html,/RETRO movement/);
 assert.match(html,/Final game comparison/);assert.match(html,/Vanderbilt: 40/);
 assert.doesNotMatch(inline.renderHTML({...game,phase:'upcoming'},raw,{},false,'pregame'),/Final game comparison/);
 const bad={...raw,header:{competitions:[{competitors:[mk('home','999',80),mk('away','120',71)]}]}};
 assert.doesNotMatch(inline.renderHTML(game,bad,{},false,'invalid'),/Final game comparison/);
});
test('upcoming scenarios use the published margin, do not assume a winner, and trace indirect movers',()=>{
 const result=Movement.analyse({...g,projectedHomeMargin:7.4},model,past,[],engine,false);
 assert.deepEqual(result.scenarios,['Notre Dame wins by 7','Vanderbilt wins by 7']);
 const v=result.rows.find(t=>t.name==='Vanderbilt'),villa=result.rows.find(t=>t.name==='Villanova');
 assert(v.match[0].elo<0&&v.match[1].elo>0);
 assert(villa.match.some(x=>x.elo!==0));assert.match(villa.matchReason,/Villanova → Vanderbilt/);
 assert.equal(villa.daily.elo,0);
 assert.match(Movement.render(result),/Search all teams/);
});
test('actual final uses exact leave-one-out replay, excludes later finals, and exposes rank-only movers',()=>{
 const actual=Movement.analyse({...g,phase:'final'},model,[...past,final,event('future','2026-12-03','3','5',82,57)],[],engine,false);
 const v=actual.rows.find(t=>t.name==='Vanderbilt'),villa=actual.rows.find(t=>t.name==='Villanova');
 assert.equal(actual.finals,1);assert.equal(v.match[0].elo,v.daily.elo);
 assert.match(v.dayReason,/beat Notre Dame 80–71/);
 assert.match(villa.dayReason,/Villanova → Vanderbilt/);
 assert(actual.rows.filter(t=>!t.direct).some(t=>t.match[0].elo!==0));
 assert.doesNotMatch(actual.context,/future/);
 const provisional=Movement.analyse({...g,phase:'final'},model,[...past,final],['espn:401950000'],engine,false);
 assert.match(provisional.context,/provisional/);
 assert.equal(provisional.provisional,true);
});
test('a final outside the replay is never treated as modeled or forecast',()=>{
 const result=Movement.analyse({...g,phase:'final'},model,past,[],engine,false);
 assert.equal(result.scenarios.length,0);
 assert.match(result.context,/hasn’t entered/);
});

test('team colors preserve distinct school marks and separate similar schemes',()=>{
 const teams=[{colors:{primary:'#886633'}},{colors:{primary:'#887744',secondary:'#17263a'}}];
 assert.deepEqual(Matchup.teamColors(teams),{away:'#886633',home:'#17263a',pattern:false});
 assert.equal(Matchup.teamColors([{colors:{primary:'#000000'}},{colors:{primary:'#000000'}}]).pattern,true);
 const html=Matchup.render({away:{name:'Test',colors:teams[0].colors,players:{offense:[{id:'77',name:'Player',games:7,value:4}]}},home:{name:'Other',colors:teams[1].colors}},null,false);
 assert.match(html,/--ret-away:#886633;--ret-home:#17263a/);assert.doesNotMatch(html,/7 covered games/);
 });
test('only five nonparticipants with the largest single-game change are shown by default',()=>{
 const row=(n,elo,direct=false)=>({key:String(n),name:'Team '+n,direct,match:[{elo,rank:0}],daily:{elo:100,rank:0}});
 const rows=[row(1,100,true),...Array.from({length:7},(_,i)=>row(i+2,i+1)),row(9,0)];
 assert.deepEqual(Movement.topAffected(rows).map(x=>x.key),['8','7','6','5','4']);
 const rendered=Movement.render({rows,scenarios:['Result'],day:'2026-12-02',finals:1});
 assert.equal((rendered.match(/ data-retro-top/g)||[]).length,5);
 assert.match(rendered,/data-retro-team-row="team 1" hidden/);
 assert.match(rendered,/data-retro-team-row="team 9" hidden/);
 });

test('daily change shortcut explains the selected rating day, independently of the card date',()=>{
 const report=Movement.analyse({...g,day:'2026-12-02',phase:'final',status:'',away:{},home:{},retroDailyOnly:true},model,[...past,final],[],engine,false);
 assert.equal(report.scenarios.length,0);
 const html=Movement.render(report,{team:'1',day:'2026-12-02',displayedElo:4.2});
 assert.match(html,/Vanderbilt: why RETRO changed/);
 assert.match(html,/Rating day: 2026-12-02/);
 assert.match(html,/\+4.20 points/);
 assert.match(html,/National rank/);
 assert.match(html,/beat Notre Dame 80–71/);
 assert.match(html,/Back to matchup effects and team search/);
 assert.doesNotMatch(html,/Other teams most affected/);
});

test('only opt-in scorebugs turn finite daily changes into dated team buttons',()=>{
 require('../cbb-ledger-scorebug.js');
 const base={...g,phase:'final',showThreeRetroRanks:true,showRetroDesk:true,compactFinal:true,
   away:{...g.away,score:71,retroSnapshot:{elo:1520,rank:25,dailyChange:0,teamId:'2',ratingDay:'2026-12-03'}},
   home:{...g.home,score:80,retroSnapshot:{elo:1610,rank:10,dailyChange:4.2,teamId:'1',ratingDay:'2026-12-03'}}};
 assert.doesNotMatch(globalThis.SLTSportsScorebug.render(base),/data-ledger-retro-change/);
 const html=globalThis.SLTSportsScorebug.render({...base,explainRetroMovement:true});
 assert.match(html,/data-ledger-retro-change="2" data-retro-rating-day="2026-12-03"/);
 assert.match(html,/Explain Vanderbilt daily RETRO change \+4.2 Elo and rank on 2026-12-03/);
});
