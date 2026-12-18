(()=>{
'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gender=(document.body.dataset.gender||new URLSearchParams(location.search).get('gender'))==='women'?'women':'men';
const path=gender==='women'?'d2-womens-basketball.html':'d2-mens-basketball.html';
const page=document.body.dataset.page;
const desk=document.documentElement.dataset.d2Desk;
const views={scores:'ledger',elo:'retro',teams:'teams',conferences:'conferences','matchup-lab':'matchup','schedule-recovery':'sources'};
const view=views[desk]||'';
const leagueModel=window.SLTD2ConferenceStandings;
const leagueHref=conference=>path+'?'+new URLSearchParams({view:'conferences',conference});
const isLeague=g=>leagueModel?.isLeagueGame(g,state.teams)===true;
const edition=gender==='women'?'Women’s':'Men’s';
const dept={
 scores:['THE DAILY LEDGER','Scores and fixtures. Select a game for RETRO analysis and the full Gamefile.'],
 elo:['THE POWER INDEX','The independent national RETRO table and the games behind it.'],
 teams:['THE SCHOOL DIRECTORY','Find any school and open its season schedule.'],
 conferences:['THE CONFERENCE DESK','Sort league and overall records or RETRO, and see the conference fixture list.'],
 'matchup-lab':['MATCHUP LAB','Compare two Division II teams using current RETRO ratings and their verified meetings.'],
 'schedule-recovery':['THE SOURCEBOOK','Published fixture coverage and verification by school.']
};
const route=(v,base=path)=>base+(v?'?view='+v:'');
const playersLink=(team)=>'d2-players.html?'+new URLSearchParams(team?{gender,team}:{gender});
const navLink=(text,href,active)=>'<a href="'+href+'"'+(active?' aria-current="page"':'')+'>'+text+'</a>';
function mount(){
 const ledger=desk==='scores';
 const header=$('d2-masthead');
 const banner='<a href="'+path+'">Sporting Life &amp; Times</a>';
 if(desk==='conferences')document.body.classList.add('d2-conference-page');
 if(ledger){
  document.body.classList.add('sl-ledger-page');
  header.parentElement.className='sl-shell';
  header.className='sl-header';
 }
 header.innerHTML=(ledger?
  '<div class="sl-meta"><span>INDEPENDENT SPORTS JOURNALISM &amp; DATA</span><span>DIVISION II / 2026–27</span></div><div class="sl-masthead">'+banner+'<span>THE COLLEGE BASKETBALL EDITION</span></div>':
  '<div class="topline"><a href="index.html">Independent sports journalism &amp; data</a><span>'+edition+' Division II · 2026–27</span></div><div class="masthead">'+banner+'</div><div class="edition-line">The College Basketball Edition</div>')+
  '<nav class="nav cbb-universal-nav chronicle-nav" aria-label="College basketball navigation"><div class="cbb-gender-bar cbb-edition-switch" role="group" aria-label="Division II edition">'+
  ['men','women'].map(sex=>'<a class="cbb-gender-option" href="'+route(view,'d2-'+sex+'s-basketball.html')+'"'+(sex===gender?' aria-current="page"':'')+'>'+(sex==='men'?'Men':'Women')+'</a>').join('')+'</div>'+
  navLink('Chronicle',path,page==='home'&&!desk)+navLink('Daily Ledger',route('ledger'),ledger)+navLink('RETRO Rankings',route('retro'),desk==='elo')+navLink('Conferences',route('conferences'),desk==='conferences')+
  '<details class="chronicle-more"><summary>More</summary><div class="chronicle-more-list">'+navLink('Find Your Team',route('teams'),desk==='teams')+navLink('Player Directory',playersLink())+navLink('Matchup Lab',route('matchup'),desk==='matchup-lab')+navLink('Sources and Coverage',route('sources'),desk==='schedule-recovery')+navLink('Division I','ncaam.html?gender='+gender)+navLink('All Sports','sports.html')+'</div></details></nav>';
 if(page!=='home')return;
 const [title,deck]=dept[desk]||['THE HARDWOOD CHRONICLE',edition+' Division II basketball'];
 const main=$('d2-main');
 if(desk){
  if(desk==='conferences')return;
  main.insertAdjacentHTML('beforebegin','<section class="slt-department-band" aria-label="'+title+'"><div class="slt-department-kicker"><span>COLLEGE BASKETBALL / DIVISION II</span><span>2026–27 EDITION</span></div><h1>'+title+'</h1><p>'+deck+'</p></section>');
 }else{
  document.body.setAttribute('data-d2-front','');
  document.body.classList.add('chronicle-front-page');
  header.classList.add('chronicle-masthead');
  main.classList.add('chronicle-main');
  main.insertAdjacentHTML('afterbegin','<section class="chronicle-nameplate"><h1>The Hardwood Chronicle</h1><p>'+edition+' Division II Basketball</p></section><section class="cbb-front-edition" data-d2-news data-chronicle-wire aria-labelledby="edition-news-title"><div class="cbb-front-title"><h2 id="edition-news-title">The Leading Stories</h2><span class="slt-front-status chronicle-news-stamp" role="status">Opening the news desk…</span></div><div class="slt-front-grid chronicle-news-content" aria-live="polite"><p>Checking current verified reports…</p></div></section><section class="chronicle-desks" aria-labelledby="chronicle-desks-title"><h2 id="chronicle-desks-title">Basketball Desks</h2><div class="chronicle-desk-grid"><section><h3>Games &amp; Teams</h3><a href="'+route('ledger')+'">Daily Ledger</a><a href="'+route('conferences')+'">Conference Standings</a><a href="'+route('teams')+'">Team Directory</a></section><section><h3>RETRO &amp; Statistics</h3><a href="'+route('retro')+'">RETRO Rankings</a><a href="'+route('matchup')+'">Matchup Lab</a></section><section><h3>Sources &amp; Records</h3><a href="'+route('sources')+'">Sources and Coverage</a></section></div></section>');
 }
}
const state={data:null,teams:new Map(),form:null,ranks:new Map(),watermarks:new Map()};
const link=t=>t.outside_division===true ? (/^https:\/\//.test(t.official_url||'')?t.official_url:'') : 'd2-team.html?gender='+encodeURIComponent(gender)+'&team='+encodeURIComponent(t.id);
const name=t=>esc(t?.name||t?.id||'Unknown school');
const gameLink=g=>'d2-game.html?gender='+encodeURIComponent(gender)+'&game='+encodeURIComponent(g.id);
const tipMinute=v=>{const m=/^(1[0-2]|0?[1-9]):([0-5][0-9])\s*(AM|PM)\s*ET$/i.exec(String(v||'').trim());return m?(Number(m[1])%12)*60+Number(m[2])+(m[3].toUpperCase()==='PM'?720:0):1440;};
const chronological=(a,b)=>String(a.date).localeCompare(String(b.date))||tipMinute(a.start_time)-tipMinute(b.start_time)||String(a.id).localeCompare(String(b.id));
const label=t=>t?.conference||'Conference unverified';
const memberBadge=t=>t?.not_eligible_for_dii_elo?'<small class="member-tag" title="'+esc(t.membership_status||t.membership_note||'Not eligible for 2026–27 DII Elo')+'">NOT IN 2026–27 DII ELO</small>':'';
const color=v=>/^#[0-9a-f]{6}$/i.test(v||'')?v:'#274c5e';
// The crest and its glass/rings are only for the clickable foreground button.
// Use separately reviewed school art, never assume a foreground crest is raw.
function rawD2Watermark(t){
 const reviewed=state.watermarks.get(String(t?.id||''));
 if(reviewed)return reviewed;
 const patched=String(t?.schedule_logo||'');
 if(/^https:\/\/(?:www\.ncaa\.com\/sites\/default\/files\/images\/logos\/schools\/bgl|ncaa-api\.henrygd\.me\/logo)\/[a-z0-9-]+\.svg$/i.test(patched))return patched;
 const slug=String(t?.slug||'');
 return /^[a-z0-9-]+$/i.test(slug)?'https://www.ncaa.com/sites/default/files/images/logos/schools/bgl/'+slug+'.svg':'';
}
function logo(t){
 const slug=String(t?.slug||'').replace(/[^a-z0-9-]/gi,'');
 const imgSrc=t.schedule_logo|| (slug?'https://www.ncaa.com/sites/default/files/images/logos/schools/bgl/'+encodeURIComponent(slug)+'.svg':'');
 const fallback=t.schedule_logo_backup||(slug?'https://ncaa-api.henrygd.me/logo/'+encodeURIComponent(slug)+'.svg':'');
 const branded=/^#[0-9a-f]{6}$/i.test(t?.primary||'')&&/^#[0-9a-f]{6}$/i.test(t?.secondary||'');
 const initials=String(t?.name||'?').replace(/\b(?:university|college|of|at|the)\b/gi,'').trim().split(/\s+/).slice(0,2).map(v=>v[0]||'').join('').toUpperCase();
 const colors='style="--mbb-primary:'+(branded?color(t.primary):'#415969')+';--mbb-secondary:'+(branded?color(t.secondary):'#94a5af')+'"';
 const description=branded?(t?.color_provenance||'School colors from source provider'):'Brand colors unavailable; neutral rings used';
 return '<span class="logo-shell d2-crest mbb-mark mbb-mark--art-flat '+(branded?'branded':'unbranded')+
  (imgSrc?'':' mbb-mark--missing')+'" data-ring-count="2" data-cbb-team-href="'+esc(state.teams.has(String(t.id))?link(t):'')+'" data-cbb-team-name="'+esc(t.name||'Team')+'" title="'+esc(description)+'" '+colors+'>'+
  (imgSrc?'<img class="mbb-mark__img" loading="lazy" decoding="async" alt="" src="'+esc(imgSrc)+'" '+
  (fallback?'data-logo-fallback="'+esc(fallback)+'" ':'')+
  'onerror="if(this.dataset.logoFallback){this.src=this.dataset.logoFallback;delete this.dataset.logoFallback}else{this.parentElement.classList.add(\'mbb-mark--missing\');this.remove()}">':'')+
  '<span class="mbb-mark__initials" aria-hidden="true">'+esc(initials)+'</span></span>';
}
function school(id){return state.teams.get(String(id))||{id:String(id),name:id,slug:''}}
const rankedTeams=teams=>teams.filter(t=>!t.not_eligible_for_dii_elo&&
 Number.isFinite(t.elo)&&(t.w||0)+(t.l||0)>0).sort((a,b)=>b.elo-a.elo||b.w-a.w||a.name.localeCompare(b.name));
const webUrl=value=>/^https:\/\/[^\s"'<>]+$/i.test(String(value||''))?esc(value):'';
const radioByTeam=new Map();
function indexRadio(registry){
 radioByTeam.clear();
 if(registry?.season!=='2026-27'||!Array.isArray(registry.entries))return;
 for(const row of registry.entries){
  if(row?.division!=='II'||row.gender!==gender||!state.teams.has(row.team_id)||
    typeof row.label!=='string'||!row.label.trim()||typeof row.scope!=='string'||!row.scope.trim()||
    !['AM/FM','Digital audio'].includes(row.medium)||!webUrl(row.source_url))continue;
  const scoped=row.game_date!==undefined||row.opponent_team_id!==undefined||row.game_id!==undefined;
  if(scoped&&(!/^202[67]-[0-9]{2}-[0-9]{2}$/.test(row.game_date||'')||
     !/^[a-z0-9-]+$/i.test(row.opponent_team_id||'')||row.opponent_team_id===row.team_id||
     !/^[a-z0-9-]+$/i.test(row.game_id||'')))continue;
  const entries=radioByTeam.get(row.team_id)||[];
  entries.push(row);radioByTeam.set(row.team_id,entries);
 }
}
function radioLink(label,url){
 const href=webUrl(url);
 return href?'<a href="'+href+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':esc(label);
}
function scopedRadio(g){
 if(!g||!/^(?:scheduled|live|final)$/.test(g.status||'')||/cancel|postpon|suspend/i.test(g.status_detail||''))return [];
 const id=String(g.id||''), day=g.date, sides=[String(g.away),String(g.home)];
 return sides.flatMap((team,i)=>(radioByTeam.get(team)||[]).filter(r=>r.game_id===id&&r.game_date===day&&r.opponent_team_id===sides[1-i]));
}
function radioForGame(g){
 const rows=scopedRadio(g).map(r=>'<div class="sl-tv-row d2-confirmed-radio"><span>'+
  (r.medium==='AM/FM'?'Radio':'Audio')+'</span><div class="sl-tv-links"><strong>'+esc(school(r.team_id).name)+'</strong> · '+
  radioLink(r.label,webUrl(r.listen_url)?r.listen_url:r.source_url)+(webUrl(r.listen_url)?' · '+radioLink('Source',r.source_url):'')+'</div></div>');
 return rows.length?'<div class="d2-game-radio" aria-label="Confirmed game radio and audio">'+rows.join('')+'</div>':'';
}
function radioDirectory(ids,game=null){
 const rows=[...new Set(ids.map(String))].flatMap(id=>(radioByTeam.get(id)||[]).filter(r=>!game||!r.game_id).map(r=>
  '<li>'+esc(school(id).name)+' · '+esc(r.medium)+' · '+radioLink(r.label,webUrl(r.listen_url)?r.listen_url:r.source_url)+(webUrl(r.listen_url)&&r.listen_url!==r.source_url?' · '+radioLink('Source',r.source_url):'')+
  ' <small>('+esc(r.scope)+')</small></li>')).join('');
 return rows?'<details class="d2-radio-directory"><summary>Team radio &amp; audio</summary><ul>'+rows+
  '</ul><p>Check individual games for confirmed stations.</p></details>':'';
}
function ledgerBroadcast(g,phase,liveTopline,interrupted,pick,compactFinalLabel=""){
 const time=interrupted||compactFinalLabel||String(g.start_time||'').trim()||(phase==='final'?'Final':phase==='live'?'Live':'TBA');
 const network=String(g.network||'').trim();
 const venue=String(g.venue||g.venue_city||'').trim();
 const right='<span class="sl-broadcast-right">'+(network?'<span class="sl-broadcast-tv"><b>TV</b> <span title="'+
   esc(network)+'">'+esc(network)+'</span></span>':'')+'<span class="sl-broadcast-chevron" aria-hidden="true"></span></span>';
 const pickText=pick?'RETRO '+Math.round(pick.probability*100)+'%':'';
 const pickLabel=pick?(pick.team==='Even'?'RETRO win chance: 50% each':pick.team+' '+Math.round(pick.probability*100)+'% RETRO win chance'):'';
 const summary=liveTopline?
   '<summary class="sl-broadcast-summary sl-broadcast-summary--live">'+liveTopline+
   '<span class="sl-live-disclosure-label">Broadcast and venue details</span><span class="sl-broadcast-chevron" aria-hidden="true"></span></summary>':
   '<summary class="sl-broadcast-summary" aria-label="'+esc(time+(network?' · TV '+network:'')+(pickLabel?' · '+pickLabel:'')+' · Broadcast and venue details')+'">'+
   '<span class="sl-broadcast-time" title="'+esc(pickLabel)+'">'+esc(time)+(pickText?' · '+esc(pickText):'')+'</span>'+right+'</summary>';
 const stream=webUrl(g.stream_url);
 const broadcast=(stream||network)?'<div class="sl-tv-row" aria-label="Television"><span>TV</span><div class="sl-tv-links">'+
   (stream?'<a href="'+stream+'" rel="noopener noreferrer" target="_blank">'+esc(network||'Watch stream')+'</a>':esc(network))+'</div></div>':'';
 return '<details class="sl-broadcast">'+summary+'<div class="sl-broadcast-body">'+
   ((liveTopline||compactFinalLabel)&&g.start_time?'<div class="sl-broadcast-venue"><span>Tipoff</span> '+esc(g.start_time)+'</div>':'')+
   '<div class="sl-broadcast-venue"><span>Venue</span> '+esc(venue||'Location not reported')+'</div>'+broadcast+radioForGame(g)+radioDirectory([g.away,g.home],g)+'</div></details>';
}
const easternTipDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'});
const easternTipClock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function displayedPickDeadline(g,pick){
 const archived=Date.parse(pick.tipoff);
 const corrected=tipMinute(g.start_time), previous=tipMinute(g.tipoff_corrected_from);
 const oldEastern=easternTipClock.format(archived).split(':').map(Number);
 if(!Array.isArray(g.tipoff_source_urls)||new Set(g.tipoff_source_urls).size<2||
    corrected>=1440||previous>=1440||g.date!==easternTipDate.format(archived)||
    previous!==oldEastern[0]*60+oldEastern[1])return archived;
 const verified=archived+(corrected-previous)*60e3;
 const newEastern=easternTipClock.format(verified).split(':').map(Number);
 // Use the corrected time for display only, never for editing the receipt.
 // Reject offset transitions or any receipt not captured before both times.
 return g.date===easternTipDate.format(verified)&&corrected===newEastern[0]*60+newEastern[1]&&
   Date.parse(pick.captured_at)<Math.min(archived,verified)?verified:archived;
}
function mensPick(g,away,home){
 if(gender!=='men'||g.elo_eligible!==true||g.exhibition||!['scheduled','live','final'].includes(g.status)||
    /cancel|postpon|suspend|delay|disput|conflict|review/i.test([g.status,g.status_detail].join(' ')))return null;
 const pick=g.retro_mens_pick;
 if(pick?.model!=='d2-men-retro-v1'||pick.away!==g.away||pick.home!==g.home||pick.neutral!==g.neutral||
    !Number.isFinite(pick.home_win_pct)||pick.home_win_pct<0||pick.home_win_pct>100||
    !(Date.parse(pick.captured_at)<Date.parse(pick.tipoff)))return null;
 if(g.status==='scheduled'&&Date.now()>=displayedPickDeadline(g,pick))return null;
 const margin=Number.isFinite(pick.home_margin)?pick.home_margin:null;
 const side=pick.home_win_pct===50?'even':pick.home_win_pct>50?'home':'away';
 return {team:side==='even'?'Even':side==='home'?home.name:away.name,
  probability:Math.max(pick.home_win_pct,100-pick.home_win_pct)/100,
  margin,homePct:pick.home_win_pct};
}
function mensPickLine(p,away,home){
 if(!p)return '';
 const spread=p.margin?(' · '+p.team+' −'+Math.abs(p.margin).toFixed(1)+' projected'):
    p.margin===0?' · Even projected margin':'';
 return esc(away.name+' '+(100-p.homePct).toFixed(1)+'% · '+home.name+' '+p.homePct.toFixed(1)+'%'+spread);
}
function ledgerConferenceMark(team){
 // A scheduling partner or team with unverified membership must not inherit
 // a league badge. The same official artwork ships on both Ledger editions.
 if(team?.d2_confirmed!==true||team.not_eligible_for_dii_elo||!team.conference)return null;
 const mark=window.SLTD2ConferenceDesk?.conferenceInfo?.(team.conference);
 return mark?.art?{name:mark.name,label:mark.short,url:mark.art,href:leagueHref(team.conference)}:null;
}
function ledgerConferenceFallback(event){
 const img=event.target;
 if(!img?.matches?.('.ledger26-conference-mark'))return;
 const link=img.closest('a.ledger26-conference-link');
 if(link&&img.dataset.conferenceLabel)link.dataset.conferenceFallback=img.dataset.conferenceLabel;
}
function ledgerGame(g,conferenceCard=false){
 const leanD2=page==='home'&&desk==='scores'&&!conferenceCard;
 const sb=window.SLTSportsScorebug;
 const phase=g.status==='final'?'final':g.status==='live'?'live':'upcoming';
 const away=school(g.away),home=school(g.home);
 const live=phase==='live',final=phase==='final';
 const publishedStatus=String(g.status_detail||g.period||'').trim();
 const interruption=String(g.status||'')+' '+publishedStatus;
 const interrupted=/cancel|postpon|suspend|delay/i.test(interruption);
 const interruptionLabel=publishedStatus||String(g.status||'').replace(/^./,letter=>letter.toUpperCase());
 const eligibleForecast=!interrupted&&g.verified===true&&g.elo_eligible===true&&
   typeof g.pred_home_pct==='number'&&g.pred_home_pct>=0&&g.pred_home_pct<=100;
 const probability=eligibleForecast?g.pred_home_pct/100:null;
 // Published DII win probability is not a predicted point spread, live price, or archived DI receipt.
 const favorite=probability!==null&&probability>=.5?home:away;
 const pick=mensPick(g,away,home);
 const forecast=phase==='upcoming'?(gender==='men'?pick:probability!==null?{
   team:favorite.name,probability:Math.max(probability,1-probability)
 }:null):null;
 const saved=live&&pick?{team:pick.team,probability:pick.probability,margin:pick.margin===null?null:Math.abs(pick.margin)}:null;
 let detailsForecast='',liveTopline='';
 const toLine=(t,score)=>({
   id:String(t.id),name:t.name,score:phase==='upcoming'?null:score,
   crest:logo(t),
   teamHref:state.teams.has(String(t.id))?link(t):'',
   color:color(t.primary),
   watermarkArt:rawD2Watermark(t),
   conferenceMark:leanD2?ledgerConferenceMark(t):null,
   record:Number.isInteger(t.w)&&Number.isInteger(t.l)?t.w+'–'+t.l:'',
   retroSnapshot:state.ranks.has(t.id)?{elo:t.elo,rank:state.ranks.get(t.id)}:null,
   efficiency:t.efficiency?{offenseRank:t.efficiency.offense_rank,defenseRank:t.efficiency.defense_rank,
    adjO:t.efficiency.adj_o,adjD:t.efficiency.adj_d,asOf:state.data.retro_efficiency?.through}:null,
   scouting:sb?.formAt?.(state.form,t.id,g.date,g.id,phase)
 });
 const clock=String(g.clock||'').trim();
 const status=live?(clock&&!publishedStatus.includes(clock)?[clock,publishedStatus].filter(Boolean).join(' · '):publishedStatus)||'LIVE':
   final&&/^FINAL(?:\s*\/\s*OT|\s*\(OT\))?$/i.test(publishedStatus)?publishedStatus:final?'FINAL':'';
 const kind=g.nonmember_opponent?'Nonmember opponent · not rated':isLeague(g)?'Conference game':g.neutral?'Neutral site':'';
 const matchup=away.name+(g.neutral?' vs. ':' at ')+home.name;
 const scorebug=sb?.render({
   phase,gender,status,tipoff:g.start_time||'',network:g.network||'',
   compactFinal:true,
   showThreeRetroRanks:true,omitUnavailableRatings:true,leanLedger:true,
   omitUnavailableLiveOdds:true,suppressPress:true,suppressMonogram:true,suppressTipoffFallback:true,
   captureDetails:markup=>{detailsForecast=markup;},captureLiveTopline:markup=>{liveTopline=markup;},
   forecast,livePregameForecast:saved,away:toLine(away,g.away_score),home:toLine(home,g.home_score)
 })||'<p class="sl-empty">Scorebug temporarily unavailable.</p>';
 const source=webUrl(g.source_url);
 const open=String(g.id)===new URLSearchParams(location.search).get('game');
 const receipt=gender==='men'?(pick?'<p class="ledger26-detail-note">'+(phase==='upcoming'?'RETRO pregame projection: ':'Saved RETRO pregame pick: ')+mensPickLine(pick,away,home)+'</p>':
   phase!=='upcoming'?'<p class="ledger26-detail-note">No saved pregame RETRO pick.</p>':''):eligibleForecast&&phase!=='upcoming'?'<p class="ledger26-detail-note">Published pregame estimate: '+esc(away.name)+' '+(100-g.pred_home_pct).toFixed(1)+'% · '+esc(home.name)+' '+g.pred_home_pct.toFixed(1)+'%</p>':'';
 const prior=leanD2&&window.SLTCBBLowerSeries?.previous(g,state.seasonSeries);
 const series=prior?window.SLTCBBLowerSeries.render(prior,id=>school(id).name,gameLink(prior)):'';
 const header=ledgerBroadcast(g,phase,interrupted?'':liveTopline,interrupted?interruptionLabel:'',
   phase==='upcoming'?pick:null,leanD2&&final?status:'');
 return '<article class="sl-game ledger26-card ledger26-card--'+gender+(conferenceCard?' slt-conference-game':'')+'" data-game-phase="'+phase+'"'+
   (g.exhibition?' data-exhibition="true"':'')+(interrupted?' data-game-interrupted="true"':'')+(leanD2?' data-d2-ledger-compact':'')+'>'+
   (leanD2?'<div class="d2-ledger-topline">'+header+'<a class="d2-ledger-gamefile" href="'+esc(gameLink(g))+
    '" aria-label="Open '+esc(matchup)+' Gamefile">Gamefile <span aria-hidden="true">›</span></a></div>':header)+
   '<details class="sl-game-expansion ledger26-expand" data-game-id="'+esc(g.id)+'"'+(open?' open':'')+'>'+
   '<summary class="ledger26-summary" aria-label="Expand '+esc(matchup)+' game details">'+scorebug+series+
   (leanD2?'':'<span class="'+(conferenceCard?'ledger26-instruction':'ledger26-lean-open')+'" aria-hidden="true">Gamefile ›</span>')+
   '</summary><div class="ledger26-expanded">'+
   (detailsForecast?'<div class="ledger26-forecast-details">'+detailsForecast+'</div>':'')+receipt+
   '<div class="sl-game-footer ledger26-links"><span>'+esc(kind||(final?'Reported final':live?'Published live scoreboard':'Sourced fixture'))+'</span>'+
   (source?'<a class="sl-details" href="'+source+'" target="_blank" rel="noopener noreferrer">Verified source ↗</a>':'')+
   '<a class="sl-details" href="'+esc(gameLink(g))+'">Open full Gamefile ↗</a></div>'+
   (window.SLTD2BoxScore?.slot(g,away,home,gender)||'')+'</div></details></article>';
}
function game(g,includeLink=true){
 const away=school(g.away),home=school(g.home),final=g.status==='final';
 const live=g.status==='live',scoreShown=final||live;
 const time=g.start_time||(g.tipoff_as_posted?g.tipoff_as_posted+' · TIME ZONE UNCONFIRMED':'Tipoff TBA');
 const mode=final?'final':live?'live':'upcoming';
 const line=t=>({name:t.name||'Unverified school',score:scoreShown?(t.id===away.id?g.away_score:g.home_score):null,
   crest:logo(t),teamHref:state.teams.has(String(t.id))?link(t):'',scouting:window.SLTSportsScorebug?.formAt?.(state.form,t.id,g.date,g.id,mode),
   watermarkArt:rawD2Watermark(t),
   color:color(t.primary),record:(t.w||0)+'–'+(t.l||0),
   retro:!t.not_eligible_for_dii_elo&&Number.isFinite(Number(t.elo))?'RETRO '+Math.round(Number(t.elo)):'RETRO —'});
 const pick=mensPick(g,away,home);
 const scorebug=window.SLTSportsScorebug?.render({phase:mode,compactFinal:true,forecast:mode==='upcoming'?pick:null,
  suppressTipoffFallback:gender==='men',
  status:live?(g.status_detail||g.period||'LIVE'):'',away:line(away),home:line(home)});
 const probability=(g.pred_home_pct===null||g.pred_home_pct===undefined)?null:Number(g.pred_home_pct);
 const validPct=Number.isFinite(probability)&&probability>=0&&probability<=100;
 const change=v=>(Number(v)>0?'+':'')+Number(v).toFixed(1);
 const odds=gender==='men'?(pick?'<p class="ledger26-detail-note">'+(mode==='upcoming'?'RETRO pregame projection: ':'Saved RETRO pregame pick: ')+mensPickLine(pick,away,home)+'</p>':''):validPct?'<p class="ledger26-detail-note">Pregame home win chance: '+probability.toFixed(1)+
  '% · experimental RETRO model</p>'+
  (final&&Number.isFinite(Number(g.elo_change_home))?
   '<p class="ledger26-detail-note">RETRO change: '+esc(away.name)+' '+esc(change(g.elo_change_away))+
   ' / '+esc(home.name)+' '+esc(change(g.elo_change_home))+'</p>':''):'';
 const venue=g.venue||(g.venue_city?g.venue_city+' · Arena not confirmed':'Venue awaiting official confirmation');
 const broadcast=g.network||'Broadcast unconfirmed';
 const details='<div class="ledger26-expanded"><p class="ledger26-detail-note">'+
  esc(g.date+' · '+time+(g.neutral?' · NEUTRAL SITE':'')+(isLeague(g)?' · CONFERENCE GAME':''))+'</p>'+odds+
  '<p class="ledger26-detail-note"><a href="'+link(away)+'">'+name(away)+'</a> · <a href="'+
  link(home)+'">'+name(home)+'</a></p>'+
  (g.source_url&&/^https:\/\//.test(g.source_url)?'<p><a href="'+esc(g.source_url)+
  '" target="_blank" rel="noopener noreferrer">VIEW VERIFIED SOURCE ↗</a></p>':'')+
  (includeLink?window.SLTD2BoxScore?.slot(g,away,home,gender)||'':'')+
  (includeLink?'<p><a href="'+gameLink(g)+'">OPEN FULL GAMEFILE ↗</a></p>':'')+
  '</div>';
 return '<article class="game-card ledger26-card ledger26-card--'+mode+'"><div class="ledger26-meta"><span class="ledger26-venue"><strong class="d2-visible-tipoff">'+esc(final?'FINAL':live?(g.status_detail||'LIVE'):time)+'</strong> · '+esc(venue)+
  '</span><span class="ledger26-network">'+esc(broadcast)+'</span></div><details class="ledger26-expand"><summary class="ledger26-summary">'+
  (scorebug||'<p class="note">Scorebug unavailable</p>')+
  '<span class="ledger26-instruction">Game details</span></summary>'+details+'</details></article>';
}
function renderLedger(d,today){
 const picker=$('game-date');
 const query=new URLSearchParams(location.search);
 const search=$('sl-search');
 const filters=$('sl-filters');
 const label=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'long',month:'long',day:'numeric'});
 let filter=filters.querySelector('[aria-pressed="true"]').dataset.filter;
 picker.value=query.get('date')||today;
 if(!picker.value)picker.value=today;
 function showDate(){
  const date=picker.value||today;
  const url=new URL(location.href);
  if(date!==today||url.searchParams.has('date'))url.searchParams.set('date',date);
  history.replaceState(null,'',url);
  $('sl-date').textContent=label.format(new Date(date+'T12:00:00Z'));
  const needle=search.value.trim().toLowerCase();
  const selected=d.games.filter(g=>g.date===date&&(filter==='all'||g.status===filter)&&
   (!needle||[g.away,g.home].some(id=>String(school(id).name).toLowerCase().includes(needle))));
  selected.sort(chronological);
  const onDay=d.games.filter(g=>g.date===date);
  for(const choice of filters.querySelectorAll('[data-filter]')){
   choice.querySelector('span').textContent=choice.dataset.filter==='all'?onDay.length:onDay.filter(g=>g.status===choice.dataset.filter).length;
  }
  $('sl-count').textContent=selected.length+' '+(selected.length===1?'game':'games');
  $('sl-games').innerHTML=selected.length?selected.map(g=>ledgerGame(g)).join(''):'<div id="game-grid" class="sl-empty"><strong>No games shown</strong><p>Choose another date or change the filters.</p></div>';
 }
 picker.onchange=showDate;
 search.oninput=showDate;
 filters.onclick=event=>{
  const button=event.target.closest('[data-filter]');
  if(!button)return;
  filter=button.dataset.filter;
  for(const choice of filters.querySelectorAll('[data-filter]')){
   choice.classList.toggle('is-active',choice===button);
   choice.setAttribute('aria-pressed',String(choice===button));
  }
  showDate();
 };
 for(const [id,step] of [['sl-prev',-1],['sl-next',1]])$(id).onclick=()=>{
  const date=new Date((picker.value||today)+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+step);
  picker.value=date.toISOString().slice(0,10);
  showDate();
 };
 $('sl-reload').onclick=init;
 $('sl-today').onclick=()=>{picker.value=today;showDate();};
 showDate();
}
function conferenceButton(t,cls){
 const conf=window.SLTD2ConferenceDesk?.conferenceInfo?.(t.conference)||{name:t.conference,short:t.conference};
 return t.conference?'<a class="'+cls+(conf.art?' '+cls+'--mark':'')+
  (conf.dark?' '+cls+'--dark':'')+'" href="'+esc(leagueHref(t.conference))+'" aria-label="'+
  esc(conf.name)+' standings" title="'+esc(conf.name)+'">'+
  (conf.art?'<img src="'+esc(conf.art)+'" alt="" data-logo-watermark loading="lazy" decoding="async" onerror="this.nextElementSibling.hidden=false;this.remove()">':'')+
  '<b'+(conf.art?' hidden':'')+'>'+esc(conf.name==='Independent'?'Independent':conf.short)+'</b></a>':'';
}
function directoryPill(t){
 const rank=state.ranks.get(t.id), tier=window.SLTSportsScorebug?.retroRankTier?.(rank);
 const total=(t.w||0)+(t.l||0);
 const stats=rank?'<span class="d2-directory-rank"'+(tier?' data-retro-tier="'+tier+'"':'')+' aria-label="RETRO rank '+rank+'">#'+rank+'</span>'+
  '<b class="d2-directory-rating">RETRO '+t.elo.toFixed(1)+'</b><span>'+esc(t.w+'–'+t.l)+' · '+(100*t.w/total).toFixed(1)+'%</span>':
  (memberBadge(t)||'<span>No verified DII rating yet</span>');
 const art=rawD2Watermark(t);
 const crest=logo(t);
 const confLink=conferenceButton(t,'d2-directory-conference');
 return '<li class="d2-directory-pill" style="--school-primary:'+color(t.primary)+'">'+
  (art?'<img class="d2-directory-watermark" data-logo-watermark src="'+esc(art)+'" alt="" aria-hidden="true" loading="lazy" decoding="async" onerror="this.remove()">':'')+
  '<a class="d2-directory-school" href="'+esc(link(t))+'">'+crest+
  '<span class="d2-directory-identity"><strong>'+name(t)+'</strong><span class="d2-directory-stats">'+stats+'</span></span></a>'+
  confLink+'</li>';
}
function renderDirectory(teams){
 const search=$('team-search'), board=$('team-directory'),browse=$('d2-directory-browse'),count=$('directory-count');
 const top=rankedTeams(teams).slice(0,25);
 const searchable=teams.slice().sort((a,b)=>a.name.localeCompare(b.name));
 let all=false;
 function render(){
  const query=search.value.trim().toLowerCase();
  const rows=query?searchable.filter(t=>[t.name,t.id,label(t)].some(x=>String(x).toLowerCase().includes(query))):(all||!top.length?searchable:top);
  board.innerHTML=rows.map(directoryPill).join('');
  $('d2-directory-empty').hidden=rows.length>0;
  browse.textContent=all?'Show RETRO Top 25':'Browse all schools';
  browse.hidden=!!query||!top.length;
  browse.setAttribute('aria-pressed',String(all));
  count.textContent=query?rows.length+' of '+teams.length+' schools match':
   all||!top.length?teams.length+' schools · alphabetical':'RETRO Top '+top.length+' · '+teams.length+' schools searchable';
 }
 search.addEventListener('input',render);
 browse.addEventListener('click',()=>{all=!all;render();});
 render();
}
function renderHome(d){
if(!desk)return;
const teams=[...state.teams.values()].filter(t=>!t.outside_division).sort((a,b)=>Number(!!a.not_eligible_for_dii_elo)-Number(!!b.not_eligible_for_dii_elo)||a.name.localeCompare(b.name));
const games=d.games||[];
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
if(desk==='conferences'){
 window.SLTD2ConferenceDesk.render({
  root:$('conferences'),teams,games,model:leagueModel,href:conference=>conference?leagueHref(conference):route('conferences'),
  teamHref:link,gameHref:gameLink,crest:logo,watermark:rawD2Watermark,rank:t=>state.ranks.get(t.id),compare:chronological,
  today,edition,renderGame:g=>ledgerGame(g,true),esc,
  setEditionLink:alias=>{
   for(const a of document.querySelectorAll('#d2-masthead .cbb-gender-option')){
    const url=new URL(a.href);url.searchParams.set('conference',alias);a.href=url;
   }
  }
 });
 return;
}
if(desk==='matchup-lab'){renderMatchup(d,teams);return;}
if(desk==='teams'){renderDirectory(teams);return;}
const finals=games.filter(g=>g.status==='final'&&g.elo_eligible);
const transitionCount=teams.filter(t=>t.not_eligible_for_dii_elo).length;
if(desk==='scores'){
 renderLedger(d,today);
 return;
}
$('directory-count').textContent=teams.length+' listed programs · '+transitionCount+' excluded from DII Elo';
const ranked=rankedTeams(teams);
const hasGames=finals.length>0;
const scheduleBySchool=new Map(teams.map(t=>[t.id,[]]));
for(const g of games.slice().sort(chronological)){
 scheduleBySchool.get(g.home)?.push(g);
 scheduleBySchool.get(g.away)?.push(g);
}
const gameDateLabel=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'});
const minuteParts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}).format(new Date()).split(':');
const localMinute=Number(minuteParts[0])*60+Number(minuteParts[1]);
function rankingSlips(t){
 const schedule=scheduleBySchool.get(t.id);
 const last=schedule.findLast(g=>g.status==='final'&&g.verified&&Number.isInteger(g.home_score)&&Number.isInteger(g.away_score));
 const next=schedule.find(g=>g.status==='scheduled'&&(g.date>today||
  (g.date===today&&tipMinute(g.start_time)>localMinute)));
 const describe=(g,completed)=>{
  if(!g)return null;
  const home=g.home===t.id;
  const score=home?g.home_score:g.away_score,other=home?g.away_score:g.home_score;
  const won=completed&&score>other;
  return {href:gameLink(g),kind:completed?(won?'win':'loss'):'next',
   opponent:school(home?g.away:g.home).name,location:home||g.neutral?'vs.':'at',
   day:g.date,dateLabel:gameDateLabel.format(new Date(g.date+'T12:00:00Z')),
   scoreline:completed?(won?'W ':'L ')+score+'–'+other:'',tipoff:completed?'':g.start_time};
 };
 const gamesNode=document.createElement('div');
 gamesNode.setAttribute('data-ranking-games',t.id);
 const slips=window.SLTRankingGames?.gameSlips(describe(last,true),describe(next,false));
 if(slips)gamesNode.append(slips);
 return gamesNode;
}
function retroPill(t,rank,value=t.elo,metric="RETRO"){
 const tier=window.SLTSportsScorebug?.retroRankTier?.(rank);
 const tierAttr=tier?' data-retro-tier="'+tier+'"':'';
 const art=rawD2Watermark(t);
 const watermark=art?'<img class="rank-pill-watermark" src="'+esc(art)+'" alt="" aria-hidden="true" loading="lazy" decoding="async" onerror="this.hidden=true">':'';
 const conference=conferenceButton(t,'d2-retro-conference');
 const tr=document.createElement('tr');
 tr.className='rank-scoreline';
 tr.style.setProperty('--rank-school-color',color(t.primary));
 tr.innerHTML='<td><span class="retro-pill-rank"'+tierAttr+' aria-label="'+esc(metric+(rank==null?' not ranked':' rank '+rank))+'">'+(rank==null?'—':'#'+rank)+'</span>'+watermark+'</td>'+
  '<td><span class="rank-school">'+logo(t)+'<a href="'+esc(link(t))+'">'+name(t)+'</a></span></td>'+
  '<td><span class="retro-pill-value"'+tierAttr+'>'+value.toFixed(1)+'</span></td>'+
  '<td class="rank-record">'+esc(t.w+'–'+t.l)+'</td>'+
  '<td class="rank-explanation">'+conference+'</td>';
 const slips=rankingSlips(t);
 slips.className='rank-scoreline-games';
 tr.lastElementChild.append(slips);
 return tr;
}
function retroTable(rowsId,label,metric="RETRO rating",coverage=false){
 return '<div class="rank-table-wrap rank-table-wrap--retro"><table class="rank-table" aria-label="'+label+'">'+
  '<thead><tr><th scope="col">Rank</th><th scope="col">School</th><th scope="col">'+esc(metric)+'</th>'+
  '<th scope="col">'+(coverage?'Verified boxes':'Verified DII W–L')+'</th><th scope="col">Conference and games</th></tr></thead><tbody id="'+rowsId+'"></tbody></table></div>';
}
$('elo-note').textContent=(hasGames?'Early-season ratings from verified Division II finals; see model calibration status below.':'Every program began at Elo 1500; no artificial carryover or rankings before verified games.')+' · Home edge '+(d.model?.home_elo_edge??'TBA')+' · K '+(d.model?.k??'TBA')+' · '+(d.model?.status||'Calibration pending')+'.';
if(desk==='elo'){
 const poll=new URLSearchParams(location.search).get('poll'),coaches=poll==='coaches';
 const split=poll==='offense'||poll==='defense';
 const nav=document.createElement('nav');nav.className='d2-poll-tabs';nav.setAttribute('aria-label','Division II rankings');
 const pollLabel=gender==='women'?'WBCA Coaches':'NABC Coaches';
 nav.innerHTML=navLink('RETRO',route('retro'),!coaches&&!split)+navLink('RETRO Offense',route('retro')+'&amp;poll=offense',poll==='offense')+
  navLink('RETRO Defense',route('retro')+'&amp;poll=defense',poll==='defense')+navLink(pollLabel,route('retro')+'&amp;poll=coaches',coaches);
 $('elo-board').before(nav);
 const board=$('elo-board');
 if(split){
  const e=d.retro_efficiency, offense=poll==='offense', value=offense?'adj_o':'adj_d',
   rank=offense?'offense_rank':'defense_rank',title=offense?'RETRO Offense':'RETRO Defense';
  $('elo-note').textContent=e?e.verified_boxes+' of '+e.verified_finals+' verified DII finals have matched box scores. '+
   e.rated_teams+' schools meet the coverage minimum. '+(e.national_ranks?'Ranks are among qualified schools.':'National ranks are withheld while box score coverage builds.')+
   ' '+(offense?'Higher is better.':'Lower is better.'):'Collecting verified DII box scores. No ratings have been published yet.';
  const rows=teams.filter(t=>Number.isFinite(t.efficiency?.[value])).sort((a,b)=>
    (offense?-1:1)*(a.efficiency[value]-b.efficiency[value])||a.name.localeCompare(b.name));
  if(!rows.length){board.textContent='No schools meet the coverage minimum yet.';return;}
  board.innerHTML='<div class="rank-team-colors"><div id="rank-content" class="d2-retro-rankings"><section><h2>'+title+'</h2>'+
   '<label class="d2-retro-filter">Find a school <input id="d2-efficiency-search" type="search" autocomplete="off"></label>'+
   '<p id="d2-efficiency-empty" class="note" hidden>No rated schools match your search.</p>'+
   retroTable('d2-efficiency-rows',title,'Adjusted pts / 100 possessions',true)+'</section></div></div>';
  const search=$('d2-efficiency-search');
  function fill(){
   const q=search.value.trim().toLowerCase();
   const found=rows.filter(t=>t.name.toLowerCase().includes(q));
   $('d2-efficiency-empty').hidden=!!found.length;
   $('d2-efficiency-rows').replaceChildren(...found.map(t=>{
    const row=retroPill(t,t.efficiency[rank]??null,t.efficiency[value],title);
    row.querySelector('.rank-record').textContent=t.efficiency.games+'/'+t.efficiency.verified_finals;
    row.querySelector('.rank-record').title=t.efficiency.games+' of '+t.efficiency.verified_finals+' verified finals matched';
    return row;
   }));
  }
  search.addEventListener('input',fill);fill();return;
 }
 if(coaches){
  $('elo-note').textContent='Published coaches poll, separate from the independent RETRO ratings.';
  board.textContent='Opening the '+pollLabel+' poll…';
  fetch('data/d2-coaches-poll-'+gender+'.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json();}).then(p=>{
   if(p.gender!==gender||p.division!==2||p.season!==d.season||!Array.isArray(p.rows)||p.rows.length<25)throw Error('Unavailable');
   const ranks=new Map();
   for(const row of p.rows)ranks.set(row.rank,(ranks.get(row.rank)||0)+1);
   const source=gender==='women'?'https://wbca.org/polls-ncaa-division-ii-coaches/':'https://www.ncaa.com/rankings/basketball-men/d2/nabc-coaches';
   const metric=(title,value)=>'<span class="d2-pill-stat"><small>'+title+'</small><b>'+esc(value)+'</b></span>';
   board.innerHTML='<h2>'+pollLabel+' Top 25</h2><p class="muted">'+esc(p.published_on?'Published '+p.published_on:'Through games '+p.games_through)+
    ' · <a href="'+source+'" target="_blank" rel="noopener noreferrer">Official poll source</a></p><ol class="d2-conf-list">'+p.rows.map(x=>{
     const t=state.teams.get(x.team_id);
     const place=(ranks.get(x.rank)>1?'T':'')+x.rank;
     return '<li class="d2-standings-pill" style="--d2-team:'+color(t?.primary)+'"><span class="d2-pill-place">'+esc(place)+'</span>'+
      (t?logo(t):'<span></span>')+(t?'<a class="school-link" href="'+link(t)+'">'+esc(x.school)+'</a>':'<span class="school-link">'+esc(x.school)+'</span>')+
      metric('W–L',x.record)+metric('Points',x.points)+metric('Previous',x.previous||'—')+'</li>';
    }).join('')+'</ol>';
  }).catch(()=>{board.textContent='A verified coaches poll is unavailable. Open RETRO for the independent DII rankings.';});
  return;
 }
 if(!hasGames){board.textContent='No ratings available until eligible games are completed.';return;}
 board.innerHTML='<div class="rank-team-colors"><div id="rank-content" class="d2-retro-rankings">'+
  '<section><h2>The RETRO Power 10</h2>'+retroTable('d2-top-ten','RETRO Power 10')+'</section>'+
  '<section><h2>The National Table</h2><label class="d2-retro-filter">Find a school <input id="d2-rank-search" type="search" autocomplete="off"></label>'+
  '<p id="d2-rank-empty" class="note" role="status" hidden>No ranked schools match your search.</p>'+
  retroTable('d2-rank-rows','DII RETRO National Table')+'</section></div></div>';
 $('d2-top-ten').append(...ranked.slice(0,10).map((t,i)=>retroPill(t,i+1)));
 const search=$('d2-rank-search');
 function renderTable(){
  const needle=search.value.trim().toLowerCase();
  const rows=ranked.map((t,i)=>({t,rank:i+1})).filter(({t})=>(t.name+' '+label(t)).toLowerCase().includes(needle));
  $('d2-rank-empty').hidden=rows.length>0;
  $('d2-rank-rows').replaceChildren(...rows.map(({t,rank})=>retroPill(t,rank)));
 }
 search.addEventListener('input',renderTable);
 renderTable();
 return;
}
$('coverage').innerHTML='Preliminary Division II edition: <b>'+teams.length+'</b> listed programs, including <b>'+transitionCount+'</b> documented future or conference-transition entries not counted as certified DII opponents. NCAA membership has not yet been fully reconciled. This desk currently lists <b>'+teams.length+'</b> identified programs and <b>'+games.length+'</b> published fixtures or finals.<br>Institutional primary and secondary colors are taken from matched provider records where available. Any generated second-ring tonal accent is a visual treatment, <b>not</b> a verified school secondary color. School-specific conference, venue, television and roster fields appear only when the sources support them. A discovered team is not automatically a certified 2026–27 member.<br><b>Feed:</b> '+esc(d.source||'NCAA')+'<br><b>Quality:</b> '+esc(d.quality?.status||'Refresh pending')+'<br><b>Important:</b> Independent Elo changes require confirmed Division II opponents; exhibitions and cross-division games are excluded.';

