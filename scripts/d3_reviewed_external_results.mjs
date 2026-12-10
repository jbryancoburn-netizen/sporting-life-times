/** Attach first-party final scores to fully identified, existing NCAA contests.
 * Outside-DIII opponents never enter this edition's rating or standings.
 */
export const EXTERNAL_RESULT_RESOLUTION='reviewed official result against outside-DIII opponent';
const sides=['away','home'];
const season='2026-27';
const minDate='2026-10-15',maxDate='2027-04-15';
const memberUrl=gender=>'https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+(
  gender==='men'?'MBB':'WBB');
const idOk=id=>typeof id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
const ncaaUrl=id=>'https://www.ncaa.com/game/'+id.split('-')[1];
const scoreOk=score=>Number.isSafeInteger(score)&&score>=0&&score<=250;
function publicUrl(value) {
  try {
    const url=new URL(value);
    return typeof value==='string'&&url.protocol==='https:'&&Boolean(url.hostname)&&!url.username&&!url.password;
  } catch { return false; }
}
function exactDay(value) {
  if (typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed=new Date(value+'T00:00:00Z');
  return !Number.isNaN(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
}
function validate(row,asOf) {
  if (!row||!['men','women'].includes(row.gender)||typeof row.existing_game_id!=='string'||
      !new RegExp('^'+row.gender+'-[1-9][0-9]*$').test(row.existing_game_id)||!exactDay(row.date)||
      !exactDay(row.verified_at)||row.date<minDate||row.date>maxDate||row.date>row.verified_at||
      row.verified_at>asOf||row.expected_status!=='scheduled'||row.status!=='final'||
      !idOk(row.expected_away_id)||!idOk(row.expected_home_id)||row.expected_away_id===row.expected_home_id||
      !sides.every(side=>row['canonical_'+side+'_org_id']===null||
        Number.isSafeInteger(row['canonical_'+side+'_org_id'])&&row['canonical_'+side+'_org_id']>0)||
      sides.filter(side=>row['canonical_'+side+'_org_id']!==null).length!==1||
      row.elo_eligible!==false||typeof row.neutral!=='boolean'||
      !scoreOk(row.away_score)||!scoreOk(row.home_score)||row.away_score===row.home_score||
      !['official_box_score','official_school_result','official_conference_result'].includes(row.source_type)||
      !publicUrl(row.source_url)||!Array.isArray(row.corroborating_urls)||
      !row.corroborating_urls.every(publicUrl)||!row.corroborating_urls.includes(ncaaUrl(row.existing_game_id))||
      !['review_note','away_label','home_label','venue','venue_location'].every(k=>typeof row[k]==='string')||
      !row.review_note.trim()||!row.away_label.trim()||!row.home_label.trim()) {
    throw Error('Invalid reviewed DIII external result '+(row?.existing_game_id||''));
  }
  const identitySide=sides.find(side=>row['canonical_'+side+'_org_id']!==null);
  const duplicate=row.duplicate_school_calendar_fixture;
  if (duplicate!==undefined&&(
      duplicate?.date!==row.date||duplicate.source_owner_org_id!==row['canonical_'+identitySide+'_org_id']||
      duplicate.placement!==(row.neutral?'neutral':identitySide)||typeof duplicate.id!=='string'||
      !new RegExp('^d3-'+row.gender+'-'+row.date+'-'+duplicate.source_owner_org_id+'-other-[a-z0-9]+$').test(duplicate.id)||
      typeof duplicate.external_opponent_label!=='string'||!duplicate.external_opponent_label.trim()||
      !publicUrl(duplicate.source_url))) {
    throw Error('Invalid reviewed DIII external fixture link '+row.existing_game_id);
  }
  return identitySide;
}

/** Mutates an already existing card, or leaves the publication entirely alone. */
export function applyReviewedExternalD3Results(gender,list,teams,register,asOf=new Date().toISOString().slice(0,10)) {
  if (!register) return 0;
  if (register.schema_version!==1||register.division!=='d3'||register.season!==season||
      !Array.isArray(register.results)||!exactDay(asOf)) {
    throw Error('Wrong reviewed DIII external results identity');
  }
  const seen=new Set(),duplicateIds=new Set();
  const rows=register.results.map(row=>{
    const memberSide=validate(row,asOf);
    const id=row.existing_game_id, duplicateId=row.duplicate_school_calendar_fixture?.id;
    if (seen.has(id)||duplicateId&&duplicateIds.has(duplicateId)) throw Error('Duplicate reviewed DIII external result '+id);
    seen.add(id);
    if (duplicateId) duplicateIds.add(duplicateId);
    return [row,memberSide];
  });
  let applied=0;
  for (const [row,memberSide] of rows) {
    if (row.gender!==gender) continue;
    const externalSide=memberSide==='away'?'home':'away';
    const orgId=row['canonical_'+memberSide+'_org_id'];
    const rawMemberId=row['expected_'+memberSide+'_id'];
    const externalId=row['expected_'+externalSide+'_id'];
    const roster=[...teams.values()].filter(t=>t.ncaa_org_id===orgId&&t.d3_confirmed===true&&
      t.membership_year===2027&&t.membership_source===memberUrl(gender));
    const external=teams.get(externalId);
    const rawMember=teams.get(rawMemberId);
    if (roster.length!==1||!external||external.d3_confirmed!==false||external.membership_source||
        rawMember?.ncaa_org_id!=null&&rawMember.ncaa_org_id!==orgId) continue;
    const school=roster[0];
    const matches=list.filter(game=>game.id===row.existing_game_id);
    if (matches.length!==1) continue; // Never invent games or attach to a different contest ID.
    const game=matches[0];
    if (game.date!==row.date||game.source_url!==ncaaUrl(game.id)||
        !/^NCAA (?:GraphQL|scoreboard mirror)$/.test(game.source_provider||'')||
        game[externalSide]!==externalId||![rawMemberId,school.id].includes(game[memberSide])||
        game.result_disputed||game.site_review_required||game.identity_review_required||game.exhibition||
        game.elo_eligible===true||game.conference_game===true||
        typeof game.scoreboard_neutral_reported==='boolean'&&game.scoreboard_neutral_reported!==row.neutral) continue;
    if (game.status===row.expected_status) {
      if (game.away_score!=null||game.home_score!=null) continue;
    } else if (game.status!=='final'||game.away_score!==row.away_score||game.home_score!==row.home_score||
               game.neutral!==row.neutral) continue;
    if (list.some(other=>other!==game&&other.date===row.date&&
        ((other[externalSide]===externalId&&[rawMemberId,school.id].includes(other[memberSide]))||
         (other[memberSide]===externalId&&[rawMemberId,school.id].includes(other[externalSide]))))) continue;
    const previousAliases=game.scoreboard_team_aliases||{};
    if (previousAliases[memberSide]?.ncaa_org_id!=null&&previousAliases[memberSide].ncaa_org_id!==orgId||
        previousAliases[externalSide]?.ncaa_org_id!=null) continue;
    const aliases={...previousAliases};
    if (game[memberSide]===rawMemberId&&rawMemberId!==school.id&&!aliases[memberSide]) {
      aliases[memberSide]={source_id:rawMemberId,source_slug:rawMember?.slug||rawMemberId,
        ncaa_org_id:orgId,source_url:row.source_url};
    }
    if (Object.keys(aliases).length) game.scoreboard_team_aliases=aliases;
    Object.assign(game,{
      [memberSide]:school.id,status:'final',away_score:row.away_score,home_score:row.home_score,
      neutral:row.neutral,elo_eligible:false,conference_game:false,
      venue:row.venue||game.venue||'',venue_location:row.venue_location||game.venue_location||'',
      result_resolution:EXTERNAL_RESULT_RESOLUTION,
      reviewed_external_result:{
        source_url:row.source_url,source_type:row.source_type,verified_at:row.verified_at,
        official_result_sources:[...new Set([row.source_url,...row.corroborating_urls])],
        review_note:row.review_note,
        ...(row.duplicate_school_calendar_fixture?{duplicate_school_calendar_fixture:{...row.duplicate_school_calendar_fixture}}:{})
      }
    });
    for (const key of ['pregame_elo_home','pregame_elo_away','pred_home_pct','schedule_only']) delete game[key];
    applied++;
  }
  return applied;
}
