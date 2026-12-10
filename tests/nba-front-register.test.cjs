const test=require('node:test'),a=require('node:assert/strict');
const {dayKey,slate,latestForm,standings,leader}=require('../nba-front-register.js');
const teams={NYK:['New York Knicks','East'],CHI:['Chicago Bulls','East'],SAS:['San Antonio Spurs','West']};
const t=(id,date,state,ap,hp,status='')=>({id,date,state,status,
 teams:[{code:'CHI',home_away:'away',score:ap},{code:'NYK',home_away:'home',score:hp}]});
const now=Date.parse('2026-12-10T23:00:00Z'),updated_at='2026-12-10T22:59:00Z';
test('Eastern day groups late-night UTC tipoffs with proper local calendar',()=>{
 a.equal(dayKey('2026-12-11T02:00:00Z'),'2026-12-10');
 const one=t('espn-nba-401987650','2026-12-11T02:00:00Z','pre',0,0);
 const out=slate({updated_at,games:[one]},null,teams,now);
 a.equal(out.kind,'today');a.equal(out.games[0].state,'upcoming');
 a.equal(out.games[0].awayScore,null);
});
test('refuses stale live scores; completed verified box takes priority',()=>{
 const old=t('espn-nba-401987650','2026-12-10T22:00:00Z','in',64,65);
 const upcoming={updated_at:'2026-12-10T22:00:00Z',games:[old]};
 a.equal(slate(upcoming,null,teams,now).games[0].state,'pending');
 const verified=t('401987650','2026-12-10T22:00:00Z','post',111,108,'Final/2OT');
 const result=slate(upcoming,{games:[verified]},teams,now);
 a.equal(result.games.length,1);a.equal(result.games[0].status,'2OT');a.equal(result.games[0].from,'box');
});
test('never labels a known off-hours next game as today',()=>{
 const later=t('401987650','2026-12-12T01:00:00Z','pre',0,0);
 const result=slate({updated_at,games:[later]},null,teams,now);
 a.equal(result.kind,'next');a.equal(result.today,'2026-12-10');a.equal(result.day,'2026-12-11');
});
test('conference form and leaders reflect only valid published results',()=>{
 a.deepEqual(standings({CHI:{w:12,l:8},NYK:{w:15,l:9}},teams,'East'),['NYK','CHI']);
 const event=(id,date,home_score,away_score)=>({id,date,home:'CHI',away:'NYK',home_score,away_score});
 a.deepEqual(latestForm([event('1','2026-12-04',101,105),event('2','2026-12-05',108,101),
 event('3','2026-12-06',null,null)],'CHI'),['L','W']);
 a.equal(leader([{stat:'ppg',player:'Invalid',team:'XXX',value:100}],teams,'ppg'),null);
});
