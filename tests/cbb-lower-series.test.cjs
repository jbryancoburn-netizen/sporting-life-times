'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const series=require('../cbb-lower-series.js');
const newer={id:'newer',date:'2026-12-09',away:'purdue-northwest',home:'lewis'};
const prior={id:'6663562',date:'2026-11-09',away:'lewis',home:'purdue-northwest',status:'final',
 away_score:65,home_score:73,verified:true,elo_eligible:true};
test('uses the confirmed previous winner and complete score, independent of home/away display',()=>{
 const value=series.previous(newer,series.build([prior],2));
 assert.equal(value.winner,'purdue-northwest');
 assert.equal(value.loser,'lewis');
 const result=series.render(value,id=>({'purdue-northwest':'Purdue Northwest',lewis:'Lewis'})[id],'d2-game.html?gender=men&game=6663562');
 assert.match(result,/Season series/);
 assert.match(result,/Purdue Northwest 73–65 Lewis/);
 assert.match(result,/Nov 9/);
 assert.match(result,/game=6663562/);
});
test('skips same day, same ID, unknown teams, disputed results, exhibitions and unverified finals',()=>{
 for(const row of [{...prior,id:newer.id},{...prior,date:newer.date},{...prior,away:null},
  {...prior,score_conflict:true},{...prior,home_away_unresolved:true},{...prior,exhibition:true},
  {...prior,verified:false},{...prior,home_score:65},{...prior,status:'completed_score_review'}]){
  assert.equal(series.previous(newer,series.build([row],2)),null,JSON.stringify(row));
 }
});
test('DIII refuses results with conflicts and does not infer a rating certificate',()=>{
 assert.equal(series.previous(newer,series.build([{...prior,elo_eligible:false}],3)),null);
 assert.equal(series.previous(newer,series.build([{...prior,conflict_sources:['https://example.org']}],3)),null);
 assert.equal(series.previous(newer,series.build([prior,{...prior,home_score:75}],3)),null);
 const result=series.previous(newer,series.build([prior],3));
 assert.ok(result);
 assert.match(series.render(result,String,'d3-mens-basketball.html?view=ledger&game=6663562'),/d3-mens-basketball\.html\?view=ledger&amp;game=6663562/);
 assert.equal(series.render(result,String,'https://example.org'), '');
});