const coverageStats=d.quality?.field_coverage;
if(coverageStats){
 const total=Number(coverageStats.fixture_records||0);
 $('coverage').innerHTML+='<br><b>Schedule coverage audit:</b> '+esc(coverageStats.schools_with_at_least_one_fixture)+
 ' schools have at least one published fixture; '+esc(coverageStats.schools_with_no_published_fixtures)+
 ' have none. '+esc(coverageStats.games_with_named_venue)+' / '+total+
 ' games include a named venue; '+esc(coverageStats.games_with_network)+' / '+total+
 ' include a broadcast network; '+esc(coverageStats.games_with_verified_tipoff??'—')+' have posted tipoff times and '+esc(coverageStats.games_with_stream_link??'—')+' have verified stream links. <b>Full schedule certification remains pending.</b>';
}
renderScheduleRecovery(d);
const brandedSchools=teams.filter(t=>/^#[0-9a-f]{6}$/i.test(t.primary||'')&&/^#[0-9a-f]{6}$/i.test(t.secondary||''));
const officialPairs=brandedSchools.filter(t=>t.color_provenance&&t.color_provenance.includes('ESPN-published primary and secondary')).length;
$('coverage').innerHTML+='<br><b>Logo rings:</b> '+brandedSchools.length+' of '+teams.length+
 ' teams currently have institution-matched palette data ('+officialPairs+' ESPN-published two-color pairs).'+
 ' When a university lists white as its secondary, a nonwhite <em>editorial tonal accent</em> is used and marked in the source data; it is not represented as an official second school color.'+
 ' Schools without a verified primary remain in neutral paper styling.';
}
function renderMatchup(d,teams) {
 const target=$('matchup-lab'), q=new URLSearchParams(location.search);
 const eligible=teams.filter(t=>t.d2_confirmed===true&&!t.not_eligible_for_dii_elo&&Number.isFinite(t.elo));
 const options='<option value="">Choose Division II school</option>'+eligible.map(t=>'<option value="'+esc(t.id)+'">'+name(t)+'</option>').join('');
 target.innerHTML='<div class="d2-lab-controls"><label>Away team<select id="d2-matchup-away">'+options+'</select></label>'+
 '<label>Home team<select id="d2-matchup-home">'+options+'</select></label><label>Site<select id="d2-matchup-site"><option value="home">Home court</option><option value="neutral">Neutral court</option></select></label></div>'+
 '<div id="d2-matchup-output"></div>';
 const awaySelect=$('d2-matchup-away'),homeSelect=$('d2-matchup-home'),site=$('d2-matchup-site'),out=$('d2-matchup-output');
 awaySelect.value=q.get('away')||'';homeSelect.value=q.get('home')||'';site.value=q.get('site')==='neutral'?'neutral':'home';
 function show(write){
  const away=state.teams.get(awaySelect.value),home=state.teams.get(homeSelect.value),neutral=site.value==='neutral';
  if(write){const url=new URL(location.href);for(const [key,value] of [['away',awaySelect.value],['home',homeSelect.value],['site',site.value]]){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}history.replaceState(null,'',url);}
  const p=leagueModel.preview(away,home,d.model?.home_elo_edge,neutral);
  if(!p){out.innerHTML='<p class="note">'+(away&&home&&away===home?'Pick two different schools.':'Choose two Division II schools with ratings to compare.')+'</p>';return;}
  const pctHome=Math.round(p.home*1000)/10,pctAway=100-pctHome;
  const line=(t,v)=>'<div class="d2-lab-side">'+logo(t)+'<a href="'+link(t)+'">'+name(t)+'</a><small>RETRO '+t.elo.toFixed(1)+'</small><strong>'+v.toFixed(1)+'%</strong></div>';
  const ids=new Set([home.id,away.id]);
  const finals=d.games.filter(g=>g.home!==g.away&&ids.has(g.home)&&ids.has(g.away)&&g.status==='final'&&g.verified===true&&Number.isInteger(g.home_score)&&Number.isInteger(g.away_score)&&!g.exhibition).sort((a,b)=>chronological(b,a));
  out.innerHTML='<div class="d2-lab-result">'+line(away,pctAway)+line(home,pctHome)+'</div><p class="muted">Current DII RETRO projection, not a saved pregame forecast. '+(neutral?'No home-court adjustment.':'Home-court adjustment: '+esc(d.model.home_elo_edge)+' rating points.')+'</p>'+
   '<h3>Verified meetings · 2026–27</h3>'+(finals.length?finals.map(g=>game(g)).join(''):'<p>No verified meetings between those schools in the current season dataset.</p>');
 }
 for(const node of [awaySelect,homeSelect,site])node.addEventListener('change',()=>show(true));
 show(false);
}
function renderScheduleRecovery(d){
 const target=$('schedule-recovery-content');if(!target)return;
 // Count actual published fixtures, never assumed conference schedules.
 // Ineligible/future Division II schools do NOT count as missing 2026-27
 // DII schedules (e.g. West Florida is competing in Division I).
 const schools=new Map((d.teams||[]).map(t=>[String(t.id),{team:t,fixtures:0,tipoffs:0}]));
 for(const g of (d.games||[])){
  for(const id of new Set([String(g.away),String(g.home)])){
   const row=schools.get(id);if(!row)continue;
   row.fixtures++;if(g.start_time)row.tipoffs++;
  }
 }
 const entries=[...schools.values()].sort((a,b)=>a.fixtures-b.fixtures||a.team.name.localeCompare(b.team.name));
 const eligible=entries.filter(x=>!x.team.not_eligible_for_dii_elo);
 const excluded=entries.filter(x=>x.team.not_eligible_for_dii_elo);
 const empty=eligible.filter(x=>x.fixtures===0),thin=eligible.filter(x=>x.fixtures>0&&x.fixtures<=6);
 const renderRows=rows=>rows.map(x=>'<a class="recovery-school" href="'+link(x.team)+'">'+
 '<strong>'+name(x.team)+'</strong><span>'+esc(x.team.conference||'Conference unverified')+
 '</span><small>'+x.fixtures+' '+(x.fixtures===1?'GAME':'GAMES')+
 (x.fixtures?' · '+x.tipoffs+' WITH VERIFIED TIPOFF':'')+'</small></a>').join('');
 const renderExcluded=rows=>rows.map(x=>'<a class="recovery-school" href="'+link(x.team)+'">'+
 '<strong>'+name(x.team)+'</strong><span>'+esc(x.team.membership_status||'Not eligible for 2026–27 Division II Elo')+
 '</span><small>'+x.fixtures+' PUBLISHED GAMES · NO DII ELO</small></a>').join('');
 target.innerHTML='<div class="recovery-ribbon">'+
 '<div><strong>'+empty.length+'</strong><span>ELIGIBLE · NO GAMES</span></div>'+
 '<div><strong>'+thin.length+'</strong><span>ELIGIBLE · 1–6 GAMES</span></div>'+
 '<div><strong>'+eligible.filter(x=>x.fixtures>6).length+'</strong><span>ELIGIBLE · 7+ GAMES</span></div></div>'+
 '<p class="recovery-explainer">Counts include only schools eligible for the 2026–27 DII Elo ledger. They reflect games actually published in this edition, not completed official school schedules. Exhibition and cross-division games may be absent.</p>'+
 '<details class="recovery-details" '+(empty.length?'open':'')+'><summary>UNLISTED ELIGIBLE SCHOOL SCHEDULES · '+empty.length+'</summary>'+
 (empty.length?'<div class="recovery-school-grid">'+renderRows(empty)+'</div>':'<p class="recovery-explainer">Every eligible DII program has at least one published game; full-season verification remains pending.</p>')+'</details>'+
 '<details class="recovery-details"><summary>LOW-COVERAGE ELIGIBLE SCHOOL SCHEDULES · '+thin.length+'</summary>'+
 (thin.length?'<div class="recovery-school-grid">'+renderRows(thin)+'</div>':'<p class="recovery-explainer">No eligible DII programs currently have 1–6 listed games.</p>')+'</details>'+
 (excluded.length?'<details class="recovery-details"><summary>NOT ELIGIBLE FOR 2026–27 DII ELO · '+excluded.length+'</summary>'+
 '<p class="recovery-explainer">These are legacy directory listings, future applicants, or transitioning schools; their missing DII schedules are not recovery work. Their profiles retain source-backed membership notes.</p>'+
 '<div class="recovery-school-grid">'+renderExcluded(excluded)+'</div></details>':'');
}

