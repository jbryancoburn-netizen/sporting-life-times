import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {applyReviewedD3Postponements} from '../scripts/d3_reviewed_postponements.mjs';

const importJson=name=>JSON.parse(fs.readFileSync(new URL('../data/'+name,import.meta.url)));
const register=importJson('d3-reviewed-postponements-2026-27.json');
const {corrections}=importJson('d3-reviewed-result-corrections-2026-27.json');
const asOf='2026-12-10';
function fixture(row){
  const member='https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode=WBB';
  const away={id:'canonical-away',ncaa_org_id:row.away_org_id,d3_confirmed:true,membership_source:member,membership_year:2027};
  const home={id:'canonical-home',ncaa_org_id:row.home_org_id,d3_confirmed:true,membership_source:member,membership_year:2027};
  const teams=new Map([[away.id,away],[home.id,home],[row.expected_away_id,{id:row.expected_away_id,d3_confirmed:false}]]);
  const game={id:row.existing_game_id,date:row.date,status:'scheduled',away:row.expected_away_id,home:home.id,
    source_url:'https://www.ncaa.com/game/'+row.existing_game_id.split('-')[1],source_provider:'NCAA GraphQL',
    away_score:null,home_score:null,neutral:row.neutral,elo_eligible:true};
  return {game,teams};
}

test('labels exactly the four original NCAA cards postponed, without affecting replacement finals',()=>{
  assert.deepEqual(register.postponements.map(row=>row.existing_game_id).sort(),
    ['women-6670035','women-6670275','women-6670381','women-6673376']);
  for(const row of register.postponements){
    const {game,teams}=fixture(row);
    const replacement={...game,id:'women-900000',date:row.rescheduled_date||'2026-12-18',
      status:'final',away_score:71,home_score:65};
    const before=structuredClone(replacement);
    const list=[game,replacement];
    assert.equal(applyReviewedD3Postponements('women',list,teams,register,asOf),1);
    assert.equal(list.length,2);
    assert.equal(game.id,row.existing_game_id);
    assert.equal(game.status,'postponed');
    assert.deepEqual([game.away_score,game.home_score],[null,null]);
    assert.equal(game.elo_eligible,false);
    assert.equal(game.reviewed_postponement.rescheduled_date,row.rescheduled_date);
    assert.deepEqual(game.reviewed_postponement.source_urls,row.source_urls);
    assert.deepEqual(replacement,before);
    const after=structuredClone(game);
    assert.equal(applyReviewedD3Postponements('women',list,teams,register,asOf),1);
    assert.deepEqual(game,after);
  }
});

test('a live or final NCAA score, wrong ID, reversed teams, or an identity dispute is not overwritten',()=>{
  const row=register.postponements[0];
  for(const mutate of [
    g=>{g.status='live';},
    g=>{g.status='final';g.away_score=85;g.home_score=72;},
    g=>{g.away_score=72;},
    g=>{g.status='canceled';},
    g=>{g.date='2026-12-05';},
    g=>{g.id='women-900001';},
    g=>{g.source_url='https://www.ncaa.com/game/999';},
    g=>{[g.away,g.home]=[g.home,g.away];},
    g=>{g.identity_review_required=true;}
  ]){
    const {game,teams}=fixture(row);
    mutate(game);
    const before=structuredClone(game);
    assert.equal(applyReviewedD3Postponements('women',[game],teams,register,asOf),0);
    assert.deepEqual(game,before);
  }
});

test('the exact Centenary–Medgar Evers card stays scoreless and cannot override a same-day duplicate',()=>{
  const row=register.postponements.find(row=>row.existing_game_id==='women-6670275');
  assert.deepEqual([row.date,row.away_org_id,row.home_org_id,row.expected_away_id,row.expected_home_id],
    ['2026-12-09',403,12884,'medgar-evers-college','centenary-university-new-jersey']);
  assert.equal(row.rescheduled_date,undefined);
  const {game,teams}=fixture(row);
  const duplicate={...game,id:'women-900002',source_url:'https://www.ncaa.com/game/900002',
    status:'final',away_score:55,home_score:61};
  const competing=[game,duplicate];
  const before=structuredClone(competing);
  assert.equal(applyReviewedD3Postponements('women',competing,teams,register,asOf),0);
  assert.deepEqual(competing,before);
  assert.equal(applyReviewedD3Postponements('women',[game],teams,register,asOf),1);
  assert.equal(game.id,'women-6670275');
  assert.equal(game.status,'postponed');
  assert.deepEqual([game.away_score,game.home_score],[null,null]);
  assert.equal(Object.hasOwn(game.reviewed_postponement,'rescheduled_date'),false);
});

test('the independent review manifest keeps nine same-date exact-existing final guards',()=>{
  const ids=new Map([
    ['men-6668919',[63,71]],['men-6672694',[68,69]],['men-6673048',[63,78]],
    ['men-6674185',[57,92]],['men-6672654',[83,86]],['men-6672351',[116,100]],
    ['women-6663968',[49,79]],['women-6674858',[72,62]],['women-6673183',[54,50]]
  ]);
  const matching=corrections.filter(row=>row.contest_aliases?.some(alias=>ids.has(alias.game_id)));
  assert.equal(matching.length,ids.size);
  for(const row of matching){
    const originalId=row.contest_aliases[0].game_id;
    assert.equal(row.exact_existing_ncaa_game_only,true);
    assert.equal(row.source_type,'official_box_score');
    assert.ok(row.contest_aliases.every(alias=>alias.game_id===originalId&&!alias.source_date));
    assert.deepEqual([row.away_score,row.home_score],ids.get(originalId));
  }
});
