#!/usr/bin/env node
/**
 * NCAA Division III basketball evidence ledger and independent season-reset Elo.
 * Men/women remain isolated. Official NCAA DIII scoreboard first; NCAA mirror fallback.
 * A DIII scoreboard appearance alone is NOT proof that both opponents are DIII.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {applyReviewedExternalD3Results,EXTERNAL_RESULT_RESOLUTION} from './d3_reviewed_external_results.mjs';
import {applyReviewedD3Postponements} from './d3_reviewed_postponements.mjs';
import {attachReviewedD3FixtureDuplicates} from './d3_reviewed_fixture_duplicates.mjs';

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
const NCAA_SCHOOL_INDEX='https://www.ncaa.com/json/schools';
const officialRosterUrl=gender=>'https://web3.ncaa.org/directory/api/directory/memberList?type=12&division=III&sportCode='+
  (gender==='men'?'MBB':'WBB');
const schoolSlug=value=>typeof value==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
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
  const statedNeutral=[raw.neutralSite,raw.isNeutralSite,raw.isNeutral].filter(x=>typeof x==='boolean');
  const neutral=statedNeutral.includes(true);
  const epoch=Number(raw.startTimeEpoch);
  const startTime=raw.hasStartTime===false?'':source==='NCAA GraphQL'&&Number.isSafeInteger(epoch)&&epoch>0?
    new Date(epoch*1000).toISOString():raw.startTime;
  return {game:{id,date,away:away.id,home:home.id,status,away_score:validScore(as)?Number(as):null,
    home_score:validScore(hs)?Number(hs):null,start_time:etTime(startTime),source_url:url,
    source_provider:source,network:raw.broadcasterName||raw.network||'',neutral,
    ...(statedNeutral.length?{scoreboard_neutral_reported:neutral}:{}),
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
function ncaaScoreboardUrl(gender,date){
  // NCAA.com's public scoreboard uses the START year (2026) throughout 2026–27.
  // The separate NCAA sponsorship directory below uses the END year (2027).
  const params={sportCode:gender==='men'?'MBB':'WBB',division:3,
    seasonYear:Number(SEASON.slice(0,4)),contestDate:date.replace(/-/g,'/')};
  return 'https://sdataprod.ncaa.com/?'+new URLSearchParams({
    extensions:JSON.stringify({persistedQuery:{version:1,sha256Hash:HASH}}),
    variables:JSON.stringify(params)}).toString();
}
async function fetchDay(gender,date){
  const graphql=ncaaScoreboardUrl(gender,date);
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
  const url=officialRosterUrl(gender);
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

function isNCAAScoreboardContest(game,gender){
  return /^NCAA (?:GraphQL|scoreboard mirror)$/.test(game.source_provider||'')||
    (new RegExp('^'+gender+'-[1-9][0-9]*$').test(game.id)&&
     game.source_url==='https://www.ncaa.com/game/'+game.id.split('-')[1]);
}

function verifiedSchoolIdentityIndex(teams,gender,crosswalk){
  const rosterUrl=officialRosterUrl(gender),roster=new Map(),claims=new Map(),byId=new Map();
  for(const team of teams.values()){
    if(team.d3_confirmed!==true||team.membership_year!==2027||team.membership_source!==rosterUrl||
       !Number.isSafeInteger(team.ncaa_org_id)||team.ncaa_org_id<=0)continue;
    const entries=roster.get(team.ncaa_org_id)||[];
    entries.push(team);roster.set(team.ncaa_org_id,entries);
    byId.set(team.id,team);
  }
  for(const [orgId,item] of Object.entries(crosswalk?.schools||{})){
    if(!/^[1-9][0-9]*$/.test(orgId)||!Number.isSafeInteger(Number(orgId))||item?.source!==NCAA_SCHOOL_INDEX||
       item?.match!=='exact_normalized_name'||!schoolSlug(item.slug))continue;
    const ids=claims.get(item.slug)||[];
    ids.push(Number(orgId));claims.set(item.slug,ids);
  }
  return function binding(raw,trustSourceSlug){
    const candidates=new Set(),team=byId.get(raw?.id);
    if(team)candidates.add(team.ncaa_org_id);
    // Only canonical IDs and literal NCAA scoreboard slugs count as evidence.
    // In particular, an ID synthesized from a display name is not a slug claim.
    if(trustSourceSlug&&schoolSlug(raw?.slug)){
      const owners=claims.get(raw.slug)||[];
      if(owners.length>1)return {conflict:'NCAA school slug has multiple organization IDs'};
      if(owners.length===1){
        const keyOwners=claims.get(raw.id)||[];
        if(keyOwners.length>1||(keyOwners.length===1&&keyOwners[0]!==owners[0]))
          return {conflict:'NCAA scoreboard key and school slug disagree'};
        candidates.add(owners[0]);
      }
    }
    if(candidates.size>1)return {conflict:'Current NCAA member key and school slug disagree'};
    const [id]=candidates;
    if(id==null)return {};
    if(raw.ncaa_org_id!=null&&raw.ncaa_org_id!==id)return {conflict:'Stored NCAA organization ID and school slug disagree'};
    const matches=roster.get(id)||[];
    if(matches.length>1)return {conflict:'NCAA organization ID has multiple current roster keys'};
    if(matches.length===0)return {outsideRoster:true};
    return {target:matches[0]};
  };
}

const LEGACY_ALIAS_REGISTER='d3-reviewed-legacy-scoreboard-aliases-2026-27.json';

function readReviewedLegacyAliases(){
  const file=path.join(DATA,LEGACY_ALIAS_REGISTER);
  return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
}

function reviewedLegacyContestIndex(gender,teams,logoCrosswalk,register,binding){
  const roster=new Map(),aliases=new Map(),contests=new Map();
  const idValid=x=>Number.isSafeInteger(x)&&x>0;
  if(!register)return ()=>null;
  if(register.schema_version!==1||register.division!=='d3'||register.season!==SEASON||
     register.school_index_source!==NCAA_SCHOOL_INDEX||!register.schools||!register.contests||
     !/^\d{4}-\d{2}-\d{2}$/.test(register.reviewed_at||''))throw Error('Wrong DIII legacy scoreboard identity register');
  for(const team of teams.values()){
    if(team.d3_confirmed!==true||team.membership_year!==2027||team.membership_source!==officialRosterUrl(gender)||
       !idValid(team.ncaa_org_id))continue;
    const keys=roster.get(team.ncaa_org_id)||[];keys.push(team);roster.set(team.ncaa_org_id,keys);
  }
  const claimedByLogo=new Map();
  for(const [rawOrg,item] of Object.entries(logoCrosswalk?.schools||{})){
    if(item?.source!==NCAA_SCHOOL_INDEX||item.match!=='exact_normalized_name'||!idValid(Number(rawOrg)))continue;
    const claims=claimedByLogo.get(item.slug)||new Set();claims.add(Number(rawOrg));claimedByLogo.set(item.slug,claims);
  }
  for(const [key,proof] of Object.entries(register.schools)){
    if(!schoolSlug(key)||!idValid(proof?.org_id)||!proof?.ncaa_index_name?.trim()||
       proof.ncaa_directory_url!=='https://web3.ncaa.org/directory/orgDetail?id='+proof.org_id)
      throw Error('Malformed reviewed NCAA legacy school key '+key);
    const otherClaims=claimedByLogo.get(key);
    const officialKey=teams.get(key);
    if(otherClaims&&[...otherClaims].some(org=>org!==proof.org_id))continue;
    if(officialKey?.ncaa_org_id!=null&&officialKey.ncaa_org_id!==proof.org_id)continue;
    aliases.set(key,proof.org_id);
  }
  for(const [id,entry] of Object.entries(register.contests)){
    if(!id.startsWith(gender+'-'))continue;
    if(!new RegExp('^'+gender+'-[1-9][0-9]*$').test(id)||!/^\d{4}-\d{2}-\d{2}$/.test(entry?.date||'')||
       entry.date<START||entry.date>END||!schoolSlug(entry.away_id)||!schoolSlug(entry.home_id)||
       !idValid(entry.away_org_id)||!idValid(entry.home_org_id)||entry.away_org_id===entry.home_org_id||
       !validScore(entry.away_score)||!validScore(entry.home_score)||entry.away_score===entry.home_score||
       entry.neutral!==false||['away','home'].some(side=>entry[side+'_scoreboard_key']!=null&&
         !schoolSlug(entry[side+'_scoreboard_key']))||![entry.away_org_id,entry.home_org_id].includes(entry.school_source_org_id)||
       officialSourceHosts([entry.school_source_url]).size!==1)
      throw Error('Malformed reviewed NCAA legacy contest '+id);
    const retired=entry.reviewed_duplicate_public_id;
    if(retired!=null&&(retired!==gender+'-official-'+entry.date+'-'+entry.away_org_id+'-'+entry.home_org_id||
       !Array.isArray(entry.reviewed_duplicate_school_sources)||entry.reviewed_duplicate_school_sources.length!==2||
       officialSourceHosts(entry.reviewed_duplicate_school_sources).size!==2))
      throw Error('Malformed reviewed DIII public game alias '+id);
    contests.set(id,entry);
  }
  return function match(game,rawBySide){
    const proof=contests.get(game.id);
    if(!proof||!isNCAAScoreboardContest(game,gender)||game.status!=='final'||game.result_disputed||
       game.identity_review_required||game.site_review_required||game.result_resolution||game.date!==proof.date||
       game.neutral!==proof.neutral||game.scoreboard_neutral_reported===true)return null;
    const out={};let usedAlias=false;
    for(const side of ['away','home']){
      const candidates=roster.get(proof[side+'_org_id'])||[],raw=rawBySide[side];
      if(candidates.length!==1||game[side+'_score']!==proof[side+'_score']||!raw)return null;
      const team=candidates[0],expected=proof[side+'_id'];
      if(raw.ncaa_org_id!=null&&raw.ncaa_org_id!==team.ncaa_org_id)return null;
      // Exact input token is necessary: never bind a fabricated name slug or
      // guess from points, nor let a stale proof change the opponents or roles.
      // The other school may wear a pre-existing, exactly verified NCAA
      // logo-index alias in the raw feed, even when the ledger shows its
      // canonical roster key. Require that independent binding as well.
      const legacy=expected!==team.id&&aliases.get(expected)===team.ncaa_org_id&&raw.id===expected&&raw.slug===expected;
      const standard=binding(raw,true);
      if(standard.conflict||standard.outsideRoster)return null;
      const literal=proof[side+'_scoreboard_key'];
      const reviewedCounterpart=expected===team.id&&literal&&raw.id===literal&&raw.slug===literal;
      if(legacy)usedAlias=true;
      else if(standard.target?.id!==team.id&&!reviewedCounterpart)return null;
      if(standard.target&&standard.target.id!==team.id)return null;
      if(expected!==team.id&&aliases.get(expected)!==team.ncaa_org_id)return null;
      out[side]={team,raw};
    }
    if(!usedAlias)return null;
    return {...out,evidence:{register:LEGACY_ALIAS_REGISTER,reviewed_at:register.reviewed_at,
      school_index_url:NCAA_SCHOOL_INDEX,school_result_url:proof.school_source_url,
      school_result_org_id:proof.school_source_org_id,
      ...(proof.reviewed_duplicate_public_id?{reviewed_duplicate_public_id:proof.reviewed_duplicate_public_id}:{} )}};
  };
}

function applyReviewedLegacyBinding(game,proof){
  const aliases={...game.scoreboard_team_aliases};
  const updated={...game,legacy_scoreboard_identity_review:proof.evidence};
  for(const side of ['away','home']){
    const {team,raw}=proof[side];
    updated[side]=team.id;
    if(raw.id!==team.id)aliases[side]={source_id:raw.id,source_slug:raw.slug,ncaa_org_id:team.ncaa_org_id,
      source_url:NCAA_SCHOOL_INDEX};
  }
  updated.scoreboard_team_aliases=aliases;
  return updated;
}

const FARMINGDALE_REPLAY_RESOLUTION='reviewed official host game replay';
const isReviewedOfficialResult=g=>g.result_resolution==='reviewed official box score or conference result'||
  (g.result_resolution===EXTERNAL_RESULT_RESOLUTION&&g.elo_eligible===false&&g.reviewed_external_result)||
  (g.id==='women-6669399'&&g.result_resolution===FARMINGDALE_REPLAY_RESOLUTION&&g.official_replay_review);

function bindPersistedScoreboardGame(game,teams,binding,gender,reviewedLegacy=()=>null){
  if(!isNCAAScoreboardContest(game,gender)||isReviewedOfficialResult(game))return {...game};
  if(game.status==='completed_score_review'&&game.completed_score_review)return {...game};
  const sides=['away','home'],proof={},resolved={},rawBySide={};
  const bound={...game};
  for(const side of sides){
    const current=teams.get(game[side]),past=game.scoreboard_team_aliases?.[side];
    rawBySide[side]=past?{id:past.source_id,slug:past.source_slug,ncaa_org_id:past.ncaa_org_id}:current;
  }
  const verified=reviewedLegacy(game,rawBySide);
  if(verified)return applyReviewedLegacyBinding(game,verified);
  for(const side of sides){
    const past=game.scoreboard_team_aliases?.[side];
    proof[side]=binding(rawBySide[side],true);
    if(past&&proof[side].target?.id!==game[side]){
      proof[side]={conflict:proof[side].conflict||'Previously bound scoreboard alias no longer verifies'};
    }
    if(proof[side].conflict)resolved[side]=proof[side].conflict;
  }
  const a=proof.away.target,h=proof.home.target;
  if(a&&h&&a.id===h.id)resolved.matchup='Both scoreboard participants resolve to the same NCAA organization';
  if(Object.keys(resolved).length)return {...bound,identity_review_required:true,identity_review_evidence:resolved};
  if(!a||!h)return bound;
  delete bound.identity_review_required;
  delete bound.identity_review_evidence;
  const aliases={...game.scoreboard_team_aliases};
  for(const side of sides){
    const t=proof[side].target;
    if(t.id!==game[side])aliases[side]={source_id:game[side],source_slug:teams.get(game[side])?.slug,
      ncaa_org_id:t.ncaa_org_id,source_url:NCAA_SCHOOL_INDEX};
    bound[side]=t.id;
  }
  if(Object.keys(aliases).length)bound.scoreboard_team_aliases=aliases;
  return bound;
}

function finalSignature(game){
  const teams=[[game.away,game.away_score],[game.home,game.home_score]];
  if(game.neutral===true)teams.sort((a,b)=>a[0].localeCompare(b[0]));
  return JSON.stringify([teams,game.neutral===true]);
}

function scoresBySchool(game){
  return JSON.stringify([[game.away,Number(game.away_score)],[game.home,Number(game.home_score)]]
    .sort((a,b)=>a[0].localeCompare(b[0])));
}

function mergeNCAAScoreboardRead(old,updated,gender){
  if(!old)return updated;
  if(old.status==='final'&&updated.status!=='final')return old;
  const officialReview=isReviewedOfficialResult(old);
  if(old.status==='final'&&updated.status==='final'&&isNCAAScoreboardContest(updated,gender)&&
     (officialReview||isNCAAScoreboardContest(old,gender))){
    const oldNeutral=old.scoreboard_neutral_reported;
    const incomingNeutral=updated.scoreboard_neutral_reported;
    // Both reads can carry the identical literal NCAA team key while only one
    // was already bound to the roster (for instance a DI vs DIII contest).
    // Compare this slot proof, never the score, to establish school identity.
    const rawKey=(row,side)=>row.scoreboard_team_aliases?.[side]?.source_id||row[side];
    const same=(oldSide,newSide)=>old[oldSide]===updated[newSide]||
      rawKey(old,oldSide)===updated[newSide]||old[oldSide]===rawKey(updated,newSide)||
      rawKey(old,oldSide)===rawKey(updated,newSide);
    const direct=same('away','away')&&same('home','home');
    const reversed=same('away','home')&&same('home','away');
    const samePair=direct||reversed;
    const scoreConflict=samePair&&(Number(old.away_score)!==Number(direct?updated.away_score:updated.home_score)||
      Number(old.home_score)!==Number(direct?updated.home_score:updated.away_score));
    const siteConflict=(typeof oldNeutral==='boolean'&&typeof incomingNeutral==='boolean'&&oldNeutral!==incomingNeutral)||
      (!direct&&reversed&&old.neutral!==true&&updated.neutral!==true);
    const mismatch=!samePair?'different schools':old.date!==updated.date?'different dates':
      scoreConflict?'different team-bound scores':siteConflict?'different site roles':'';
    if(mismatch){
      const observation={reason:mismatch,id:updated.id,date:updated.date,away:updated.away,home:updated.home,
        away_score:updated.away_score,home_score:updated.home_score,neutral:incomingNeutral,
        source_provider:updated.source_provider,source_url:updated.source_url};
      const seen=Array.isArray(old.scoreboard_disagreements)?old.scoreboard_disagreements:[];
      const scoreboard_disagreements=[...new Map([...seen,observation].map(row=>[JSON.stringify(row),row])).values()];
      // A documented review remains authoritative; raw scores cannot silently
      // reverse it. Without review retain both observations and quarantine.
      return officialReview?{...old,scoreboard_disagreements}:{...old,scoreboard_disagreements,
        result_disputed:true,result_dispute_kind:'independent',elo_eligible:false};
    }
    if(officialReview)return old;
  }
  // Most scoreboard responses omit neutral altogether. It is not false proof.
  if(typeof updated.scoreboard_neutral_reported!=='boolean'&&
     (old.neutral===true||typeof old.scoreboard_neutral_reported==='boolean')){
    updated={...updated,neutral:old.neutral};
  }
  return {...old,...updated};
}

function applyReviewedCompletedScoreHold(gender,list,teams,hold){
  if(!hold||gender!=='women')return false;
  const gameId='women-6669399',scoreboardUrl='https://www.ncaa.com/game/6669399';
  if(hold.schema_version!==1||hold.division!=='d3'||hold.season!==SEASON||hold.gender!==gender||
     hold.game_id!==gameId||hold.date!=='2026-12-08'||hold.away_org_id!==27892||hold.home_org_id!==30072||
     hold.away_scoreboard_key!=='farmingdale-st'||hold.home_scoreboard_key!=='st-josephs-brkln'||hold.neutral!==false||
     !hold.venue||!hold.venue_location||officialSourceHosts([hold.venue_source_url]).size!==1||
     !Array.isArray(hold.claims)||hold.claims.length!==3)throw Error('Wrong reviewed DIII completed score hold');
  const duplicate=hold.duplicate_school_calendar_fixture;
  if(duplicate?.id!=='d3-women-2026-12-08-27892-other-a8af1a12d4c6'||duplicate.date!==hold.date||
     duplicate.source_owner_org_id!==hold.away_org_id||duplicate.placement!=='away'||!duplicate.external_opponent_label||
     officialSourceHosts([duplicate.source_url]).size!==1)throw Error('Wrong reviewed DIII school calendar duplicate');
  const school=hold.claims.filter(c=>c.type==='official_school_reported_final');
  const partial=hold.claims.find(c=>c.type==='official_ncaa_in_progress');
  if(school.length!==2||new Set(school.map(c=>c.source_org_id)).size!==2||
     school.some(c=>![hold.away_org_id,hold.home_org_id].includes(c.source_org_id)||
       !validScore(c.away_score)||!validScore(c.home_score))||
     officialSourceHosts(school.map(c=>c.source_url)).size!==2||
     (school[0].away_score===school[1].away_score&&school[0].home_score===school[1].home_score)||
     partial?.source_url!==scoreboardUrl+'/play-by-play'||!partial.last_clock)throw Error('DIII completed score hold lacks conflicting school finals');
  const replay=hold.resolution;
  if(replay!==undefined&&!validFarmingdaleReplayReview(replay,school.find(c=>c.source_org_id===hold.home_org_id)))
    throw Error('DIII completed score hold lacks exact final arena scoreboard evidence');
  const canonical=id=>[...teams.values()].filter(t=>t.ncaa_org_id===id&&t.d3_confirmed===true&&
    t.membership_year===2027&&t.membership_source===officialRosterUrl(gender));
  const away=canonical(hold.away_org_id),home=canonical(hold.home_org_id);
  if(away.length!==1||home.length!==1)return false;
  const bySide={away:away[0],home:home[0]};
  const matchesSide=(g,side)=>{
    const expected=bySide[side],key=hold[side+'_scoreboard_key'],raw=teams.get(g[side]);
    return g[side]===expected.id||(g[side]===key&&raw?.slug===key&&
      (raw.ncaa_org_id==null||raw.ncaa_org_id===expected.ncaa_org_id));
  };
  const game=list.find(g=>g.id===gameId&&g.date===hold.date&&g.neutral===hold.neutral&&
    (g.source_url===scoreboardUrl||(g.result_source_urls||[]).includes(scoreboardUrl))&&
    matchesSide(g,'away')&&matchesSide(g,'home'));
  if(!game)return false;
  const aliases={...game.scoreboard_team_aliases};
  for(const side of ['away','home']){
    const expected=bySide[side],key=hold[side+'_scoreboard_key'];
    if(game[side]!==expected.id)aliases[side]={source_id:key,source_slug:key,ncaa_org_id:expected.ncaa_org_id,
      source_url:NCAA_SCHOOL_INDEX};
  }
  // The exact NCAA card establishes the real fixture. Suppress any second copy
  // of that same date/ordered matchup before it can display an unverified score.
  // Do not change any other venue, date, role or existing site dispute.
  const related=list.filter(g=>g!==game&&g.date===hold.date&&g.neutral===false&&
    matchesSide(g,'away')&&matchesSide(g,'home'));
  const urls=[...new Set([scoreboardUrl,game.source_url,...(game.result_source_urls||[]),
    ...related.flatMap(g=>[g.source_url,...(g.result_source_urls||[])])].filter(Boolean))];
  const sourceIds=[...new Set([gameId,...(game.result_source_game_ids||[]),
    ...related.flatMap(g=>[g.id,...(g.result_source_game_ids||[])])])].sort();
  const snapshots=[...(game.superseded_results||[]),...related.flatMap(g=>g.superseded_results||[])];
  for(const row of [game,...related]){
    if(row.status==='completed_score_review'||row.result_resolution===FARMINGDALE_REPLAY_RESOLUTION||
       (!validScore(row.away_score)&&!validScore(row.home_score)))continue;
    snapshots.push({id:row.id,date:row.date,away:row.away,home:row.home,status:row.status,
      away_score:row.away_score,home_score:row.home_score,source_url:row.source_url,source_provider:row.source_provider,
      neutral:row.neutral,identity_review_evidence:row.identity_review_evidence,site_review_evidence:row.site_review_evidence});
  }
  const siteConflict=[game,...related].find(g=>g.site_review_required);
  const identityConflict=[game,...related].find(g=>g.identity_review_required);
  if(identityConflict){
    game.identity_review_required=true;game.identity_review_evidence=identityConflict.identity_review_evidence;
  }
  if(siteConflict){
    game.site_review_required=true;game.site_review_evidence=siteConflict.site_review_evidence;
  }
  Object.assign(game,{away:away[0].id,home:home[0].id,source_url:scoreboardUrl,status:'completed_score_review',
    away_score:null,home_score:null,elo_eligible:false,result_disputed:true,result_dispute_kind:'score',
    venue:game.venue||hold.venue,venue_location:game.venue_location||hold.venue_location,scoreboard_team_aliases:aliases,
    venue_source_urls:[...new Set([...(game.venue_source_urls||[]),hold.venue_source_url])],
    result_source_urls:urls,result_source_game_ids:sourceIds,
    completed_score_review:{reviewed_at:hold.reviewed_at,reason:hold.reason,awaiting:hold.awaiting,claims:hold.claims,
      duplicate_school_calendar_fixture:duplicate}});
  // Release only this exact score hold on the verified final arena scoreboard.
  // A replay cannot silently clear separate identity or home/away disputes.
  if(replay&&!siteConflict&&!identityConflict){
    Object.assign(game,{status:'final',away_score:replay.away_score,home_score:replay.home_score,
      elo_eligible:true,result_disputed:false,result_resolution:FARMINGDALE_REPLAY_RESOLUTION,
      official_replay_review:{...replay},conference_game:true,conference_source_url:replay.host_recap_url,
      result_source_urls:[...new Set([...urls,replay.source_url,replay.host_recap_url])],
      official_result_sources:[replay.source_url,replay.host_recap_url]});
    game.completed_score_review.resolved_at=replay.verified_at;
    delete game.result_dispute_kind;
  }else{
    if(game.result_resolution===FARMINGDALE_REPLAY_RESOLUTION)delete game.result_resolution;
    delete game.official_replay_review;
  }
  if(snapshots.length)game.superseded_results=[...new Map(snapshots.map(x=>[JSON.stringify(x),x])).values()];
  for(const key of ['pregame_elo_home','pregame_elo_away','pred_home_pct'])delete game[key];
  const remove=new Set(related);
  for(let i=list.length-1;i>=0;i--)if(remove.has(list[i]))list.splice(i,1);
  return true;
}

function validFarmingdaleReplayReview(proof,hostClaim){
  return proof?.source_type==='official_host_game_replay'&&proof.verified_at==='2026-12-09'&&
    proof.source_url==='https://vcloud.hudl.com/broadcast/embed/4803307?autoplay=0'&&
    proof.host_recap_url==='https://sjbkathletics.com/news/2026/12/9/womens-basketball-womens-basketball-bounced-late-lose-to-farmingdale-state.aspx'&&
    proof.replay_final_seconds===6721&&proof.replay_final_period===4&&proof.replay_final_clock==='0.0'&&
    proof.away_score===81&&proof.home_score===64&&
    hostClaim?.source_url===proof.host_recap_url&&hostClaim.away_score===proof.away_score&&hostClaim.home_score===proof.home_score&&
    typeof proof.review_note==='string'&&proof.review_note.length>0;
}

function mergeDuplicateD3Scorecards(list,gender){
  const groups=new Map(),games=[];
  let duplicates=0,conflicts=0;
  for(const g of list){
    const key=g.date+'|'+[g.away,g.home].sort().join('|');
    const arr=groups.get(key)||[];arr.push(g);groups.set(key,arr);
  }
  for(const entries of groups.values()){
    const finals=entries.filter(g=>g.status==='final');
    const signatures=new Set(finals.map(finalSignature));
    const preferred=entries.find(g=>g.status==='completed_score_review'&&g.completed_score_review)||
      finals.find(isReviewedOfficialResult)||
      finals.find(g=>isNCAAScoreboardContest(g,gender))||finals[0]||
      entries.find(g=>isNCAAScoreboardContest(g,gender))||entries[0];
    const selected={...preferred};
    if(selected.status==='completed_score_review'&&selected.completed_score_review){
      selected.elo_eligible=false;selected.result_disputed=true;selected.result_dispute_kind='score';
    }else if(signatures.size>1||entries.some(g=>g.result_disputed||g.identity_review_required)){
      selected.elo_eligible=false;selected.result_disputed=true;
      const independentlyDisputed=entries.some(g=>g.identity_review_required||
        (g.result_disputed&&g.result_dispute_kind!=='site-only'));
      const sameSchoolScores=finals.length>1&&finals.every(g=>validScore(g.away_score)&&validScore(g.home_score))&&
        new Set(finals.map(scoresBySchool)).size===1;
      if(independentlyDisputed)selected.result_dispute_kind='independent';
      else if(signatures.size>1)selected.result_dispute_kind=sameSchoolScores?'site-only':'score';
      else selected.result_dispute_kind='site-only';
      if(signatures.size>1)conflicts++;
    }
    if(entries.length>1){
      duplicates+=entries.length-1;
      const ids=entries.flatMap(g=>[g.id,...(Array.isArray(g.result_source_game_ids)?g.result_source_game_ids:[])]);
      const urls=entries.flatMap(g=>[g.source_url,...(Array.isArray(g.result_source_urls)?g.result_source_urls:[])]);
      const officialSources=entries.flatMap(g=>Array.isArray(g.official_result_sources)?g.official_result_sources:[]);
      const history=entries.flatMap(g=>Array.isArray(g.superseded_results)?g.superseded_results:[]);
      for(const g of entries)if(g!==preferred&&g.status==='final')
        history.push({id:g.id,date:g.date,away:g.away,home:g.home,away_score:g.away_score,home_score:g.home_score,
          neutral:g.neutral,source_url:g.source_url,source_provider:g.source_provider,scoreboard_team_aliases:g.scoreboard_team_aliases,
          official_result_sources:g.official_result_sources,identity_review_evidence:g.identity_review_evidence});
      if(history.length)selected.superseded_results=[...new Map(history.map(g=>[JSON.stringify(g),g])).values()];
      selected.result_source_game_ids=[...new Set(ids)].sort();
      selected.result_source_urls=[...new Set(urls.filter(Boolean))].sort();
      if(officialSources.length)selected.official_result_sources=[...new Set(officialSources)].sort();
    }
    games.push(selected);
  }
  return {games,duplicates,conflicts};
}

function clearReciprocalNeutralScorecardDispute(game,fixture,teams,gender,reciprocal){
  if(!game.result_disputed||game.result_dispute_kind!=='site-only'||game.identity_review_required||
     game.neutral!==true||fixture.neutral!==true||!reciprocal)return false;
  const currentTeam=team=>team?.d3_confirmed===true&&team.membership_year===2027&&
    team.membership_source===officialRosterUrl(gender);
  if(!currentTeam(teams.get(game.away))||!currentTeam(teams.get(game.home))||
     !validScore(game.away_score)||!validScore(game.home_score))return false;
  const alternatives=game.superseded_results;
  if(!Array.isArray(alternatives)||!alternatives.length||alternatives.some(row=>
    row.date!==game.date||!validScore(row.away_score)||!validScore(row.home_score)||
    scoresBySchool(row)!==scoresBySchool(game)))return false;
  game.result_disputed=false;game.elo_eligible=true;
  delete game.result_dispute_kind;
  game.result_dispute_cleared_by={reason:'Same team-bound scores; neutral site confirmed by two independent official programs',
    source_urls:fixture.official_schedule_sources};
  return true;
}

function officialSourceHosts(urls){
  return new Set((Array.isArray(urls)?urls:[]).flatMap(raw=>{
    try{
      const url=new URL(raw);
      if(url.protocol==='https:'&&!url.username&&!url.password)return [url.hostname.replace(/^www\./,'')];
    }catch{/* A malformed source never supplies proof. */}
    return [];
  }));
}

