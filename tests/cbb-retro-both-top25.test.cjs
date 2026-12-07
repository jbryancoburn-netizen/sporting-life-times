const test=require('node:test'),assert=require('node:assert/strict');
const {bothRanks}=require('../cbb-retro-efficiency.js');
test('includes both national top-25 ranks, including ties at the cutoff',()=>{
 for(const [offense_rank,defense_rank] of [[1,25],[25,1],[25,25]])assert.equal(bothRanks({offense_rank,defense_rank}),true);
 assert.equal(bothRanks({offense_rank:49,defense_rank:50},50),true);
});
test('excludes a team ranked outside either cutoff or without valid national ranks',()=>{
 for(const [offense_rank,defense_rank] of [[1,26],[26,1],[0,5],[5,0],[null,3],[3,null],[1.5,1],['1',4],[undefined,3]])
  assert.equal(bothRanks({offense_rank,defense_rank,overall_rank:1,conference_offense_rank:1,conference_defense_rank:1}),false);
});
