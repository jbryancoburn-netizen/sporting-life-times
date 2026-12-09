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
