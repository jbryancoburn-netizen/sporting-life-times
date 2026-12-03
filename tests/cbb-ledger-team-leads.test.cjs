'use strict';
const assert=require('node:assert/strict');
require('../cbb-ledger-scorebug.js');
const render=globalThis.SLTBasketballScorebug;
const trace=[{awayScore:17,homeScore:2},{awayScore:23,homeScore:24}];
assert.deepEqual(render.liveTeamLeadStats(35,42,trace),{away:{biggest:15},home:{current:7}});
assert.deepEqual(render.liveTeamLeadStats(42,42,trace),{away:{biggest:15},home:{}});
assert.deepEqual(render.liveTeamLeadStats(18,24),{away:{},home:{current:6}});
assert.deepEqual(render.liveTeamLeadStats(null,24,trace),{away:{},home:{}});
assert.deepEqual(render.liveTeamLeadStats(18,24,[{awayScore:14,homeScore:8},{awayScore:31,homeScore:12}]),{away:{biggest:6},home:{current:6,biggest:6}});
for(const gender of ['men','women']){
 const game={leanLedger:true,pulseCompactOnly:true,showThreeRetroRanks:true,phase:'live',gameId:'1',gender,
  away:{id:'8',score:35,color:'#112233'},home:{id:'12',score:42,color:'#aabbcc'},historicalForecast:{margin:4}};
 const html=render.render(game);
 assert.match(html,/data-team-leads data-retro-pulse="1"/);
 assert.doesNotMatch(html,/class="ledger26-pulse"/);
 assert.match(html,/data-lead-side="home"><span[^>]+><span>Current Lead<\/span> <b>\+7/);
 assert.doesNotMatch(html,/Biggest Lead/);
 assert.match(html,/RETRO pregame spread/);
 assert.match(render.render({...game,leanLedger:false}),/class="ledger26-pulse"/);
 for(const phase of ['upcoming','final'])assert.doesNotMatch(render.render({...game,phase}),/data-team-leads/);
}
console.log('Team-owned live leads, no middle row, neutral tie and delay, unchanged pregame and final cards.');