function clearHistoricalNeutralScorecardDispute(game,fixture,teams,gender,reciprocal,observations,activeConflict){
  // Pre-fix snapshots persisted the scorecard merge's generic independent bit,
  // even after two school calendars had already verified a neutral contest.
  // Re-adjudicate that specific historical case with both current evidence sets;
  // never infer that an unexplained hold or an active conflict was site-only.
  if(!game.result_disputed||game.result_dispute_kind!=='independent'||activeConflict||
     game.identity_review_required||game.identity_review_evidence||
     game.source_provider!=='NCAA scoreboard mirror'||!isNCAAScoreboardContest(game,gender)||
     game.original_scoreboard_neutral!==false||game.neutral!==true||fixture.neutral!==true||
     fixture.source_kind!=='official_school'||!reciprocal||observations.length!==1)return false;
  const observation=observations[0],away=teams.get(game.away),home=teams.get(game.home);
  if(away?.ncaa_org_id===home?.ncaa_org_id||observation.date!==game.date||
     observation.neutral!==true||observation.independent_school_count<2||
     !validScore(observation.away_score)||!validScore(observation.home_score)||
     ![observation.away_org_id,observation.home_org_id].includes(away?.ncaa_org_id)||
     ![observation.away_org_id,observation.home_org_id].includes(home?.ncaa_org_id))return false;
  const direct=observation.away_org_id===away.ncaa_org_id;
  const teamScores=direct?[observation.away_score,observation.home_score]:[observation.home_score,observation.away_score];
  if(teamScores[0]!==game.away_score||teamScores[1]!==game.home_score)return false;
  const siteHosts=officialSourceHosts(fixture.official_schedule_sources);
  const scoreHosts=officialSourceHosts(observation.sources);
  if([...siteHosts].filter(host=>scoreHosts.has(host)).length<2)return false;
  const history=game.superseded_results;
  if(!Array.isArray(history)||!history.length||history.some(row=>row.identity_review_evidence)||
     !history.some(row=>row.neutral===true&&
       [...officialSourceHosts(row.official_result_sources)].filter(host=>scoreHosts.has(host)).length>=2))return false;
  const restored={...game,result_dispute_kind:'site-only'};
  if(!clearReciprocalNeutralScorecardDispute(restored,fixture,teams,gender,true))return false;
  Object.assign(game,restored);
  delete game.result_dispute_kind;
  game.result_dispute_cleared_by={...restored.result_dispute_cleared_by,previous_kind:'independent',
    official_result_sources:observation.sources,reason:'Historical mirror site hold resolved: identical team-bound scores and neutral site independently corroborated by both current DIII programs'};
  return true;
}

