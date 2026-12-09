'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const gf=require('../cbb-inline-gamefile.js');
const game={kind:'regular',phase:'live',retroLiveEnabled:true,id:'401',day:'2026-12-09',status:'2:30 2nd',
 away:{id:'1',name:'Visitors',score:58},home:{id:'2',name:'Hosts',score:70}};
test('summary shows verified game narrative, lead path, team and individual fouls, not extra weights',()=>{
 global.SLTRetroLiveAudit={audit:(raw,g,women)=>({state:'current',periodLabel:'H2',clock:'2:30',
  latest:{text:'Visitors lost the ball <unsafe>'},possession:{side:'home'},run:{side:'away',points:8},
  trajectory:{away:{margin:-12,bestLead:0,worstDeficit:24},home:{margin:12,bestLead:24,worstDeficit:0}},
  recent:{durationSeconds:180,away:{points:8,turnovers:0},home:{points:2,turnovers:2}},
  fouls:{scope:'Second half',away:{committed:6,bonus:'one-and-one',players:[{name:'Player Four',committed:4}]},home:{committed:8,bonus:'none'}}
 })};
 const html=gf.renderHTML(game,null,null,false,'verified-case');
 assert.match(html,/data-inline-panel="summary"[^>]*><section[^>]+data-retro-game-audit="current"/);
 assert.ok(html.includes('Visitors scored 8 unanswered points.'));
 assert.ok(html.includes('Last verified possession: Hosts.'));
 assert.ok(html.includes('Visitors lost the ball &lt;unsafe&gt;'));
 assert.ok(html.includes('Lead path: -12 now · led by 0 · trailed by 24'));
 assert.ok(html.includes('8 pts · 0 TO in last 3 game min'));
 assert.ok(html.includes('6 team fouls · Second half · Shooting: One-and-one'));
 assert.ok(html.includes('Player Four · 4 fouls'));
 assert.ok(html.includes('runs and fouls aren’t added as separate weights'));
});
test('a delayed sample is labeled as such and does not invent statistics',()=>{
 global.SLTRetroLiveAudit={audit:()=>({state:'stale',reason:'Play-by-play is delayed.'})};
 const html=gf.renderHTML(game,null,null,false,'stale-case');
 assert.ok(html.includes('data-retro-game-audit="stale"'));
 assert.ok(html.includes('Play-by-play is delayed.'));
 assert.ok(!html.includes('unanswered points'));
 assert.ok(!gf.renderHTML({...game,phase:'upcoming'},null,null,false,'no-tip').includes('data-retro-game-audit'));
});
test('the Game Summary shows fractional current and past odds, signed causes, and an accessible graph',()=>{
 global.SLTRetroLiveAudit={audit:()=>({state:'current',explanation:{state:'verified',focus:'home',
  baseline:{beforeTip:53.8,scoreClock:67.1,live:69.6,priorKnown:true},possessionKnown:true,
  latest:{clock:'2:30',periodLabel:'H2',text:'Home basket <unsafe>',prior:60.5,after:69.6,
    score:8.1,clockChange:-1.5,possession:2.5,total:9.1,possessionReason:'Verified possession only.'},
  timeline:[{pos:100,periodLabel:'H1',clock:'18:20',home:53.8,away:46.2},
    {pos:2250,periodLabel:'H2',clock:'2:30',home:69.6,away:30.4}]}})};
 const html=gf.renderHTML(game,null,null,false,'with-contributions');
 assert.match(html,/data-retro-model-breakdown="verified"/);
 for(const text of ['53.8%','67.1%','69.6%','60.5%','+8.1 pp','−1.5 pp','+2.5 pp','+9.1 pp',
   'Why the odds moved','Home basket &lt;unsafe&gt;','Verified possession only.','100%','30.4%'])assert.ok(html.includes(text),text);
 assert.match(html,/<svg[^>]+role="img"[^>]+aria-label="Win probability/);
 assert.match(html,/d="M32\.00 [0-9.]+ H408\.00V[0-9.]+"/);
 assert.doesNotMatch(html,/Home basket <unsafe>/);
});
test('the breakdown makes missing prior and possession explicit and does not force a 100% result',()=>{
 global.SLTRetroLiveAudit={audit:()=>({state:'ended',explanation:{state:'verified',focus:'away',
  baseline:{beforeTip:null,scoreClock:81.7,live:81.7,priorKnown:false},possessionKnown:false,
  latest:{prior:80.5,after:81.7,score:0,clockChange:1.2,possession:null,total:1.2},
  timeline:[]}})};
 const html=gf.renderHTML({...game,phase:'final'},null,null,true,'after-final');
 for(const text of ['No saved prior','Possession unconfirmed','Unknown','Last model estimate','81.7%'])assert.ok(html.includes(text),text);
 assert.doesNotMatch(html,/win probability by play|100\.0%/i);
});
function withOddsChart(g, raw=null, key='chart-colors'){
 global.SLTRetroLiveAudit={audit:()=>({state:'current',explanation:{state:'verified',focus:'home',
   timeline:[{pos:0,periodLabel:'H1',clock:'20:00',home:55,away:45},
     {pos:200,periodLabel:'H1',clock:'16:40',home:61,away:39}]}})};
 return gf.renderHTML(g,raw,null,false,key);
}
test('Washington State and Weber State use verified crimson and purple, not generic colors or an off-brand feed',()=>{
 const html=withOddsChart({...game,away:{id:'265',name:'Washington St.',score:58},
   home:{id:'2692',name:'Weber St.',score:70},retroMatchup:{
   away:{colors:{primary:'#a60f2d',secondary:'#4d4d4d'}},
   home:{colors:{primary:'#18005a',secondary:'#62548a'}}}});
 assert.match(html,/--slt-odds-away:#981e32;--slt-odds-home:#492365/);
 assert.match(html,/slt-gf-odds-key-away"><i aria-hidden="true"><\/i>Washington St\./);
 assert.match(html,/slt-gf-odds-key-home"><i aria-hidden="true"><\/i>Weber St\./);
});
test('near-matching team colors can use a legible school alternate while pale colors keep a dark outline',()=>{
 const html=withOddsChart({...game,retroMatchup:{
  away:{colors:{primary:'#60253a'}},home:{colors:{primary:'#632338',secondary:'#224975'}}}});
 assert.match(html,/--slt-odds-away:#60253a;--slt-odds-home:#224975/);
 const pale=withOddsChart({...game,retroMatchup:{
  away:{colors:{primary:'#ffffff'}},home:{colors:{primary:'#23419b'}}}});
 assert.match(pale,/--slt-odds-away:#ffffff;--slt-odds-home:#23419b/);
 assert.match(pale,/slt-gf-odds-underlay-away/);
 assert.doesNotMatch(pale,/slt-gf-odds-underlay-home/);
});
test('unknown schools use neutral ink; only safe hex colors from an identity-matched feed can reach the chart',()=>{
 const html=withOddsChart({...game,retroMatchup:{
   away:{colors:{primary:'red"; background: url(bogus)'}},home:{colors:{primary:'not-a-color'}}}},
   {header:{competitions:[{competitors:[{homeAway:'away',team:{id:'1',color:'A1211E'}},
      {homeAway:'home',team:{id:'99',color:'224975'}}]}]}});
 assert.match(html,/--slt-odds-away:#a1211e;--slt-odds-home:#4b5563/);
 assert.doesNotMatch(html,/background: url\(bogus\)|--slt-odds-home:#224975/);
});