function renderTeam(d){
 const q=new URLSearchParams(location.search),id=q.get('team'),t=state.teams.get(id),el=$('team-profile');
 const back=$('back-link');
 back.href=route('teams');back.textContent='← Division II team directory';
 if(!t){el.innerHTML='<div class="note">School not found in the published team index. <a href="'+path+'">Browse the newspaper</a>.</div>';return}
 document.title=t.name+' '+edition+' Basketball | Sporting Life & Times';
 const dateFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'});
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
 const dateText=date=>/^\d{4}-\d{2}-\d{2}$/.test(String(date))?dateFormat.format(new Date(date+'T12:00:00Z')):'Date not listed';
 const gs=(d.games||[]).filter(g=>g.away===t.id||g.home===t.id).sort(chronological);
 const side=g=>g.neutral?'Neutral':g.home===t.id?'Home':'Away';
 const opponent=g=>school(g.home===t.id?g.away:g.home);
 const scoring=g=>g.home===t.id?[g.home_score,g.away_score]:[g.away_score,g.home_score];
 const usableFinal=g=>g.status==='final'&&g.verified===true&&scoring(g).every(n=>Number.isInteger(n)&&n>=0)&&g.home_score!==g.away_score;
 const interruption=g=>/cancel|postpon|suspend|delay/i.test(String(g.status||'')+' '+String(g.status_detail||''));
 const future=g=>!interruption(g)&&(g.status==='live'||g.status==='scheduled'&&g.date>=today);
 const finals=gs.filter(g=>usableFinal(g)&&!g.exhibition);
 const rated=finals.filter(g=>g.elo_eligible===true);
 const upcoming=gs.filter(future);
 const rank=state.ranks.get(t.id);
 const schoolRecord=Number.isInteger(t.w)&&Number.isInteger(t.l)&&t.w+t.l?t.w+'–'+t.l:'—';
 const overallRecord=Number.isInteger(t.overall_w)&&Number.isInteger(t.overall_l)&&t.overall_w+t.overall_l?t.overall_w+'–'+t.overall_l:'—';
 const courtPlace=v=>[
  v.venue, v.city&&v.state?[v.city,v.state].join(', '):v.city||v.state
 ].filter(Boolean).join(', ');
 const homeSites=t.season_home_venues?.length?
  'Home courts: '+t.season_home_venues.map(courtPlace).join(' / '):
  t.season_home_venue?.venue?'Home: '+courtPlace(t.season_home_venue):'';

 const leagueRecord=rated.filter(isLeague);
 const leagueWins=leagueRecord.filter(g=>{const [own,opp]=scoring(g);return own>opp;}).length;
 const average=items=>items.length?items.reduce((sum,value)=>sum+value,0)/items.length:null;
 const margin=average(rated.map(g=>{const [own,opp]=scoring(g);return own-opp;}));
 const streakLength=rated.reduceRight((count,g,i)=>{
   const [a,b]=scoring(g),[c,e]=scoring(rated.at(-1));
   return count===rated.length-i-1&&(a>b)===(c>e)?count+1:count;
 },0);
 const lastScore=rated.length?scoring(rated.at(-1)):null;
 const streak=streakLength?streakLength+' '+(lastScore[0]>lastScore[1]?'win':'loss')+(streakLength>1?(lastScore[0]>lastScore[1]?'s':'es'):''):'—';
 const dataAsOf=d.as_of&&Number.isFinite(Date.parse(d.as_of))?new Date(d.as_of).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}):'not reported';
 const tSource=webUrl(t.membership_source);
 const membership=t.membership_status?'<p class="d2td-membership"><strong>Membership:</strong> '+esc(t.membership_status)+
   (t.membership_note?' · '+esc(t.membership_note):'')+(tSource?' · <a href="'+tSource+'" target="_blank" rel="noopener noreferrer">Official source ↗</a>':'')+'</p>':'';
 const raw=rawD2Watermark(t),art=/^https:\/\/[^\s"'<>]+$/i.test(raw)||/^(?:\.\/)?assets\/[a-zA-Z0-9_./%-]+$/.test(raw)?esc(raw):'';
 const conf=t.conference?'<a href="'+esc(leagueHref(t.conference))+'">'+esc(t.conference)+'</a>':'';
 const facts=(label,value,extra='')=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>'+extra+'</div>';
 function mini(g,label){
   if(!g)return '<div class="d2td-mini d2td-mini-empty"><span>'+esc(label)+'</span><p>No '+(label==='Next game'?'upcoming fixture':'verified final')+' on file.</p></div>';
   const scored=usableFinal(g),[a,b]=scoring(g);
   const outcome=scored?(a>b?'win':'loss'):'scheduled';
   return '<a class="d2td-mini" data-outcome="'+outcome+'" href="'+esc(gameLink(g))+'"><span>'+esc(label)+' · '+esc(dateText(g.date))+'</span>'+
    '<strong>'+name(opponent(g))+'</strong><small>'+esc(side(g)+(g.start_time&&!scored?' · '+g.start_time:''))+'</small>'+
    (scored?'<b aria-label="'+(outcome==='win'?'Win':'Loss')+' '+a+' to '+b+'">'+a+'–'+b+'</b>':'')+'</a>';
 }
 const lastFive=rated.slice(-5);
 const log=lastFive.length?'<ol class="d2td-form-list">'+lastFive.map(g=>{
   const [a,b]=scoring(g),outcome=a>b?'win':'loss';
   return '<li><a href="'+esc(gameLink(g))+'" data-outcome="'+outcome+'"><time datetime="'+esc(g.date)+'">'+esc(dateText(g.date))+
     '</time><span><small>'+esc(side(g))+'</small><strong>'+name(opponent(g))+'</strong></span><b aria-label="'+(outcome==='win'?'Win':'Loss')+' '+a+' to '+b+'">'+a+'–'+b+'</b></a></li>';
 }).join('')+'</ol>':'<p class="d2td-empty">No verified Division II finals are available for the form line yet.</p>';
 const sourceLeague=gender==='women'?'basketball-women':'basketball-men';
 el.innerHTML='<header class="d2td-hero" style="--d2td-team:'+color(t.primary)+';--d2td-accent:'+color(t.secondary)+'">'+
   (art?'<img class="d2td-watermark" src="'+art+'" alt="" aria-hidden="true" onerror="this.hidden=true">':'')+
   '<div class="d2td-hero-identity">'+logo(t)+'<div><p class="d2td-kicker">Division II · '+esc(edition)+' Team Desk</p><h1>'+name(t)+'</h1>'+
   '<p class="d2td-hero-meta">'+[conf,t.team_location?.city&&t.team_location?.state?esc(t.team_location.city+', '+t.team_location.state):t.city?esc(t.city):'',esc(homeSites),'2026–27'].filter(Boolean).join('<span aria-hidden="true">·</span>')+'</p></div></div>'+
   '<dl class="d2td-hero-stats'+(t.efficiency?' d2td-hero-stats--rated':'')+'">'+facts('DII record',schoolRecord)+facts('Overall (verified)',overallRecord)+
     facts('Conference',leagueRecord.length?leagueWins+'–'+(leagueRecord.length-leagueWins):'—')+
     facts('RETRO',rank?t.elo.toFixed(1):'—',rank?'<small>#'+rank+' in Division II</small>':'')+
     (t.efficiency?facts('RETRO Offense',t.efficiency.adj_o.toFixed(1))+
       facts('RETRO Defense',t.efficiency.adj_d.toFixed(1)):'')+'</dl></header>'+
   '<nav class="d2td-nav" aria-label="Team Desk sections"><a href="#d2-form-book">Form Book</a><a href="#full-season-schedule">Schedule</a><a href="'+esc(playersLink(t.id))+'">Players</a><a href="#d2-team-coverage">Coverage</a></nav>'+
   membership+
   '<section class="d2td-section" id="d2-form-book" aria-labelledby="d2td-form-title"><span id="team-series" class="d2td-anchor"></span>'+
   '<header class="d2td-heading"><div><p class="d2td-kicker">Recent results</p><h2 id="d2td-form-title">Form Book</h2></div>'+
   '<p>Based on published, verified Division II finals.</p></header>'+
   '<div class="d2td-form-layout"><div class="d2td-form-log"><h3>Last five</h3>'+log+'</div>'+
   '<aside class="d2td-form-aside" aria-label="Form highlights"><dl class="d2td-form-facts">'+facts('Streak',streak)+
   facts('Average margin',margin===null?'—':(margin>0?'+':'')+margin.toFixed(1))+'</dl>'+
   mini(finals.at(-1),'Latest final')+mini(upcoming[0],'Next game')+'</aside></div></section>'+
   '<section class="d2td-section" id="full-season-schedule" aria-labelledby="d2td-schedule-title"><header class="d2td-heading"><div>'+
   '<p class="d2td-kicker">2026–27 fixtures and results</p><h2 id="d2td-schedule-title">Full Season Schedule</h2></div>'+
   '<p id="d2td-schedule-count" role="status"></p></header><div class="d2td-toolbar"><div role="group" aria-label="Filter by game status" class="d2td-filters">'+
   [['all','All games'],['upcoming','Upcoming'],['results','Results'],['conference','Conference games']].map(([value,text])=>
      '<button type="button" data-filter="'+value+'" aria-pressed="'+(value==='all'?'true':'false')+'">'+text+'</button>').join('')+
   '</div><div class="d2td-screening"><label>Opponent<input id="d2td-opponent" type="search" placeholder="Find an opponent"></label>'+
   '<label>Site<select id="d2td-venue"><option value="">Any site</option><option>Home</option><option>Away</option><option>Neutral</option></select></label></div></div>'+
   '<div id="d2td-fixtures" class="sl-ledger-page d2td-fixtures"></div></section>'+
   '<section class="d2td-section d2td-coverage" id="d2-team-coverage" aria-labelledby="d2td-coverage-title"><header class="d2td-heading"><div>'+
   '<p class="d2td-kicker">Sourcebook</p><h2 id="d2td-coverage-title">Coverage &amp; Sources</h2></div></header>'+
   '<p>This desk uses published NCAA, school and conference fixtures and results. Missing fixtures or arena and broadcast details are not filled in by inference. Conference labels require a published conference designation.</p>'+
   '<p>Last dataset update: '+esc(dataAsOf)+'. Player production is not shown without verified underlying statistics.</p>'+
   (t.efficiency?'<p>RETRO Offense/Defense: opponent-adjusted points scored or allowed per 100 estimated possessions, based on '+t.efficiency.games+' of '+t.efficiency.verified_finals+' verified DII finals.</p>':'<p>RETRO Offense/Defense is unavailable until enough verified box scores match this school.</p>')+
   radioDirectory([t.id])+'<div class="d2td-source-links"><a href="'+esc(route('sources'))+'">Division II coverage audit ›</a>'+
   '<a href="https://www.ncaa.com/scoreboard/'+sourceLeague+'/d2" target="_blank" rel="noopener noreferrer">NCAA scoreboard ↗</a>'+
   (conf?'<a href="'+esc(leagueHref(t.conference))+'">Conference desk ›</a>':'')+'</div></section>';
 const buttons=[...el.querySelectorAll('.d2td-filters button')], search=$('d2td-opponent'),site=$('d2td-venue');
 let filter='all';
 function fixture(g){
   const scored=usableFinal(g),[a,b]=scoring(g);
   const needsVerification=g.status==='final'&&!scored;
   const result=scored&&!g.exhibition?(a>b?'win':'loss'):'';
   const display=needsVerification?{...g,status:'unverified',away_score:null,home_score:null,pred_home_pct:null}:g;
   return '<div class="d2td-fixture"'+(result?' data-outcome="'+result+'" aria-label="'+(result==='win'?'Team win':'Team loss')+'"':'')+'>'+
    '<div class="d2td-fixture-context"><time datetime="'+esc(g.date)+'">'+esc(dateText(g.date))+'</time><span>'+esc(side(g))+'</span>'+
    (g.nonmember_opponent?'<span class="d2td-league-tag">Nonmember opponent · not rated</span>':isLeague(g)?'<span class="d2td-league-tag">Conference game</span>':'')+
    (g.exhibition?'<span class="d2td-exh-tag">Exhibition</span>':'')+
    (needsVerification?'<span>Result awaiting verification</span>':!g.exhibition&&g.status==='scheduled'&&g.date<today?'<span>Final not on file</span>':'')+'</div>'+
    ledgerGame(display)+'</div>';
 }
 function group(heading,games){
   return games.length?'<section class="d2td-fixture-group"><h3>'+heading+'</h3><div class="d2td-game-grid">'+games.map(fixture).join('')+'</div></section>':'';
 }
 function update(){
   const needle=search.value.trim().toLowerCase();
   const selection=gs.filter(g=>(filter==='all'||filter==='upcoming'&&future(g)||
      filter==='results'&&usableFinal(g)||filter==='conference'&&isLeague(g))&&
      (!site.value||site.value===side(g))&&(!needle||String(opponent(g).name).toLowerCase().includes(needle)));
   $('d2td-schedule-count').textContent=selection.length+' of '+gs.length+' published '+(gs.length===1?'game':'games');
   $('d2td-fixtures').innerHTML=group('Upcoming &amp; Live',selection.filter(future))+
     group('Results',selection.filter(usableFinal).reverse())+
     group('Other listings',selection.filter(g=>!future(g)&&!usableFinal(g)).reverse())||
     '<p class="d2td-empty">'+(gs.length?'No games match those filters.':'No games are published for this school yet.')+'</p>';
 }
 for(const button of buttons)button.addEventListener('click',()=>{
   filter=button.dataset.filter;for(const other of buttons)other.setAttribute('aria-pressed',other===button?'true':'false');update();
 });
 search.addEventListener('input',update);site.addEventListener('change',update);update();
 const anchors=[...el.querySelectorAll('.d2td-nav a[href^="#"]')];
 function updateNav(){
   const boundary=el.querySelector('.d2td-nav').getBoundingClientRect().bottom+14;
   const active=[...anchors].reverse().find(a=>document.getElementById(a.hash.slice(1)).getBoundingClientRect().top<=boundary)||anchors[0];
   for(const a of anchors){if(a===active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');}
 }
 const observer=new IntersectionObserver(updateNav,{rootMargin:'-12% 0px -66% 0px'});
 for(const a of anchors)observer.observe(document.getElementById(a.hash.slice(1)));
 const hash=['#d2-form-book','#team-series','#full-season-schedule','#d2-team-coverage'].includes(location.hash)?location.hash:'';
 if(hash)document.getElementById(hash.slice(1)).scrollIntoView();updateNav();
}
function gamefileScore(g,away,home,phase){
 const sb=window.SLTSportsScorebug;
 const status=[g.clock,g.status_detail||g.period].filter(Boolean).join(' · ');
 const pick=mensPick(g,away,home);
 const line=(t,score)=>({id:String(t.id),name:t.name,score:phase==='upcoming'?null:score,
   crest:logo(t),teamHref:state.teams.has(String(t.id))?link(t):'',
   color:color(t.primary),watermarkArt:rawD2Watermark(t),record:Number.isInteger(t.w)&&Number.isInteger(t.l)?t.w+'–'+t.l:'',
   retroSnapshot:state.ranks.has(t.id)?{elo:t.elo,rank:state.ranks.get(t.id)}:null,
   efficiency:t.efficiency?{offenseRank:t.efficiency.offense_rank,defenseRank:t.efficiency.defense_rank,
    adjO:t.efficiency.adj_o,adjD:t.efficiency.adj_d,asOf:state.data.retro_efficiency?.through}:null,
   scouting:sb?.formAt?.(state.form,t.id,g.date,g.id,phase)});
 return sb?.render({phase,gender,status,compactFinal:true,leanLedger:true,showThreeRetroRanks:true,
  omitUnavailableRatings:true,omitUnavailableLiveOdds:true,suppressPress:true,suppressMonogram:true,
  forecast:phase==='upcoming'?pick:null,away:line(away,g.away_score),home:line(home,g.home_score),
  livePregameForecast:phase==='live'&&pick?{team:pick.team,probability:pick.probability,margin:pick.margin===null?null:Math.abs(pick.margin)}:null
 })||'<p class="d2gf-empty">The scoreboard is unavailable.</p>';
}
function gamefileTabs(el){
 const tabs=[...el.querySelectorAll('[role="tab"][data-d2gf-tab]')];
 if(!tabs.length)return;
 const find=(hash)=>tabs.find(tab=>'#'+tab.getAttribute('aria-controls')===hash);
 function select(tab,update=false){
  for(const item of tabs){
   const active=item===tab;
   item.setAttribute('aria-selected',String(active));
   item.tabIndex=active?0:-1;
   document.getElementById(item.getAttribute('aria-controls')).hidden=!active;
  }
  if(update)history.replaceState(null,'','#'+tab.getAttribute('aria-controls'));
 }
 select(find(location.hash)||tabs[0]);
 for(const [i,tab] of tabs.entries()){
  tab.addEventListener('click',()=>select(tab,true));
  tab.addEventListener('keydown',e=>{
   const target=e.key==='ArrowRight'?tabs[(i+1)%tabs.length]:e.key==='ArrowLeft'?tabs[(i+tabs.length-1)%tabs.length]:
    e.key==='Home'?tabs[0]:e.key==='End'?tabs[tabs.length-1]:null;
   if(target){e.preventDefault();select(target,true);target.focus();}
  });
 }
}
function renderGame(d){
 const id=new URLSearchParams(location.search).get('game');
 const games=d.games||[];
 const g=games.find(x=>String(x.id)===id)||games.find(x=>Array.isArray(x.game_id_aliases)&&x.game_id_aliases.includes(id));
 const el=$('gamefile-profile'),back=$('back-link');
 back.href=path+'?view=ledger'+(g?'&date='+encodeURIComponent(g.date):'');back.textContent='← Daily Ledger';
 if(!g){el.innerHTML='<p class="d2gf-empty">Game not found in the published '+esc(gender)+' Division II records.</p>';return;}
 const away=school(g.away),home=school(g.home);
 const src=[],seen=new Set();
 function add(url,txt){
  const safe=webUrl(url);
  if(!safe||seen.has(url))return;
  seen.add(url);src.push('<a href="'+safe+'" target="_blank" rel="noopener noreferrer">'+esc(txt)+' ↗</a>');
 }
 for(const u of (Array.isArray(g.site_orientation_correction?.sources)?g.site_orientation_correction.sources:[]))
  add(u,'Home/away verification');
 add(g.source_url,'Game result or fixture');
 add(g.official_box_url,'Official box score');
 for(const u of (Array.isArray(g.official_schedule_sources)?g.official_schedule_sources:[]))add(u,
  Array.isArray(g.game_id_aliases)?(u==='https://www.ncaa.com/game/'+g.ncaa_id?'NCAA scoreboard':'Official tournament source'):'University or conference schedule');
 add(g.tipoff_source_url,'Tipoff verification');add(g.venue_source_url,'Venue verification');
 add(g.neutral_site_evidence,'Neutral-site verification');
 for(const u of (Array.isArray(g.neutral_source_urls)?g.neutral_source_urls:[]))add(u,'Neutral-site verification');
 for(const u of (g.score_correction?.evidence||[]))add(u,'Official score correction');
 add(g.broadcast_source_url,'Broadcast verification');add(g.stream_url,'Watch stream');
 const fmt=v=>Number.isFinite(v)?v.toFixed(1):'—';
 const phase=g.status==='final'?'final':g.status==='live'?'live':'upcoming';
 const pick=mensPick(g,away,home);
 const pregame=Number.isFinite(g.pred_home_pct);
 const matchup=name(away)+(g.neutral?' <span>vs.</span> ':' <span>at</span> ')+name(home);
 const venue=[g.venue,g.venue_city&&!String(g.venue||'').includes(g.venue_city)?g.venue_city:''].filter(Boolean).join(' · ');
 const tipoff=g.start_time||(g.tipoff_as_posted?g.tipoff_as_posted+' · time zone unconfirmed':'');
 const date=/^\d{4}-\d{2}-\d{2}$/.test(g.date)?new Date(g.date+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric'}):g.date;
 const publishedStatus=g.status_detail||(/^(?:final|live|scheduled)$/i.test(g.status)?'':g.status);
 const chips=[
   [date, 'Date'],[tipoff,'Tipoff'],[venue,'Venue'],[g.network,'TV'],[g.nonmember_opponent?'Nonmember opponent · not rated':g.neutral?'Neutral site':isLeague(g)?'Conference game':'','Game type'],
   [g.tournament,'Event'],[publishedStatus&&phase==='upcoming'?publishedStatus:'','Game status']
  ].filter(([v])=>v).map(([v,k])=>'<span title="'+esc(k)+'">'+esc(v)+'</span>').join('');
 const box=window.SLTD2BoxScore?.slot(g,away,home,gender)||'';
 const openPick=gender==='women'&&pregame?'Published estimate: <b>'+esc((100-g.pred_home_pct).toFixed(1))+'%</b> '+name(away)+' · <b>'+esc(g.pred_home_pct.toFixed(1))+'%</b> '+name(home):
   pick?(phase==='upcoming'?'Pregame projection: ':'Saved pregame pick: ')+mensPickLine(pick,away,home):
    phase==='upcoming'?'No verified pregame projection available.':'No pre-tip pick was saved.';
 const move=(n)=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(1):'';
 const replay=(t,rating,shift)=>'<div><dt>'+name(t)+'</dt><dd>'+esc(fmt(rating))+(phase==='final'&&move(shift)?' <small>'+esc(move(shift))+' Elo</small>':'')+'</dd></div>';
 const tabs=[
   ...(box?[['boxscore','Box score',box]]:[]),
   ['retro','RETRO','<h2>Pregame RETRO</h2><p class="d2gf-pick">'+openPick+'</p>'+
    '<h3>Ratings from the results replay</h3><dl class="d2gf-ratings">'+replay(away,g.pregame_elo_away,g.elo_change_away)+replay(home,g.pregame_elo_home,g.elo_change_home)+'</dl>'+
    '<p class="d2gf-note">Independent 1500-start Elo. Home edge: '+esc(g.neutral?'none (neutral site)':d.model?.home_elo_edge??'unavailable')+
    ' · K: '+esc(d.model?.k??'unavailable')+'. '+(d.model?.calibrated?'Parameters fitted on official 2025–26 DII finals.':'Parameters remain provisional.')+
    (gender==='men'?' The replay is separate from saved picks.':'')+(pick?' RETRO is a model estimate, not a sportsbook line.':'')+'</p>'],
   ['sources','Sources','<h2>Reporting sources</h2><div class="d2gf-sources">'+(src.join('')||'<p class="d2gf-note">No game-specific source links are stored.</p>')+
    '</div><p class="d2gf-note">Published ledger updated '+esc(d.as_of?new Date(d.as_of).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}):'at an unknown time')+
    '. Updates are not real-time play-by-play.</p>']
 ];
 const tabId=(key)=>'d2gf-'+key;
 el.innerHTML='<header class="d2gf-matchhead"><p class="d2gf-kicker">Gamefile <span aria-hidden="true">/</span> DII '+esc(edition)+'</p>'+
   '<h1>'+matchup+'</h1><div class="d2gf-meta" aria-label="Game information">'+chips+'</div></header>'+
   '<div class="d2gf-score sl-ledger-page" data-gamefile-panel="summary"><article class="ledger26-card" data-game-phase="'+phase+'">'+
    gamefileScore(g,away,home,phase)+'</article></div>'+radioForGame(g)+radioDirectory([g.away,g.home],g)+
   '<div class="d2gf-sections"><div class="d2gf-tabs" role="tablist" aria-label="Gamefile sections">'+tabs.map(([key,label])=>
    '<button type="button" role="tab" id="'+tabId(key)+'-tab" data-d2gf-tab aria-controls="'+tabId(key)+'">'+esc(label)+'</button>').join('')+'</div>'+
    tabs.map(([key,label,content])=>'<section class="d2gf-panel" id="'+tabId(key)+'" role="tabpanel" aria-labelledby="'+tabId(key)+'-tab">'+content+'</section>').join('')+'</div>';
 gamefileTabs(el);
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
async function init(){try{const [res,logoRepairs,radioRegistry,tournamentEvidence]=await Promise.all([fetch('data/d2-'+gender+'-2026-27.json?v='+Date.now(),{cache:'no-store'}),fetch('data/cbb-schedule-logo-repairs.json',{cache:'no-cache'})
    .then(response=>response.ok?response.json():null).catch(()=>null),fetch('data/cbb-radio-verified-2026-27.json?v=lower-audio-20261210',{cache:'no-cache'})
    .then(response=>response.ok?response.json():null).catch(()=>null),fetch('data/cbb-reviewed-tournament-fixtures-2026-27.json',{cache:'no-cache'})
    .then(response=>response.ok?response.json():null).catch(()=>null)]);if(!res.ok)throw Error('Published data unavailable');const d=await res.json();if(d.gender!==gender||d.season!=='2026-27'||d.starting_elo!==1500||d.team_target!==298)throw Error('Failed women/men data-isolation contract');d.games=applyTournamentFixtureChecks(d.games||[],tournamentEvidence,'d2',gender);state.watermarks.clear();for(const school of d.teams||[]){
 const repair=logoRepairs?.d2?.[school.id];
 if((repair?.school===school.name||repair?.aliases?.includes(school.name))&&/^https:\/\//.test(repair.url||'')){
   school.schedule_logo=repair.url;
   if(/^#[0-9a-f]{6}$/i.test(repair.primary||'')&&/^#[0-9a-f]{6}$/i.test(repair.secondary||'')){
     school.primary=repair.primary;
     school.secondary=repair.secondary;
     school.color_provenance='Verified school artwork';
   }
   // A manually reviewed watermark must come from the school's cited origin.
   const art=String(repair.watermark_url||'');
   if(/^https:\/\/[a-z0-9.-]+\/[a-z0-9_./%-]+\.(?:png|webp|svg)$/i.test(art)&&
     art.split('/')[2]===String(repair.source||'').split('/')[2])state.watermarks.set(String(school.id),art);
   if(/^https:\/\//.test(repair.backup||''))school.schedule_logo_backup=repair.backup;
 }
}state.data=d;const effRows=d.retro_efficiency?.version==='d2-box-efficiency-v1'&&Array.isArray(d.retro_efficiency.teams)?new Map(d.retro_efficiency.teams.map(r=>[r.team_id,r])):new Map();state.teams=new Map((d.teams||[]).map(t=>[String(t.id),{...t,efficiency:effRows.get(String(t.id))||null}]));for(const t of (d.outside_dii?.teams||[])){
 if(/^outside-[a-z0-9-]+$/.test(t.id||'')&&!state.teams.has(t.id))
  state.teams.set(t.id,{...t,not_eligible_for_dii_elo:true,outside_division:true});
}
if(Array.isArray(d.outside_dii?.games))d.games=[...(d.games||[]),...d.outside_dii.games];
if(page==='home'&&desk==='scores')state.seasonSeries=window.SLTCBBLowerSeries?.build(d.games,2);
indexRadio(radioRegistry);state.ranks=new Map(rankedTeams([...state.teams.values()]).map((t,i)=>[t.id,i+1]));state.form=window.SLTSportsScorebug?.verifiedFormIndex?.((d.games||[]).filter(g=>g.verified&&g.status==='final'&&!g.exhibition).map(g=>({id:g.id,date:g.date,away:g.away,home:g.home,awayScore:g.away_score,homeScore:g.home_score,awayName:school(g.away).name,homeName:school(g.home).name,href:gameLink(g)})));const eligible=(d.teams||[]).filter(t=>!t.not_eligible_for_dii_elo).length;const summary=$('school-count-summary');if(summary)summary.textContent=eligible+' eligible DII programs · RETRO ratings';$('status').textContent='NCAA scoreboard / published program directory · '+(d.as_of?new Date(d.as_of).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}):'Awaiting verified first refresh')+' · '+(d.quality?.status||'provisional coverage');if(document.body.dataset.page==='team')renderTeam(d);else if(document.body.dataset.page==='game')renderGame(d);else renderHome(d)}catch(e){$('status').textContent='Source feed unavailable; existing standings were not replaced with invented values.';const target=$('team-profile')||$('gamefile-profile')||(desk==='scores'?$('sl-games'):desk==='conferences'?$('conferences'):desk==='teams'?$('team-directory'):desk==='matchup-lab'?$('matchup-lab'):$('elo-board'));if(target){const tag=target.tagName==='UL'?'li':'div';target.innerHTML='<'+tag+' class="note">'+esc(e.message)+'</'+tag+'>';}}}
mount();
if(page==='home'&&desk==='scores')$('sl-games')?.addEventListener('error',ledgerConferenceFallback,true);
if(page!=='home'||desk)init();
if(document.body.dataset.page==='game'){
 $('gamefile-refresh').addEventListener('click',init);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)init();});
}
})();
