#!/usr/bin/env node
/**
 * NCAA Division III basketball evidence ledger and independent season-reset Elo.
 * Men/women remain isolated. Official NCAA DIII scoreboard first; NCAA mirror fallback.
 * A DIII scoreboard appearance alone is NOT proof that both opponents are DIII.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT=process.cwd(), DATA=path.join(ROOT,'data');
const SEASON='2026-27', START='2026-10-15', END='2027-04-15';
const HASH='7287cda610a9326931931080cb3a604828febe6fe3c9016a7e4a36db99efdb7c';
const K=24, HOME=65; // PROVISIONAL; do not claim historical calibration.
const slug=s=>String(s??'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const validScore=x=>x!==''&&x!==null&&x!==undefined&&Number.isInteger(Number(x))&&Number(x)>=0;
const iso=d=>d.toISOString().slice(0,10);
const day=s=>new Date(s+'T12:00:00Z');
const addDays=(s,n)=>iso(new Date(day(s).getTime()+n*86400000));
const isD3=t=>['3','d3','iii','division iii'].includes(String(t?.division??t?.divisionCode??t?.teamDivision??'').trim().toLowerCase());
const extractTeam=t=>{
  const names=t?.names||{}, name=t?.nameShort||names.full||names.short||t?.name||'';
  const rawId=t?.seoname||names.seo||t?.teamId||slug(name);
  const conf=Array.isArray(t?.conferences)?t.conferences[0]?.conferenceName||'':'';
  return {id:slug(rawId),name:String(name),slug:slug(t?.seoname||names.seo||''),conference:conf,d3_confirmed:isD3(t),
    identity_source:'NCAA game scoreboard'};
};
const statusOf=c=>{
  const s=String(c.gameState||c.status||'').toLowerCase();
  if(['f','final','post'].includes(s))return 'final';
  if(['i','live','in'].includes(s))return 'live';
  return 'scheduled';
};
const etTime=value=>{
  if(!value)return '';
  const stamp=Date.parse(value);
  if(Number.isNaN(stamp)||!/T/.test(value))return String(value);
  return new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(stamp))+' ET';
};
function gameRecord(raw, date, gender, source){
  let away,home,rawA,rawH;
  if(source==='NCAA GraphQL'){
    const teams=raw.teams||[];
    rawA=teams.find(t=>t?.isHome===false);rawH=teams.find(t=>t?.isHome===true);
    if(!rawA||!rawH)return null;
  }else{
    rawA=raw.away;rawH=raw.home;
    if(!rawA||!rawH)return null;
  }
  away=extractTeam(rawA); home=extractTeam(rawH);
  if(!away.id||!home.id||away.id===home.id||!away.name||!home.name)return null;
  const as=rawA.score, hs=rawH.score;
  let status=statusOf(raw);
  if(status==='final'&&(!validScore(as)||!validScore(hs)||Number(as)===Number(hs)))status='unverified';
  const sourceId=String(raw.contestId||raw.gameID||raw.id||'').trim();
  const id=sourceId?gender+'-'+sourceId:gender+'-'+date+'-'+away.id+'-'+home.id;
  const url=typeof raw.url==='string'&&raw.url.startsWith('https://')?raw.url:
     typeof raw.url==='string'&&raw.url.startsWith('/')?'https://www.ncaa.com'+raw.url:
     /^\d+$/.test(sourceId)?'https://www.ncaa.com/game/'+sourceId:'';
  const neutral=raw.neutralSite===true||raw.isNeutralSite===true||raw.isNeutral===true;
  return {game:{id,date,away:away.id,home:home.id,status,away_score:validScore(as)?Number(as):null,
    home_score:validScore(hs)?Number(hs):null,start_time:etTime(raw.startTime),source_url:url,
    source_provider:source,network:raw.broadcasterName||raw.network||'',neutral,
    ...(typeof raw.conferenceGame==='boolean'?{conference_game:raw.conferenceGame}:{}),
    elo_eligible:away.d3_confirmed&&home.d3_confirmed},teams:[away,home]};
}
async function jsonAt(url){
  const r=await fetch(url,{headers:{'User-Agent':'SportingLifeTimes/1.0 (public NCAA scoreboard)','Accept':'application/json'},
    signal:AbortSignal.timeout(16000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  const v=await r.json();if(!v||typeof v!=='object'||v.errors)throw Error('Invalid scoreboard response');
  return v;
}
async function fetchDay(gender,date){
  const params={sportCode:gender==='men'?'MBB':'WBB',division:3,
    seasonYear:Number(date.slice(0,4))+(Number(date.slice(5,7))>=7?1:0),contestDate:date.replace(/-/g,'/')};
  const graphql='https://sdataprod.ncaa.com/?'+new URLSearchParams({
    extensions:JSON.stringify({persistedQuery:{version:1,sha256Hash:HASH}}),
    variables:JSON.stringify(params)}).toString();
  const mirror='https://ncaa-api.henrygd.me/scoreboard/basketball-'+gender+'/d3/'+date.replace(/-/g,'/')+'/all-conf';
  const errors=[];let emptyRead=false;
  for(const [label,url] of [['NCAA GraphQL',graphql],['NCAA scoreboard mirror',mirror]]){
    try{
      const raw=await jsonAt(url);
      const contents=label==='NCAA GraphQL'?raw?.data?.contests:raw.games;
      if(!Array.isArray(contents))throw Error('Missing games array');
      const parsed=contents.map(x=>gameRecord(label==='NCAA GraphQL'?x:(x.game||x),date,gender,label)).filter(Boolean);
      if(contents.length&&!parsed.length)throw Error('Nonempty response yielded no valid games');
      if(!parsed.length){emptyRead=true;errors.push(label+': empty scoreboard');continue;}
      return {date,source:label,items:parsed};
    }catch(err){errors.push(label+': '+String(err.message||err).slice(0,95));}
  }
  return {date,error:errors.join(' | '),emptyRead,items:[]};
}

function rating(teams,games){
  for(const t of teams.values()){t.elo=1500;t.w=0;t.l=0;t.games_rated=0;}
  const finals=games.filter(g=>g.status==='final'&&g.elo_eligible&&
    validScore(g.away_score)&&validScore(g.home_score)&&g.away_score!==g.home_score)
    .sort((a,b)=>a.date.localeCompare(b.date)||String(a.start_time).localeCompare(String(b.start_time))||
      a.id.localeCompare(b.id));
  for(const g of finals){
    const a=teams.get(g.away),h=teams.get(g.home);
    if(!a||!h||!a.d3_confirmed||!h.d3_confirmed)continue;
    const expect=1/(1+10**((a.elo-h.elo-HOME*(g.neutral?0:1))/400));
    const homeWin=g.home_score>g.away_score?1:0;
    g.pregame_elo_home=Number(h.elo.toFixed(1));g.pregame_elo_away=Number(a.elo.toFixed(1));
    g.pred_home_pct=Number((100*expect).toFixed(1));
    const change=K*(homeWin-expect);
    h.elo+=change;a.elo-=change;
    h.games_rated++;a.games_rated++;
    if(homeWin){h.w++;a.l++;}else{a.w++;h.l++;}
  }
  for(const t of teams.values())t.elo=Number(t.elo.toFixed(1));
  return finals.length;
}
/**
 * NCAA member directory, 2026–27 sport sponsorship (not a projected total).
 * The public directory web page loads this JSON route through DataTables.
 * Use stable official organization IDs as provenance; do not borrow DI indices.
 */
