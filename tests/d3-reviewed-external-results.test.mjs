import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {applyReviewedExternalD3Results,EXTERNAL_RESULT_RESOLUTION} from '../scripts/d3_reviewed_external_results.mjs';

const file=new URL('../data/d3-reviewed-external-results-2026-27.json',import.meta.url);
const register=JSON.parse(fs.readFileSync(file));
const observed='2026-12-15';
const reviewedIds=new Map([
  ['men-6662809',[84,81]],['men-6674379',[79,75]],['women-6669650',[55,78]],
  ['women-6674545',[78,56]],['women-6675209',[68,67]],['women-6676767',[55,84]],
  ['men-6664658',[152,142]],['men-6671052',[78,64]],['women-6667127',[43,90]],
  ['men-6674706',[107,41]],['women-6671254',[58,82]],['women-6679794',[75,30]]
]);
const dec9Fixtures=new Map([
  ['men-6664658',['d3-men-2026-12-09-1111-other-5d2fb08c45a9','Mathena Student Center','official_box_score']],
  ['men-6671052',['d3-men-2026-12-09-21830-other-0f38f9ffed3a','','official_school_result']],
  ['women-6667127',['d3-women-2026-12-09-1297-other-0322de0f9d8a','C.E. Jeffers Sports Center','official_box_score']]
]);
function setup(row) {
  const side=row.canonical_away_org_id?'away':'home';
  const other=side==='away'?'home':'away';
  const org=row['canonical_'+side+'_org_id'];
  const canonical='canonical-school';
  const school={id:canonical,ncaa_org_id:org,d3_confirmed:true,membership_year:2027,
    membership_source:'https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+
      (row.gender==='men'?'MBB':'WBB')};
  const raw=row['expected_'+side+'_id'];
  const external=row['expected_'+other+'_id'];
  const teams=new Map([[school.id,school],[raw,{id:raw,slug:raw,d3_confirmed:false}],[external,{id:external,d3_confirmed:false}]]);
  const game={id:row.existing_game_id,date:row.date,away:row.expected_away_id,home:row.expected_home_id,
    status:'scheduled',away_score:null,home_score:null,neutral:false,elo_eligible:false,
    source_provider:'NCAA GraphQL',source_url:'https://www.ncaa.com/game/'+row.existing_game_id.split('-')[1]};
  return {side,other,canonical,school,raw,external,teams,game,list:[game]};
}

test('recovers only the reviewed final scores on original IDs and never rates them',()=>{
  assert.equal(register.results.length,reviewedIds.size);
  for (const row of register.results) {
    const x=setup(row);
    const unrelated={...x.game,id:row.gender+'-900000',date:'2026-12-12'};
    const originalUnrelated=structuredClone(unrelated);
    x.list.push(unrelated);
    assert.equal(applyReviewedExternalD3Results(row.gender,x.list,x.teams,register,observed),1);
    const g=x.game;
    assert.equal(x.list.length,2);
    assert.deepEqual(x.list[1],originalUnrelated);
    assert.deepEqual([g.away_score,g.home_score],reviewedIds.get(g.id));
    assert.equal(g[x.side],x.canonical);
    assert.equal(g[x.other],x.external);
    assert.equal(g.scoreboard_team_aliases[x.side].source_id,x.raw);
    assert.equal(g.status,'final');
    assert.equal(g.elo_eligible,false);
    assert.equal(g.conference_game,false);
    assert.equal(g.result_resolution,EXTERNAL_RESULT_RESOLUTION);
    assert.equal(g.reviewed_external_result.source_url,row.source_url);
    assert.deepEqual(g.reviewed_external_result.duplicate_school_calendar_fixture,row.duplicate_school_calendar_fixture);
    const dec9=dec9Fixtures.get(g.id);
    if(dec9) {
      assert.equal(g.date,'2026-12-09');
      assert.deepEqual([g.reviewed_external_result.duplicate_school_calendar_fixture?.id,g.venue,
        g.reviewed_external_result.source_type],dec9);
    }
    if(g.id==='men-6674706') {
      assert.equal(g.reviewed_external_result.duplicate_school_calendar_fixture.id,'d3-men-2026-12-10-803-other-3e4e92377053');
      assert.equal(g.venue,'Schreiber Activity Center');
      assert.equal(g.venue_location,'Bemidji, MN');
    }
    if(g.id==='women-6671254') {
      assert.equal(g.home,'cheyney');
      assert.equal(g.reviewed_external_result.duplicate_school_calendar_fixture.id,'d3-women-2026-12-10-30114-other-c7eaa062cc96');
      // Do not guess when the two official calendars give different cities.
      assert.equal(g.venue,'');
      assert.equal(g.venue_location,'');
    }
    const previous=structuredClone(g);
    assert.equal(applyReviewedExternalD3Results(row.gender,x.list,x.teams,register,observed),1);
    assert.deepEqual(x.game,previous);
  }
});

test('rejects mismatched date, reversed teams, foreign score source and conflicting result',()=>{
  const row=register.results.find(x=>x.duplicate_school_calendar_fixture);
  for (const mutate of [
    x=>{x.game.date='2026-11-06';},
    x=>{[x.game.home,x.game.away]=[x.game.away,x.game.home];},
    x=>{x.game.source_url='https://www.ncaa.com/game/999';},
    x=>{x.game.source_provider='Unknown';},
    x=>{x.game.status='final';x.game.away_score=1;x.game.home_score=2;},
    x=>{x.game.away_score=10;},
    x=>{x.game.identity_review_required=true;},
    x=>{x.game.site_review_required=true;},
    x=>{x.game.result_disputed=true;},
    x=>{x.game.elo_eligible=true;},
    x=>{x.game.conference_game=true;},
    x=>{x.teams.get(x.external).d3_confirmed=true;},
    x=>{x.teams.get(x.raw).ncaa_org_id=999999;},
    x=>{x.list.push({...x.game,id:'women-900000'});},
    x=>{x.list.splice(0,1);}
  ]) {
    const x=setup(row);
    mutate(x);
    const previous=structuredClone(x.list);
    assert.equal(applyReviewedExternalD3Results(row.gender,x.list,x.teams,register,observed),0);
    assert.deepEqual(x.list,previous);
  }
  const x=setup(row);
  assert.equal(applyReviewedExternalD3Results(row.gender==='women'?'men':'women',x.list,x.teams,register,observed),0);
});

test('untrusted review rows fail closed before any cards are changed',()=>{
  const row=register.results.find(x=>x.duplicate_school_calendar_fixture),x=setup(row);
  for (const mutate of [
    bad=>{bad.elo_eligible=true;},
    bad=>{bad.source_url='http://example.org/score';},
    bad=>{bad.verified_at='2027-02-28';},
    bad=>{bad.away_score=bad.home_score;},
    bad=>{bad.canonical_away_org_id=42; bad.canonical_home_org_id=99;},
    bad=>{bad.duplicate_school_calendar_fixture.external_opponent_label='';},
    bad=>{bad.duplicate_school_calendar_fixture.date='2026-11-06';}
  ]) {
    const bad=structuredClone(row);
    mutate(bad);
    assert.throws(()=>applyReviewedExternalD3Results(row.gender,x.list,x.teams,{...register,results:[row,bad]},observed));
    assert.equal(x.game.status,'scheduled');
  }
});
