import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {attachReviewedD3FixtureDuplicates} from '../scripts/d3_reviewed_fixture_duplicates.mjs';

const register=JSON.parse(fs.readFileSync(new URL('../data/d3-reviewed-duplicate-fixtures-2026-27.json',import.meta.url)));
const when='2026-12-10';
function scenario(row){
  const roster='https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+
    (row.gender==='men'?'MBB':'WBB');
  const teams=new Map();
  for(const side of ['away','home']){
    const id=row[side+'_id'],org=row[side+'_org_id'];
    if(org===null){teams.set(id,{id,d3_confirmed:false});continue;}
    if(row.exact_unrated_source_owner_binding){
      teams.set(id,{id,d3_confirmed:false});
      teams.set(side+'-canonical',{id:side+'-canonical',d3_confirmed:true,ncaa_org_id:org,membership_year:2027,membership_source:roster});
    }else teams.set(id,{id,d3_confirmed:true,ncaa_org_id:org,membership_year:2027,membership_source:roster});
  }
  const game={id:row.game_id,date:row.date,status:'final',away:row.away_id,home:row.home_id,
    away_score:row.away_score,home_score:row.home_score,neutral:false,
    source_url:'https://www.ncaa.com/game/'+row.game_id.split('-')[1],source_provider:'NCAA GraphQL',
    elo_eligible:row.away_org_id!==null&&row.home_org_id!==null};
  return {game,teams,list:[game]};
}

test('marks only reviewed existing finals; all published scores, identities and eligibility remain untouched',()=>{
  assert.equal(register.fixtures.length,17);
  assert.equal(register.fixtures.filter(row=>row.exhibition).length,2);
  for(const row of register.fixtures){
    const {game,teams,list}=scenario(row),before=structuredClone(game);
    assert.equal(attachReviewedD3FixtureDuplicates(row.gender,list,teams,register,when),1);
    const {reviewed_schedule_duplicate,...actual}=game;
    assert.deepEqual(actual,before);
    assert.deepEqual(reviewed_schedule_duplicate.fixture,row.duplicate_school_calendar_fixture);
    assert.equal(list.length,1);
  }
});

test('does not hide any fixture if the result is stale, conflicting, unrelated or loses membership evidence',()=>{
  const row=register.fixtures.find(row=>row.exhibition);
  for(const mutate of [
    (g)=>{g.status='scheduled';},
    (g)=>{g.status='live';},
    (g)=>{g.date='2026-12-09';},
    (g)=>{[g.away,g.home]=[g.home,g.away];},
    (g)=>{g.home_score+=1;},
    (g)=>{g.result_disputed=true;},
    (g)=>{g.identity_review_required=true;},
    (g)=>{g.source_url='https://www.ncaa.com/game/999999';},
    (g)=>{g.elo_eligible=true;},
    (g,t)=>{t.get(g.away).membership_source='https://example.org/wrong';}
  ]){
    const {game,teams,list}=scenario(row);
    assert.equal(attachReviewedD3FixtureDuplicates(row.gender,list,teams,register,when),1);
    mutate(game,teams);
    assert.equal(attachReviewedD3FixtureDuplicates(row.gender,list,teams,register,when),0);
    assert.equal(game.reviewed_schedule_duplicate,undefined);
  }
  const {teams}=scenario(row);
  assert.equal(attachReviewedD3FixtureDuplicates(row.gender,[],teams,register,when),0);
});

test('validates exact fixture owner and placement before attaching evidence',()=>{
  const row=register.fixtures[0],{teams,list}=scenario(row);
  for(const modify of [
    f=>{f.source_owner_org_id=999;},
    f=>{f.date='2026-12-10';},
    f=>{f.placement='neutral';},
    f=>{f.external_opponent_label='';},
    f=>{f.source_url='http://example.org';}
  ]){
    const bad=structuredClone(row);
    modify(bad.duplicate_school_calendar_fixture);
    assert.throws(()=>attachReviewedD3FixtureDuplicates(row.gender,list,teams,{...register,fixtures:[bad]},when));
  }
});