async function officialDirectory(gender){
  const code=gender==='men'?'MBB':'WBB';
  const url='https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+code;
  try{
    const records=await jsonAt(url);
    if(!Array.isArray(records))throw Error('NCAA directory returned a non-list document');
    const min=gender==='men'?380:390,max=gender==='men'?420:430;
    if(records.length<min||records.length>max)
      throw Error('NCAA directory size outside audited DIII '+gender+' safety range: '+records.length);
    const teams=new Map(),orgIds=new Set();
    for(const row of records){
      if(Number(row.division)!==3||Number(row.academicYear)!==2027||String(row.deactive||'N')!=='N')
        throw Error('Wrong division, academic year or inactive member in NCAA directory');
      const orgId=Number(row.orgId),name=String(row.nameOfficial||'').trim();
      if(!Number.isSafeInteger(orgId)||orgId<=0||name.length<4)
        throw Error('NCAA directory missing official organization identity');
      const id=slug(name);
      if(teams.has(id)||orgIds.has(orgId))throw Error('Ambiguous NCAA institution name or duplicate organization ID: '+name);
      orgIds.add(orgId);
      const athletics=String(row.athleticWebUrl||'').trim().replace(/^https?:\/\//,'');
      teams.set(id,{
        id,name,slug:'',conference:String(row.sportConferenceName||row.conferenceName||'').trim(),
        conference_id:Number(row.sportConferenceId||row.conferenceId)||null,
        state:String(row.memberOrgAddress?.state||''),
        ncaa_org_id:orgId,d3_confirmed:true,athletics_site:athletics&&/^[\w.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(athletics)?'https://'+athletics:'',
        membership_source:url,membership_year:2027,
        provisional_member:row.provisionalMember===true,
        identity_source:'NCAA official 2026–27 Division III basketball sport sponsorship'});
    }
    const values=[...teams.values()];
    const anchors=values.filter(t=>['adrian-college','albion-college','babson-college','trine-university',
      'amherst-college','williams-college','johns-hopkins-university'].includes(t.id));
    if(anchors.length<4)throw Error('Official NCAA basketball directory failed known DIII identity checks');
    return {teams:values,source:url,error:null};
  }catch(e){return {teams:[],source:url,error:String(e.message||e).slice(0,230)};}
}
function identityKey(x){
  return String(x||'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'')
    .replace(/\b(?:university|college|the|of|at)\b/g,'').replace(/[^a-z0-9]/g,'');
}

function matchesReviewedContestAlias(candidate,review,game,org,teams,gender){
  if(candidate.date!==game.date||!new RegExp('^'+gender+'-[1-9][0-9]*$').test(candidate.id))return false;
  const officialNCAA=/^NCAA (?:GraphQL|scoreboard mirror)$/.test(candidate.source_provider||'')||
    candidate.source_url==='https://www.ncaa.com/game/'+candidate.id.split('-')[1];
  if(!officialNCAA)return false;
  return (Array.isArray(review.contest_aliases)?review.contest_aliases:[]).some(alias=>{
    if(alias?.game_id!==candidate.id||typeof alias.away_id!=='string'||typeof alias.home_id!=='string'||
       alias.away_org_id===alias.home_org_id)return false;
    const away=org.get(alias.away_org_id),home=org.get(alias.home_org_id);
    if(!away||!home||!([game.away,game.home].includes(away.id)&&[game.away,game.home].includes(home.id)))return false;
    function sameSide(raw,previousId,official){
      if(raw!==previousId&&raw!==official.id)return false;
      const identified=teams.get(raw)?.ncaa_org_id;
      return identified==null||identified===official.ncaa_org_id;
    }
    return sameSide(candidate.away,alias.away_id,away)&&sameSide(candidate.home,alias.home_id,home);
  });
}

function reinstateReviewedFinal(list,matches,review,game,gender){
  // Prefer the existing verified NCAA contest ID to a synthetic review ID,
  // so game links survive when a previously unbound row becomes canonical.
  const numeric=new RegExp('^'+gender+'-[1-9][0-9]*$');
  const old=matches.find(x=>x.status==='final'&&numeric.test(x.id))||
    matches.find(x=>numeric.test(x.id))||matches.find(x=>x.status==='final');
  const id=old?.id||game.id;
  const history=matches.flatMap(x=>Array.isArray(x.superseded_results)?x.superseded_results:[]);
  for(const x of matches)if(x.status==='final'&&
    !(x.id===id&&x.away===game.away&&x.home===game.home&&x.away_score===game.away_score&&
      x.home_score===game.home_score&&x.neutral===game.neutral&&x.source_url===game.source_url)){
    history.push({id:x.id,away:x.away,home:x.home,away_score:x.away_score,home_score:x.home_score,
      neutral:x.neutral,source_url:x.source_url});
  }
  const corrected={...old,...game,id,result_disputed:false,result_resolution:review.resolution,
    result_review_note:review.review_note,result_verified_at:review.verified_at,
    result_source_game_ids:[...new Set(matches.flatMap(x=>[x.id,...(Array.isArray(x.result_source_game_ids)?x.result_source_game_ids:[])]))].sort(),
    superseded_results:[...new Map(history.map(row=>[JSON.stringify(row),row])).values()]};
  const matchedIds=new Set(matches.map(x=>x.id));
  for(let i=list.length-1;i>=0;i--)if(matchedIds.has(list[i].id))list.splice(i,1);
  list.push(corrected);
  return corrected;
}

function rebuild(gender,previous,results,additionalTeams=[],loadCrosswalk=applyOfficialLogoCrosswalk){
  const teams=new Map((previous.teams||[]).filter(x=>x.d3_confirmed||!/ESPN Division III basketball group 52/.test(x.identity_source||'')).map(x=>[x.id,{...x}]));
  // Only the NCAA's year-specific sponsorship roster may establish a team as
  // an officially verified current DIII program.
  for(const t of additionalTeams){
    const old=teams.get(t.id);
    teams.set(t.id,{...old,...t,d3_confirmed:true});
  }
  // Resolve scoreboard SEO identifiers against the independently verified NCAA
  // school-index organization-ID crosswalk, never via fuzzy abbreviations.
  const officialSlugs=new Map();
  loadCrosswalk([...teams.values()]);
  for(const t of teams.values()){
    if(!t.d3_confirmed||t.membership_year!==2027||!Number.isInteger(t.ncaa_org_id)||
       t.logo_source!=='NCAA school index · exact organization ID'||!t.slug)continue;
    const ids=officialSlugs.get(t.slug)||[];
    ids.push(t.id);officialSlugs.set(t.slug,ids);
  }
  function slugIdentity(t){
    const ids=officialSlugs.get(t.id)||[];
    if(ids.length!==1||ids[0]===t.id||t.membership_source||
       (t.slug&&t.slug!==t.id))return null;
    const official=teams.get(ids[0]);
    if(t.ncaa_org_id!=null&&t.ncaa_org_id!==official.ncaa_org_id)return null;
    return official;
  }
  const aliases=new Map();
  for(const t of teams.values()){
    const official=slugIdentity(t);
    if(official)aliases.set(t.id,official.id);
  }
  for(const [alias,id] of aliases){
    const official=teams.get(id);
    official.scoreboard_aliases=[...new Set([...(official.scoreboard_aliases||[]),alias])].sort();
    teams.delete(alias);
  }
  const byKey=new Map();
  for(const t of teams.values()){
    if(!t.membership_source||t.membership_year!==2027)continue;
    const key=identityKey(t.name);
    if(!key)continue;
    const arr=byKey.get(key)||[];
    arr.push(t.id);byKey.set(key,arr);
  }
  function reconcile(team){
    const key=identityKey(team.name);
    const ids=byKey.get(key)||[];
    const bySlug=slugIdentity(team);
    if(bySlug&&ids.length===1&&ids[0]!==bySlug.id)throw Error('Conflicting NCAA identity: '+team.id);
    const official=bySlug||(ids.length===1?teams.get(ids[0]):null);
    if(!official)return team;
    return {...team,id:official.id,d3_confirmed:true,
      name:official.name,conference:official.conference,
      ncaa_org_id:official.ncaa_org_id,identity_source:official.identity_source};
  }
  const games=new Map((previous.games||[]).map(g=>{
    const away=aliases.get(g.away)||g.away,home=aliases.get(g.home)||g.home;
    if(away===home)throw Error('Canonical identity creates self-match: '+g.id);
    return [g.id,{...g,away,home,...(away!==g.away||home!==g.home?{
      original_scoreboard_participants:g.original_scoreboard_participants||{away:g.away,home:g.home}
    }:{})}];
  }));
  for(const result of results){
    for(const {game,teams:pair} of result.items){
      const merged=pair.map(reconcile);
      if(merged[0].id===merged[1].id)continue;
      for(const t of merged){
        const old=teams.get(t.id);
        teams.set(t.id,{...old,...t,d3_confirmed:!!(old?.d3_confirmed||t.d3_confirmed),
          name:old?.membership_source?old.name:t.name,
          conference:old?.membership_source?old.conference:(t.conference||old?.conference||''),
          slug:t.slug||old?.slug||''});
      }
      const updated={...game,away:merged[0].id,home:merged[1].id};
      const old=games.get(game.id);
      if(old?.status==='final'&&updated.status!=='final')continue;
      games.set(game.id,{...old,...updated});
    }
  }
  // Prior published contest rows keep their proven eligibility; merely seeing
  // another team in a DIII scoreboard never promotes a cross-division match.
  const list=[...games.values()];
  for(const g of list)g.elo_eligible=!!(!g.result_disputed&&teams.get(g.away)?.d3_confirmed&&teams.get(g.home)?.d3_confirmed);
  // Explicit conference-only approved Landmark schedule is first-party evidence.
  // Never infer league status merely from matching membership.
  if(gender==='men'){
    const file=path.join(DATA,'d3-landmark-mens-approved-conference-2026-27.json');
    if(fs.existsSync(file)){
      const evidence=JSON.parse(fs.readFileSync(file,'utf8'));
      if(evidence.division==='d3'&&evidence.gender===gender&&evidence.season===SEASON&&evidence.scope==='conference_regular_season_only_not_complete_institutional_schedule'){
        const keys=new Set();
        for(const [owner,fixtures] of Object.entries(evidence.programs||{}))for(const f of fixtures)
          keys.add(f.date+'|'+[Number(owner),f.opponent_org_id].sort((a,b)=>a-b).join('|'));
        for(const g of list){
          const a=teams.get(g.away),h=teams.get(g.home);
          if(a?.ncaa_org_id&&h?.ncaa_org_id&&a.conference&&a.conference===h.conference&&keys.has(g.date+'|'+[a.ncaa_org_id,h.ncaa_org_id].sort((a,b)=>a-b).join('|'))&&g.conference_game!==false){
            g.conference_game=true;g.conference_source_url=evidence.source_url;
          }
        }
      }
    }
  }
  // Import independently corroborated first-party results, canonicalized by
  // date and NCAA organization IDs. Quarantine disagreements, not just IDs.
  const evidencePath=path.join(DATA,'d3-'+gender+'-first-party-final-evidence-2026-27.json');
  if(fs.existsSync(evidencePath)){
    const evidence=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
    if(evidence.division!=='d3'||evidence.gender!==gender||evidence.season!==SEASON)throw Error('Wrong DIII evidence identity');
    const org=new Map([...teams.values()].filter(t=>t.d3_confirmed&&t.membership_year===2027).map(t=>[t.ncaa_org_id,t]));
    const key=g=>g.date+'|'+[g.away,g.home].sort().join('|');
    const quarantine=new Set();
    for(const c of evidence.conflicts||[]){
      const [date,a,h]=c.key||[];
      if(org.has(a)&&org.has(h))quarantine.add(date+'|'+[org.get(a).id,org.get(h).id].sort().join('|'));
    }
    for(const f of evidence.finals||[]){
      const reviewed=f.resolution==='reviewed official box score or conference result'&&['official_box_score','official_conference_result'].includes(f.source_type)&&f.review_note&&f.verified_at;
      if((!reviewed&&f.independent_school_count<2)||!org.has(f.away_org_id)||!org.has(f.home_org_id)||!validScore(f.away_score)||!validScore(f.home_score)||f.away_score===f.home_score||typeof f.neutral!=='boolean')continue;
      const a=org.get(f.away_org_id),h=org.get(f.home_org_id);
      const g={id:gender+'-official-'+f.date+'-'+a.ncaa_org_id+'-'+h.ncaa_org_id,date:f.date,away:a.id,home:h.id,status:'final',away_score:f.away_score,home_score:f.home_score,neutral:f.neutral,venue:f.venue,venue_location:f.venue_location,source_url:f.source_url,official_result_sources:f.sources,elo_eligible:true};
      const matches=list.filter(x=>key(x)===key(g)||(reviewed&&matchesReviewedContestAlias(x,f,g,org,teams,gender)));
      const conflicting=matches.some(x=>x.status==='final'&&(x.away!==g.away||x.home!==g.home||x.away_score!==g.away_score||x.home_score!==g.home_score||x.neutral!==g.neutral));
      if(reviewed){
        reinstateReviewedFinal(list,matches,f,g,gender);quarantine.delete(key(g));continue;
      }
      if(conflicting){quarantine.add(key(g));continue;}
      if(!matches.some(x=>x.status==='final'))list.push(g);
    }
    for(const g of list)if(quarantine.has(key(g))){g.elo_eligible=false;g.result_disputed=true;}
  }
  // Collapse same-day pair duplicates; conflicting finals are excluded.
  const groups=new Map();
  for(const g of list){const key=g.date+'|'+[g.away,g.home].sort().join('|');const arr=groups.get(key)||[];arr.push(g);groups.set(key,arr);}
  list.length=0;
  for(const entries of groups.values()){
    const finals=entries.filter(g=>g.status==='final');
    const signatures=new Set(finals.map(g=>JSON.stringify([g.away,g.home,g.away_score,g.home_score,g.neutral])));
    const selected={...(finals[0]||entries[0])};
    if(entries.length>1){
      selected.result_source_game_ids=[...new Set(entries.flatMap(g=>[g.id,...(g.result_source_game_ids||[])]))].sort();
      selected.duplicate_result_evidence=entries.map(g=>({id:g.id,away:g.away,home:g.home,away_score:g.away_score,home_score:g.home_score,neutral:g.neutral,source_url:g.source_url}));
    }
    if(signatures.size>1||entries.some(g=>g.result_disputed)){selected.elo_eligible=false;selected.result_disputed=true;}
    list.push(selected);
  }
  // Carry forward explicit school fixture evidence; never default to the host's arena.
  const fixturePath=path.join(DATA,'d3-'+gender+'-official-fixtures-2026-27.json');
  if(fs.existsSync(fixturePath)){
    const fd=JSON.parse(fs.readFileSync(fixturePath,'utf8'));
    if(fd.division!=='d3'||fd.gender!==gender||fd.season!==SEASON)throw Error('Wrong official fixture identity');
    const k=(date,a,h)=>date+'|'+[a,h].sort((a,b)=>a-b).join('|');
    const index=new Map();
    for(const f of fd.fixtures||[]){
      const key=k(f.date,f.away_org_id,f.home_org_id);
      const rows=index.get(key)||[];rows.push(f);index.set(key,rows);
    }
    for(const g of list){
      const a=teams.get(g.away)?.ncaa_org_id,h=teams.get(g.home)?.ncaa_org_id;
      if(!a||!h)continue;
      const matches=index.get(k(g.date,a,h))||[];
      if(matches.length!==1)continue;
      const f=matches[0];
      // A neutral designation on two independent official calendars is stronger
      // evidence than the mirror's default false. Keep scoreboard score ordering.
      const reciprocal=f.source_verification==='reciprocal'&&
        (f.verified_by_org_ids||[]).includes(a)&&(f.verified_by_org_ids||[]).includes(h)&&
        new Set(f.official_schedule_sources||[]).size>=2;
      if(f.neutral===true&&g.neutral!==true&&reciprocal&&g.source_provider==='NCAA scoreboard mirror'&&!g.result_resolution){
        g.original_scoreboard_neutral=g.neutral;
        g.neutral=true;
        g.site_resolution='Neutral site explicitly corroborated by both official program calendars';
        g.site_source_urls=f.official_schedule_sources;
      }
      if(f.neutral!==g.neutral||(!f.neutral&&(f.away_org_id!==a||f.home_org_id!==h))){
        g.site_review_required=true;g.site_review_evidence={away_org_id:f.away_org_id,home_org_id:f.home_org_id,neutral:f.neutral,source_url:f.source_url};
        continue;
      }
      delete g.site_review_required;delete g.site_review_evidence;
      if(!g.venue&&f.venue)g.venue=f.venue;
      if(!g.venue_location&&f.venue_location)g.venue_location=f.venue_location;
      if(f.venue||f.venue_location)g.venue_source_urls=f.official_schedule_sources||[f.source_url];
      if(typeof f.conference_game==='boolean'&&typeof g.conference_game!=='boolean')g.conference_game=f.conference_game;
    }
  }
  const rated=rating(teams,list);
  const errors=results.filter(x=>x.error).map(x=>({date:x.date,error:x.error}));
  const scanned=results.filter(x=>!x.error).map(x=>x.date);
  const validFixtures=list.filter(g=>g.status!=='unverified').length;
  return {schema_version:1,division:'d3',gender,season:SEASON,starting_elo:1500,
    as_of:new Date().toISOString(),source:'NCAA DIII official scoreboard; mirror only if official unavailable',
    model:{k:K,home_elo_edge:HOME,status:'Provisional parameters; no DIII historical calibration claimed'},
    coverage:{discovered_teams:teams.size,confirmed_d3_teams:[...teams.values()].filter(t=>t.d3_confirmed).length,
      published_games:list.length,valid_fixtures:validFixtures,eligible_finals:rated,
      scanned_days:scanned.length,failed_days:errors,
      historical_scoreboard_replays:results.filter(r=>r.historical_replay).map(r=>({date:r.date,finals:r.items.filter(x=>x.game.status==='final').length})),
      reconciled_scoreboard_aliases:aliases.size,
      full_school_calendar_audit:false,
      membership_certified:false,
      note:'Games are not a complete school-by-school schedule. Only both explicitly DIII-confirmed opponents enter Elo.'},
    teams:[...teams.values()].sort((a,b)=>a.name.localeCompare(b.name)),
    games:list.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))};
}
// Publisher-side logo identity is taken only from an NCAA-index source whose
// organization IDs match this year's NCAA sponsorship directory. This prevents
// every nightly refresh from wiping the web site's restored authentic crests.
function applyOfficialLogoCrosswalk(teams){
 const file=path.join(DATA,'d3-verified-logo-slugs-2026-27.json');
 if(!fs.existsSync(file))return {matched:0,unmatched:teams.length};
 const source=JSON.parse(fs.readFileSync(file,'utf8'));
 if(source.source!=='https://www.ncaa.com/json/schools'||
    source.matching!=='exact_normalized_school_name_only'||
    !source.schools||Object.keys(source.schools).length!==source.verified_logo_slugs||
    source.verified_logo_slugs<250)throw Error('NCAA logo crosswalk identity is not certified');
 let matched=0;
 for(const team of teams){
  if(!Number.isInteger(team.ncaa_org_id)||!team.d3_confirmed)continue;
  const match=source.schools[String(team.ncaa_org_id)];
  if(!match||match.source!==source.source||match.match!=='exact_normalized_name'||
     !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(match.slug||''))continue;
  if(team.slug&&team.slug!==match.slug)continue;
  team.slug=match.slug;
  team.logo_source='NCAA school index · exact organization ID';
  matched++;
 }
 return {matched,unmatched:teams.length-matched};
}
function verifiedHistoricalScoreboardDays(report,gender,today){
  if(report?.division!=='d3'||report?.gender!==gender||report?.season!==SEASON||!Array.isArray(report.days))return [];
  const expected=new Map([['2026-11-06',86],['2026-11-15',37],['2026-11-17',57]]);
  const result=[];
  for(const row of report.days){
    if(gender!=='women'||row.date>today||expected.get(row.date)!==row.expected_finals||
       row.source_url!=='https://ncaa-api.henrygd.me/scoreboard/basketball-women/d3/'+row.date.replace(/-/g,'/')+'/all-conf'||
       !Array.isArray(row.games)||row.games.length!==row.expected_finals)continue;
    if(row.games.some(g=>!/^\d+$/.test(g.gameID||'')||statusOf(g)!=='final'))continue;
    const items=row.games.map(g=>gameRecord(g,row.date,gender,'NCAA scoreboard mirror'));
    if(items.some(r=>!r||r.game.status!=='final'))continue;
    const ids=new Set(items.map(r=>r.game.id));
    const pairs=new Set(items.map(r=>[r.game.away,r.game.home].sort().join('|')));
    if(ids.size!==items.length||pairs.size!==items.length||result.some(d=>d.date===row.date))continue;
    result.push({date:row.date,source:'NCAA scoreboard mirror',historical_replay:true,items});
  }
  return result;
}

async function run(gender,deep=false){
  fs.mkdirSync(DATA,{recursive:true});
  const file=path.join(DATA,'d3-'+gender+'-2026-27.json');
  const previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{teams:[],games:[]};
  const today=iso(new Date()),start=deep||!previous.coverage?.eligible_finals?START:addDays(today,-7);
  const end=addDays(today,deep?21:8),dates=[];
  for(let d=start;d<=end&&d<=END;d=addDays(d,1))dates.push(d);
  const results=[];
  for(let i=0;i<dates.length;i+=3){
    const batch=await Promise.all(dates.slice(i,i+3).map(d=>fetchDay(gender,d)));
    results.push(...batch);
    await new Promise(resolve=>setTimeout(resolve,400));
  }
  if(gender==='women'){
    const recovery=path.join(DATA,'d3-women-scoreboard-recovery-2026-27.json');
    if(fs.existsSync(recovery)){
      const recovered=verifiedHistoricalScoreboardDays(JSON.parse(fs.readFileSync(recovery,'utf8')),gender,today);
      for(const pinned of recovered){
        const old=results.findIndex(r=>r.date===pinned.date);
        if(old<0){results.push(pinned);continue;}
        const merged=new Map(results[old].items.map(x=>[x.game.id,x]));
        for(const row of pinned.items)if(!merged.has(row.game.id))merged.set(row.game.id,row);
        results[old]={...pinned,items:[...merged.values()]};
      }
    }
  }
  const successful=results.filter(r=>!r.error).length;
  if(!successful&&!fs.existsSync(path.join(DATA,'d3-'+gender+'-first-party-final-evidence-2026-27.json')))throw Error('All NCAA DIII '+gender+' scoreboards failed: retaining previous publication');
  const directory=await officialDirectory(gender);
  const next=rebuild(gender,previous,results,directory.teams);
  if(today>='2026-11-15'&&today<='2027-04-15'&&!next.coverage.eligible_finals)
    throw Error('DIII '+gender+' has no eligible finals during active season; refuse empty publication');
  if(next.coverage.eligible_finals<(previous.coverage?.eligible_finals||0))
    throw Error('DIII '+gender+' rated-final count regressed; retain prior publication');
  const logoCoverage=applyOfficialLogoCrosswalk(next.teams);
  next.coverage.verified_logo_slugs=logoCoverage.matched;
  next.coverage.unmatched_logo_slugs=logoCoverage.unmatched;
  const official=next.teams.filter(t=>t.membership_source&&t.membership_year===2027);
  const target=gender==='men'?407:416;
  next.coverage.membership_certified=!directory.error;
  next.coverage.official_directory_count=official.length;
  next.coverage.ncaa_projected_programs=target;
  next.coverage.official_vs_projection_gap=target-official.length;
  next.coverage.directory_source=directory.source;
  next.coverage.directory_status=directory.error?
    'NCAA 2026–27 directory fetch failed: '+directory.error+'; retaining previously certified membership':
    'NCAA official 2026–27 '+gender+' DIII basketball sponsors: '+official.length+
      ' (NCAA July projection '+target+'; reconciliation difference '+(target-official.length)+')';
  fs.writeFileSync(file,JSON.stringify(next,null,2)+'\n');
  console.log(gender+': '+next.teams.length+' discovered; '+next.games.length+' fixtures; '+next.coverage.eligible_finals+
    ' Elo finals; '+successful+'/'+dates.length+' days read; '+next.coverage.failed_days.length+' failed days');
}
function selftest(){
  const t=(id)=>({id,name:id,d3_confirmed:true});
  const game={id:'a',date:'2026-11-10',away:'a',home:'b',status:'final',away_score:75,home_score:70,elo_eligible:true};
  const d=rebuild('men',{teams:[],games:[]},[{date:game.date,items:[{game,teams:[t('a'),t('b')]}]}]);
  assert.equal(d.coverage.eligible_finals,1);
  assert.equal(d.teams.reduce((n,t)=>n+t.elo,0),3000);
  const cross=rebuild('women',{teams:[],games:[]},[{date:game.date,items:[{game,teams:[t('a'),{...t('b'),d3_confirmed:false}]}]}]);
  assert.equal(cross.coverage.eligible_finals,0);
  assert.equal(cross.teams.find(t=>t.id==='a').elo,1500);
  assert.equal(gameRecord({teams:[{isHome:false,nameShort:'A',seoname:'a',division:3,score:77},
    {isHome:true,nameShort:'B',seoname:'b',division:3,score:72}],gameState:'F',contestId:123},
    '2026-11-10','men','NCAA GraphQL').game.elo_eligible,true);
  const officialTeam={id:'trine-university',name:'Trine University',d3_confirmed:true,
    membership_year:2027,membership_source:'https://web3.ncaa.org/directory/api/directory/memberList',
    conference:'Michigan Intercollegiate Athletic Association'};
  const officialAway={...officialTeam,id:'hope-college',name:'Hope College'};
  const short=(id,name)=>({id,name,conference:'',d3_confirmed:false});
  const aliasGame={id:'verified-1',date:'2026-11-06',status:'final',
    away:'hope',home:'trine',away_score:64,home_score:70};
  const linked=rebuild('men',{teams:[],games:[]},
    [{date:'2026-11-06',items:[{game:aliasGame,teams:[short('hope','Hope'),short('trine','Trine')]}]}],
    [officialTeam,officialAway]);
  assert.equal(linked.coverage.eligible_finals,1);
  assert.equal(linked.games[0].home,'trine-university');
  assert.equal(linked.games[0].away,'hope-college');
  assert.equal(linked.teams.length,2);
  assert.equal(linked.teams.every(t=>t.d3_confirmed),true);
  const a={id:'regis-college-massachusetts',ncaa_org_id:569};
  const h={id:'emmanuel-college-massachusetts',ncaa_org_id:215};
  const org=new Map([[569,a],[215,h]]);
  const ambiguous={id:'regis-ma'};
  const schools=new Map([[a.id,a],[h.id,h],[ambiguous.id,ambiguous]]);
  const raw={id:'men-6670001',date:'2026-12-08',away:'regis-ma',home:'emmanuel-ma',status:'final',
    away_score:67,home_score:94,neutral:false,source_url:'https://www.ncaa.com/game/6670001',source_provider:'NCAA scoreboard mirror'};
  const second={...raw,id:'men-6670002',source_url:'https://www.ncaa.com/game/6670002'};
  const revised={...raw,id:'men-official-2026-12-08-569-215',away:a.id,home:h.id,away_score:68,elo_eligible:true,
    source_url:'https://goecsaints.com/sports/mens-basketball/stats/2026-27/regis-college/boxscore/15929'};
  const review={contest_aliases:[{game_id:raw.id,away_id:raw.away,home_id:raw.home,away_org_id:569,home_org_id:215}],
    resolution:'reviewed official box score or conference result',review_note:'Compare official participant box',verified_at:'2026-12-09'};
  assert.equal(matchesReviewedContestAlias(raw,review,revised,org,schools,'men'),true);
  assert.equal(matchesReviewedContestAlias({...raw,away:a.id},review,revised,org,schools,'men'),true);
  assert.equal(matchesReviewedContestAlias(second,review,revised,org,schools,'men'),false);
  assert.equal(matchesReviewedContestAlias({...raw,date:'2026-12-07'},review,revised,org,schools,'men'),false);
  assert.equal(matchesReviewedContestAlias({...raw,away:'regis-co'},review,revised,org,schools,'men'),false);
  assert.equal(matchesReviewedContestAlias(raw,review,revised,org,new Map([...schools,[ambiguous.id,{ncaa_org_id:117}]]),'men'),false);
  assert.equal(matchesReviewedContestAlias(raw,{contest_aliases:[{...review.contest_aliases[0],away_org_id:215,home_org_id:215}]},
    revised,org,schools,'men'),false);
  const replay=[raw,second,revised];
  const corrected=reinstateReviewedFinal(replay,[raw,revised],review,revised,'men');
  assert.equal(replay.length,2);
  assert(replay.includes(second));
  assert.equal(corrected.id,raw.id);
  assert.equal(corrected.away,revised.away);
  assert.equal(corrected.away_score,68);
  assert.deepEqual(corrected.result_source_game_ids,[raw.id,revised.id]);
  assert.equal(corrected.superseded_results.find(x=>x.id===raw.id).away_score,67);
  const verified={...officialTeam,id:'bridgewater-state-university',name:'Bridgewater State University',ncaa_org_id:111,slug:'bridgewater-st',logo_source:'NCAA school index · exact organization ID'};
  const counterpart={...officialAway,ncaa_org_id:222};
  const historical={...game,id:'historical-alias',away:'bridgewater-st',home:counterpart.id};
  const previousAlias={id:'bridgewater-st',name:'Bridgewater St.',slug:'bridgewater-st',d3_confirmed:false};
  const noop=()=>{};
  const restored=rebuild('men',{teams:[verified,counterpart,previousAlias],games:[historical]},[],[],noop);
  assert.equal(restored.games[0].away,verified.id);
  assert.equal(restored.games[0].original_scoreboard_participants.away,previousAlias.id);
  assert.equal(restored.teams.length,2);
  assert.equal(restored.coverage.eligible_finals,1);
  assert.equal(restored.coverage.reconciled_scoreboard_aliases,1);
  assert.equal(restored.teams.find(t=>t.id===verified.id).games_rated,1);
  const duplicate=rebuild('men',{teams:[verified,counterpart,previousAlias],games:[historical,{...historical,id:'other',away:verified.id,away_score:99}]},[],[],noop);
  assert.equal(duplicate.games.length,1);
  assert.equal(duplicate.games[0].result_disputed,true);
  assert.equal(duplicate.coverage.eligible_finals,0);
  assert.equal(duplicate.games[0].duplicate_result_evidence.length,2);
  const wrong={...previousAlias,ncaa_org_id:999};
  const collision=rebuild('men',{teams:[verified,counterpart,wrong],games:[historical]},[],[],noop);
  assert.equal(collision.games[0].away,previousAlias.id);
  assert.equal(collision.coverage.eligible_finals,0);
  console.log('DIII isolated Elo and final-score test passed');
}
if(process.argv.includes('--test'))selftest();
else for(const gender of ['men','women'])await run(gender,process.argv.includes('--deep'));
