/** First-party scheduling corrections, not results. Never invent or replace a game. */
const season='2026-27';
const sides=['away','home'];
const day=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(value+'T00:00:00Z');
  return !Number.isNaN(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
};
const idOk=value=>typeof value==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const sourceOk=value=>{
  try {
    const url=new URL(value);
    return typeof value==='string'&&url.protocol==='https:'&&Boolean(url.hostname)&&!url.username&&!url.password;
  } catch {return false;}
};
const officialCard=id=>'https://www.ncaa.com/game/'+id.split('-')[1];
const memberUrl=gender=>'https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+
  (gender==='men'?'MBB':'WBB');

export function applyReviewedD3Postponements(gender,list,teams,register,asOf=new Date().toISOString().slice(0,10)){
  if(!register)return 0;
  if(register.schema_version!==1||register.division!=='d3'||register.season!==season||
     !Array.isArray(register.postponements)||!day(asOf))throw Error('Wrong DIII postponement review register');
  const seen=new Set();
  for(const row of register.postponements){
    const id=row?.existing_game_id;
    if(!row||!['men','women'].includes(row.gender)||typeof id!=='string'||
       !new RegExp('^'+row.gender+'-[1-9][0-9]*$').test(id)||seen.has(id)||row.status!=='postponed'||
       !day(row.date)||!day(row.verified_at)||row.date<'2026-10-15'||row.date>'2027-04-15'||
       row.date>row.verified_at||row.verified_at>asOf||
       row.rescheduled_date!==undefined&&(!day(row.rescheduled_date)||row.rescheduled_date<=row.date||row.rescheduled_date>'2027-04-15')||
       !sides.every(side=>idOk(row['expected_'+side+'_id'])&&Number.isSafeInteger(row[side+'_org_id'])&&row[side+'_org_id']>0)||
       row.away_org_id===row.home_org_id||row.expected_away_id===row.expected_home_id||typeof row.neutral!=='boolean'||
       !Array.isArray(row.source_urls)||!row.source_urls.every(sourceOk)||!row.source_urls.includes(officialCard(id))||
       new Set(row.source_urls.map(value=>new URL(value).hostname.replace(/^www\./,''))).size<2||
       ![row.venue,row.venue_location].every(value=>typeof value==='string'))throw Error('Invalid DIII postponed contest '+(id||''));
    seen.add(id);
  }
  let applied=0;
  for(const row of register.postponements){
    if(row.gender!==gender)continue;
    const matching=list.filter(game=>game.id===row.existing_game_id);
    if(matching.length!==1)continue;
    const game=matching[0];
    // A new NCAA final or live card (including a replacement on another day)
    // wins over archived schedule evidence. Never erase or invent scores.
    if(!['scheduled','postponed'].includes(game.status)||game.date!==row.date||
       game.away_score!=null||game.home_score!=null||game.result_disputed||game.identity_review_required||
       game.site_review_required||game.exhibition||game.source_url!==officialCard(game.id)||
       !/^NCAA (?:GraphQL|scoreboard mirror)$/.test(game.source_provider||'')||
       game.neutral!==row.neutral)continue;
    const slots=sides.map(side=>{
      const orgId=row[side+'_org_id'];
      const roster=[...teams.values()].filter(team=>team.d3_confirmed===true&&team.membership_year===2027&&
        team.ncaa_org_id===orgId&&team.membership_source===memberUrl(gender));
      if(roster.length!==1)return null;
      const canonical=roster[0].id,raw=teams.get(game[side]);
      return (!raw?.ncaa_org_id||raw.ncaa_org_id===orgId)&&
        [canonical,row['expected_'+side+'_id']].includes(game[side])?canonical:null;
    });
    if(slots.some(value=>!value))continue;
    if(list.some(other=>other!==game&&other.date===row.date&&
       [slots[0],row.expected_away_id].some(key=>key===other.away||key===other.home)&&
       [slots[1],row.expected_home_id].some(key=>key===other.away||key===other.home)))continue;
    Object.assign(game,{
      away:slots[0],home:slots[1],status:'postponed',elo_eligible:false,venue:row.venue||game.venue||'',
      venue_location:row.venue_location||game.venue_location||'',
      reviewed_postponement:{
        source_urls:[...new Set(row.source_urls)],verified_at:row.verified_at,
        ...(row.rescheduled_date?{rescheduled_date:row.rescheduled_date}:{})
      }
    });
    for(const key of ['pregame_elo_home','pregame_elo_away','pred_home_pct'])delete game[key];
    applied++;
  }
  return applied;
}
