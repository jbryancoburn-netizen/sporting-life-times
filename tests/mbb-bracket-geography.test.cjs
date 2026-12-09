const assert=require('node:assert/strict');
const test=require('node:test');
const {field,verifiedGames,campusMiles,assignTopRegions,regions}=require('../mbb-engine.js');
const live=require('../data/ncaam-2026-27-retro-primary.json');
const venueUsage=require('../data/mbb-bracket-venue-usage.json');
const topFour=['Houston','Indiana','Vanderbilt','Pittsburgh'];
const teamList=names=>live.rankings.map(t=>({...t,elo:names.includes(t.team)?3000-100*names.indexOf(t.team):t.elo}));
const stats=bracket=>Object.fromEntries(bracket.firstWeekendReview.pods.map(p=>[p.team,p]));
test('straight-line campus mileage is symmetric; unknown is never a fictitious zero',()=>{
 assert.equal(campusMiles([29.72,-95.34],[29.43,-98.44]),187);
 assert.equal(campusMiles([29.43,-98.44],[29.72,-95.34]),187);
 assert.equal(campusMiles(null,[29.43,-98.44]),null);
});
test('top seed gets preference first and changing the seed order changes who gets it',()=>{
 const group=[1,2,3,4].map(team=>({teams:[team]}));
 const d=()=>({East:400,West:900,South:70,Midwest:150});
 const get=(teams,pref)=>assignTopRegions(teams,d,()=>regions,pref).map(s=>s.teams[0]);
 assert.deepEqual(get(group),[3,4,1,2]);
 assert.deepEqual(get(group.slice().reverse()),[2,1,4,3]);
 assert.deepEqual(get(group,'West'),[4,1,2,3]);
});
test('leave a legal region available for a team that cannot play Sundays',()=>{
 const group=[1,2,3,4].map(team=>({teams:[team]}));
 const a=assignTopRegions(group,()=>({East:400,West:900,South:70,Midwest:150}),s=>s.teams[0]===4?['South']:regions);
 assert.equal(a[2].teams[0],4);
 assert.equal(a[3].teams[0],1);
});
test('geography predicts Fort Worth then San Antonio for Houston, not by name or a fixed label',()=>{
 const main=field(teamList(topFour),[],{venueUsage});
 assert.equal(main.geographicReview.topSeeds[0].team,'Houston');
 assert.equal(main.geographicReview.topSeeds[0].region,'South');
 assert.equal(main.geographicReview.topSeeds[1].region,'Midwest');
 assert.equal(stats(main).Houston.site,'Fort Worth');
 assert.equal(stats(main).Indiana.site,'Louisville');
 const changed=field(teamList(['Indiana','Houston','Vanderbilt','Pittsburgh']),[],{venueUsage});
 assert.equal(changed.geographicReview.topSeeds[0].team,'Indiana');
 assert.equal(changed.geographicReview.topSeeds[0].region,'Midwest');
 assert.equal(stats(changed).Indiana.site,'Louisville');
});
test('optional overall No. 1 preference cannot bypass the facility-use rule',()=>{
 const teams=teamList(topFour);
 const h=teams.find(t=>t.team==='Houston').team_id;
 const p=field(teams,[],{venueUsage:{gamesByTeam:{[h]:{'fort-worth':4,'san-antonio':4}}},overallFirstWeekendPreference:'Fort Worth',overallRegionPreference:'South'});
 assert.notEqual(p.geographicReview.topSeeds[0].region,'South');
 assert.notEqual(stats(p).Houston.site,'Fort Worth');
});
test('current field retains 76 schools, protected path order, capacities and Opening Round travel rules',()=>{
 const p=field(live.rankings,verifiedGames(live,null),{venueUsage});
 assert.equal(p.selected.length,76);
 assert.equal(new Set(p.selected.map(t=>t.team_id)).size,76);
 assert.equal(p.geographicReview.verifiedCampuses,76);
 assert.equal(p.firstWeekendReview.sitesLegal,true);
 assert.equal(p.firstWeekendReview.openingLegal,true);
 const actual=Object.fromEntries(p.firstWeekendReview.pods.reduce((m,x)=>m.set(x.site,(m.get(x.site)||0)+1),new Map()));
 assert.equal(Object.keys(actual).length,8);
 assert.ok(Object.values(actual).every(n=>n===2));
 for(const site of ['Dayton','Wichita'])for(const date of ['March 16','March 17']) {
  assert.equal(p.opening.filter(o=>o.openingDate===date&&o.openingSite===site).length,3);
 }
 for(const o of p.opening)assert.equal(o.openingDate,o.site.fri?'March 17':'March 16');
 const paths=p.geographicReview.semifinalPaths.map(x=>x.map(r=>p.bracket[r][1].trueSeed));
 assert.deepEqual(paths,[[1,4],[2,3]]);
});