function matchesReviewedContestAlias(candidate,review,game,org,teams,gender){
  if(!new RegExp('^'+gender+'-[1-9][0-9]*$').test(candidate.id))return false;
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
    if(!sameSide(candidate.away,alias.away_id,away)||!sameSide(candidate.home,alias.home_id,home))return false;
    if(candidate.date===game.date)return true;
    // A human-reviewed rollover correction must identify the precise original
    // NCAA card and its date, and carry the same score for each exact school.
    if(typeof alias.source_date!=='string'||candidate.date!==alias.source_date||candidate.status!=='final'||
       !/^\d{4}-\d{2}-\d{2}$/.test(alias.source_date)||
       Math.abs(day(game.date).getTime()-day(alias.source_date).getTime())!==86400000)return false;
    const originalScores=[[away.id,Number(candidate.away_score)],[home.id,Number(candidate.home_score)]]
      .sort((x,y)=>x[0].localeCompare(y[0]));
    return validScore(candidate.away_score)&&validScore(candidate.home_score)&&
      JSON.stringify(originalScores)===scoresBySchool(game);
  });
}

function matchesReviewedExactExistingFinal(candidate,review,game,org,teams,gender){
  if(candidate.date!==game.date||candidate.result_disputed||candidate.site_review_required||
     candidate.identity_review_required||!Array.isArray(review.contest_aliases))return false;
  return review.contest_aliases.some(alias=>{
    if(!matchesReviewedContestAlias(candidate,{...review,contest_aliases:[alias]},game,org,teams,gender))return false;
    const away=org.get(alias.away_org_id),home=org.get(alias.home_org_id);
    if(candidate.status==='final'){
      return validScore(candidate.away_score)&&validScore(candidate.home_score)&&
        JSON.stringify([[away.id,Number(candidate.away_score)],[home.id,Number(candidate.home_score)]]
          .sort((a,b)=>a[0].localeCompare(b[0])))===scoresBySchool(game);
    }
    // An explicit host box score plus an independent official source may fill
    // the exact existing, entirely unscored NCAA card. Never replace a live
    // score, an existing conflicting final, a reversed fixture or an absent ID.
    const hosts=[...officialSourceHosts([review.source_url,...(review.sources||[])])]
      .filter(host=>!/(^|\.)ncaa\.(com|org)$/.test(host));
    return review.allow_exact_unscored_ncaa_card===true&&review.source_type==='official_box_score'&&
      hosts.length>=2&&candidate.status==='scheduled'&&candidate.away_score===null&&candidate.home_score===null&&
      candidate.source_url==='https://www.ncaa.com/game/'+candidate.id.split('-')[1]&&
      candidate.neutral===false&&game.neutral===false&&away.id===game.away&&home.id===game.home;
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
    history.push({id:x.id,date:x.date,away:x.away,home:x.home,away_score:x.away_score,home_score:x.home_score,
      neutral:x.neutral,source_url:x.source_url,scoreboard_team_aliases:x.scoreboard_team_aliases});
  }
  const corrected={...old,...game,id,result_disputed:false,result_resolution:review.resolution,
    result_review_note:review.review_note,result_verified_at:review.verified_at,
    result_source_game_ids:[...new Set(matches.flatMap(x=>[x.id,...(Array.isArray(x.result_source_game_ids)?x.result_source_game_ids:[])]))].sort(),
    result_source_urls:[...new Set([game.source_url,...matches.flatMap(x=>[x.source_url,
      ...(Array.isArray(x.result_source_urls)?x.result_source_urls:[])])].filter(Boolean))].sort(),
    superseded_results:[...new Map(history.map(row=>[JSON.stringify(row),row])).values()]};
  // An alias belongs to its school, not to its previous home/away slot.
  const oldAliases=Object.values(old?.scoreboard_team_aliases||{});
  const remapped={};
  for(const side of ['away','home']){
    const aliases=oldAliases.filter(alias=>alias.ncaa_org_id===review[side+'_org_id']);
    if(aliases.length===1)remapped[side]=aliases[0];
  }
  if(Object.keys(remapped).length)corrected.scoreboard_team_aliases=remapped;
  else delete corrected.scoreboard_team_aliases;
  delete corrected.result_dispute_kind;
  if(old&&old.date!==game.date){
    corrected.result_original_date=old.date;
    corrected.result_original_start_time=old.start_time;
    // A wrong-date timestamp must not imply a midnight local tipoff.
    corrected.start_time='';
  }
  const matchedIds=new Set(matches.map(x=>x.id));
  for(let i=list.length-1;i>=0;i--)if(matchedIds.has(list[i].id))list.splice(i,1);
  list.push(corrected);
  return corrected;
}

// Accept only an explicit facility in a sourced game location. A city
// (including Center Valley) or a campus by itself cannot establish a venue.
function facilityFromGameLocation(location){
  if(typeof location!=='string')return '';
  const parts=location.split(/\s*(?:[()|]|\/+| - )\s*/).map(x=>x.trim()).filter(Boolean);
  const facilities=parts.filter(x=>/^[^,;?]+ (?:arena|gym(?:nasium)?|field ?house|center|centre|pavilion|coliseum)$/i.test(x));
  if(facilities.length!==1||/\b(?:TBA|TBD|or|possible|tentative)\b/i.test(location))return '';
  return facilities[0];
}

export function rebuild(gender,previous,results,additionalTeams=[],logoCrosswalk=readOfficialLogoCrosswalk(),legacyAliases=readReviewedLegacyAliases()){
  const teams=new Map((previous.teams||[]).filter(x=>x.d3_confirmed||!/ESPN Division III basketball group 52/.test(x.identity_source||'')).map(x=>[x.id,{...x}]));
  // Only the NCAA's year-specific sponsorship roster may establish a team as
  // an officially verified current DIII program.
  for(const t of additionalTeams){
    const old=teams.get(t.id);
    teams.set(t.id,{...old,...t,d3_confirmed:true});
  }
  const byKey=new Map();
  for(const t of teams.values()){
    if(!t.membership_source||t.membership_year!==2027)continue;
    const key=identityKey(t.name);
    if(!key)continue;
    const arr=byKey.get(key)||[];
    arr.push(t.id);byKey.set(key,arr);
  }
  const bind=verifiedSchoolIdentityIndex(teams,gender,logoCrosswalk);
  const reviewedLegacy=reviewedLegacyContestIndex(gender,teams,logoCrosswalk,legacyAliases,bind);
  function reconcile(team,fromNCAA){
    const actual=bind(team,fromNCAA);
    if(actual.conflict)return {team,conflict:actual.conflict};
    if(actual.outsideRoster)return {team:{...team,d3_confirmed:false}};
    // Keep existing exact normalized-name resolution for newly fetched NCAA
    // rows. Do not apply name guesses to archived aliases.
    const key=identityKey(team.name);
    const ids=byKey.get(key)||[];
    if(actual.target){
      if(ids.length===1&&ids[0]!==actual.target.id)return {team,conflict:'NCAA scoreboard name conflicts with verified school slug'};
      return {team:{...team,...actual.target},strict:true};
    }
    if(ids.length!==1)return {team};
    const official=teams.get(ids[0]);
    if(!official)return {team};
    if(team.ncaa_org_id!=null&&team.ncaa_org_id!==official.ncaa_org_id)return {team,conflict:'Stored NCAA organization ID and existing school key disagree'};
    return {team:{...team,...official,d3_confirmed:true}};
  }
  const games=new Map((previous.games||[]).map(g=>[g.id,bindPersistedScoreboardGame(g,teams,bind,gender,reviewedLegacy)]));
  for(const result of results){
    for(const {game,teams:pair} of result.items){
      const old=games.get(game.id);
      const verified=!old?.identity_review_required&&!old?.result_disputed&&!old?.site_review_required&&
        reviewedLegacy(game,{away:pair[0],home:pair[1]});
      const resolved=verified?[verified.away,verified.home].map(({team})=>({team,strict:true})):
        pair.map(t=>reconcile(t,isNCAAScoreboardContest(game,gender)));
      if(resolved.some(x=>x.conflict)){
        const evidence=Object.fromEntries(resolved.flatMap((s,i)=>s.conflict?[[i===0?'away':'home',s.conflict]]:[]));
        for(const t of pair)if(!teams.has(t.id))teams.set(t.id,{...t,d3_confirmed:false});
        const details={...evidence,source_url:game.source_url,away:game.away,home:game.home,
          away_score:game.away_score,home_score:game.home_score,neutral:game.neutral};
        games.set(game.id,{...game,...old,identity_review_required:true,identity_review_evidence:details});
        continue;
      }
      const merged=resolved.map(x=>x.team);
      if(merged[0].id===merged[1].id)continue;
      for(const t of merged){
        const old=teams.get(t.id);
        teams.set(t.id,{...old,...t,d3_confirmed:!!(old?.d3_confirmed||t.d3_confirmed),
          name:old?.membership_source?old.name:t.name,
          conference:old?.membership_source?old.conference:(t.conference||old?.conference||''),
          slug:t.slug||old?.slug||''});
      }
      const updated=verified?applyReviewedLegacyBinding(game,verified):{...game,away:merged[0].id,home:merged[1].id};
      if(old?.status==='final'&&updated.status!=='final')continue;
      const aliases={};
      for(let i=0;i<pair.length;i++){
        const side=i===0?'away':'home';
        if(resolved[i].strict&&pair[i].id!==merged[i].id){
          aliases[side]={source_id:pair[i].id,source_slug:pair[i].slug,
            ncaa_org_id:merged[i].ncaa_org_id,source_url:NCAA_SCHOOL_INDEX};
        }else if(old?.[side]===updated[side]&&old.scoreboard_team_aliases?.[side]){
          aliases[side]=old.scoreboard_team_aliases[side];
        }
      }
      updated.scoreboard_team_aliases=Object.keys(aliases).length?aliases:undefined;
      games.set(game.id,mergeNCAAScoreboardRead(old,updated,gender));
    }
  }
  // Prior published contest rows keep their proven eligibility; merely seeing
  // another team in a DIII scoreboard never promotes a cross-division match.
  const list=[...games.values()];
  for(const g of list)g.elo_eligible=!g.identity_review_required&&!!(teams.get(g.away)?.d3_confirmed&&teams.get(g.home)?.d3_confirmed);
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
  const pairKey=g=>g.date+'|'+[g.away,g.home].sort().join('|');
  const activeEvidenceConflicts=new Set(),reciprocalFinals=new Map();
  const evidencePath=path.join(DATA,'d3-'+gender+'-first-party-final-evidence-2026-27.json');
  if(fs.existsSync(evidencePath)){
    const evidence=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
    if(evidence.division!=='d3'||evidence.gender!==gender||evidence.season!==SEASON)throw Error('Wrong DIII evidence identity');
    const org=new Map([...teams.values()].filter(t=>t.d3_confirmed&&t.membership_year===2027).map(t=>[t.ncaa_org_id,t]));
    const key=pairKey,quarantine=activeEvidenceConflicts;
    for(const c of evidence.conflicts||[]){
      const [date,a,h]=c.key||[];
      if(org.has(a)&&org.has(h))quarantine.add(date+'|'+[org.get(a).id,org.get(h).id].sort().join('|'));
    }
    for(const f of evidence.finals||[]){
      const reviewed=f.resolution==='reviewed official box score or conference result'&&['official_box_score','official_conference_result'].includes(f.source_type)&&f.review_note&&f.verified_at;
      if((!reviewed&&f.independent_school_count<2)||!org.has(f.away_org_id)||!org.has(f.home_org_id)||!validScore(f.away_score)||!validScore(f.home_score)||f.away_score===f.home_score||typeof f.neutral!=='boolean')continue;
      const a=org.get(f.away_org_id),h=org.get(f.home_org_id);
      const g={id:gender+'-official-'+f.date+'-'+a.ncaa_org_id+'-'+h.ncaa_org_id,date:f.date,away:a.id,home:h.id,status:'final',away_score:f.away_score,home_score:f.home_score,neutral:f.neutral,venue:f.venue,venue_location:f.venue_location,source_url:f.source_url,official_result_sources:f.sources,elo_eligible:true};
      const dateCorrection=reviewed&&Array.isArray(f.contest_aliases)&&
        f.contest_aliases.some(alias=>typeof alias?.source_date==='string'&&alias.source_date!==g.date);
      if(dateCorrection){
        const claimed=f.contest_aliases.filter(alias=>typeof alias?.source_date==='string'&&alias.source_date!==g.date);
        const exact=list.filter(x=>claimed.some(alias=>alias.game_id===x.id)&&
          matchesReviewedContestAlias(x,{...f,contest_aliases:claimed},g,org,teams,gender));
        // Never insert a new game or match a different same-day scorecard when
        // the review is a date correction for one named NCAA contest.
        if(exact.length===1){
          const originalKey=key(exact[0]);
          reinstateReviewedFinal(list,exact,f,g,gender);
          quarantine.delete(originalKey);quarantine.delete(key(g));
        }
        continue;
      }
      const matches=list.filter(x=>key(x)===key(g)||(reviewed&&matchesReviewedContestAlias(x,f,g,org,teams,gender)));
      if(reviewed){
        if(f.exact_existing_ncaa_game_only===true){
          const exact=matches.filter(x=>matchesReviewedExactExistingFinal(x,f,g,org,teams,gender));
          // This review can repair a verified NCAA card, never create one or
          // silently merge unrelated/competing cards when its ID is missing.
          if(exact.length!==1||matches.length!==1)continue;
          const prior=exact[0];
          if(f.allow_exact_unscored_ncaa_card===true&&list.some(other=>other!==prior&&other.date===g.date&&
             f.contest_aliases.some(alias=>{
               const away=[alias.away_id,org.get(alias.away_org_id)?.id];
               const home=[alias.home_id,org.get(alias.home_org_id)?.id];
               return (away.includes(other.away)&&home.includes(other.home))||
                 (away.includes(other.home)&&home.includes(other.away));
             })))continue;
          const witnessed=f.contest_aliases.find(alias=>alias.game_id===prior.id&&
            alias.away_id===prior.away&&alias.home_id===prior.home);
          const corrected=reinstateReviewedFinal(list,exact,f,g,gender);
          // Keep the literal NCAA team keys for subsequent primary-source
          // reads. For neutral sites, store each key by school, not by slot.
          if(witnessed){
            const aliases={...corrected.scoreboard_team_aliases};
            for(const side of ['away','home']){
              const orgId=f[side+'_org_id'];
              const oldSide=witnessed.away_org_id===orgId?'away':'home';
              const rawId=witnessed[oldSide+'_id'];
              if(rawId!==corrected[side]&&!aliases[side])aliases[side]={
                source_id:rawId,source_slug:teams.get(rawId)?.slug||rawId,
                ncaa_org_id:orgId,source_url:f.source_url
              };
            }
            if(Object.keys(aliases).length)corrected.scoreboard_team_aliases=aliases;
          }
          const duplicate=f.duplicate_school_calendar_fixture;
          delete corrected.reviewed_legacy_duplicate_fixture;
          if(duplicate?.date===g.date&&[f.away_org_id,f.home_org_id].includes(duplicate.source_owner_org_id)&&
             typeof duplicate.id==='string'&&new RegExp('^d3-'+gender+'-'+g.date+'-'+duplicate.source_owner_org_id+
               '-other-[a-z0-9]+$').test(duplicate.id)&&
             duplicate.placement===(f.neutral?'neutral':duplicate.source_owner_org_id===f.away_org_id?'away':'home')&&
             typeof duplicate.external_opponent_label==='string'&&duplicate.external_opponent_label.trim()&&
             (f.sources||[]).includes(duplicate.source_url)&&officialSourceHosts([duplicate.source_url]).size===1){
            corrected.reviewed_legacy_duplicate_fixture={...duplicate};
          }
        }else reinstateReviewedFinal(list,matches,f,g,gender);
        quarantine.delete(key(g));continue;
      }
      const pair=key(g),proof=reciprocalFinals.get(pair)||[];
      proof.push(f);reciprocalFinals.set(pair,proof);
      // Keep an independent official observation in the duplicate group, even
      // when a scoreboard row already exists. The collapse keeps the original
      // scorecard/link and both sources, not just the quarantine bit.
      const previousObservation=matches.find(x=>x.id===g.id&&x.status==='final'&&
        finalSignature(x)===finalSignature(g)&&x.source_url===g.source_url);
      if(previousObservation){
        previousObservation.official_result_sources=[...new Set([
          ...(Array.isArray(previousObservation.official_result_sources)?previousObservation.official_result_sources:[]),
          ...(Array.isArray(g.official_result_sources)?g.official_result_sources:[])])].sort();
      }else list.push(g);
    }
    for(const g of list)if(quarantine.has(key(g))){
      g.elo_eligible=false;g.result_disputed=true;g.result_dispute_kind='independent';
    }
  }
  const completionHoldPath=path.join(DATA,'d3-reviewed-completed-score-hold-2026-27.json');
  const completionHold=gender==='women'&&fs.existsSync(completionHoldPath)?
    JSON.parse(fs.readFileSync(completionHoldPath,'utf8')):null;
  applyReviewedCompletedScoreHold(gender,list,teams,completionHold);
  // Collapse same-day pair duplicates; conflicting finals are excluded.
  const collapsed=mergeDuplicateD3Scorecards(list,gender);
  list.length=0;
  list.push(...collapsed.games);
  let neutralSiteScorecardDisputesResolved=0,historicalNeutralDisputesResolved=0;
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
      if(f.neutral===true&&g.neutral!==true&&reciprocal&&isNCAAScoreboardContest(g,gender)&&g.scoreboard_neutral_reported!==false&&!g.result_resolution){
        g.original_scoreboard_neutral=g.neutral;
        g.neutral=true;
        g.site_resolution='Neutral site explicitly corroborated by both official program calendars';
        g.site_source_urls=f.official_schedule_sources;
      }
      if(clearReciprocalNeutralScorecardDispute(g,f,teams,gender,reciprocal))neutralSiteScorecardDisputesResolved++;
      if(clearHistoricalNeutralScorecardDispute(g,f,teams,gender,reciprocal,reciprocalFinals.get(pairKey(g))||[],
        activeEvidenceConflicts.has(pairKey(g))))historicalNeutralDisputesResolved++;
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
  for(const g of list){
    if(g.venue||g.result_disputed||g.site_review_required||g.identity_review_required||
       !Array.isArray(g.venue_source_urls)||!officialSourceHosts(g.venue_source_urls).size)continue;
    const facility=facilityFromGameLocation(g.venue_location);
    if(facility){
      g.venue=facility;
      g.venue_method='explicit facility in official game location';
    }
  }
  // Official cross-division finals update only one exact existing NCAA card.
  // Apply after school/scoreboard reconciliation and before the rating replay.
  const externalReviewPath=path.join(DATA,'d3-reviewed-external-results-2026-27.json');
  const reviewedExternalFinals=fs.existsSync(externalReviewPath)?
    applyReviewedExternalD3Results(gender,list,teams,JSON.parse(fs.readFileSync(externalReviewPath,'utf8'))):0;
  const postponedReviewPath=path.join(DATA,'d3-reviewed-postponements-2026-27.json');
  const reviewedPostponements=fs.existsSync(postponedReviewPath)?
    applyReviewedD3Postponements(gender,list,teams,JSON.parse(fs.readFileSync(postponedReviewPath,'utf8'))):0;
  // Retain referenced raw identities for future evidence validation, but omit
  // fully reconciled, unreferenced alias rows from the published team directory.
  const referenced=new Set(list.flatMap(g=>[g.away,g.home]));
  const reconciledAliases=new Map();
  for(const g of list)for(const [side,evidence] of Object.entries(g.scoreboard_team_aliases||{})){
    const canonical=teams.get(g[side]);
    if(!canonical||canonical.ncaa_org_id!==evidence.ncaa_org_id||!evidence.source_id||evidence.source_id===canonical.id)continue;
    const ids=reconciledAliases.get(evidence.source_id)||new Set();
    ids.add(canonical.id);reconciledAliases.set(evidence.source_id,ids);
  }
  let removedAliases=0;
  for(const [alias,ids] of reconciledAliases){
    if(ids.size!==1||referenced.has(alias))continue;
    const raw=teams.get(alias);
    if(!raw||raw.d3_confirmed||raw.membership_source)continue;
    const canonical=teams.get([...ids][0]);
    const proof=bind(raw,true);
    if(proof.target?.id!==canonical.id||proof.conflict)continue;
    teams.delete(alias);removedAliases++;
  }
  const reviewedFixturePath=path.join(DATA,'d3-reviewed-duplicate-fixtures-2026-27.json');
  const reviewedFixtureDuplicates=attachReviewedD3FixtureDuplicates(gender,list,teams,fs.existsSync(reviewedFixturePath)?
    JSON.parse(fs.readFileSync(reviewedFixturePath,'utf8')):null);
  const rated=rating(teams,list);
  const errors=results.filter(x=>x.error).map(x=>({date:x.date,error:x.error}));
  const scanned=results.filter(x=>!x.error).map(x=>x.date);
  const validFixtures=list.filter(g=>g.status!=='unverified').length;
  return {schema_version:1,division:'d3',gender,season:SEASON,starting_elo:1500,
    as_of:new Date().toISOString(),source:'NCAA DIII official scoreboard; mirror only if official unavailable',
    model:{k:K,home_elo_edge:HOME,status:'Provisional parameters; no DIII historical calibration claimed'},
    coverage:{discovered_teams:teams.size,confirmed_d3_teams:[...teams.values()].filter(t=>t.d3_confirmed).length,
      published_games:list.length,valid_fixtures:validFixtures,eligible_finals:rated,
      reviewed_external_finals:reviewedExternalFinals,
      reviewed_postponements:reviewedPostponements,
      reviewed_fixture_duplicates:reviewedFixtureDuplicates,
      duplicate_scorecards_collapsed:collapsed.duplicates,competing_same_day_results:collapsed.conflicts,
      scoreboard_identity_review_required:list.filter(g=>g.identity_review_required).length,
      neutral_site_scorecard_disputes_resolved:neutralSiteScorecardDisputesResolved,
      historical_neutral_scorecard_disputes_resolved:historicalNeutralDisputesResolved,
      scanned_days:scanned.length,failed_days:errors,
      historical_scoreboard_replays:results.filter(r=>r.historical_replay).map(r=>({date:r.date,finals:r.items.filter(x=>x.game.status==='final').length})),
      reconciled_scoreboard_aliases:reconciledAliases.size,
      unreferenced_alias_rows_removed:removedAliases,
      full_school_calendar_audit:false,
      membership_certified:false,
      note:'Games are not a complete school-by-school schedule. Only both explicitly DIII-confirmed opponents enter Elo.'},
    teams:[...teams.values()].sort((a,b)=>a.name.localeCompare(b.name)),
    games:list.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))};
}
// Publisher-side logo identity is taken only from an NCAA-index source whose
// organization IDs match this year's NCAA sponsorship directory. This prevents
// every nightly refresh from wiping the web site's restored authentic crests.
function readOfficialLogoCrosswalk(){
 const file=path.join(DATA,'d3-verified-logo-slugs-2026-27.json');
 if(!fs.existsSync(file))return null;
 const source=JSON.parse(fs.readFileSync(file,'utf8'));
 if(source.source!==NCAA_SCHOOL_INDEX||
    source.matching!=='exact_normalized_school_name_only'||
    !source.schools||Object.keys(source.schools).length!==source.verified_logo_slugs||
    source.verified_logo_slugs<250)throw Error('NCAA logo crosswalk identity is not certified');
 return source;
}
function applyOfficialLogoCrosswalk(teams){
 const source=readOfficialLogoCrosswalk();
 if(!source)return {matched:0,unmatched:teams.length};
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
        // Keep both exact-ID observations so source disagreements reach the
        // scorecard quarantine, instead of dropping the pinned source here.
        const current=results[old];
        results[old]={...(current.error?pinned:current),historical_replay:true,
          items:[...pinned.items,...current.items]};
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
    ' Elo finals; '+successful+'/'+results.length+' days read; '+next.coverage.failed_days.length+' failed days');
}
function selftestReviewedLegacyAliases(){
  const oldKey='legacy-tech',orgId=9001,hostId=9002,gameId='men-690001',date='2026-11-07';
  const member=(id,name,oid)=>({id,slug:'',name,ncaa_org_id:oid,d3_confirmed:true,membership_year:2027,
    membership_source:officialRosterUrl('men')});
  const canonical=member('current-college-of-technology','Current College of Technology',orgId);
  const host=member('actual-home-college','Actual Home College',hostId);
  const raw={id:oldKey,slug:oldKey,name:'Legacy Tech',d3_confirmed:false};
  const contest={id:gameId,date,away:oldKey,home:host.id,away_score:72,home_score:69,neutral:false,status:'final',
    source_provider:'NCAA GraphQL',source_url:'https://www.ncaa.com/game/690001'};
  const register={schema_version:1,division:'d3',season:SEASON,school_index_source:NCAA_SCHOOL_INDEX,reviewed_at:'2026-12-09',
    schools:{[oldKey]:{org_id:orgId,ncaa_index_name:'Legacy Tech',
      ncaa_directory_url:'https://web3.ncaa.org/directory/orgDetail?id='+orgId}},
    contests:{[gameId]:{date,away_id:oldKey,home_id:host.id,away_org_id:orgId,home_org_id:hostId,
      away_score:72,home_score:69,neutral:false,school_source_org_id:hostId,school_source_url:'https://example.edu/athletics/results'}}};
  const previous={teams:[raw,canonical,host],games:[contest]},input={date,items:[{game:contest,teams:[raw,host]}]};
  const run=(p=previous,results=[],proof=register,logos=null)=>rebuild('men',p,results,[],logos,proof);
  const recovered=run();
  const result=recovered.games.find(g=>g.id===gameId);
  assert.equal(recovered.coverage.eligible_finals,1);
  assert.equal(result.away,canonical.id);
  assert.equal(result.home,host.id);
  assert.equal(result.away_score,72);
  assert.equal(result.source_url,contest.source_url);
  assert.equal(result.scoreboard_team_aliases.away.source_id,oldKey);
  assert.equal(result.legacy_scoreboard_identity_review.school_result_url,'https://example.edu/athletics/results');
  assert.equal(run({teams:[raw,canonical,host],games:[]},[input]).coverage.eligible_finals,1);
  assert.equal(run(recovered,[input]).coverage.eligible_finals,1);
  const rawHost={id:'archived-home-college',slug:'archived-home-college',name:'Old abbreviation'};
  const aliasHostInput={date,items:[{game:{...contest,home:rawHost.id},teams:[raw,rawHost]}]};
  const approvedHostAlias={...register,contests:{[gameId]:{...register.contests[gameId],home_scoreboard_key:rawHost.id}}};
  assert.equal(run(recovered,[aliasHostInput],approvedHostAlias).coverage.eligible_finals,1);
  assert.equal(run(recovered,[aliasHostInput]).coverage.eligible_finals,0);
  assert.equal(run({teams:[raw,canonical,host],games:[{...contest,id:'men-690002'}]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[raw,canonical,host],games:[{...contest,away_score:71}]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[raw,canonical,host],games:[{...contest,site_review_required:true}]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[raw,canonical,host],games:[{...contest,neutral:true}]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[{...raw,slug:''},canonical,host],games:[contest]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[{...raw,ncaa_org_id:hostId},canonical,host],games:[contest]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[raw,canonical,{...host,membership_year:2026}],games:[contest]}).coverage.eligible_finals,0);
  assert.equal(run({teams:[raw,canonical,{...canonical,id:'other-current-roster-key'},host],games:[contest]}).coverage.eligible_finals,0);
  assert.equal(run(previous,[],register,{schools:{[hostId]:{slug:oldKey,source:NCAA_SCHOOL_INDEX,match:'exact_normalized_name'}}})
    .games.find(g=>g.id===gameId).identity_review_required,true);
  const opposing={...input,items:[{game:{...contest,away_score:71},teams:[raw,host]}]};
  const held=run(recovered,[opposing]).games.find(g=>g.id===gameId);
  assert.equal(held.result_disputed,true);
  assert.equal(held.elo_eligible,false);
  assert.equal(held.away_score,72);
  const noRegister=run(recovered,[],null).games.find(g=>g.id===gameId);
  assert.equal(noRegister.identity_review_required,true);
  assert.equal(noRegister.elo_eligible,false);
}

