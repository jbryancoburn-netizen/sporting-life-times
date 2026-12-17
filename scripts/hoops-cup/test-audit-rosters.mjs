import assert from 'node:assert/strict';
import {auditRosters} from './audit-rosters.mjs';
const school='https://gocrimson.com/sports/womens-basketball/roster/2026-27';
const menSchool='https://pnwathletics.com/sports/mens-basketball/roster/2026-27';
const logo=id=>[{url:'assets/cbb-embossed-crests/'+id+'.png',basis:'Division I ESPN identity; versioned site crest',source:'https://github.com/jbryancoburn-netizen/sporting-life-times/blob/'+'a'.repeat(40)+'/data/mbb-logo-registry.json'}];
const men=[{id:'1:same',name:'Same Name',div:1},{id:'1:other',name:'Same Name',div:1},{id:'2:pnw',name:'Same Name',div:2},{id:'2:lead',name:'Roster link',div:2},{id:'3:128',name:'DIII name',div:3}];
const women=[{id:'1:same',name:'Same Name',div:1},{id:'1:other',name:'Same Name',div:1}];
const inputs={field:{season:'2026–27',editions:{men:{teams:men},women:{teams:women}}},
 crestBridge:{editions:{men:{'1:same':logo(108),'1:other':logo(109)},women:{'1:same':logo(108),'1:other':logo(109)}}},
 menProviderCrosswalk:{season:'2026-27',teams:[{id:'ncaa:4',espn_id:'108'},{id:'ncaa:5',espn_id:'109'}]},
 menRosterFiles:{108:{team_id:'ncaa:4',team:'Completely Different Name',season:'2026-27',source:'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/108/roster?season=2027',players:[{name:'Existing player'}]},109:{team_id:'ncaa:4',team:'Same Name',season:'2026-27',source:'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/109/roster?season=2027',players:[{name:'Misidentified player'}]}},
 d2Evidence:{men:{season:'2026-27',gender:'men',players:[{id:'u',team_id:'pnw',name:'Observed player',roster_verified:true,roster_url:menSchool},{id:'v',team_id:'pnw',name:'Logged sample not on official roster',roster_verified:false,roster_url:menSchool},{id:'a',team_id:'invalid',name:'Unknown team',roster_verified:true,roster_url:menSchool}]}},
 d2Sources:{season:'2026-27',men:{lead:{url:menSchool}}},
 d3Schools:{men:{teams:[{d3_confirmed:true,ncaa_org_id:128,athletics_site:'https://campus.example'}]}},
 models:{men:{teams:{'1:other':{box:7,players:[['Named box sample',.4]]}}}},
 womenOfficial:{season:'2026-27',gender:'women',teams:{108:{source_kind:'official_school',source_url:school,players:[{name:'First-party player'}]}}},
 womenRoster:{season:'2026-27',gender:'women',source_url:'https://example.com/sample',teams:{109:{players:[{name:'Credit from independent project'}]}}},
};
let out=auditRosters(inputs);
assert.deepEqual(out.editions.men.teams.map(x=>x.evidence),['provider-roster-snapshot','none','official-school-player-snapshot','official-roster-url-only','athletics-homepage-only']);
assert.equal(out.editions.men.teams[2].players,1);
assert.equal(out.editions.men.teams[1].knownRotation,true);
assert.deepEqual(out.editions.women.teams.map(x=>x.evidence),['official-school-player-snapshot','third-party-school-sourced-unaudited']);
assert.equal(out.editions.women.summary[1].officialCompleteRostersCertified,0);
inputs.crestBridge.editions.men['1:other']=logo(108);out=auditRosters(inputs);
assert.equal(out.editions.men.summary[1].matchedEvidenceIdentity,0,'two field nodes pointing to same provider ID should be withheld');
assert.equal(out.editions.men.summary[1].anyStructuredRosterSnapshot,0);
inputs.womenOfficial.season='2025-26';out=auditRosters(inputs);
assert.equal(out.editions.women.summary[1].officialSchoolPlayerSnapshots,0,'prior-season files not counted');
console.log('Roster verification tests passed: ID mismatch, one-to-many, source tiers, model separation, and wrong season.');
