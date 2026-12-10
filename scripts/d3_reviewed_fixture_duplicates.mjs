/** Attach proof only to existing, independently verified NCAA finals. */
const sides=['away','home'];
const ncaaCard=id=>'https://www.ncaa.com/game/'+id.split('-')[1];
const ncaaRoster=gender=>'https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+(gender==='men'?'MBB':'WBB');
const key=value=>typeof value==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const organ=value=>Number.isSafeInteger(value)&&value>0;
const score=value=>Number.isSafeInteger(value)&&value>=0;
const date=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const valueParsed=new Date(value+'T00:00:00Z');
  return !Number.isNaN(valueParsed.valueOf())&&valueParsed.toISOString().slice(0,10)===value;
};
const publicLink=value=>{
  try {
    const u=new URL(value);
    return typeof value==='string'&&u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;
  } catch {return false;}
};

export function attachReviewedD3FixtureDuplicates(gender,list,teams,register,asOf=new Date().toISOString().slice(0,10)) {
  if(register&&(register.schema_version!==1||register.division!=='d3'||register.season!=='2026-27'||
     !Array.isArray(register.fixtures)||!date(asOf)))throw Error('Invalid DIII exact fixture register');
  const gameIds=new Set(),fixtureIds=new Set();
  for(const row of register?.fixtures||[]){
    const id=row?.game_id,f=row?.duplicate_school_calendar_fixture;
    if(!row||!['men','women'].includes(row.gender)||typeof id!=='string'||
       !new RegExp('^'+row.gender+'-[1-9][0-9]*$').test(id)||!date(row.date)||!date(row.verified_at)||
       row.date<'2026-10-15'||row.date>'2027-04-15'||row.date>row.verified_at||row.verified_at>asOf||
       !key(row.away_id)||!key(row.home_id)||row.away_id===row.home_id||
       !sides.every(side=>row[side+'_org_id']===null||organ(row[side+'_org_id']))||
       row.away_org_id===row.home_org_id||!score(row.away_score)||!score(row.home_score)||row.away_score===row.home_score||
       typeof row.exhibition!=='boolean'||row.source_type!=='official_result'||!publicLink(row.source_url)||
       !Array.isArray(row.corroborating_urls)||!row.corroborating_urls.every(publicLink)||
       !row.corroborating_urls.includes(ncaaCard(id))||
       !f||f.date!==row.date||!sides.includes(f.placement)||!organ(f.source_owner_org_id)||
       f.source_owner_org_id!==row[f.placement+'_org_id']||typeof f.id!=='string'||
       !new RegExp('^d3-'+row.gender+'-'+row.date+'-'+f.source_owner_org_id+'-other-[a-z0-9]+$').test(f.id)||
       typeof f.external_opponent_label!=='string'||!f.external_opponent_label.trim()||!publicLink(f.source_url)||
       gameIds.has(id)||fixtureIds.has(f.id)){
      throw Error('Invalid DIII reviewed schedule duplicate '+(id||''));
    }
    gameIds.add(id);fixtureIds.add(f.id);
  }
  // A previously accepted proof cannot survive a new schedule/scores dispute.
  for(const game of list)delete game.reviewed_schedule_duplicate;
  let attached=0;
  for(const row of register?.fixtures||[]){
    if(row.gender!==gender)continue;
    const matches=list.filter(game=>game.id===row.game_id);
    if(matches.length!==1)continue;
    const g=matches[0],f=row.duplicate_school_calendar_fixture,owner=f.placement;
    if(g.date!==row.date||g.status!=='final'||g.away_score!==row.away_score||g.home_score!==row.home_score||
       g.neutral!==false||g.result_disputed||g.site_review_required||g.identity_review_required||
       !/^NCAA (?:GraphQL|scoreboard mirror)$/.test(g.source_provider||'')||
       (g.source_url!==ncaaCard(g.id)&&!g.result_source_urls?.includes(ncaaCard(g.id))))continue;
    const outside=row.away_org_id===null||row.home_org_id===null;
    if((row.exhibition||outside)&&(g.elo_eligible!==false||g.conference_game===true))continue;
    const teamIds=sides.map(side=>{
      const actual=teams.get(g[side]),org=row[side+'_org_id'];
      if(org===null)return g[side]===row[side+'_id']&&actual?.d3_confirmed===false?g[side]:null;
      const certified=[...teams.values()].filter(t=>t.d3_confirmed===true&&t.membership_year===2027&&
        t.ncaa_org_id===org&&t.membership_source===ncaaRoster(gender));
      if(certified.length!==1)return null;
      if(g[side]===certified[0].id)return g[side];
      // One independently verified NCAA legacy key for a cross-division final.
      // Correct the presentation link only; never change the model inputs.
      return side===owner&&outside&&row.exact_unrated_source_owner_binding===true&&
        g[side]===row[side+'_id']&&actual?.d3_confirmed===false&&actual.ncaa_org_id==null?certified[0].id:null;
    });
    if(teamIds.some(x=>!x)||teamIds[0]===teamIds[1])continue;
    const ownerTeamId=teamIds[owner==='away'?0:1];
    g.reviewed_schedule_duplicate={
      fixture:{...f},owner_team_id:ownerTeamId,source_url:row.source_url,
      verified_at:row.verified_at,exhibition:row.exhibition
    };
    attached++;
  }
  return attached;
}