function selftestReviewedCompletedScoreHold(){
  const file=path.join(DATA,'d3-reviewed-completed-score-hold-2026-27.json');
  if(!fs.existsSync(file))return; // General test callers may have no season inputs.
  const {resolution,...hold}=JSON.parse(fs.readFileSync(file,'utf8')),source='https://www.ncaa.com/game/6669399';
  const team=(id,org)=>({id,ncaa_org_id:org,d3_confirmed:true,membership_year:2027,membership_source:officialRosterUrl('women')});
  const away=team('farmingdale-state-college',27892),home=team('st-joseph-s-university-ny-brooklyn',30072);
  const raw={id:'st-josephs-brkln',slug:'st-josephs-brkln'};
  const teams=new Map([away,home,raw].map(t=>[t.id,t]));
  const prior={id:hold.game_id,date:hold.date,away:away.id,home:raw.id,source_url:source,status:'live',
    away_score:80,home_score:64,neutral:false,pred_home_pct:30,elo_eligible:true};
  const alternate={...prior,id:'alternate-exact-card',home:home.id,status:'final',away_score:81,
    site_review_required:true,site_review_evidence:{neutral:true}};
  const unrelated={...prior,id:'women-6667484',date:'2026-11-21'};
  const live=[{...prior},alternate,unrelated];
  assert(applyReviewedCompletedScoreHold('women',live,teams,hold));
  assert.equal(live.length,2);
  const exact=live[0];
  assert.equal(exact.id,prior.id);
  assert.equal(exact.source_url,source);
  assert.equal(exact.status,'completed_score_review');
  assert.equal(exact.venue,'The Hill Center');
  assert.equal(exact.home,home.id);
  assert.deepEqual([exact.away_score,exact.home_score],[null,null]);
  assert.equal(exact.pred_home_pct,undefined);
  assert.equal(exact.elo_eligible,false);
  assert.equal(exact.completed_score_review.claims.length,3);
  assert.equal(exact.site_review_required,true);
  assert.equal(unrelated.status,'live');
  assert(!applyReviewedCompletedScoreHold('women',[{...prior,date:'2026-12-09'}],teams,hold));
  assert(!applyReviewedCompletedScoreHold('women',[{...prior,source_url:'https://www.ncaa.com/game/6667484'}],teams,hold));
  assert(!applyReviewedCompletedScoreHold('women',[{...prior,away:home.id,home:away.id}],teams,hold));
  assert(!applyReviewedCompletedScoreHold('men',[prior],teams,hold));
  const alreadyFinal=[{...prior,status:'final',away_score:81}];
  assert(applyReviewedCompletedScoreHold('women',alreadyFinal,teams,hold));
  assert.equal(alreadyFinal[0].away_score,null);
  const withoutReport={...hold,claims:hold.claims.slice(0,2)};
  assert.throws(()=>applyReviewedCompletedScoreHold('women',[prior],teams,withoutReport));
  if(!resolution)return;
  const adjudication={...hold,resolution};
  const resolved=[{...prior},{...alternate,site_review_required:false},unrelated];
  assert(applyReviewedCompletedScoreHold('women',resolved,teams,adjudication));
  const [corrected,other]=resolved;
  assert.equal(other,unrelated);
  assert.deepEqual([corrected.id,corrected.date,corrected.away,corrected.home,corrected.status,corrected.away_score,
    corrected.home_score,corrected.neutral,corrected.venue,corrected.venue_location,corrected.conference_game],
    [prior.id,prior.date,away.id,home.id,'final',81,64,false,'The Hill Center','Brooklyn, NY',true]);
  assert.equal(corrected.source_url,source);
  assert.equal(corrected.result_disputed,false);
  assert.equal(corrected.result_dispute_kind,undefined);
  assert.equal(corrected.elo_eligible,true);
  assert.equal(corrected.result_resolution,FARMINGDALE_REPLAY_RESOLUTION);
  assert.deepEqual(corrected.official_replay_review,resolution);
  assert.deepEqual(corrected.official_result_sources,[resolution.source_url,resolution.host_recap_url]);
  assert.equal(corrected.completed_score_review.resolved_at,resolution.verified_at);
  assert.deepEqual(corrected.completed_score_review.claims,hold.claims);
  assert.deepEqual(corrected.completed_score_review.duplicate_school_calendar_fixture,hold.duplicate_school_calendar_fixture);
  assert(corrected.superseded_results.some(g=>g.status==='live'&&g.away_score===80&&g.home_score===64));
  assert.equal(mergeNCAAScoreboardRead(corrected,prior,'women'),corrected);
  const badFinal=mergeNCAAScoreboardRead(corrected,{...prior,status:'final',
    home:home.id,source_provider:'NCAA GraphQL'},'women');
  assert.equal(badFinal.away_score,81);
  assert.equal(badFinal.result_disputed,false);
  assert.equal(badFinal.scoreboard_disagreements.at(-1).away_score,80);
  const historyCount=corrected.superseded_results.length;
  assert(applyReviewedCompletedScoreHold('women',resolved,teams,adjudication));
  assert.equal(corrected.superseded_results.length,historyCount);
  for(const blocked of [{...alternate},{...prior,identity_review_required:true}]){
    const list=[{...prior},blocked];
    assert(applyReviewedCompletedScoreHold('women',list,teams,adjudication));
    assert.equal(list[0].elo_eligible,false);
    assert.equal(list[0].status,'completed_score_review');
  }
  for(const tampered of [{away_score:80},{replay_final_clock:'1:32'},{source_url:'https://vcloud.hudl.com/broadcast/embed/4803094'}])
    assert.throws(()=>applyReviewedCompletedScoreHold('women',[{...prior}],teams,
      {...hold,resolution:{...resolution,...tampered}}),/exact final arena scoreboard evidence/);
}

