import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const sandbox={URL};
vm.runInNewContext(fs.readFileSync(new URL('../d3-reviewed-school-finals.js',import.meta.url),'utf8'),sandbox);
const api=sandbox.SLTD3ReviewedSchoolFinals;
const reviewed=JSON.parse(fs.readFileSync(new URL('../data/d3-reviewed-school-fixture-finals-2026-27.json',import.meta.url)));
const row=reviewed.results[0];
const owner={id:row.owner_team_id,ncaa_org_id:30172,d3_confirmed:true,membership_year:2027};
const fixture={...row.fixture,status:'scheduled',schedule_only:true};
const auditDate='2026-12-10';
const index=api.index(reviewed,'men',auditDate);

test('recovers Illinois Tech–Saint Xavier under the existing school fixture; no NCAA/Elo identity invented',()=>{
  const result=api.match(fixture,owner,[],index);
  assert.equal(index.size,1);
  assert.equal(result.status,'final');
  assert.equal(result.schedule_only,false);
  assert.equal(result.away_score,68);
  assert.equal(result.home_score,82);
  assert.equal(result.elo_eligible,false);
  assert.equal(result.conference_game,false);
  assert.equal(result.id,undefined);
  assert.equal(result.away,undefined);
  assert.equal(result.home,undefined);
  assert.equal(result.reviewed_school_fixture_final.opponent_affiliation,'NAIA');
  assert.equal(result.source_url,row.source_url);
  assert.equal(result.reviewed_school_fixture_final.opponent_source_url,row.opponent_source_url);
  assert.equal(api.index(reviewed,'women',auditDate).size,0);
});

test('leaves a different source row or unverified owner alone and defers to late scoreboard cards',()=>{
  for(const delta of [
    {date:'2026-11-22'},{source_owner_org_id:77},{placement:'home'},
    {external_opponent_label:'Saint Xavier University, another campus'},
    {source_url:'https://new.illinoistechathletics.com/'},{status:'postponed'}
  ])assert.equal(api.match({...fixture,...delta},owner,[],index),null);
  assert.equal(api.match(fixture,{...owner,d3_confirmed:false},[],index),null);
  for(const competitor of [
    {id:'men-12345',date:row.date,away:row.owner_team_id,home:'sxu',status:'final'},
    {id:'men-12346',date:row.date,away:'iit',home:'sxu',status:'scheduled'},
    {id:'men-12347',date:row.date,away:'state',home:'old_iit',status:'live',scoreboard_team_aliases:{home:{ncaa_org_id:30172}}}
  ])assert.equal(api.match(fixture,owner,[competitor],index),null);
  assert.equal(api.match(fixture,owner,[{id:'men-4444',away:'unrelated',home:'sxu',date:row.date,status:'final'}],index).home_score,82);
});

test('a single source, tied score, future date or repeated review does not qualify',()=>{
  for(const delta of [
    {opponent_source_url:row.source_url},{opponent_schedule_url:row.source_url},
    {away_score:82},{verified_at:'2027-01-01'},
    {source_url:'http://illinoistechathletics.com/box'},
  ])assert.equal(api.index({...reviewed,results:[{...row,...delta}]},'men',auditDate).size,0);
  assert.equal(api.index({...reviewed,results:[row,row]},'men',auditDate).size,0);
});
