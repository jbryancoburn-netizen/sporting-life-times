'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {indexSeasonSeries,previousSeasonMeeting,seasonSeriesLink}=require('../ncaam-slate.js');
const und='ncaa:609781', siue='ncaa:609471';
const game={away:{canonical:und,name:'North Dakota'},home:{canonical:siue,name:'SIUE'},
 day:'2026-12-09',id:'401926144',kind:'regular'};
const first={id:'espn:401926143',date:'2026-11-17',away_id:siue,home_id:und,away_score:78,home_score:83};

test('SIUE return game shows the previous winner, exact score and date; opens earlier Gamefile',()=>{
 const results=indexSeasonSeries([first]);
 const previous=previousSeasonMeeting(game,results);
 assert.deepEqual(previous,{id:'401926143',day:'2026-11-17',winner:und,winnerScore:83,loserScore:78,winnerTeam:'North Dakota',loserTeam:'SIUE'});
 const markup=seasonSeriesLink(previous,false);
 assert.match(markup,/Season series/);
 assert.match(markup,/North Dakota 83–78 SIUE/);
 assert.match(markup,/Nov 17/);
 assert.match(markup,/href="ncaam-slate\.html\?date=2026-11-17&amp;game=401926143"/);
 assert.doesNotMatch(markup,/◆/);
});

test('uses most recent *earlier* final, not the selected game or a later game',()=>{
 const r=(id,date)=>({...first,id,date,away_score:91,home_score:84});
 const index=indexSeasonSeries([r('8','2026-12-10'),r('7','2026-12-09'),first,r('6','2026-12-05')]);
 const prior=previousSeasonMeeting(game,index);
 assert.equal(prior.day,'2026-12-05');
 assert.equal(prior.winnerTeam,'SIUE');
 assert.equal(prior.winnerScore,91);
 assert.match(seasonSeriesLink(prior,true),/gender=women&amp;date=2026-12-05&amp;game=6/);
 assert.equal(previousSeasonMeeting({...game,day:'2026-11-17'},index),null);
});

test('unknown opponents, exhibits, ties and conflicts do not create a previous score',()=>{
 assert.equal(previousSeasonMeeting({...game,home:{canonical:'',name:'SIUE'}},indexSeasonSeries([first])),null);
 assert.equal(previousSeasonMeeting({...game,kind:'exhibition'},indexSeasonSeries([first])),null);
 assert.equal(previousSeasonMeeting(game,indexSeasonSeries([{...first,away_score:83}])),null);
 assert.equal(previousSeasonMeeting(game,indexSeasonSeries([first,{...first,away_score:80}])),null);
 assert.ok(previousSeasonMeeting(game,indexSeasonSeries([first,{...first}])));
 assert.equal(seasonSeriesLink(null,false),'');
});

test('historic Pitt–WVU banner is separate and does not create a season-series badge',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require.resolve('../ncaam-slate.js'),'utf8');
 assert.match(source,/HISTORIC RIVALRY/);
 const wrapper=source.slice(source.indexOf('return window.SLTBasketballScorebug?.render'),source.indexOf('// The independently refreshed slate'));
 assert.doesNotMatch(wrapper,/\brivalry:/);
 const pittWvu={day:'2026-12-09',kind:'regular',
  away:{canonical:'ncaa:609518',name:'West Virginia'},home:{canonical:'ncaa:609824',name:'Pittsburgh'}};
 assert.equal(seasonSeriesLink(previousSeasonMeeting(pittWvu,indexSeasonSeries([first])),false),'');
});

test('an archive must not link to its own game on a changed feed date',()=>{
 const earlier={...first,id:'401926132',date:'2026-11-15'};
 const mismatched={...first,date:'2026-11-17'};
 const g={...game,id:'ncaa:7',espnId:'401926143',day:'2026-11-18'};
 const prior=previousSeasonMeeting(g,indexSeasonSeries([earlier,mismatched]));
 assert.equal(prior.id,'401926132');
 assert.equal(previousSeasonMeeting(g,indexSeasonSeries([mismatched])),null);
 assert.match(seasonSeriesLink(prior,true,false),/https:\/\/www\.espn\.com\/womens-college-basketball\/boxscore\/_\/gameId\/401926132/);
});