function selftest(){
  for(const [location,expected] of [
    ['Center Valley, Pa.',''],['Brooklyn, NY',''],['University Heights, OH - John Carroll University',''],
    ['Tacoma, Wash. (Olson Gymnasium)','Olson Gymnasium'],['/ Marts Center','Marts Center'],
    ['Kern Center | Milwaukee, WI','Kern Center'],['A Arena / B Gym',''],['TBD Arena',''],
    ['Indianola, IA // Cowles Fieldhouse','Cowles Fieldhouse']
  ])assert.equal(facilityFromGameLocation(location),expected);
  selftestReviewedCompletedScoreHold();
  selftestReviewedLegacyAliases();
  const scopedAway={id:'reviewed-away',ncaa_org_id:701};
  const scopedHome={id:'reviewed-home',ncaa_org_id:702};
  const scopedOrg=new Map([[701,scopedAway],[702,scopedHome]]),scopedTeams=new Map([
    [scopedAway.id,scopedAway],[scopedHome.id,scopedHome],['literal-home',{id:'literal-home'}]]);
  const grade={id:'women-990007',date:'2026-12-09',away:scopedAway.id,home:scopedHome.id,
    status:'final',away_score:54,home_score:62,neutral:false};
  const pending={...grade,home:'literal-home',status:'scheduled',away_score:null,home_score:null,
    source_url:'https://www.ncaa.com/game/990007',source_provider:'NCAA GraphQL'};
  const box={source_type:'official_box_score',source_url:'https://host.edu/boxscore',allow_exact_unscored_ncaa_card:true,
    sources:['https://host.edu/boxscore','https://away.edu/recap'],
    contest_aliases:[{game_id:pending.id,away_id:pending.away,home_id:pending.home,away_org_id:701,home_org_id:702}]};
  const won=(row,proof=box)=>matchesReviewedExactExistingFinal(row,proof,grade,scopedOrg,scopedTeams,'women');
  assert.equal(won(pending),true);
  for(const change of [{id:'women-990008'},{date:'2026-12-10'},{status:'live'},{away_score:41},{neutral:true},
    {source_url:'https://www.ncaa.com/game/990008'},{away:pending.home,home:pending.away},{result_disputed:true},
    {status:'final',away_score:53,home_score:62}]){
    assert.equal(won({...pending,...change}),false);
  }
  assert.equal(won(pending,{...box,allow_exact_unscored_ncaa_card:false}),false);
  assert.equal(won(pending,{...box,sources:['https://ncaa.com/game/990007','https://web3.ncaa.org/directory']}),false);
  assert.equal(won({...pending,status:'final',away_score:54,home_score:62}),true);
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
  const oldAlias={source_id:raw.home,ncaa_org_id:215};
  const originalRoles={...raw,scoreboard_team_aliases:{home:oldAlias}};
  const roleFix={...revised,home:revised.away,away:revised.home,away_score:revised.home_score,home_score:revised.away_score};
  const flipped=reinstateReviewedFinal([originalRoles],[originalRoles],{...review,away_org_id:215,home_org_id:569},roleFix,'men');
  assert.deepEqual(flipped.scoreboard_team_aliases,{away:oldAlias});
  assert.deepEqual(flipped.superseded_results[0].scoreboard_team_aliases,{home:oldAlias});
  assert.deepEqual(flipped.result_source_urls,[raw.source_url,roleFix.source_url].sort());
  const scheduled={...originalRoles,status:'scheduled',away_score:null,home_score:null};
  const completed=reinstateReviewedFinal([scheduled],[scheduled],{...review,away_org_id:569,home_org_id:215},revised,'men');
  assert.equal(completed.id,scheduled.id);
  assert.deepEqual(completed.result_source_urls,[scheduled.source_url,revised.source_url].sort());
  const rolloverReview={...review,away_org_id:569,home_org_id:215,
    contest_aliases:[{...review.contest_aliases[0],source_date:raw.date}]};
  const shifted={...revised,date:'2026-12-09',away_score:raw.away_score,home_score:raw.home_score};
  assert.equal(matchesReviewedContestAlias(raw,rolloverReview,shifted,org,schools,'men'),true);
  assert.equal(matchesReviewedContestAlias(raw,review,shifted,org,schools,'men'),false);
  assert.equal(matchesReviewedContestAlias(raw,rolloverReview,{...shifted,date:'2026-12-10'},org,schools,'men'),false);
  assert.equal(matchesReviewedContestAlias({...raw,away_score:65},rolloverReview,shifted,org,schools,'men'),false);
  assert.equal(matchesReviewedContestAlias({...raw,status:'live'},rolloverReview,shifted,org,schools,'men'),false);
  const correctedDate=reinstateReviewedFinal([raw],[raw],rolloverReview,shifted,'men');
  assert.equal(correctedDate.id,raw.id);
  assert.equal(correctedDate.date,shifted.date);
  assert.equal(correctedDate.result_original_date,raw.date);
  assert.equal(correctedDate.start_time,'');
  assert.equal(correctedDate.superseded_results[0].date,raw.date);
  const rosterTeam=(id,name,ncaa_org_id)=>({id,name,ncaa_org_id,d3_confirmed:true,
    membership_year:2027,membership_source:officialRosterUrl('women')});
  const wash=rosterTeam('washington-university-in-st-louis','Washington University in St. Louis',755);
  const emu=rosterTeam('eastern-mennonite-university','Eastern Mennonite University',203);
  const lookupRow=slug=>({slug,source:NCAA_SCHOOL_INDEX,match:'exact_normalized_name'});
  const schoolIndex={schools:{755:lookupRow('washington-st-louis'),203:lookupRow('east-mennonite')}};
  const rawEMU={...short('east-mennonite','East. Mennonite'),slug:'east-mennonite'};
  const rawWash={...short('washington-st-louis','WashU'),slug:'washington-st-louis'};
  const sourceDate='2026-12-08';
  const archived={id:'women-6670001',date:sourceDate,away:rawEMU.id,home:rawWash.id,status:'final',
    away_score:68,home_score:74,neutral:false,source_url:'https://www.ncaa.com/game/6670001',source_provider:'NCAA scoreboard mirror'};
  const sameFixture={...archived,id:'women-6670002',away:emu.id,home:wash.id,source_url:'https://www.ncaa.com/game/6670002'};
  const nextDay={...archived,id:'women-6670003',date:'2026-12-09',source_url:'https://www.ncaa.com/game/6670003'};
  const baseline={teams:[wash,emu,rawEMU,rawWash],games:[archived,nextDay]};
  const imported=rebuild('women',baseline,[{date:sourceDate,items:[{game:sameFixture,teams:[rawEMU,rawWash]}]}],[],schoolIndex);
  assert.equal(imported.games.length,2);
  const joined=imported.games.find(g=>g.date===sourceDate);
  assert.deepEqual([joined.away,joined.home],[emu.id,wash.id]);
  assert.deepEqual(joined.result_source_game_ids,[archived.id,sameFixture.id]);
  assert.equal(joined.scoreboard_team_aliases.home.ncaa_org_id,755);
  assert.equal(joined.superseded_results[0].source_url,sameFixture.source_url);
  assert.equal(imported.coverage.duplicate_scorecards_collapsed,1);
  assert.equal(imported.coverage.eligible_finals,2);
  assert.equal(imported.coverage.reconciled_scoreboard_aliases,2);
  assert.equal(imported.coverage.unreferenced_alias_rows_removed,2);
  assert.equal(imported.teams.some(t=>t.id===rawEMU.id||t.id===rawWash.id),false);
  const retained=rebuild('women',{...baseline,games:[archived,{...nextDay,home:'unmatched-school'}]},[],[],schoolIndex);
  assert.equal(retained.teams.some(t=>t.id===rawEMU.id),true);
  const claimsConflict={...rawEMU,ncaa_org_id:755};
  const ambiguousCrosswalk={schools:{...schoolIndex.schools,406:lookupRow('east-mennonite')}};
  const index=verifiedSchoolIdentityIndex(new Map(baseline.teams.map(t=>[t.id,t])),'women',schoolIndex);
  assert.equal(index(rawEMU,true).target.id,emu.id);
  assert.equal(index({...rawEMU,slug:''},true).target,undefined);
  assert.equal(index(rawEMU,false).target,undefined);
  assert.match(index(claimsConflict,true).conflict,/Stored NCAA organization/);
  assert.match(index({...rawEMU,slug:rawWash.slug,id:emu.id},true).conflict,/member key and school slug/);
  assert.match(index({...rawEMU,slug:rawWash.slug},true).conflict,/scoreboard key and school slug/);
  assert.match(verifiedSchoolIdentityIndex(new Map(baseline.teams.map(t=>[t.id,t])),'women',ambiguousCrosswalk)(rawEMU,true).conflict,/multiple organization IDs/);
  const wrongEdition=rebuild('men',baseline,[],[],schoolIndex);
  assert.equal(wrongEdition.games.find(g=>g.id===archived.id).away,rawEMU.id);
  const uncertain=rebuild('women',{...baseline,teams:[wash,emu,claimsConflict,rawWash]},[],[],schoolIndex);
  assert.equal(uncertain.games.find(g=>g.id===archived.id).identity_review_required,true);
  assert.equal(uncertain.coverage.eligible_finals,0);
  const officialURLs=['https://example.org/confirmed-home-box','https://example.org/confirmed-away-box'];
  const disagree=rebuild('women',{...baseline,games:[archived,{...sameFixture,home_score:72,official_result_sources:officialURLs}]},
    [],[],schoolIndex);
  assert.equal(disagree.games.length,1);
  assert.equal(disagree.coverage.competing_same_day_results,1);
  assert.equal(disagree.games[0].result_disputed,true);
  assert.equal(disagree.games[0].superseded_results[0].home_score,72);
  assert.deepEqual(disagree.games[0].official_result_sources,officialURLs.slice().sort());
  assert.deepEqual(disagree.games[0].superseded_results[0].official_result_sources,officialURLs);
  assert.equal(disagree.coverage.eligible_finals,0);
  const neutral=rebuild('women',{...baseline,games:[{...archived,neutral:true},
    {...sameFixture,home:emu.id,away:wash.id,home_score:68,away_score:74,neutral:true}]},[],[],schoolIndex);
  assert.equal(neutral.games.length,1);
  assert.equal(neutral.coverage.competing_same_day_results,0);
  assert.equal(neutral.coverage.eligible_finals,1);
  const exactRoster=new Map([[emu.id,emu],[wash.id,wash]]);
  const sourceHosts={neutral:true,official_schedule_sources:officialURLs};
  const canonical={...sameFixture,elo_eligible:true};
  const alternate={...canonical,id:'women-6670003',neutral:true,source_url:officialURLs[0]};
  const siteOnly=mergeDuplicateD3Scorecards([canonical,alternate],'women').games[0];
  assert.equal(siteOnly.result_dispute_kind,'site-only');
  assert.equal(clearReciprocalNeutralScorecardDispute(siteOnly,sourceHosts,exactRoster,'women',true),false);
  siteOnly.neutral=true;
  assert.equal(clearReciprocalNeutralScorecardDispute(siteOnly,sourceHosts,exactRoster,'women',false),false);
  assert.equal(clearReciprocalNeutralScorecardDispute(siteOnly,sourceHosts,exactRoster,'men',true),false);
  const scoreConflict=mergeDuplicateD3Scorecards([canonical,{...alternate,home_score:72}],'women').games[0];
  scoreConflict.neutral=true;
  assert.equal(scoreConflict.result_dispute_kind,'score');
  assert.equal(clearReciprocalNeutralScorecardDispute(scoreConflict,sourceHosts,exactRoster,'women',true),false);
  const priorConflict=mergeDuplicateD3Scorecards([{...canonical,result_disputed:true},alternate],'women').games[0];
  priorConflict.neutral=true;
  assert.equal(priorConflict.result_dispute_kind,'independent');
  assert.equal(clearReciprocalNeutralScorecardDispute(priorConflict,sourceHosts,exactRoster,'women',true),false);
  const badHistory={...siteOnly,superseded_results:[{...siteOnly.superseded_results[0],home_score:100}]};
  assert.equal(clearReciprocalNeutralScorecardDispute(badHistory,sourceHosts,exactRoster,'women',true),false);
  const unknownIdentity={...siteOnly,identity_review_required:true};
  assert.equal(clearReciprocalNeutralScorecardDispute(unknownIdentity,sourceHosts,exactRoster,'women',true),false);
  assert.equal(clearReciprocalNeutralScorecardDispute(siteOnly,sourceHosts,exactRoster,'women',true),true);
  assert.equal(siteOnly.elo_eligible,true);
  assert.equal(siteOnly.result_disputed,false);
  assert.equal(siteOnly.superseded_results[0].source_url,alternate.source_url);
  assert.deepEqual(siteOnly.result_dispute_cleared_by.source_urls,officialURLs);
  const resultSources=['https://awaycollege.example/schedule','https://homecollege.example/schedule'];
  const legacy={...canonical,neutral:true,result_disputed:true,result_dispute_kind:'independent',elo_eligible:false,
    original_scoreboard_neutral:false,superseded_results:[
      {...alternate,date:canonical.date,neutral:true,official_result_sources:resultSources}
    ]};
  const legacyFixture={neutral:true,source_kind:'official_school',official_schedule_sources:resultSources};
  const legacyResult={date:canonical.date,away_org_id:755,home_org_id:203,away_score:74,home_score:68,neutral:true,
    independent_school_count:2,sources:resultSources};
  const attempt=(candidate=legacy,fixture=legacyFixture,observations=[legacyResult],active=false,reciprocal=true)=>
    clearHistoricalNeutralScorecardDispute(candidate,fixture,exactRoster,'women',reciprocal,observations,active);
  assert.equal(attempt({...legacy},legacyFixture,[legacyResult],true),false);
  assert.equal(attempt({...legacy},legacyFixture,[legacyResult],false,false),false);
  assert.equal(attempt({...legacy},legacyFixture,[legacyResult,legacyResult]),false);
  assert.equal(attempt({...legacy,original_scoreboard_neutral:undefined}),false);
  assert.equal(attempt({...legacy,identity_review_required:true}),false);
  assert.equal(attempt({...legacy,superseded_results:[{...legacy.superseded_results[0],home_score:100}]}),false);
  assert.equal(attempt({...legacy,superseded_results:[]}),false);
  assert.equal(attempt({...legacy},legacyFixture,[{...legacyResult,away_score:79}]),false);
  assert.equal(attempt({...legacy},legacyFixture,[{...legacyResult,home_org_id:219}]),false);
  assert.equal(attempt({...legacy},legacyFixture,[{...legacyResult,neutral:false}]),false);
  assert.equal(attempt({...legacy},legacyFixture,[{...legacyResult,sources:[
    'https://homecollege.example/schedule','https://www.homecollege.example/recap']}]),false);
  const restored={...legacy};
  assert.equal(attempt(restored),true);
  assert.equal(restored.elo_eligible,true);
  assert.equal(restored.result_disputed,false);
  assert(!restored.result_dispute_kind);
  assert.deepEqual(restored.superseded_results,legacy.superseded_results);
  assert.equal(restored.result_dispute_cleared_by.previous_kind,'independent');
  assert.deepEqual(restored.result_dispute_cleared_by.official_result_sources,resultSources);
  assert.deepEqual(restored.result_dispute_cleared_by.source_urls,resultSources);
  const urlVars=(g,d)=>JSON.parse(new URL(ncaaScoreboardUrl(g,d)).searchParams.get('variables'));
  assert.deepEqual(urlVars('women','2026-12-08'),{sportCode:'WBB',division:3,seasonYear:2026,contestDate:'2026/12/08'});
  assert.deepEqual(urlVars('men','2027-01-09'),{sportCode:'MBB',division:3,seasonYear:2026,contestDate:'2027/01/09'});
  assert.equal(urlVars('women','2027-02-06').seasonYear,2026);
  // These fields/roles match measured NCAA GraphQL output for Dec. 8.
  const primaryRaw={contestId:6671457,url:'/game/6671457',gameState:'F',startTime:'15:00',
    startTimeEpoch:1796760000,hasStartTime:true,teams:[
      {isHome:true,seoname:'rochester-inst',nameShort:'RIT',score:72},
      {isHome:false,seoname:'union-ny',nameShort:'Union (NY)',score:78}
    ]};
  const prim=gameRecord(primaryRaw,'2026-12-08','men','NCAA GraphQL').game;
  assert.deepEqual([prim.id,prim.status,prim.away,prim.away_score,prim.home,prim.home_score,prim.start_time],
    ['men-6671457','final','union-ny',78,'rochester-inst',72,'3:00 PM ET']);
  assert.equal(prim.scoreboard_neutral_reported,undefined);
  assert.equal(gameRecord({...primaryRaw,hasStartTime:false},'2026-12-08','men','NCAA GraphQL').game.start_time,'');
  const explicitNeutral={...prim,neutral:true,scoreboard_neutral_reported:true,source_provider:'NCAA scoreboard mirror'};
  assert.equal(mergeNCAAScoreboardRead(explicitNeutral,prim,'men').neutral,true);
  const sameSchoolCanonical={...prim,away:'union-college-new-york',
    scoreboard_team_aliases:{away:{source_id:prim.away,ncaa_org_id:727}}};
  assert.equal(mergeNCAAScoreboardRead(prim,sameSchoolCanonical,'men').result_disputed,undefined);
  assert.equal(mergeNCAAScoreboardRead(prim,sameSchoolCanonical,'men').away,sameSchoolCanonical.away);
  assert.equal(mergeNCAAScoreboardRead(prim,{...sameSchoolCanonical,away_score:74},'men').scoreboard_disagreements[0].reason,
    'different team-bound scores');
  const conflicting={...prim,away_score:77,source_provider:'NCAA scoreboard mirror'};
  const both=mergeNCAAScoreboardRead(conflicting,prim,'men');
  assert.equal(both.away_score,77);
  assert.equal(both.result_disputed,true);
  assert.equal(both.scoreboard_disagreements[0].away_score,78);
  assert.equal(mergeNCAAScoreboardRead(both,prim,'men').scoreboard_disagreements.length,1);
  assert.equal(mergeNCAAScoreboardRead(prim,{...conflicting,date:'2026-12-09'},'men').scoreboard_disagreements[0].reason,'different dates');
  assert.equal(mergeNCAAScoreboardRead(prim,{...conflicting,home:'unbound-other-team'},'men').scoreboard_disagreements[0].reason,'different schools');
  assert.equal(mergeNCAAScoreboardRead(explicitNeutral,{...prim,scoreboard_neutral_reported:false},'men').result_disputed,true);
  const adjudicated={...conflicting,result_resolution:'reviewed official box score or conference result',result_disputed:false};
  const retainedReview=mergeNCAAScoreboardRead(adjudicated,prim,'men');
  assert.equal(retainedReview.result_disputed,false);
  assert.equal(retainedReview.away_score,77);
  assert.equal(retainedReview.scoreboard_disagreements[0].away_score,78);
  console.log('DIII NCAA season-start, source conflict, Elo and reviewed reconciliation tests passed');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.includes('--test'))selftest();
  else for(const gender of ['men','women'])await run(gender,process.argv.includes('--deep'));
}
