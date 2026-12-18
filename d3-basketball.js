(()=>{'use strict';
const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gender=document.body.dataset.gender,own=gender==='women'?'d3-womens-basketball.html':'d3-mens-basketball.html';
const state={data:null,teams:new Map(),form:null,fixtureData:null,fixtureFetchedAt:0,logoOverlay:null,logoFetchedAt:0,logoRequest:null},pct=t=>(t.w||0)+(t.l||0)?Math.round(1000*t.w/(t.w+t.l))/10:0;
const teamLink=t=>own+'?team='+encodeURIComponent(t.id);
const radioEvidenceUrl=u=>typeof u==='string'&&/^https:\/\/[^\s"'<>]+$/i.test(u)?u:'';
const radioText=v=>typeof v==='string'?v.trim():'';
const radioMetadata=f=>radioText(f.radio_as_posted)&&radioEvidenceUrl(f.radio_source_url||f.source_url)?
 {radio_as_posted:radioText(f.radio_as_posted),radio_source_url:radioEvidenceUrl(f.radio_source_url||f.source_url)}:{};
function verifiedTeamRadio(entries,id){
 const valid=(Array.isArray(entries)?entries:[]).filter(e=>{
  if(!e||e.division!=='III'||e.gender!==gender||e.team_id!==id||
    !['AM/FM','Digital audio'].includes(e.medium)||!radioText(e.label)||!radioText(e.scope)||!radioEvidenceUrl(e.source_url))return false;
  const scoped=e.game_id!==undefined||e.game_date!==undefined||e.opponent_team_id!==undefined;
  return !scoped||(/^202[67]-\d{2}-\d{2}$/.test(e.game_date||'')&&
   /^[a-z0-9-]+$/i.test(e.game_id||'')&&/^[a-z0-9-]+$/i.test(e.opponent_team_id||'')&&e.opponent_team_id!==id);
 });
 const seen=new Set();
 return valid.filter(e=>{const k=[e.medium,e.label,e.game_id,e.game_date,e.source_url].join('|');if(seen.has(k))return false;seen.add(k);return true;});
}
const sourceAnchor=(label,url)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
function radioAnchor(e){
 const listen=radioEvidenceUrl(e.listen_url), source=radioEvidenceUrl(e.source_url);
 if(!source)return '';
 return sourceAnchor(e.label,listen||source)+(listen&&listen!==source?' · '+sourceAnchor('Source',source):'');
}
function gameRadioMarkup(g){
 if(!/^(?:scheduled|live|final)$/.test(g.status||'')||/cancel|postpon|suspend/i.test(g.status_detail||''))return '';
 const ids=new Set([g.id,g.official_radio_fixture_id].filter(Boolean).map(String));
 const {radio_as_posted:label,radio_source_url:url}=radioMetadata(g);
 const shown=new Set(),exact=[],teamRefs=[];
 for(const [team,opponent] of [[g.away,g.home],[g.home,g.away]]){
  if(!state.teams.has(team))continue;
  for(const e of verifiedTeamRadio(state.radioEntries,team)){
   if(e.game_id&&(!ids.has(e.game_id)||e.opponent_team_id!==opponent||e.game_date!==g.date))continue;
   const key=[e.label,e.source_url,e.listen_url,e.game_id].join('|');
   if(shown.has(key))continue;
   shown.add(key);
   const row='<li><strong>'+esc(e.game_id?'Confirmed for this game':state.teams.get(team).name)+'</strong> · '+
      radioAnchor(e)+' ('+esc(e.medium+' · '+e.scope)+')</li>';
   (e.game_id?exact:teamRefs).push(row);
  }
 }
 const posted=!exact.length&&label&&url?'<p class="ledger26-detail-note">Audio as posted: '+radioAnchor({label,source_url:url})+'</p>':'';
 if(!exact.length&&!teamRefs.length)return posted;
 return '<details class="d3-calendar-status"><summary>Team radio &amp; audio</summary>'+posted+
  '<ul>'+[...exact,...teamRefs.slice(0,4)].join('')+'</ul>'+
  (teamRefs.length?'<p>Team listings do not confirm carriage unless they name this matchup.</p>':'')+'</details>';
}
function teamRadioMarkup(entries,id){
 const links=verifiedTeamRadio(entries,id);
 return links.length?'<details class="d3-calendar-status"><summary>Team radio &amp; audio</summary><ul>'+links.map(e=>
  '<li>'+radioAnchor(e)+' ('+esc(e.medium+' · '+e.scope)+')</li>').join('')+
  '</ul><p>Check individual games for confirmed stations.</p></details>':'';
}
let radioEntries;
function loadRadioEntries(){
 return radioEntries??=fetch('data/cbb-radio-verified-2026-27.json?v=lower-audio-20261210',{cache:'no-cache'})
  .then(response=>response.ok?response.json():null)
  .then(data=>data?.season==='2026-27'&&Array.isArray(data.entries)?data.entries:[]).catch(()=>{radioEntries=null;return [];});
}

const source=g=>/^https:\/\//.test(g.source_url||'')?'<a href="'+esc(g.source_url)+'" target="_blank" rel="noopener noreferrer">'+(g.schedule_only?(g.source_kind==='official_conference'?'OFFICIAL CONFERENCE SCHEDULE ↗':g.source_kind==='official_conference_and_school'?'UNIVERSITY / CONFERENCE SOURCE ↗':'OFFICIAL UNIVERSITY SCHEDULE ↗'):g.result_resolution==='reviewed official box score or conference result'||g.reviewed_school_fixture_final?'OFFICIAL GAME RESULT ↗':'NCAA SCOREBOARD SOURCE ↗')+'</a>':'Source link unavailable';
// Reuse the verified NCAA schools index, keyed by the NCAA organization ID.
// Never derive a logo slug from a school name or substitute another team's mark.
async function loadLogoOverlay(){
 if(state.logoOverlay&&Date.now()-state.logoFetchedAt<15*60000)return state.logoOverlay;
 if(state.logoRequest)return state.logoRequest;
 state.logoRequest=(async()=>{
  try{
   const response=await fetch('data/d3-verified-logo-slugs-2026-27.json?v=20261104-slugs1',
    {cache:'no-store'});
   if(!response.ok)throw Error('NCAA logo registry unavailable');
   const source=await response.json();
   if(source.matching!=='exact_normalized_school_name_only'||!source.schools||
      typeof source.schools!=='object')throw Error('Logo identity registry not certified');
   const approved=new Map();
   for(const [id,record] of Object.entries(source.schools)){
    if(!/^\d+$/.test(id)||record?.match!=='exact_normalized_name'||
      record?.source!==source.source||source.source!=='https://www.ncaa.com/json/schools'||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record?.slug||''))continue;
    approved.set(id,record.slug);
   }
   if(approved.size!==source.verified_logo_slugs||approved.size<250)
    throw Error('Logo mapping count mismatch');
   state.logoOverlay=approved;state.logoFetchedAt=Date.now();
  }catch(err){
   // Keep previously confirmed logo IDs through a temporary source outage.
   state.logoFetchedAt=Date.now();
  }finally{state.logoRequest=null;}
  return state.logoOverlay;
 })();
 return state.logoRequest;
}
function mergeVerifiedLogos(teams,approved){
 let recovered=0;
 for(const school of teams){
  const org=school?.ncaa_org_id;
  const official=Number.isInteger(org)?approved?.get(String(org)):null;
  if(!official)continue;
  // The official NCAA organization-ID match is authoritative. Replace stale
  // feed slugs rather than silently preserving a different school's crest.
  school.slug=official;
  school.logo_source='NCAA school index · verified organization ID';
  recovered++;
 }
 return recovered;
}
let scheduleOpponentMarks={};
function outsideOpponent(name){
 const key=value=>value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
 const fixtureName=String(name)
  .replace(/^\s*(?:(?:#|No\.\s*)(?:\d+|RV)(?:\/(?:\d+|RV))?|\(RV\)|RV(?:\/RV)?)\s+/i,'')
  .replace(/(?:\s*\*+|\s*\[#RV\]|\s*\((?:exh?\.?|exhibition|scrimmage|senior day|alumni day)\))+$/i,'');
 const repair=scheduleOpponentMarks[key(String(name))]||scheduleOpponentMarks[key(fixtureName)];
 return {name,schedule_logo:/^https:\/\//.test(repair?.url||'')?repair.url:'',
  schedule_logo_backup:/^https:\/\//.test(repair?.backup||'')?repair.backup:''};
}
const emblem=t=>{
 const title=t.d3_confirmed?'Official NCAA 2026–27 Division III sport sponsor':'Division membership unconfirmed';
 const slug=String(t.slug||'').replace(/[^a-z0-9-]/g,'');
 const primary=/^#[0-9a-f]{6}$/i.test(t.primary||'')?t.primary:'';
 const secondary=/^#[0-9a-f]{6}$/i.test(t.secondary||'')?t.secondary:'';
 const verified=!!(primary&&secondary&&primary!==secondary&&t.color_source);
 const initials=String(t.name||'?').replace(/\b(university|college|the|of|at)\b/gi,'').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase();
 const ncaaURL=slug?'https://www.ncaa.com/sites/default/files/images/logos/schools/bgl/'+encodeURIComponent(slug)+'.svg':'';
 const safeCDN=/^https:\/\/a\.espncdn\.com\/i\/teamlogos\//.test(t.logo_url||'')?t.logo_url:'';
 const imgSrc=t.schedule_logo||ncaaURL||safeCDN;
 const fallback=t.schedule_logo_backup||(slug?'https://ncaa-api.henrygd.me/logo/'+encodeURIComponent(slug)+'.svg':'');

 return '<span class="logo-shell '+(verified?'branded':'unbranded')+'" data-cbb-team-href="'+esc(state.teams.has(t.id)?teamLink(t):'')+'" data-cbb-team-name="'+esc(t.name||'Team')+'" title="'+esc(title)+'" '+(verified?'style="--c1:'+primary+';--c2:'+secondary+'"':'')+'>'+
   (imgSrc?'<img loading="lazy" alt="" src="'+esc(imgSrc)+'" '+
  (fallback?'data-logo-fallback="'+esc(fallback)+'" ':'')+
  'onerror="if(this.dataset.logoFallback){this.src=this.dataset.logoFallback;delete this.dataset.logoFallback}else this.remove()">':'')+
 '<small class="logo-initials">'+esc(initials)+'</small></span>';
};
const team=id=>state.teams.get(id)||{id,name:id};
const verificationLabel='DIII RETRO — UNDER DATA VERIFICATION';
const completedReviewLabel='Completed · score under review';
const isCompletedScoreReview=g=>g.status==='completed_score_review'&&Boolean(g.completed_score_review);
const reviewedReplay=g=>g.status==='final'&&g.result_resolution==='reviewed official host game replay'?g.official_replay_review:null;
const reviewedExternalFinal=g=>g.status==='final'&&g.elo_eligible===false&&
 !g.result_disputed&&!g.identity_review_required&&!g.site_review_required&&
 g.result_resolution==='reviewed official result against outside-DIII opponent'?g.reviewed_external_result:null;
const row=(t,i)=>'<div class="board-row"><span>'+esc(i==null?'':i+1)+'</span>'+emblem(t)+'<a class="school-link" href="'+teamLink(t)+'">'+esc(t.name)+'</a><span>'+esc(t.w||0)+'–'+esc(t.l||0)+'</span><span>'+pct(t)+'%</span><span class="elo">'+(state.certified?Math.round(t.elo||1500):'—')+'</span></div>';
function card(g){
 const schoolResult=g.status==='final'&&g.elo_eligible===false?g.reviewed_school_fixture_final:null;
 const unresolved=Boolean(g.home_away_unresolved),reviewing=isCompletedScoreReview(g),replay=reviewedReplay(g),
  reviewedExternal=reviewedExternalFinal(g),postponed=g.status==='postponed'?g.reviewed_postponement:null;
 const a=g.away_external_label?outsideOpponent(g.away_external_label):team(g.away);
 const h=g.home_external_label?outsideOpponent(g.home_external_label):team(g.home);
 const final=!unresolved&&g.status==='final',live=!unresolved&&g.status==='live';
 const mode=final?'final':live?'live':'upcoming',scoreShown=final||live;
 const line=(t,points)=>({name:t.name||'Unverified opponent',score:scoreShown?points:null,
  id:t.id,crest:emblem(t),watermarkArt:t.schedule_logo||(t.slug?'https://www.ncaa.com/sites/default/files/images/logos/schools/bgl/'+encodeURIComponent(t.slug)+'.svg':''),secondaryColor:t.secondary,teamHref:state.teams.has(t.id)?teamLink(t):'',scouting:window.SLTSportsScorebug?.formAt?.(state.form,t.id,g.date,g.id,mode),color:/^#[0-9a-f]{6}$/i.test(t.primary||'')?t.primary:'#475569',
  record:(t.w||0)+'–'+(t.l||0),
  retro:state.certified&&t.d3_confirmed&&t.games_rated&&Number.isFinite(t.elo)?'DIII RETRO '+Math.round(t.elo):'RETRO —',retroSnapshot:state.ranks?.has(t.id)?{elo:t.elo,rank:state.ranks.get(t.id)}:null});
 const scorebug=window.SLTSportsScorebug?.render({
  phase:mode,gender,leanLedger:true,solidTeamColors:true,showThreeRetroRanks:true,omitUnavailableRatings:true,pulseManagedExternally:true,tipoff:g.start_time||g.tipoff_as_posted,network:g.network,venue:g.venue||g.venue_location,status:reviewing?completedReviewLabel:live?'LIVE · SOURCE SNAPSHOT':'',
  ariaLabel:unresolved?'Teams listed alphabetically; home and away unverified':
   (a.name||'Away')+(g.neutral?' vs. ':' at ')+(h.name||'Home')+' scoreboard',
  away:line(a,g.away_score),home:line(h,g.home_score)
 })||'<p class="note">Scorebug unavailable.</p>';
 const p=!reviewing&&!postponed&&state.certified&&mode==='upcoming'&&g.date>=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date())?window.SLTD3Desk.probability(a,h,g,state.data.model.home_elo_edge):null;
 const forecast=p===null?'':'<p class="ledger26-detail-note"><strong>Current DIII RETRO projection:</strong> '+esc(p>=.5?h.name:a.name)+' '+(100*Math.max(p,1-p)).toFixed(1)+'% · not a frozen pregame forecast</p>';
 const unresolvedNote=unresolved?
  '<p class="ledger26-detail-note"><strong>HOME / AWAY AND SITE DISPUTED.</strong> Teams listed alphabetically, not as verified away/home; no score or Elo is inferred.</p>':'';
 const eligibility=replay?'Final score verified from the arena scoreboard in the official game replay.':
  reviewing?'The schools report different final scores. No score or RETRO result is shown until it is verified.':
  postponed?'The original game was postponed. No score is counted for this date.'+
    (postponed.rescheduled_date?' Official replacement date: '+postponed.rescheduled_date+'.':''):
  final&&g.reviewed_schedule_duplicate?.exhibition===true?'Exhibition. Shown for reference; excluded from DIII RETRO and conference standings.':
  schoolResult?'Final verified by both schools. '+schoolResult.opponent_affiliation+' opponent; excluded from DIII RETRO and conference standings.':
  reviewedExternal?'Final verified from official results. Opponent is outside NCAA DIII; this game is excluded from DIII RETRO and conference standings.':
  g.schedule_only?'No final result reported':
  g.elo_eligible?'NCAA-verified DIII result':'Opponent eligibility unverified; excluded from Elo';
 const citations=(g.conflict_sources||[]).filter(v=>/^https:\/\//.test(v)).map((v,i)=>
  '<a href="'+esc(v)+'" target="_blank" rel="noopener noreferrer">OFFICIAL SOURCE '+(i+1)+' ↗</a>').join(' · ');
 const postponementSources=(postponed?.source_urls||[]).filter(url=>radioEvidenceUrl(url)&&url!==g.source_url)
  .map((url,i)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">OFFICIAL POSTPONEMENT SOURCE '+(i+1)+' ↗</a>').join(' · ');
 const completionSources=reviewing?(g.completed_score_review.claims||[]).filter(c=>radioEvidenceUrl(c.source_url)).map(c=>{
  const label=c.type==='official_ncaa_in_progress'?'NCAA play-by-play':c.source_org_id===a.ncaa_org_id?a.name+' recap':h.name+' recap';
  return '<a href="'+esc(c.source_url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
 }).join(' · '):'';
 const replaySources=replay?[
  [replay.source_url,'Official game replay (final scoreboard at 1:52:01)'],
  [replay.host_recap_url,'St. Joseph’s Brooklyn recap'],
  [g.completed_score_review?.claims?.find(c=>c.type==='official_ncaa_in_progress')?.source_url,'NCAA play-by-play (incomplete)']
 ].filter(([url])=>radioEvidenceUrl(url)).map(([url,label])=>
  '<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>').join(' · '):'';
 const prior=window.SLTCBBLowerSeries?.previous(g,state.seasonSeries);
 const series=prior?window.SLTCBBLowerSeries.render(prior,id=>team(id).name,
  own+'?'+new URLSearchParams({view:'ledger',date:prior.date,game:prior.id})):'';
 const openGame='<span class="ledger26-instruction">OPEN GAME DETAILS +</span>';
 const links=(g.away_external_label?'':'<a href="'+teamLink(a)+'">'+esc(a.name)+'</a>')+
  (g.home_external_label?'':' · <a href="'+teamLink(h)+'">'+esc(h.name)+'</a>');
 return '<article class="game-card ledger26-card'+(unresolved?' d3-site-dispute':'')+'" data-d3-game-id="'+esc(g.id)+'">'+
  '<div class="ledger26-meta"><span>'+esc(g.venue||(unresolved?'SITE UNVERIFIED':'Arena not verified'))+
  '</span>'+(reviewing?'<strong role="status">'+esc(completedReviewLabel)+'</strong>':
    postponed?'<strong role="status">Postponed</strong>':'')+
  '<span>'+esc(g.network||'Broadcast unconfirmed')+'</span></div>'+
  '<details class="ledger26-expand"><summary class="ledger26-summary">'+scorebug+
  forecast+(series?'<span class="cbb-archive-series-foot">'+series+openGame+'</span>':openGame)+'</summary>'+
  '<div class="ledger26-expanded">'+unresolvedNote+
  '<p class="ledger26-detail-note">'+esc(g.date+' · '+(g.start_time||g.tipoff_as_posted||'Time not verified')+
   (g.neutral?' · NEUTRAL SITE':''))+'</p>'+
  '<p class="ledger26-detail-note">'+esc(eligibility)+'</p>'+
  (g.venue_location?'<p class="ledger26-detail-note">Location: '+esc(g.venue_location)+'</p>':'')+
  (g.reviewed_schedule_note?'<p class="ledger26-detail-note">'+esc(g.reviewed_schedule_note)+'</p>':'')+
  gameRadioMarkup(g)+'<p>'+links+'</p><p>'+source(g)+(citations?' · '+citations:'')+
  (g.reviewed_schedule_sources||[]).filter(radioEvidenceUrl).map((u,i)=>' · <a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">OFFICIAL SCHEDULE '+(i+1)+' ↗</a>').join('')+
  (radioEvidenceUrl(schoolResult?.opponent_source_url)?' · <a href="'+esc(schoolResult.opponent_source_url)+
    '" target="_blank" rel="noopener noreferrer">OPPONENT’S OFFICIAL RESULT ↗</a>':'')+
  (postponementSources?' · '+postponementSources:'')+
  (radioEvidenceUrl(reviewedExternal?.source_url)?' · <a href="'+esc(reviewedExternal.source_url)+
  '" target="_blank" rel="noopener noreferrer">OFFICIAL GAME RESULT ↗</a>':'')+'</p>'+
  (completionSources?'<p class="ledger26-detail-note">'+completionSources+'</p>':'')+
  (replaySources?'<p class="ledger26-detail-note">'+replaySources+'</p>':'')+
  (final&&g.elo_eligible&&!replay?window.SLTBoxImpact?.ncaaSlot(g,a,h,gender,3)||'':'')+
  '</div></details></article>';
}
function renderTeam(d){
 const id=new URLSearchParams(location.search).get('team'),t=team(id),host=$('team-detail');
 if(!state.teams.has(id)){host.innerHTML='<p class="note">School not found in the published DIII source ledger.</p>';return;}
 const games=d.games.filter(g=>g.away===id||g.home===id).sort((a,b)=>a.date.localeCompare(b.date));
 const layout=window.SLTBasketballDeskLayout;
 const schedule=layout?games.map(g=>{
  const home=g.home===id,external=home?g.away_external_label:g.home_external_label;
  const opponent=external?outsideOpponent(external):team(home?g.away:g.home);
  const unresolved=Boolean(g.home_away_unresolved),reviewing=isCompletedScoreReview(g),postponed=g.status==='postponed';
  const phase=unresolved||reviewing||postponed?'reported':g.status==='final'||g.status==='live'?g.status:'upcoming';
  const ownScore=home?g.home_score:g.away_score,against=home?g.away_score:g.home_score;
  const outcome=phase==='final'&&Number.isFinite(ownScore)&&Number.isFinite(against)&&ownScore!==against?(ownScore>against?'W':'L'):'';
  return {date:g.date,phase,site:unresolved?'unknown':g.neutral?'neutral':home?'home':'away',opponent:external||opponent.name,
   teamHref:external?'':teamLink(opponent),badge:!external||opponent.schedule_logo?emblem(opponent):'',color:opponent.primary,
   venue:g.venue||g.venue_location,tipoff:g.start_time||g.tipoff_as_posted,network:g.network,outcome,detail:card(g),
   result:reviewing?completedReviewLabel:postponed?'Postponed':outcome?outcome+' '+ownScore+'–'+against:phase==='reported'?'Site unverified':phase==='final'?'Final':phase==='live'?'Live':null};
 }):[];
 const finals=games.filter(window.SLTD3Desk.validScore);
 const recent=finals.slice(-5).reverse();
 const next=games.find(g=>g.date>=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date())&&g.status==='scheduled'&&!g.home_away_unresolved);
 const opponent=next?team(next.home===id?next.away:next.home):null;
 const form='<section class="panel" id="d3-form"><h2>Form Book</h2><div class="d3-form-cards">'+recent.map(g=>{const h=g.home===id,ownScore=h?g.home_score:g.away_score,other=h?g.away_score:g.home_score;return '<div class="d3-form-card '+(ownScore>other?'win':'loss')+'">'+esc(g.date)+' · '+esc(team(h?g.away:g.home).name)+' <strong>'+ownScore+'–'+other+'</strong></div>';}).join('')+'</div>'+(recent.length?'':'<p>No eligible finals.</p>')+'</section>';
 const meetings=opponent?finals.filter(g=>g.home===opponent.id||g.away===opponent.id):[];
 const nextBook='<section class="panel" id="d3-next"><h2>Who has the edge?</h2>'+(next?card(next):'<p>No upcoming verified matchup published.</p>')+'<h3>Recent meetings</h3>'+(meetings.length?meetings.slice(-5).reverse().map(card).join(''):'<p>No verified meetings in the published season.</p>')+'</section>';
 const audit=state.fixtureData?.source_audit?.find(a=>a.owner_org_id===t.ncaa_org_id);
 const calendarStatus=audit?.status==='parsed'?'OFFICIAL 2026–27 SCHOOL CALENDAR VERIFIED':audit?.status==='parsed_conference'?'OFFICIAL 2026–27 CONFERENCE CALENDAR VERIFIED · SCHOOL SITE UNAVAILABLE':games.length?'SCHEDULE ENTRIES FROM OTHER OFFICIAL PROGRAMS':'SCHOOL CALENDAR NOT YET VERIFIED';
 host.innerHTML='<div class="back"><a href="'+own+'">← BACK TO THE '+esc(gender.toUpperCase())+' DIII PAPER</a></div>'+
 '<div class="team-hero">'+emblem(t)+'<div><span class="eyebrow">DIVISION III · '+esc(gender.toUpperCase())+' · SCHOOL DESK</span><h1>'+esc(t.name)+'</h1>'+
 '<p>'+esc(t.conference||'Conference not verified')+' · '+esc(t.state||'State not verified')+'</p>'+
 (t.athletics_site&&/^https:\/\//.test(t.athletics_site)?'<p><a href="'+esc(t.athletics_site)+'" rel="noopener noreferrer" target="_blank">OFFICIAL ATHLETICS ↗</a></p>':'')+'</div></div>'+
 '<p class="d3-calendar-status">'+esc(calendarStatus)+(audit?.status==='parsed'?' · '+esc(audit.verified_member_opponents)+' NCAA-MATCHED OPPONENTS':'')+'</p>'+
  '<nav class="d3-team-nav"><a href="#d3-form">Form Book</a><a href="#d3-next">Next matchup</a><a href="#full-season-schedule">Schedule</a><a href="#d3-roster">Roster &amp; production</a></nav>'+teamRadioMarkup(state.radioEntries,id)+
 '<div class="team-stats"><div class="team-stat"><strong>'+esc(t.w||0)+'–'+esc(t.l||0)+'</strong><span>RATED DIII RECORD</span></div>'+
 '<div class="team-stat"><strong>'+(state.certified?Math.round(t.elo||1500):'—')+'</strong><span>2026–27 RETRO</span></div>'+
 '<div class="team-stat"><strong>'+games.length+'</strong><span>PUBLISHED GAME ENTRIES</span></div></div>'+
 (!t.d3_confirmed?'<p class="note">The published source has not explicitly confirmed DIII division membership for this school. Its games do not count toward independent Elo.</p>':'')+
 form+nextBook+'<section class="panel" id="d3-roster"><h2>Roster &amp; Player Production</h2><p class="note">Verified DIII roster and season player feed not yet published. No inferred player totals.</p></section>'+ (layout?layout.schedule(schedule,'No school fixtures found in the published NCAA source window.'):
 '<section class="panel"><div class="section-head"><h2>THE SCHOOL GAMEFILE</h2><span>AWAY FIRST · HOME SECOND</span></div>'+
 (games.length?games.map(card).join(''):'<p class="note">No school fixtures found in the published NCAA source window. This is not a certified full-season calendar.</p>')+
 '</section>');
const reg=window.SLTBasketballStats;if(reg){const summary=reg.fromGames(games,id,{requireFinal:true,requireEligible:true});host.querySelector('.team-stats')?.insertAdjacentHTML('afterend',reg.register(summary,{note:'Only published, Elo-eligible Division III finals enter this statistical register. Partial school calendars are not represented as complete.'}));}
}
function resolveGamePermalink(games,requested){
 if(!requested||!new RegExp('^'+gender+'-(?:[1-9][0-9]*|official-202[67]-[0-9]{2}-[0-9]{2}-[1-9][0-9]*-[1-9][0-9]*)$').test(requested))return null;
 const direct=games.find(g=>g.id===requested);
 if(direct)return direct;
 const aliases=games.filter(g=>g.status==='final'&&g.elo_eligible&&!g.result_disputed&&!g.site_review_required&&
  g.legacy_scoreboard_identity_review?.reviewed_duplicate_public_id===requested&&
  Array.isArray(g.result_source_game_ids)&&g.result_source_game_ids.includes(requested)&&
  Array.isArray(g.superseded_results)&&g.superseded_results.some(old=>old.id===requested&&old.date===g.date&&old.away===g.away&&old.home===g.home&&
    old.away_score===g.away_score&&old.home_score===g.home_score&&old.neutral===g.neutral));
 return aliases.length===1?aliases[0]:null;
}
function renderHome(d){
 const teams=d.teams.slice().sort((a,b)=>a.name.localeCompare(b.name)),games=d.games.slice();
 const finals=games.filter(g=>g.status==='final'&&g.elo_eligible);
 $('teams-covered').textContent=teams.length;$('finals-covered').textContent=finals.length;
 $('directory-count').textContent=String(d.coverage.official_directory_count??teams.length)+' NCAA-listed 2026–27 programs · '+(d.coverage.ncaa_projected_programs??'—')+' projected';
 $('elo-note').textContent='All schools start at 1500 each season; K='+d.model.k+', home edge='+d.model.home_elo_edge+
 ' points. Parameters are provisional, not historically calibrated. Cross-division games and unverified results are excluded.';
 const ranked=teams.filter(t=>state.certified&&t.d3_confirmed&&t.games_rated>0).sort((a,b)=>b.elo-a.elo||a.name.localeCompare(b.name));
 function drawRankings(){
 if(!state.certified){$('elo-note').textContent=verificationLabel;$('elo-board').textContent='National rankings and forecasts are withheld pending independent season reconciliation.';return;}
 const q=$("d3-rank-search")?.value.trim().toLowerCase()||"";
 const visible=ranked.map((t,i)=>({t,i})).filter(({t})=>(t.name+" "+(t.conference||"")).toLowerCase().includes(q));
 if(window.SLTBasketballDeskLayout&&ranked.length){
  $('elo-board').innerHTML=window.SLTBasketballDeskLayout.rankingTable(visible.map(({t,i})=>({
   rank:i+1,name:t.name,badge:emblem(t),href:teamLink(t),color:t.primary,note:t.conference,rating:Number(t.elo).toFixed(1),record:t.w+'–'+t.l
  })));
 }else{
 $('elo-board').innerHTML=ranked.length?'<div class="board-row board-header"><span>#</span><span></span><span>PROGRAM</span><span>W–L</span><span>PCT</span><span>ELO</span></div>'+visible.map(({t,i})=>row(t,i)).join(''):'<p class="note">No eligible finals are published yet. Rankings will begin only after confirmed DIII results.</p>';
 }
 }
 drawRankings(); $("d3-rank-search")?.addEventListener("input",drawRankings);
 const dates=[...new Set(games.map(g=>g.date))].sort(),parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value])),today=parts.year+'-'+parts.month+'-'+parts.day;
 const input=$('game-date');
 const url=new URL(location.href);
 const requested=url.searchParams.get('game')||url.hash.slice(1);
 const linked=resolveGamePermalink(games,requested);
 if(linked){
  url.searchParams.set('view','ledger');url.searchParams.set('date',linked.date);url.searchParams.set('game',linked.id);
  if(url.hash.slice(1)===requested)url.hash='';
  if(url.href!==location.href)history.replaceState(history.state,'',url);
 }
 const requestedDate=url.searchParams.get('date');
 input.value=/^\d{4}-\d{2}-\d{2}$/.test(requestedDate||'') ? requestedDate : today;
 const filters=$('d3-filters'),search=$('d3-game-search'),count=$('d3-game-count');
 let filter='all';
 const dateLabel=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
 const status=g=>isCompletedScoreReview(g)?'review':g.home_away_unresolved?'upcoming':
  ['live','final','postponed'].includes(g.status)?g.status:'upcoming';
 function draw(){
  const query=search?.value.trim().toLowerCase()||'';
  const selected=games.filter(g=>g.date===input.value&&(filter==='all'||status(g)===filter)&&
   (!query||[g.away_external_label||team(g.away).name,g.home_external_label||team(g.home).name].some(name=>String(name||'').toLowerCase().includes(query))));
  if(filters){
   selected.sort((a,b)=>['live','upcoming','final','review','postponed'].indexOf(status(a))-
    ['live','upcoming','final','review','postponed'].indexOf(status(b)));
   count.textContent=selected.length+' '+(selected.length===1?'game':'games');
  }
  $('game-grid').innerHTML=selected.length?selected.map(card).join(''):'<p class="sl-empty">No published games match the selected date and filters.</p>';
  const i=dates.indexOf(input.value);
  $('game-pos').textContent=input.value&&filters?dateLabel.format(new Date(input.value+'T12:00:00Z')):i<0?'SELECT DATE':(i+1)+' / '+dates.length;
  $('prev-date').disabled=filters?!dates.some(date=>date<input.value):i<=0;
  $('next-date').disabled=filters?!dates.some(date=>date>input.value):i<0||i>=dates.length-1;
 }
 for(const button of filters?.querySelectorAll('[data-filter]')||[]){
  button.addEventListener('click',()=>{
   filter=button.dataset.filter;
   for(const option of filters.querySelectorAll('[data-filter]')){
    const active=option===button;
    option.classList.toggle('is-active',active);
    option.setAttribute('aria-pressed',String(active));
   }
   draw();
  });
 }
 function clearGamePermalink(){
  const page=new URL(location.href);
  if(!page.searchParams.has('game'))return;
  page.searchParams.delete('game');page.searchParams.set('date',input.value);
  history.replaceState(history.state,'',page);
 }
 search?.addEventListener('input',draw);
 input.addEventListener('change',()=>{clearGamePermalink();draw();});
 $('d3-today')?.addEventListener('click',()=>{input.value=today;clearGamePermalink();draw();});draw();
 if(linked&&state.openedGamePermalink!==linked.id){
  const entry=[...$('game-grid').querySelectorAll('[data-d3-game-id]')].find(node=>node.dataset.d3GameId===linked.id);
  if(entry){
   state.openedGamePermalink=linked.id;
   const details=entry.querySelector('details');if(details)details.open=true;
   entry.scrollIntoView({block:'start'});
  }
 }
 for(const [id,n] of [['prev-date',-1],['next-date',1]])$(id).addEventListener('click',()=>{
  const target=n<0?dates.findLast(date=>date<input.value):dates.find(date=>date>input.value);
  if(target){input.value=target;clearGamePermalink();draw();}
 });
 const dir=q=>{$('team-directory').innerHTML=teams.filter(t=>(t.name+' '+t.conference).toLowerCase().includes(q)).map(t=>row(t,null)).join('')||'<p class="note">No matching programs found in the published source window.</p>';};
 $('team-search').addEventListener('input',e=>dir(e.target.value.trim().toLowerCase()));dir('');
 const confs=[...new Set(teams.map(t=>t.conference).filter(Boolean))].sort(),sel=$('conference-select');
 sel.innerHTML='<option value="">Select a source-labeled conference</option>'+confs.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
 function conf(){
 const host=$('conference-board'),m=window.SLTD3Desk,layout=window.SLTBasketballDeskLayout;
 if(!sel.value){host.innerHTML='<div class="d3-conference-directory">'+confs.map(c=>'<a href="'+own+'?view=conferences&amp;conference='+encodeURIComponent(c)+'#conferences">'+esc(c)+' <small>'+teams.filter(t=>t.conference===c).length+' schools</small></a>').join('')+'</div>';return;}
 const result=m.board(teams,games,sel.value,d.model.home_elo_edge,today);
 const fmt=(w,l)=>w+l?(100*w/(w+l)).toFixed(1)+'%':'—';
 const table=(headers,rows,values)=>layout.standingsTable(headers,rows.map(t=>({name:t.name,href:teamLink(t),badge:emblem(t),values:values(t)})));
 host.innerHTML='<h2>'+esc(sel.value)+'</h2><p class="note">Verified league finals: '+result.finals+' · Same-conference games awaiting classification: '+result.unclassified+' · unresolved league results: '+result.unresolved+'. Standings are a verified subset, not official tiebreakers.</p>'+
 table(['Place','School','League W–L','League %','Rated W–L','RETRO'],result.actual,t=>[result.finals?t.cw+'–'+t.cl:'—',fmt(t.cw,t.cl),t.w+'–'+t.l,(state.certified?Number(t.elo).toFixed(1):'—')])+
 '<h2>Projected conference standings</h2><p class="note">Current DIII RETRO expected wins, not official results. '+(state.certified?result.projected:0)+' classified future games modeled. Unclassified fixtures are excluded; projections are not full-season certified.</p>'+
 (state.certified&&result.projected?table(['Place','School','Expected W','Expected L','Games left','Unmodeled'],result.projection,t=>[(t.cw+t.pw).toFixed(1),(t.cl+t.pl).toFixed(1),t.remaining,t.unknown]):'<p class="note">No projection published while DIII RETRO is under data verification.</p>')+
 '<h2>Conference game book</h2><label>Game date <input type="date" id="d3-conf-date" value="'+today+'"></label><div id="d3-conf-games"></div>';
 const picker=$('d3-conf-date');const draw=()=>{$('d3-conf-games').innerHTML=games.filter(g=>g.date===picker.value&&[g.away,g.home].some(id=>team(id).conference===sel.value)).map(card).join('')||'<p class="note">No published member games on this date.</p>';};picker.addEventListener('change',draw);draw();
 }
 const requestedConference=new URLSearchParams(location.search).get('conference');
 if(requestedConference&&confs.includes(requestedConference))sel.value=requestedConference;
 sel.addEventListener('change',()=>{const url=new URL(location.href);if(sel.value)url.searchParams.set('conference',sel.value);else url.searchParams.delete('conference');history.replaceState(null,'',url);conf();});conf();
 $('coverage').innerHTML='<b>'+games.length+'</b> published games, <b>'+d.coverage.eligible_finals+'</b> Elo-eligible finals, and <b>'+d.coverage.scanned_days+'</b> recently checked NCAA dates.<br>'+
 '<b>'+esc(d.coverage.official_directory_count??0)+'</b> schools recorded in the NCAA’s official 2026–27 sport-sponsor directory. The July projection was <b>'+esc(d.coverage.ncaa_projected_programs??'—')+'</b>; difference <b>'+esc(d.coverage.official_vs_projection_gap??'—')+'</b> remains to reconcile.<br>'+
 '<b>'+d.coverage.failed_days.length+'</b> checked dates failed their primary and fallback reads; prior published games were retained.<br>'+
 '<b>Other official school games:</b> '+esc(d.coverage.unresolved_opponent_fixture_count??0)+' published with their posted opponent labels, but without confirmed DIII opponent identity; entirely excluded from Elo.<br>'+
 '<b>University schedule crawl:</b> '+esc(d.coverage.school_calendars_checked??0)+' NCAA programs audited, '+esc(d.coverage.school_calendars_verified??0)+' school calendars verified, '+esc(d.coverage.official_conference_calendar_fallbacks??0)+' additional official conference calendars, '+esc(d.coverage.school_calendars_missing??0)+' school sites not independently verified, including '+esc(d.coverage.school_calendars_unresolved??0)+' unresolved source checks; '+esc(d.coverage.official_fixture_count??0)+' additional fixtures; '+esc(d.coverage.official_fixture_overlaps??0)+' corroborated scoreboard entries; '+esc(d.coverage.reciprocal_fixtures??0)+' cross-school corroborations; '+esc(d.coverage.source_conflicts??0)+' official source site disagreements (including <b>'+esc(d.coverage.disputed_matchups_displayed??0)+'</b> matchup-only cards; no home/away assigned).<br>'+
 '<b>Program directory:</b> '+esc(d.coverage.directory_status||'Published NCAA-scoreboard identities only')+'<br>Calendar availability is tracked school by school; no readable page does not mean no games. Complete calendars, official conference standings, player statistics and historical Elo calibration remain <b>outstanding</b>.';
}
// Exact first-party tournament checks for current listings. Never change
// results, participant IDs, ratings, or a stored pregame forecast.
function applyTournamentFixtureChecks(games, proof, division, edition){
 if(proof?.season!=='2026-27'||!Array.isArray(proof.fixtures))return games;
 const candidates=proof.fixtures.filter(r=>r?.division===division&&r.gender===edition);
 const unique=(xs,id)=>xs.filter(x=>x.id===id).length===1;
 return games.map(g=>{
   const r=candidates.find(r=>r.id===g.id);
   if(!r||!unique(candidates,r.id)||!unique(games,r.id)||g.date!==r.date||g.away!==r.away||g.home!==r.home||
      g.status!=='scheduled'||g.site_review_required||g.home_away_unresolved||g.identity_review_required||g.result_disputed||
      g.exhibition||g.conference_game===true||g.away_score!=null||g.home_score!=null||r.neutral!==true||
      (division==='d3'&&g.neutral!==true)||![r.prior_start_time,r.start_time].includes(g.start_time)||
      !/^(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET$/.test(r.start_time)||!r.venue_city||
      !Array.isArray(r.source_urls)||new Set(r.source_urls.map(u=>{try{const p=new URL(u);return p.protocol==='https:'&&!p.username&&!p.password?p.hostname:null;}catch{return null;}}).filter(Boolean)).size<2)return g;
   return {...g,start_time:r.start_time,neutral:true,
     ...(r.venue?{venue:r.venue}:{}),
     ...(division==='d3'?{venue_location:r.venue_city}:{venue_city:r.venue_city,neutral_source_urls:r.source_urls}),
     reviewed_schedule_sources:r.source_urls,reviewed_schedule_note:r.schedule_note||''};
 });
}
async function start(){
 try{
  const [r,logoRepairs,currentRadio,schoolEvidence,tournamentEvidence]=await Promise.all([fetch('data/d3-'+gender+'-2026-27.json?v='+Date.now(),{cache:'no-store'}),fetch('data/cbb-schedule-logo-repairs.json',{cache:'no-cache'})
    .then(response=>response.ok?response.json():null).catch(()=>null),loadRadioEntries(),
    fetch('data/d3-reviewed-school-fixture-finals-2026-27.json',{cache:'no-cache'})
      .then(response=>response.ok?response.json():null).catch(()=>null),
    fetch('data/cbb-reviewed-tournament-fixtures-2026-27.json',{cache:'no-cache'})
      .then(response=>response.ok?response.json():null).catch(()=>null)]);
  if(!r.ok)throw Error('DIII game publisher has not delivered a dataset.');
  const d=await r.json();
  state.radioEntries=currentRadio;
  if(d.gender!==gender||d.division!=='d3'||d.season!=='2026-27'||d.starting_elo!==1500||!Array.isArray(d.games)||!Array.isArray(d.teams))
    throw Error('Wrong division, gender, or Elo dataset refused.');
  const logoCrosswalk=await loadLogoOverlay();
  let verifiedLogoCount=mergeVerifiedLogos(d.teams,logoCrosswalk);
  scheduleOpponentMarks=logoRepairs?.d3Opponents||scheduleOpponentMarks;
  for(const school of d.teams){
    const repair=logoRepairs?.d3?.[school.ncaa_org_id];
    const url=gender==='women'&&repair?.women_url?repair.women_url:repair?.url;
    if(repair?.school!==school.name||!/^https:\/\//.test(url||''))continue;
    school.schedule_logo=url;
    if(url===repair.url&&/^https:\/\//.test(repair.backup||''))school.schedule_logo_backup=repair.backup;
    if(!logoCrosswalk?.has(String(school.ncaa_org_id)))verifiedLogoCount++;
  }
  let fixtureData=state.fixtureData;
  // Revalidate full national schedule ledger every 15 minutes, not every minute.
  if(!state.fixtureFetchedAt||Date.now()-state.fixtureFetchedAt>15*60*1000){
    state.fixtureFetchedAt=Date.now();
    try{
      const scheduled=await fetch('data/d3-'+gender+'-official-fixtures-2026-27.json',{cache:'no-cache'});
      if(scheduled.ok){
        const candidate=await scheduled.json();
        if(candidate.division==='d3'&&candidate.gender===gender&&candidate.season==='2026-27'&&Array.isArray(candidate.fixtures)){
          state.fixtureData=candidate;fixtureData=candidate;
        }
      }
    }catch(e){/* Preserve last verified university fixture snapshot. */}
  }
  // NCAA school-name crosswalk: only exact official matches are displayed.
  // Color rings remain unbranded until school palettes are sourced.
  try{
    const logos=await fetch('data/d3-verified-logo-slugs-2026-27.json',{cache:'no-cache'});
    if(logos.ok){
      const manifest=await logos.json();
      if(manifest.matching==='exact_normalized_school_name_only'){
        for(const t of d.teams){
          const match=manifest.schools?.[String(t.ncaa_org_id)];
          if(match?.slug&&/^[a-z0-9-]+$/.test(match.slug)&&match.match==='exact_normalized_name')
            t.slug=match.slug;
        }
      }
    }
  }catch(e){/* Keep explicit logo fallbacks on network failure. */}
  const orgIds=new Map(d.teams.filter(t=>t.d3_confirmed&&t.membership_year===2027&&Number.isInteger(t.ncaa_org_id))
    .map(t=>[t.ncaa_org_id,t]));
  const merged=new Map(d.games.map(g=>[g.date+'|'+[g.away,g.home].sort().join('|'),{...g}]));
  let added=0,enhanced=0,disputed=0;
  // A source-ledger publishing race can repeat a deterministic fixture ID.
  // Collapse duplicates before merging into the game desk. Keep all sources
  // and prefer the record with a verified venue and tipoff when available.
  const distinctFixtures=new Map();
  for(const f of fixtureData?.fixtures||[]){
    if(!f||!f.id)continue;
    const old=distinctFixtures.get(f.id);
    if(!old){distinctFixtures.set(f.id,{...f});continue;}
    const sources=[...new Set([...(old.official_schedule_sources||[]),...(f.official_schedule_sources||[])])];
    const better=(Number(!!f.venue)+Number(!!f.tipoff_as_posted))>
      (Number(!!old.venue)+Number(!!old.tipoff_as_posted))?f:old;
    const exactRadio=radioMetadata(better), alternateRadio=radioMetadata(better===f?old:f);
    distinctFixtures.set(f.id,{...better,...(exactRadio.radio_as_posted?exactRadio:alternateRadio),official_schedule_sources:sources});
  }
  if(fixtureData)for(const f of distinctFixtures.values()){
    const away=orgIds.get(f.away_org_id),home=orgIds.get(f.home_org_id);
    if(!away||!home||away.id===home.id||!/^202[67]-\d{2}-\d{2}$/.test(f.date))continue;
    const k=f.date+'|'+[away.id,home.id].sort().join('|');
    const prior=merged.get(k);
    if(prior){
      if(f.reviewed_site_game_id===prior.id&&f.reviewed_site_sources?.length>=2){
        prior.venue=f.venue;
        prior.venue_location=f.venue_location;
        if(!prior.result_disputed&&typeof f.neutral==='boolean')prior.neutral=f.neutral;
      }
      if(!prior.venue&&f.venue)prior.venue=f.venue;
      if(typeof f.conference_game==='boolean'&&typeof prior.conference_game!=='boolean')prior.conference_game=f.conference_game;
      if(!prior.tipoff_as_posted&&f.tipoff_as_posted)prior.tipoff_as_posted=f.tipoff_as_posted;
      prior.official_schedule_sources=f.official_schedule_sources;
      if(!radioMetadata(prior).radio_as_posted)Object.assign(prior,radioMetadata(f));
      prior.official_radio_fixture_id=f.id;
      enhanced++;
    }else{
      merged.set(k,{...f,away:away.id,home:home.id,status:'scheduled',elo_eligible:false,
        start_time:'',schedule_only:true});added++;
    }
  }
  // Official school schedules also contain legitimate opponents outside
  // the NCAA DIII membership crosswalk. Show them without a fake team ID,
  // score, predicted winner, or Elo eligibility.
  const reviewedDuplicateFixtures=new Map(d.games.map(g=>{
    const legacy=g.status==='final'&&!g.result_disputed&&!g.identity_review_required&&!g.site_review_required&&
      g.result_resolution==='reviewed official box score or conference result'?g.reviewed_legacy_duplicate_fixture:null;
    const proof=legacy||(isCompletedScoreReview(g)||reviewedReplay(g)?g.completed_score_review:
      reviewedExternalFinal(g))?.duplicate_school_calendar_fixture;
    return [proof?.id,proof];
  }).filter(([id])=>id));
  // New reviewed rows are matched to a final that is still in the actual
  // rendered game map. Exact date, owner, placement, opponent and source
  // must still match the fixture snapshot; never match by a fuzzy school name.
  const coveredFixtures=new Map([...merged.entries()].flatMap(([gameKey,g])=>{
    const detail=g.reviewed_schedule_duplicate;
    return g.status==='final'&&!g.result_disputed&&!g.identity_review_required&&!g.site_review_required&&detail?.fixture?.id?
      [[detail.fixture.id,{gameKey,g,detail}]]:[];
  }));
  const reviewedSchoolModule=window.SLTD3ReviewedSchoolFinals;
  const reviewedSchool=reviewedSchoolModule?.index(schoolEvidence,gender);
  let unresolvedOpponentGames=0,schoolResults=0;
  for(const f of fixtureData?.unresolved_opponent_fixtures||[]){
    const proof=reviewedDuplicateFixtures.get(f.id);
    if(proof&&['date','source_owner_org_id','placement','external_opponent_label','source_url'].every(k=>proof[k]===f[k]))continue;
    const school=orgIds.get(f.source_owner_org_id),other=String(f.external_opponent_label||'').trim();
    if(!school||!other||!/^202[67]-\d{2}-\d{2}$/.test(f.date)||
      !['away','home','neutral'].includes(f.placement)||!/^https:\/\//.test(f.source_url||''))continue;
    const covered=coveredFixtures.get(f.id);
    if(covered&&covered.g.date===f.date&&covered.detail.owner_team_id===school.id&&
       ['date','source_owner_org_id','placement','external_opponent_label','source_url']
         .every(k=>covered.detail.fixture[k]===f[k])){
      if(covered.g[f.placement]===school.id)continue;
      // The one source-confirmed cross-division owner alias needs a correct
      // Team Desk link after removing its placeholder. Never use it for Elo.
      if(covered.g.elo_eligible===false&&['away','home'].includes(f.placement)){
        const display={...covered.g,[f.placement]:school.id};
        const key=f.date+'|'+[display.away,display.home].sort().join('|');
        if(merged.get(key)?.id===covered.g.id)continue;
        if(display.away!==display.home&&!merged.has(key)){
          merged.delete(covered.gameKey);merged.set(key,display);
          continue;
        }
      }
    }
    const fixture={...f,away:f.placement==='away'?school.id:null,home:f.placement!=='away'?school.id:null,
      away_external_label:f.placement==='away'?null:other,
      home_external_label:f.placement==='away'?other:null,
      status:'scheduled',schedule_only:true,elo_eligible:false,start_time:''};
    const recovery=reviewedSchoolModule?.match(f,school,d.games,reviewedSchool);
    if(recovery){Object.assign(fixture,recovery,{opponent_d3_identity_unverified:false});schoolResults++;}
    else unresolvedOpponentGames++;
    merged.set('unresolved|'+f.id,fixture);
  }
  // Date/team matchup exists in two official schedules despite incompatible
  // site designations. Keep these conflicts out of the verified fixture
  // ledger and show matchup-only cards (never pretend to know away/home).
  if(fixtureData)for(const conflict of fixtureData.conflicts||[]){
    if(!Array.isArray(conflict.members)||conflict.members.length!==2||
       !Array.isArray(conflict.source_urls)||conflict.source_urls.length<2||
       !/^202[67]-\d{2}-\d{2}$/.test(conflict.date))continue;
    const participants=conflict.members.map(id=>orgIds.get(id));
    if(participants.some(t=>!t)||participants[0].id===participants[1].id)continue;
    const [first,second]=participants.sort((a,b)=>a.name.localeCompare(b.name));
    const k=conflict.date+'|'+[first.id,second.id].sort().join('|');
    if(merged.has(k))continue; // NCAA scoreboard or an official verified game wins.
    merged.set(k,{id:'d3-'+gender+'-disputed-site-'+conflict.date+'-'+
      [first.ncaa_org_id,second.ncaa_org_id].sort((a,b)=>a-b).join('-'),
      date:conflict.date,away:first.id,home:second.id,status:'scheduled',
      home_away_unresolved:true,conflict_sources:conflict.source_urls.slice(),
      schedule_only:true,elo_eligible:false,neutral:false});
    disputed++;
  }
  d.games=applyTournamentFixtureChecks([...merged.values()],tournamentEvidence,'d3',gender).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  d.coverage.unresolved_opponent_fixture_count=unresolvedOpponentGames;
  d.coverage.reviewed_school_fixture_finals=schoolResults;
  d.coverage.official_fixture_count=added;
  d.coverage.official_fixture_overlaps=enhanced;
  d.coverage.school_calendars_verified=fixtureData?.verified_source_calendars??0;
  d.coverage.official_conference_calendar_fallbacks=fixtureData?.official_conference_calendar_fallbacks??0;
  d.coverage.school_calendars_checked=fixtureData?.school_calendars_checked??0;
  d.coverage.school_calendars_missing=fixtureData?.school_calendars_missing??0;
  d.coverage.school_calendars_unresolved=fixtureData?.school_calendars_unresolved??d.coverage.school_calendars_missing;
  d.coverage.reciprocal_fixtures=fixtureData?.reciprocal_fixtures??0;
  d.coverage.source_conflicts=fixtureData?.conflicts?.length??0;
  d.coverage.disputed_matchups_displayed=disputed;
  const version=d.as_of+'|'+(fixtureData?.generated_utc||'')+'|'+(fixtureData?.reviewed_sites_version||'')+'|'+verifiedLogoCount+'|'+(tournamentEvidence?.reviewed_on||'');
  if(state.version===version)return;
  state.version=version;
  state.certified=false; // Release requires independent season certification; never infer from a nonempty feed.
  state.data=d;state.teams=new Map(d.teams.map(t=>[t.id,t]));state.ranks=new Map(d.teams.filter(t=>state.certified&&t.d3_confirmed&&t.games_rated&&Number.isFinite(t.elo)).sort((a,b)=>b.elo-a.elo).map((t,i)=>[t.id,i+1]));
  state.seasonSeries=window.SLTCBBLowerSeries?.build(d.games,3);
  state.form=window.SLTSportsScorebug?.verifiedFormIndex?.(d.games.filter(g=>g.status==='final'&&g.elo_eligible&&!g.home_away_unresolved&&!g.exhibition).map(g=>({id:g.id,date:g.date,away:g.away,home:g.home,awayScore:g.away_score,homeScore:g.home_score,awayName:team(g.away).name,homeName:team(g.home).name})));
  for(const id of ['game-date','prev-date','next-date','team-search','conference-select','d3-rank-search','d3-today','d3-filters','d3-game-search']){const node=$(id);if(node)node.replaceWith(node.cloneNode(true));}
  $('status').textContent='NCAA DIII game-source edition · '+(d.as_of?new Date(d.as_of).toLocaleString():'Source refresh pending')+' · '+verifiedLogoCount+' mapped school logos';
  if(new URLSearchParams(location.search).has('team')){
   $('home-content').hidden=true;$('team-detail').hidden=false;renderTeam(d);
  }else renderHome(d);
 }catch(e){
  $('status').textContent='DIII verified feed unavailable; no fabricated statistics shown.';
  $('home-content').innerHTML='<div class="note">'+esc(e.message)+'</div>';
 }
}
start();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)start();});
setInterval(()=>{if(!document.hidden)start();},60000);
})();
