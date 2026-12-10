/* Exact school-calendar finals absent from the NCAA scoreboard. */
(function(root){
 'use strict';
 const parts=['id','date','source_owner_org_id','placement','external_opponent_label','source_url'];
 const key=id=>typeof id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
 const score=x=>Number.isSafeInteger(x)&&x>=0;
 const date=x=>{
  if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;
  const d=new Date(x+'T00:00:00Z');
  return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===x;
 };
 function hostname(raw){
  try{
   const u=new URL(raw);
   return typeof raw==='string'&&u.protocol==='https:'&&!u.username&&!u.password&&u.hostname?
    u.hostname.replace(/^www\./,''):'';
  }catch{return '';}
 }
 function index(data,gender,at=new Date().toISOString().slice(0,10)){
  const result=new Map();
  if(!data||data.schema_version!==1||data.division!=='d3'||data.season!=='2026-27'||
     !['men','women'].includes(gender)||!Array.isArray(data.results)||!date(at))return result;
  for(const r of data.results){
   if(r?.gender!==gender)continue;
   const f=r.fixture;
   if(!f||typeof f.id!=='string'||!date(r.date)||!date(r.verified_at)||r.date<'2026-10-15'||
      r.date>'2027-04-15'||r.date!==f.date||r.date>r.verified_at||r.verified_at>at||
      !Number.isSafeInteger(f.source_owner_org_id)||f.source_owner_org_id<1||
      !new RegExp('^d3-'+gender+'-'+r.date+'-'+f.source_owner_org_id+'-other-[a-z0-9]+$').test(f.id)||
      !['away','home'].includes(f.placement)||typeof f.external_opponent_label!=='string'||!f.external_opponent_label.trim()||
      !key(r.owner_team_id)||!Array.isArray(r.owner_scoreboard_aliases)||!r.owner_scoreboard_aliases.every(key)||
      !['NAIA','USCAA','NCCAA','NCAA Division I','NCAA Division II','NJCAA'].includes(r.opponent_affiliation)||
      !score(r.away_score)||!score(r.home_score)||r.away_score===r.home_score||
      !hostname(f.source_url)||hostname(f.source_url)!==hostname(r.source_url)||
      !hostname(r.opponent_source_url)||hostname(r.opponent_source_url)===hostname(f.source_url)||
      hostname(r.opponent_schedule_url)!==hostname(r.opponent_source_url)||
      !['venue','venue_location','start_time'].every(k=>typeof r[k]==='string'))return new Map();
   if(result.has(f.id))return new Map();
   result.set(f.id,r);
  }
  return result;
 }
 function match(f,owner,published,indexed){
  const r=indexed.get(f?.id);
  if(!r||!owner||owner.id!==r.owner_team_id||owner.ncaa_org_id!==f.source_owner_org_id||
     owner.d3_confirmed!==true||owner.membership_year!==2027||
     !parts.every(k=>f[k]===r.fixture[k])||f.status!=='scheduled'||f.schedule_only!==true)return null;
  const aliases=new Set([owner.id,...r.owner_scoreboard_aliases]);
  // A late or independent scoreboard card for the same program and day
  // blocks this backfill. Don't silently assume two entries are different games.
  if(published.some(g=>g?.date===r.date&&g.id!==f.id&&(
    aliases.has(g.away)||aliases.has(g.home)||Object.values(g.scoreboard_team_aliases||{}).some(a=>
      a?.ncaa_org_id===owner.ncaa_org_id))))return null;
  return {status:'final',schedule_only:false,elo_eligible:false,conference_game:false,neutral:false,
   away_score:r.away_score,home_score:r.home_score,source_url:r.source_url,
   venue:r.venue,venue_location:r.venue_location,start_time:r.start_time,
   result_resolution:'reviewed independently corroborated school fixture final',
   reviewed_school_fixture_final:{source_url:r.source_url,opponent_source_url:r.opponent_source_url,
    opponent_schedule_url:r.opponent_schedule_url,opponent_affiliation:r.opponent_affiliation,verified_at:r.verified_at}};
 }
 root.SLTD3ReviewedSchoolFinals={index,match};
})(typeof window==='undefined'?globalThis:window);
