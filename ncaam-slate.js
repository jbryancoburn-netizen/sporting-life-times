/* The Sporting Life & Times | live, source-backed basketball slate.
   Retro remains 1500-reset, team-only, and never receives exhibition results.
   Pure transforms are exported for lightweight CI checks. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document!=='undefined')api.start();
})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isoDate=v=>{const d=new Date(v);return Number.isFinite(+d)?new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):''};
const today=()=>isoDate(Date.now());
const affiliationLabels={
 d2:'NCAA DII',d3:'NCAA DIII',naia:'NAIA',uscaa:'USCAA','uscaa-di':'USCAA DI','uscaa-ii':'USCAA DII',
 'nccaa-di':'NCCAA DI','nccaa-ii':'NCCAA DII',njcaa:'NJCAA',cccaa:'CCCAA',nwac:'NWAC',
 'usports':'U SPORTS',ccaa:'CCAA (Canada)',cca:'California Collegiate Alliance',outside:'Non-NCAA'
};
const divisionSchoolAliases=new Map([
 ['wheaton ma','Wheaton College (Massachusetts)'],
 ['barry buccaneers','Barry'],
 ['rhode island college anchormen','Rhode Island College'],
 ['hardin simmons cowboys','Hardin-Simmons University'],
 ['western oregon wolves','Western Oregon'],
 ['hawai i hilo vulcans','Hawaiʻi–Hilo']
]);
const schoolKey=value=>String(value||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
// Use the official, same-edition DII publication. No projection, placeholder
// Elo, or Division III rating can be smuggled into a DI scoreboard.
function indexLedgerLowerDivision(data,gender,division){
 if(!['men','women'].includes(gender)||!['d2','d3'].includes(division)||
    data?.gender!==gender||data.season!=='2026-27'||data.division!==(division==='d2'?'II':'d3')||
    !Array.isArray(data.teams))return new Map();
 const confirmed=data.teams.filter(t=>/^[a-z0-9-]+$/.test(t?.id||'')&&t.name&&t[division+'_confirmed']===true);
 const counts=new Map();
 for(const t of confirmed)counts.set(t.id,(counts.get(t.id)||0)+1);
 const teams=confirmed.filter(t=>counts.get(t.id)===1);
 const ranked=division==='d2'?teams.filter(t=>!t.not_eligible_for_dii_elo&&Number.isFinite(t.elo)&&
   (t.w||0)+(t.l||0)>0).sort((a,b)=>b.elo-a.elo||b.w-a.w||a.name.localeCompare(b.name)):[];
 const ranks=new Map(ranked.map((t,i)=>[t.id,i+1]));
 return new Map(teams.map(t=>[division+'|'+t.id,{name:t.name,
  href:division==='d2'?'d2-team.html?gender='+gender+'&team='+t.id:'d3-'+(gender==='women'?'womens':'mens')+'-basketball.html?team='+t.id,
  slug:t.slug,logo:t.schedule_logo,division,conference:t.conference,
  divisionRetro:ranks.has(t.id)?{rank:ranks.get(t.id),elo:t.elo,asOf:isoDate(data.as_of)}:null
 }]));
}
function resolveLedgerLowerDivision(team,registered,byId,byName,sourceAliases=[]){
 if(!team||team.canonical)return null;
 // An explicit outside affiliation blocks every NCAA name fallback. Exact
 // edition-specific provider IDs survive different feed name styles.
 if(registered&&!['d2','d3'].includes(registered.kind))return null;
 const exact=registered?.division_team_id?byId.get(registered.kind+'|'+registered.division_team_id):null;
 if(exact)return exact;
 const label=String(team.id)==='2145'?'University of Colorado Colorado Springs':'';
 const matches=new Set([registered?.name,team.schoolName,team.name,team.full,label,...sourceAliases]
  .map(schoolKey).map(k=>byName.get(schoolKey(divisionSchoolAliases.get(k)||k)))
  .filter(s=>s&&(!registered||s.division===registered.kind)));
 return matches.size===1?[...matches][0]:null;
}

function indexLedgerAffiliations(payload,gender){
 if(payload?.season!=='2026-27'||!['men','women'].includes(gender))return null;
 const out=new Map();
 for(const [id,r] of Object.entries(payload[gender]||{})){
  if(!/^\d{1,12}$/.test(id)||!Object.hasOwn(affiliationLabels,r?.kind)||
     !r.name||!/^https:\/\/[^\s"'<>]+$/i.test(r.source_url||''))continue;
  out.set(id,r);
 }
 return out;
}
function ledgerRatingContext(team,hasDI,registered,division){
 if(hasDI)return null;
 if(team?.canonical)return {kind:'d1',label:'DI RETRO unavailable',explanation:'No Division I RETRO rating available for this team.'};
 const kind=registered?.kind||division?.division;
 const label=affiliationLabels[kind];
 if(!label)return {kind:'unknown',label:'Affiliation unverified',explanation:'This opponent is not in the Division I RETRO pool. Its association is not verified.'};
 const short=registered?.conference_short||(division?.conference?.length<21?division.conference:'');
 const league=registered?.conference||division?.conference||'';
 const reason=kind==='d2'?(division?.divisionRetro?'A separate Division II RETRO rating, not a DI rating.':'No published Division II RETRO rating.') :
  kind==='d3'?'Division III RETRO ratings are not shown on the Division I ledger.' :
  'No published RETRO rating for this association.';
 return {kind,label:[label,short].filter(Boolean).join(' · '),explanation:[registered?.name||team?.name,label,league,reason].filter(Boolean).join(' · '),sourceURL:registered?.source_url||''};
}

// Only a source-frozen forecast can seed the women's live number. Never
// recompute it from later ratings or from a particular reader's browser.
const womenArchiveKey=(day,id,away,home)=>[day,cleanId(id),away,home].join('|');
function indexWomenPregameArchive(archive){
 if(archive?.season!=='2026-27'||archive.gender!=='women'||!Array.isArray(archive.predictions))return null;
 const index=new Map();
 for(const f of archive.predictions){
  if(!f||!validId(cleanId(f.id))||!validId(f.away_id)||!validId(f.home_id)||
     String(f.away_id)===String(f.home_id)||!Number.isFinite(f.home_win_probability)||
     f.home_win_probability<0||f.home_win_probability>1||!Number.isFinite(f.projected_home_margin))continue;
  const captured=Date.parse(f.captured_at_utc||''),tip=Date.parse(f.tipoff_at_utc||'');
  if(!Number.isFinite(captured)||!Number.isFinite(tip)||captured>=tip||f.date!==isoDate(tip))continue;
  const key=womenArchiveKey(f.date,f.id,f.away_id,f.home_id);
  if(!index.has(key)||captured<index.get(key).captured)
   index.set(key,{captured,probability:f.home_win_probability,margin:f.projected_home_margin});
 }
 return index;
}
function womenArchivedPregame(index,g){
 const forecast=index.get(womenArchiveKey(g.day,g.id,g.away?.id,g.home?.id));
 if(!forecast)return null;
 const currentTip=String(g.date||'').includes('T')?Date.parse(g.date):NaN;
 return Number.isFinite(currentTip)&&forecast.captured>=currentTip?null:forecast;
}

// Recheck recently completed games as well as today's live games.
const shouldRefreshScoreboard=day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=today()&&day>=shift(today(),-3);
const dateLabel=(s,compact=false)=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(+d)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:compact?'short':'long',month:compact?'short':'long',day:'numeric',year:'numeric'}).format(d):s};
const shift=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const espnSchedule='https://www.espn.com/watch/schedule/';
const foxWatch='https://www.foxsports.com/live';
const tvGuides=new Map([
 ['espn',espnSchedule],['espn2',espnSchedule],['espnu',espnSchedule],['espnews',espnSchedule],['espn+',espnSchedule],['espnplus',espnSchedule],
 ['abc',espnSchedule],['accn',espnSchedule],['accnetwork',espnSchedule],['accnx',espnSchedule],['accnetworkextra',espnSchedule],
 ['secn',espnSchedule],['secnetwork',espnSchedule],['secn+',espnSchedule],['secnetwork+',espnSchedule],
 ['fox',foxWatch],['fs1',foxWatch],['fs2',foxWatch],['btn',foxWatch],['bigtennetwork',foxWatch],
 ['b1g+','https://www.bigtenplus.com/en-int/schedule'],['btn+','https://www.bigtenplus.com/en-int/schedule'],
 ['peacock','https://www.peacocktv.com/sports/college-basketball'],
 ['cbssn','https://www.cbssports.com/watch/cbs-sports-network'],['cbssportsnetwork','https://www.cbssports.com/watch/cbs-sports-network'],
 ['flocollege','https://www.flocollege.com/watch']
]);
function tvLinks(network){
 return network.split(/[,/;]+/).map(x=>x.trim()).filter(Boolean).map(label=>{
  const href=tvGuides.get(label.toLowerCase().replace(/[\s®™]/g,''));
  return href?'<a class="ledger26-network" href="'+href+'" target="_blank" rel="noopener noreferrer" title="Open the official watch page for '+esc(label)+'">'+esc(label)+' ↗</a>':'<span class="ledger26-network">'+esc(label)+'</span>';
 }).join('');
}
const cleanId=x=>String(x||'').replace(/^espn:/,'');
const validId=x=>/^\d{1,12}$/.test(String(x||''));
const shortName=(id,cross,full)=>{const canon=cross.get(String(id));if(canon)return canon.name;return String(full||'Team').trim()};
const liveStatusFromEvent=(event,women)=>{
 const status=event?.status||{},type=status.type||{};
 const raw=[type.shortDetail,type.detail,type.description,type.name].filter(Boolean).join(' ');
 if(/halftime|half\s*time|intermission|STATUS_HALFTIME/i.test(raw))return 'HALFTIME';
 const period=Number(status.period);
 const regulationPeriods=women?4:2;
 const overtime=period-regulationPeriods;
 const periodText=Number.isInteger(period)&&period>0?
   (overtime>0?(overtime===1?'OT':overtime+'OT'):['1st','2nd','3rd','4th'][period-1]):'';
 // ESPN shortDetail can contain only the clock. Always combine the separately
 // sourced period field with it instead of requiring both in one text field.
 const clock=String(status.displayClock||((raw.match(/\b\d{1,2}:\d{2}\b/)||[])[0]||'')).trim();
 const sourcePeriod=(raw.match(/\b(?:1st|2nd|3rd|4th|OT)\b/i)||[])[0]||'';
 if(clock&&(periodText||sourcePeriod))return clock+' - '+(periodText||sourcePeriod);
 if(periodText||sourcePeriod)return periodText||sourcePeriod;
 if(clock)return clock;
 return String(type.shortDetail||type.detail||type.description||'LIVE');
};
const gameKey=(id,day)=>String(id||'')+'|'+String(day||'');
const finalTextOvertime=value=>{
 const m=String(value||'').trim().match(/^final\s*(?:\/\s*|\(\s*|\s+)([1-9]\d?)?\s*OT\s*\)?$/i);
 return m?Number(m[1]||1):null;
};
const finalLabel=overtime=>'Final'+(overtime>0?' ('+(overtime===1?'':overtime)+'OT)':'');
function finalEventOvertime(event,women){
 const status=event?.status,type=status?.type;
 if(type?.state!=='post'||type.completed!==true||
    /forfeit|cancel|postpon|suspend|disput|review/i.test([type.name,type.shortDetail,type.detail,type.description].join(' ')))return null;
 for(const label of [type.shortDetail,type.detail]){
  const n=finalTextOvertime(label);
  if(n!==null)return n;
 }
 const regulation=women?4:2,period=status.period;
 return Number.isSafeInteger(period)&&period>=regulation&&period<regulation+100?period-regulation:null;
}
// Reuse the date's scoreboard response for older, archived finals as well as
// games currently being polled. A label never changes the score or matchup.
function indexFinalOvertime(raw,day,women){
 const index=new Map();
 for(const event of raw?.events||[]){
  if(!validId(event?.id)||isoDate(event.date)!==day)continue;
  const overtime=finalEventOvertime(event,women);
  const competitors=event.competitions?.[0]?.competitors||[];
  if(overtime===null||competitors.length!==2)continue;
  const teams=competitors.map(t=>{
   const score=t.score?.value??t.score?.displayValue??t.score;
   return [String(t.team?.id||''),score==null||score===''?NaN:Number(score)];
  });
  if(teams.some(([id,score])=>!validId(id)||!Number.isSafeInteger(score)||score<0||score>500)||
     teams[0][0]===teams[1][0]||teams[0][1]===teams[1][1])continue;
  const key=gameKey(event.id,day);
  const entry={overtime,signature:JSON.stringify(teams.sort())};
  const prior=index.get(key);
  if(!index.has(key))index.set(key,entry);
  else if(!prior||prior.overtime!==overtime||prior.signature!==entry.signature)index.set(key,null);
 }
 return index;
}
function withFinalOvertime(game,index){
 if(game.phase!=='final'||game.kind==='exhibition')return game;
 const entry=index?.get(gameKey(game.id,game.day));
 const signature=entry?JSON.stringify([[String(game.away.id),game.away.score],[String(game.home.id),game.home.score]].sort()):null;
 const overtime=entry&&entry.signature===signature?entry.overtime:game.overtimePeriods??finalTextOvertime(game.status);
 return overtime===null?game:{...game,overtimePeriods:overtime,status:finalLabel(overtime)};
}
// Accept only source-reported venues for the exact event/date and competitors.
function sourcedGameVenues(raw,day,knownGames){
 const known=new Map((knownGames||[]).filter(g=>g?.day===day).map(g=>[gameKey(g.id,g.day),g]));
 const venues=new Map();
 for(const event of raw?.events||[]){
  const match=event?.competitions?.[0],site=String(match?.venue?.fullName||'').trim();
  if(!validId(event?.id)||isoDate(event?.date||match?.date)!==day||!site||
      site.length>160||/^(?:TBA|TBD|UNKNOWN|NOT REPORTED|TO BE ANNOUNCED)$/i.test(site))continue;
  const g=known.get(gameKey(event.id,day));
  if(!g)continue;
  const teams=match?.competitors||[];
  const away=teams.find(x=>x.homeAway==='away'),home=teams.find(x=>x.homeAway==='home');
  if(String(away?.team?.id||'')!==String(g.away?.id||'')||
     String(home?.team?.id||'')!==String(g.home?.id||''))continue;
  venues.set(gameKey(event.id,day),site);
 }
 return venues;
}
// Extract the source-provided address for an already-validated game ID, date,
// and pair of teams. Never substitute a home-school address for a game site.
function sourcedGameLocations(raw,day,knownGames){
 const names=sourcedGameVenues(raw,day,knownGames),sites=new Map();
 for(const event of raw?.events||[]){
  const key=gameKey(event?.id,day);
  if(!names.has(key))continue;
  const competition=event?.competitions?.[0];
  const address=competition?.venue?.address||{};
  const city=String(address.city||'').trim();
  const state=String(address.state||address.stateCode||'').trim();
  const country=String(address.country||'').trim();
  const region=state||(country&&!/^(?:US|USA|United States|United States of America)$/i.test(country)?country:'');
  sites.set(key,{name:names.get(key),city:city.length<=80?city:'',region:region.length<=80?region:'',
    ...(typeof competition?.neutralSite==='boolean'?{neutral:competition.neutralSite}:{})});
 }
 return sites;
}
function enrichGameLocation(g,site){
 const published=String(g.venue||'').trim(),reported=String(site?.name||'').trim();
 const venue=published||reported;
 // Do not attach the ESPN address to a different officially verified arena.
 const match=Boolean(reported&&venue&&reported.toLowerCase()===venue.toLowerCase());
 const verifiedSite=match&&g.site_verified!==true&&typeof site?.neutral==='boolean'?
   {site_verified:true,neutral:site.neutral}:{};
 return {...g,...verifiedSite,venue,venueCity:match?String(site.city||''):'',venueRegion:match?String(site.region||''):''};
}
// Verified school labels for ESPN opponents whose displayName repeats the school.
const outsideSchoolLabels={'508':'Cornerstone','111242':'Wheaton (MA)'};
function normalizeMen(feed,forecasts,crossList,outside={},archivedFinals=null){
  const cross=new Map((crossList?.teams||[]).map(t=>[String(t.espn_id),t]));
  const canon=new Map((crossList?.teams||[]).map(t=>[String(t.id),t]));
  const result=new Map();
  // Prefer an explicitly researched opponent identity to a stale scoreboard
  // nickname, but never override a verified Division I crosswalk identity.
  const corrected=t=>String(t.id)==='2145'?'Colorado Springs Mountain Lions':
    String(t.id)==='111914'?'Wilson College Phoenix':cross.has(String(t.id))?t.name:
    String(outsideSchoolLabels[String(t.id)]||outside[String(t.id)]?.corrected_name||t.name);
  for(const g of feed?.games||[]){
    const teams=g.teams||[];if(teams.length!==2)continue;
    const day=isoDate(g.date);if(!day||!validId(g.id))continue;
    const away=teams[0],home=teams[1];
    if(String(g.id).replace(/^espn:/,'')==='401909496'||/cancel(?:l?ed|lation)|postponed/i.test(g.status||''))continue;
    const phase=g.state==='in'?'live':g.state==='post'?'final':'upcoming';
    const score=n=>phase!=='upcoming'&&n!==''&&n!=null&&Number.isFinite(Number(n))?Number(n):null;
    result.set(cleanId(g.id),{id:cleanId(g.id),day,date:g.date,phase,
      away:{id:String(away.id),name:shortName(away.id,cross,corrected(away)),full:corrected(away),canonical:cross.get(String(away.id))?.id||'',feedLogo:away.logo||'',score:score(away.score)},
      home:{id:String(home.id),name:shortName(home.id,cross,corrected(home)),full:corrected(home),canonical:cross.get(String(home.id))?.id||'',feedLogo:home.logo||'',score:score(home.score)},
      status:g.status||'',venue:g.venue||'',broadcast:g.broadcast||'',
      source:g.score_source||'Current sourced scoreboard',evidence:g.score_source?'final-source':'reported',
      timed:true,kind:'regular',probability:null});
  }
  // NCAA-origin games may be omitted from ESPN's restricted daily feed.
  // Preserve exact NCAA IDs and identities without making up tipoff times.
  const ncaa=feed?.ncaa_crosscheck;
  if(ncaa?.day&&Array.isArray(ncaa.games)){
    for(const g of ncaa.games){
      if(g.day!==ncaa.day||!validId(g.ncaa_id)||!validId(g.away_id)||!validId(g.home_id))continue;
      const away=cross.get(String(g.away_id)),home=cross.get(String(g.home_id));
      if(!away||!home||away.id===home.id)continue;
      const id=validId(g.espn_id)?String(g.espn_id):'ncaa:'+g.ncaa_id;
      const phase=['final','live'].includes(g.phase)?g.phase:'upcoming';
      const number=v=>Number.isSafeInteger(v)&&v>=0&&v<=500?v:null;
      const as=phase==='upcoming'?null:number(g.away_score),hs=phase==='upcoming'?null:number(g.home_score);
      if(phase!=='upcoming'&&(as===null||hs===null||(phase==='final'&&as===hs)))continue;
      const previous=result.get(id);
      if(previous){
        if(phase==='final'&&previous.day===g.day&&
           previous.away.id===String(g.away_id)&&previous.home.id===String(g.home_id)){
          const sameFinal=previous.phase==='final'&&previous.away.score===as&&previous.home.score===hs;
          previous.phase='final';previous.status=finalLabel(sameFinal?finalTextOvertime(previous.status):null);
          previous.away.score=as;previous.home.score=hs;previous.completed=true;
          previous.source='NCAA-origin verified final';previous.evidence='final-source';
        }
        continue;
      }
      result.set(id,{id,day:g.day,date:g.date||'',phase,
        away:{id:String(g.away_id),name:away.name,full:away.espn_name||away.name,canonical:away.id,score:as},
        home:{id:String(g.home_id),name:home.name,full:home.espn_name||home.name,canonical:home.id,score:hs},
        status:phase==='final'?'Final':phase==='live'?'LIVE':'Tipoff unconfirmed',
        venue:'',broadcast:'',source:'NCAA-origin verified Division I scoreboard',
        evidence:phase==='final'?'final-source':'ncaa-fixture',
        completed:phase==='final',timed:Boolean(g.date),kind:'regular',probability:null});
    }
  }
  for(const g of forecasts?.games||[]){
    if(!/^2026-\d\d-\d\d$/.test(g.date||''))continue;
    const id=cleanId(g.id),away=canon.get(String(g.away_id)),home=canon.get(String(g.home_id));
    if(id==='401909496'||g.cancelled||/cancel|postpon/i.test(g.status||''))continue;
    if(!away||!home||!validId(id))continue;
    let current=result.get(id);
    if(current){
      if(current.phase==='upcoming'&&current.away.id===String(away.espn_id)&&current.home.id===String(home.espn_id)&&
         current.day===g.date&&Number.isFinite(Number(g.home_win_probability)))
        {current.probability=Math.max(0,Math.min(1,Number(g.home_win_probability)));current.projectedHomeMargin=Number.isFinite(Number(g.projected_home_margin))?Number(g.projected_home_margin):null;}
      continue;
    }
    result.set(id,{id,day:g.date,date:'',phase:'upcoming',timed:false,
      away:{id:String(away.espn_id),name:away.name,full:away.espn_name,canonical:away.id,score:null},
      home:{id:String(home.espn_id),name:home.name,full:home.espn_name,canonical:home.id,score:null},
      venue:'',broadcast:'',status:'Tipoff unconfirmed',source:'Independent 2026–27 fixture ledger',
      evidence:'fixture',kind:'regular',
      probability:Number.isFinite(Number(g.home_win_probability))?Math.max(0,Math.min(1,Number(g.home_win_probability))):null,projectedHomeMargin:Number.isFinite(Number(g.projected_home_margin))?Number(g.projected_home_margin):null});
  }
  // The rolling scoreboard only retains current fixtures. Restore verified
  // earlier finals from the durable MBB ledger for past-date calendar navigation.
  for(const f of archivedFinals?.games||[]){
    const id=cleanId(f.id),day=String(f.date||'');
    if(!validId(id)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)||
       !Number.isFinite(f.away_score)||!Number.isFinite(f.home_score))continue;
    const away=canon.get(String(f.away_id)),home=canon.get(String(f.home_id));
    if(!away||!home)continue;
    const previous=result.get(id);
    if(previous?.phase==='final'&&previous.day===day)continue;
    result.set(id,{id,day,date:day+'T12:00:00Z',phase:'final',timed:false,
      away:{id:String(away.espn_id),name:away.name,full:away.espn_name,
        canonical:away.id,score:f.away_score},
      home:{id:String(home.espn_id),name:home.name,full:home.espn_name,
        canonical:home.id,score:f.home_score},
      status:'Final',venue:previous?.venue||'',broadcast:previous?.broadcast||'',
      source:f.source||'Verified NCAA completed-game ledger',
      evidence:'final-source',kind:'regular',probability:null});
  }
  // Reuse exact-match dated announcements already published by conference offices.
  const sourceDay=feed?.conference_fixtures?.day,announced=new Map();
  for(const row of feed?.conference_fixtures?.games||[]){
    const ids=row.team_ids||[],network=String(row.network_announced||'').trim();
    if(ids.length===2&&!row.network_conflict&&network&&!/^(?:<[^>]*>|TV TBA|TBA|TBD)$/i.test(network))
      announced.set(sourceDay+'|'+ids.map(String).sort((a,b)=>Number(a)-Number(b)).join('|'),network);
  }
  for(const game of result.values()){
    if(game.broadcast)continue;
    const key=game.day+'|'+[game.away.id,game.home.id].sort((a,b)=>Number(a)-Number(b)).join('|');
    game.broadcast=announced.get(key)||'';
  }
  return dedupeFixtures([...result.values()]);
}
// Merge provisional fixtures only when the same two canonical schools meet on the
// same Eastern date. Preserve distinct live/final event IDs and real doubleheaders.
function dedupeFixtures(games){
 const chosen=[],lookup=new Map();
 const pairKey=g=>{
  if(g.kind!=='regular'||!g.day||!g.away?.canonical||!g.home?.canonical)return '';
  return g.day+'|'+[String(g.away.canonical),String(g.home.canonical)].sort().join('|');
 };
 const quality=g=>(g.phase==='final'?100:g.phase==='live'?90:0)+
   (g.timed&&g.date?20:0)+(g.venue?4:0)+(g.broadcast?2:0)+(g.evidence==='final-source'?3:0);
 for(const g of games){
  const key=pairKey(g);
  if(!key){chosen.push(g);continue;}
  const indices=lookup.get(key)||[];
  const duplicate=indices.find(i=>{
   const old=chosen[i];
   // Never remove two independently reported played games.
   if(old.phase!=='upcoming'&&g.phase!=='upcoming')return false;
   // Distinct scheduled tipoffs can be legitimate doubleheaders.
   if(old.timed&&g.timed&&old.date&&g.date&&
      Math.abs(new Date(old.date)-new Date(g.date))>30*60*1000)return false;
   return true;
  });
  if(duplicate===undefined){lookup.set(key,[...indices,chosen.length]);chosen.push(g);}
  else if(quality(g)>quality(chosen[duplicate]))chosen[duplicate]=g;
 }
 return chosen;
}
// A fresh fixture can arrive before the published women’s schedule catches up.
 // Use the same validated model, only before tipoff and with two rated teams.
function fillWomenForecast(g,home,away,calibration,published,now=Date.now()){
 if(g.phase!=='upcoming'||g.kind==='exhibition'||!g.timed||
    !Number.isFinite(Date.parse(g.date))||Date.parse(g.date)<=now||
    Number.isFinite(g.projectedHomeMargin)||
    /cancel|postpon|suspend|delay|disput|source conflict|review/i.test(String(g.status||'')))return g;
 const venue=g.neutral===true?'neutral':g.site_verified===true?'verified-home':'unverified';
 const prediction=globalThis.WBBRetroForecast?.forecast(home,away,venue,calibration,published);
 if(!prediction?.calibrated||!Number.isFinite(prediction.projected_home_margin))return g;
 return {...g,probability:prediction.home_probability,
  projectedHomeMargin:prediction.projected_home_margin,
  projectedHomeScore:prediction.projected_home_score,projectedAwayScore:prediction.projected_away_score,
  forecastStatus:'HISTORICAL_HOLDOUT_VALIDATED'};
}
function normalizeWomen(rows,rankings,crossList,calibration=null){
  const cross=new Map((crossList?.teams||[]).map(t=>[String(t.espn_id),t]));
  const rating=new Map((rankings?.rankings||[]).map(t=>[String(t.team_id),t]));
  return [...(rows?.finals||[]),...(rows?.upcoming||[])].flatMap(g=>{
    if(!g||!validId(g.away_id)||!validId(g.home_id))return[];
    const day=isoDate(g.date);if(!day)return[];
    const a=String(g.away_id),h=String(g.home_id),final=g.status==='final';
    const mk=(id,points,side)=>{
      const known=cross.get(id),publishedName=String(g[side+'_name']||'').trim();
      return {id,name:known?.name||publishedName||rating.get(id)?.team||'Team '+id,
       full:rating.get(id)?.team||known?.espn_name||publishedName||'Team '+id,
       canonical:rating.has(id)?id:known?id:'',score:final&&Number.isFinite(Number(points))?Number(points):null};
    };
    // One women-only forecast engine supplies the ledger and team pages.
    const venue=g.neutral===true?'neutral':g.site_verified===true?'verified-home':'unverified';
    const prediction=!final?globalThis.WBBRetroForecast?.forMatch(g,rankings,calibration,venue):null;
    const p=prediction?.home_probability??null;
    return[{id:cleanId(g.id),day,date:g.date,phase:final?'final':'upcoming',timed:true,
      away:mk(a,g.away_score,'away'),home:mk(h,g.home_score,'home'),venue:g.venue||'',broadcast:g.broadcast||'',
      status:final?'Final':'Scheduled',source:g.score_evidence==='secondary_reported'?
        'Secondary reported final · verification pending':rows.source||'Women’s published game ledger',
      evidence:g.score_evidence||'reported',kind:'regular',probability:p,
      projectedHomeMargin:prediction?.projected_home_margin??null,
      projectedHomeScore:prediction?.projected_home_score??null,
      projectedAwayScore:prediction?.projected_away_score??null,
      forecastStatus:prediction?.calibrated?'HISTORICAL_HOLDOUT_VALIDATED':'PROVISIONAL',
      neutral:g.neutral===true,site_verified:g.site_verified===true}];
  });
}
// Archived, independently verified regular-season finals against programs
// outside the 365-school registry. These count for overall W-L, NEVER RETRO.
function normalizeOutsideFinals(data,crossList,existing=[]){
 if(data?.season!=='2026-27'||data.counts_for_retro!==false||!Array.isArray(data.games))return[];
 const cross=new Map((crossList?.teams||[]).map(t=>[String(t.espn_id),t]));
 const already=new Set(existing.filter(g=>g.phase==='final').map(g=>cleanId(g.id)));
 const taken=new Set(),results=[];
 for(const g of data.games){
  const id=cleanId(g.id),di=String(g.division_i_espn_id||''),other=String(g.opponent_espn_id||'');
  if(g.verified!==true||g.classification!=='regular-season'||g.counts_for_retro!==false||
    !validId(id)||already.has(id)||taken.has(id)||!cross.has(di)||cross.has(other)||
    cross.get(di).id!==g.division_i_ncaa_id||!validId(other)||
    !/^2026-\d\d-\d\d$/.test(g.date||'')||g.date<'2026-11-01'||
    ![g.home_score,g.away_score,g.team_score,g.opponent_score].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=300)||
    g.home_score===g.away_score||!/^https:\/\//.test(g.source_url||''))continue;
  const homeIsDI=String(g.home_espn_id)===di;
  if(!homeIsDI&&String(g.away_espn_id)!==di)continue;
  if(homeIsDI?g.home_score!==g.team_score||g.away_score!==g.opponent_score:
    g.away_score!==g.team_score||g.home_score!==g.opponent_score)continue;
  const school=cross.get(di),outsideName=String(g.opponent_name||'').trim();
  if(!outsideName)continue;
  const diSide={id:di,canonical:school.id,name:school.name,full:school.espn_name||school.name,
    score:g.team_score};
  const outsideSide={id:other,canonical:'',name:outsideName,full:outsideName,
    score:g.opponent_score};
  taken.add(id);
  results.push({id,day:g.date,date:g.event_date||g.date+'T12:00:00Z',
    timed:Boolean(g.event_date),phase:'final',kind:'regular',
    away:homeIsDI?outsideSide:diSide,home:homeIsDI?diSide:outsideSide,
    status:'Final',venue:'',broadcast:'',source:'Verified non-Division I regular-season final',
    sourceURL:g.source_url,evidence:'final-source',probability:null});
 }
 return results;
}
function normalizeExhibitions(data,crossList){
  const cross=new Map((crossList?.teams||[]).map(t=>[String(t.espn_id),t]));
  if(data?.retro_included!==false)return[];
  return (data.games||[]).flatMap((g,i)=>{
    if(!g||g.verified!==true||g.counts_for_retro!==false||g.classification!=='exhibition')return[];
    const away=cross.get(String(g.away_espn_id)),home=cross.get(String(g.home_espn_id));
    if(!away||!home||!g.date)return[];
    return[{id:'exh-'+String(i)+'-'+g.date,day:g.date,date:'',timed:false,phase:'final',kind:'exhibition',
      away:{id:String(away.espn_id),canonical:away.id,name:away.name,full:away.espn_name,score:Number(g.away_score)},
      home:{id:String(home.espn_id),canonical:home.id,name:home.name,full:home.espn_name,score:Number(g.home_score)},
      venue:'',broadcast:'',status:'Exhibition final',
      source:g.verification_note||'Published exhibition result',sourceURL:g.source_url||'',
      evidence:g.source_tier==='independent_secondary'?'secondary':'official',
      probability:null}];
  });
}
function gameDetailsHref(g,women){
  if(g.kind==='exhibition')return g.sourceURL||'#';
  if(!validId(g.id))return '#';
  return 'ncaam-slate.html?'+(women?'gender=women&':'')+
    'date='+encodeURIComponent(g.day)+'&game='+encodeURIComponent(g.id);
}
// Use exact season-final identities rather than labels or live/replayed Elo.
const seriesPair=(a,b)=>a&&b&&a!==b?JSON.stringify([String(a),String(b)].sort()):'';
const seriesDay=day=>typeof day==='string'&&/^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(day);
function indexSeasonSeries(events){
 const byPair=new Map();
 for(const e of events||[]){
  const away=String(e?.away_id||''),home=String(e?.home_id||''),key=seriesPair(away,home);
  const id=cleanId(e?.id),day=e?.date,as=e?.away_score,hs=e?.home_score;
  if(!key||!validId(id)||!seriesDay(day)||e.kind==='exhibition'||
     ![as,hs].every(score=>Number.isSafeInteger(score)&&score>=0&&score<=500)||as===hs)continue;
  const result={id,day,winner:as>hs?away:home,winnerScore:Math.max(as,hs),loserScore:Math.min(as,hs)};
  if(!byPair.has(key))byPair.set(key,new Map());
  const dates=byPair.get(key),prior=dates.get(day);
  if(!dates.has(day))dates.set(day,result);
  else if(prior&&(prior.id!==id||prior.winner!==result.winner||
          prior.winnerScore!==result.winnerScore||prior.loserScore!==result.loserScore)){
   dates.set(day,null); // Conflicting final rows or ambiguous same-day order.
  }
 }
 return new Map([...byPair].map(([key,dates])=>[key,[...dates].sort(([a],[b])=>b.localeCompare(a))]));
}
function previousSeasonMeeting(g,index){
 const key=seriesPair(g.away?.canonical,g.home?.canonical);
 if(g.kind==='exhibition'||!seriesDay(g.day)||!key)return null;
 const gameIds=new Set([g.id,g.espnId].map(cleanId).filter(Boolean));
 const match=index.get(key)?.find(([day,result])=>day<g.day&&!gameIds.has(result?.id));
 if(!match?.[1])return null;
 const previous=match[1],awayWon=previous.winner===String(g.away.canonical);
 return {...previous,winnerTeam:awayWon?g.away.name:g.home.name,loserTeam:awayWon?g.home.name:g.away.name};
}
function seasonSeriesLink(previous,women,hasGamefile=true){
 if(!previous)return '';
 const date=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'})
  .format(new Date(previous.day+'T12:00:00Z'));
 const score=previous.winnerTeam+' '+previous.winnerScore+'–'+previous.loserScore+' '+previous.loserTeam;
 const href=hasGamefile?gameDetailsHref(previous,women):
  'https://www.espn.com/'+(women?'womens-':'')+'college-basketball/boxscore/_/gameId/'+encodeURIComponent(previous.id);
 return '<a class="ledger26-season-series" href="'+esc(href)+'" aria-label="'+
  esc('Season series, previous meeting '+date+': '+score+(hasGamefile?'. Open previous Gamefile.':'. Open ESPN box score.'))+'">'+
  '<strong>Season series</strong><span aria-hidden="true">·</span>'+
  '<span class="ledger26-series-score">'+esc(score)+'</span>'+
  '<span class="ledger26-series-date">'+esc(date)+'</span></a>';
}
const formatClock=g=>{
  if(g.phase==='live')return String(g.status||'LIVE').replace(/^\d+\/\d+\s*-\s*/,'');
  if(g.phase==='final')return finalLabel(g.overtimePeriods??finalTextOvertime(g.status)).toUpperCase();
  if(!g.timed||!g.date)return 'TIPOFF TBA';
  const d=new Date(g.date);
  return Number.isFinite(+d)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(d):'TIPOFF TBA';
};
// Only reorder presentation: the stable sort retains RETRO priority for ties.
function marqueeTipoffOrder(games){
 const tipoff=g=>{
  const ms=g.timed&&g.date?Date.parse(g.date):NaN;
  return Number.isFinite(ms)?ms:Infinity;
 };
 return [...games].sort((a,b)=>tipoff(a)-tipoff(b)||0);
}
// Keep the broadcast disclosure independent from the main Gamefile.
function broadcastStrip(g,opened=false,featured=false,liveTopline=''){
 const venueName=String(g.venue||'').trim();
 const city=String(g.venueCity||'').trim(),region=String(g.venueRegion||'').trim();
 const location=[venueName,city&&region?city+', '+region:''].filter(Boolean).join(' · ')||'Location not reported';
 const network=String(g.broadcast||'').trim();
 const tv=network?(g.phase==='final'?'<span class="ledger26-network">'+esc(network)+'</span>':tvLinks(network)):'';
 const tvLabel=network||(g.phase==='upcoming'?'TBA':'Not listed');
 const time=formatClock(g.timed?{...g,phase:'upcoming'}:g);
 const press=g.kind!=='exhibition'?'<button type="button" class="slt-team-press-btn" data-slt-ledger-press-open data-game-id="'+esc(g.id)+'" data-day="'+esc(g.day)+'" aria-label="Read pregame press for '+esc(g.away.name)+' at '+esc(g.home.name)+'">PREGAME PRESS ›</button>':'';
 const radio=g.kind==='exhibition'?'':'<span data-ledger-radio hidden></span>';
 const marquee=featured?'<span class="sl-broadcast-marquee" title="Marquee Matchup">'+
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2l-5-4.9 6.9-1z"/></svg>Marquee</span>':'';
 const liveSummary=liveTopline&&g.phase==='live'?'<summary class="sl-broadcast-summary sl-broadcast-summary--live">'+
  liveTopline+(featured?'<span class="sl-live-marquee" aria-label="Marquee Matchup" title="Marquee Matchup">★</span>':'')+
  '<span class="sl-live-disclosure-label">Broadcast and venue details</span><span class="sl-broadcast-chevron" aria-hidden="true"></span></summary>':'';
 return '<details class="sl-broadcast" data-ledger-broadcast="'+esc(gameKey(g.id,g.day))+'"'+(opened?' open':'')+'>'+
   (liveSummary||'<summary class="sl-broadcast-summary'+(featured?' sl-broadcast-summary--marquee':'')+'" aria-label="'+esc(time+(featured?' · Marquee Matchup':'')+' · TV '+tvLabel+' · Broadcast and venue details')+'">'+
   '<span class="sl-broadcast-time">'+esc(time)+'</span>'+marquee+
   '<span class="sl-broadcast-right"><span class="sl-broadcast-tv"><b>TV</b> <span title="'+esc(tvLabel)+'">'+esc(tvLabel)+'</span></span>'+
   '<span class="sl-broadcast-chevron" aria-hidden="true"></span></span></summary>')+
   '<div class="sl-broadcast-body">'+(liveSummary&&g.timed?'<div class="sl-broadcast-venue"><span>Tipoff</span> '+esc(time)+'</div>':'')+
   '<div class="sl-broadcast-venue"><span>Venue</span> '+esc(location)+'</div>'+
   (tv?'<div class="sl-tv-row" aria-label="Television"><span>TV</span><div class="sl-tv-links">'+tv+'</div></div>':'')+
   radio+press+'</div></details>';
}
function rankingsMap(rows){return new Map((rows?.rankings||[]).map(t=>[String(t.team_id),t]))}
const rankOf=(side,ratings,women)=>{
  if(!side)return null;
  return ratings.get(String(side.canonical||side.id))||null;
};
function selectGames(all,day,view,query){
  const q=String(query||'').toLowerCase().trim();
  return all.filter(g=>g.day===day&&String(g.id).replace(/^espn:/,'')!=='401909496'&&(
    view==='all'||
    (view==='live'&&g.phase==='live')||(view==='final'&&g.phase==='final'&&g.kind!=='exhibition')||
    (view==='upcoming'&&g.phase==='upcoming')||(view==='exhibition'&&g.kind==='exhibition')
  )&&(!q||[g.away.name,g.away.full,g.home.name,g.home.full].some(t=>String(t||'').toLowerCase().includes(q))))
  // Keep tipoff order within each section of the ledger.
  .sort((a,b)=>{
    const time=g=>{const n=Date.parse(g.date||'');return Number.isFinite(n)?n:Number.POSITIVE_INFINITY;};
    return time(a)-time(b)||a.away.name.localeCompare(b.away.name)||
      a.home.name.localeCompare(b.home.name);
  });
}
// Independently refresh the real scoreboard between static GitHub publications.
// Admit reported games with at least one Division I school, including verified source-ID opponents outside Division I.
// Use only explicitly published, source-backed stats. Missing values are not inferred from score.
function momentumFromCompetition(match,away,home){
 const competitors=[away,home];
 const explicitRun=competitors.map(t=>{
  const v=t?.scoringRun??t?.statistics?.scoringRun;
  const n=Number(typeof v==='object'?v?.points:v);
  return Number.isInteger(n)&&n>=6&&n<=40?{n,team:t}:null;
 }).filter(Boolean).sort((a,b)=>b.n-a.n)[0];
 const abbr=t=>String(t?.team?.abbreviation||t?.team?.shortDisplayName||'TEAM').toUpperCase().slice(0,12);
 if(explicitRun)return {kind:'run',text:abbr(explicitRun.team)+' '+explicitRun.n+'–0 RUN'};
 const stats=t=>Array.isArray(t?.statistics)?t.statistics:[];
 const value=(t,names)=>{
  const x=stats(t).find(z=>names.some(name=>[z.name,z.abbreviation,z.label].some(y=>String(y||'').toLowerCase()===name)));
  if(!x)return null;
  const str=String(x.displayValue??x.value??'').replace('%','').trim();
  const n=Number(str);
  return Number.isFinite(n)?n:null;
 };
 // Prefer a striking verified shooting mark, then a substantial rebound edge.
 const shooting=competitors.map(t=>({team:t,n:value(t,['fieldgoalpct','field goal %','fg%','fieldgoalpercentage'])}))
  .filter(x=>x.n!==null&&x.n>=0&&x.n<=100).sort((a,b)=>b.n-a.n);
 if(shooting.length&&shooting[0].n>=55)
  return {kind:'stat',text:abbr(shooting[0].team)+' '+Math.round(shooting[0].n)+'% FG'};
 const ra=value(away,['totalrebounds','rebounds','reb']),rh=value(home,['totalrebounds','rebounds','reb']);
 if(ra!==null&&rh!==null&&Math.abs(ra-rh)>=8&&ra>=0&&rh>=0)
  return {kind:'stat',text:abbr(ra>rh?away:home)+' +'+Math.abs(ra-rh)+' REB'};
 return null;
}
function liveEvents(raw,day,registry,women=false,womenRankings=[],publishedGames=[],includeUpcoming=false){
 const schools=women?
  new Map((womenRankings||[]).map(t=>[String(t.team_id),{id:String(t.team_id),
    name:String(t.team||'Team'),espn_name:String(t.team||'Team')}])):
  new Map((registry?.teams||[]).map(t=>[String(t.espn_id),t]));
 const score=v=>{if(v==null||v==='')return null;const n=Number(v);return Number.isSafeInteger(n)&&n>=0&&n<=500?n:null};
 if(!Array.isArray(raw?.events))return[];
 return raw.events.flatMap(event=>{
  const match=event?.competitions?.[0],t=match?.competitors||[];
  if(!validId(event?.id)||t.length!==2||isoDate(event.date||match.date)!==day)return[];
  const away=t.find(x=>x.homeAway==='away'),home=t.find(x=>x.homeAway==='home');
  if(!away||!home)return[];
  const a=schools.get(String(away.team?.id)),h=schools.get(String(home.team?.id));
  // Keep a D-I anchor, but do not discard its D-II/D-III/NAIA opponents.
  // Require stable numeric IDs and named teams directly on the source event.
  // Published entries can supply known opponent names when the source omits them.
  const prior=publishedGames.find(g=>String(g.id)===String(event.id)&&g.day===day&&
    String(g.away?.id)===String(away.team?.id)&&String(g.home?.id)===String(home.team?.id));
  const named=t=>String(t?.team?.id)==='2145'?'Colorado Springs Mountain Lions':String(t?.team?.displayName||t?.team?.shortDisplayName||t?.team?.name||'').trim();
  if((!a&&!h&&!prior)||!validId(away.team?.id)||!validId(home.team?.id)||
     (!a&&!prior?.away?.name&&!named(away))||
     (!h&&!prior?.home?.name&&!named(home)))return[];
  if(a&&h&&String(a.id)===String(h.id))return[];
  if(!women&&(String(event.id)==='401909496'||/cancel|postpon/i.test([event.status?.type?.name,event.status?.type?.description,event.status?.type?.detail].join(' '))))return[];
  const state=event.status?.type?.state,phase=state==='in'?'live':state==='post'?'final':'upcoming';
  const completed=phase==='final'&&event.status?.type?.completed===true;
  const overtimePeriods=completed?finalEventOvertime(event,women):null;
  const siteVerified=typeof match.neutralSite==='boolean',neutral=!siteVerified||match.neutralSite===true;
  const ap=score(away.score?.value??away.score?.displayValue??away.score);
  const hp=score(home.score?.value??home.score?.displayValue??home.score);
  if((phase==='upcoming'&&!includeUpcoming)||(phase!=='upcoming'&&(ap===null||hp===null||(phase==='final'&&ap===hp))))return[];
  const label=(t,school)=>!women&&!school?outsideSchoolLabels[String(t.team.id)]:null;
  return [{id:String(event.id),day,date:event.date||match.date,phase,
    away:{id:String(away.team.id),canonical:a?String(a.id):'',name:String(away.team.id)==='2145'?'Colorado Springs':a?.name||label(away,a)||prior?.away?.name||named(away),full:a?.espn_name||label(away,a)||prior?.away?.full||named(away),schoolName:away.team?.location||'',feedLogo:away.team?.logo||prior?.away?.feedLogo||'',abbreviation:away.team?.abbreviation||'',timeoutsRemaining:Number.isInteger(away.timeoutsRemaining)?away.timeoutsRemaining:null,score:phase==='upcoming'?null:ap},
    home:{id:String(home.team.id),canonical:h?String(h.id):'',name:String(home.team.id)==='2145'?'Colorado Springs':h?.name||label(home,h)||prior?.home?.name||named(home),full:h?.espn_name||label(home,h)||prior?.home?.full||named(home),schoolName:home.team?.location||'',feedLogo:home.team?.logo||prior?.home?.feedLogo||'',abbreviation:home.team?.abbreviation||'',timeoutsRemaining:Number.isInteger(home.timeoutsRemaining)?home.timeoutsRemaining:null,score:phase==='upcoming'?null:hp},
    venue:match.venue?.fullName||'',broadcast:(match.broadcasts||[]).flatMap(x=>x.names||[]).join(' / '),
    status:phase==='final'?finalLabel(overtimePeriods):liveStatusFromEvent(event,women),
    overtimePeriods,
    momentum:phase==='live'?momentumFromCompetition(match,away,home):null,
    playByPlayAvailable:typeof match.playByPlayAvailable==='boolean'?match.playByPlayAvailable:null,
    possession:phase==='live'&&[away.team.id,home.team.id].includes(String(match?.possession))?
      (String(match.possession)===String(away.team.id)?'away':'home'):null,
    completed,neutral,site_verified:siteVerified,conference_game:typeof match.conferenceCompetition==='boolean'?match.conferenceCompetition:null,timed:true,kind:'regular',
    evidence:'live-scoreboard',source:phase==='final'?'Reported final · verification pending':phase==='upcoming'?'ESPN scheduled fixture':'Live score reported',probability:null}];
 });
}
function reconcileLive(published,updates){
 const result=new Map((published||[]).map(g=>[String(g.id),g]));
 for(const g of updates||[]){
  let prior=result.get(String(g.id));
  if(!prior){result.set(String(g.id),g);continue;}
  if(prior.day!==g.day)continue;
  const away=String(g.away.id),home=String(g.home.id);
  const priorAway=String(prior.away.id),priorHome=String(prior.home.id);
  if(priorAway!==away||priorHome!==home){
   // Neutral-site feeds can flip display sides. Join only the same event,
   // date and exact team IDs, and use the verified live feed's orientation.
   // Never let an unverified reversal alter a home game or a published final.
   if(prior.phase==='final'||!['live','final'].includes(g.phase)||
      g.neutral!==true||g.site_verified!==true||!validId(away)||!validId(home)||
      away===home||priorAway!==home||priorHome!==away)continue;
   prior={...prior,away:prior.home,home:prior.away,
    probability:Number.isFinite(prior.probability)?1-prior.probability:prior.probability,
    projectedHomeMargin:Number.isFinite(prior.projectedHomeMargin)?-prior.projectedHomeMargin:prior.projectedHomeMargin,
    projectedHomeScore:prior.projectedAwayScore,projectedAwayScore:prior.projectedHomeScore};
  }
  // A confirmed official final must replace a stale published live snapshot.
  if(prior.phase==='final'&&g.phase!=='final')continue;
  if(prior.phase==='live'&&
     (g.phase==='upcoming'||(!g.completed&&((prior.away.score!=null&&g.away.score<prior.away.score)||
      (prior.home.score!=null&&g.home.score<prior.home.score)))))continue;
  if(prior.phase==='live'&&g.phase==='live'&&prior.away.score===g.away.score&&
     prior.home.score===g.home.score&&Number.isFinite(prior.scoreObservedAt)&&
     Number.isFinite(g.scoreObservedAt)&&g.scoreObservedAt<prior.scoreObservedAt)continue;
  const sameFinal=g.phase==='final'&&prior.phase==='final'&&
    g.away.score===prior.away.score&&g.home.score===prior.home.score;
  const overtime=g.phase==='final'?(g.overtimePeriods??finalTextOvertime(g.status)??
    (sameFinal?(prior.overtimePeriods??finalTextOvertime(prior.status)):null)):null;
  result.set(String(g.id),{...prior,...g,overtimePeriods:overtime,
    status:overtime===null?g.status:finalLabel(overtime),away:{...prior.away,...g.away},home:{...prior.home,...g.home},
    venue:g.venue||prior.venue,broadcast:g.broadcast||prior.broadcast,probability:prior.probability,
    date:g.timed&&g.date?g.date:prior.date||g.date,timed:Boolean(g.timed||prior.timed),
    neutral:g.site_verified===true?g.neutral:prior.neutral??g.neutral,
    site_verified:g.site_verified===true||prior.site_verified===true,
    conference_game:g.conference_game??prior.conference_game});
 }
 return dedupeFixtures([...result.values()]);
}

/* Exact all-season RETRO replay: reported completed scores are preliminary
   until they enter the certified source ledger; never infer in-game Elo. */
function provisionalRetro(published,live,engine,women=false){
 const count=women?363:365;
 if(published?.model!=='retro-clean-slate'||published.starting_elo!==1500||
    published.rankings?.length!==count||!Array.isArray(published.events)||
    typeof engine?.calculate!=='function')return {rankings:null,pending:0};
 const roster=new Map(published.rankings.map(t=>[String(t.team_id),t]));
 if(roster.size!==count)return {rankings:null,pending:0};
 const existingIds=new Set(),fixtures=new Set();
 for(const f of published.events){
  if(!f.id||!roster.has(String(f.home_id))||!roster.has(String(f.away_id)))
   return {rankings:null,pending:0};
  existingIds.add(String(f.id));
  fixtures.add([f.date,f.away_id,f.home_id].join('|'));
 }
 const extra=[],newIds=new Set(),newFixtures=new Set();
 for(const g of live||[]){
  if(g.phase!=='final'||g.completed!==true||g.kind!=='regular'||
     !/^\d+$/.test(String(g.id))||!g.day||g.day<'2026-11-01'||g.day>'2027-04-30')continue;
  const h=String(g.home?.canonical||''),a=String(g.away?.canonical||'');
  const hs=Number(g.home?.score),as=Number(g.away?.score);
  if(!roster.has(h)||!roster.has(a)||h===a||!Number.isSafeInteger(hs)||
     !Number.isSafeInteger(as)||hs<1||as<1||hs>500||as>500||hs===as)continue;
  const id=(women?'':'espn:')+g.id,key=[g.day,a,h].join('|');
  if(existingIds.has(id)||fixtures.has(key)||newIds.has(id)||newFixtures.has(key))continue;
  extra.push({id,date:g.day,away_id:a,home_id:h,away_score:as,home_score:hs,
   neutral:g.neutral===true||g.site_verified!==true,site_verified:g.site_verified===true,conference_game:g.conference_game});
  newIds.add(id);newFixtures.add(key);
 }
 if(!extra.length)return {rankings:null,pending:0};
 const homeEdge=Number(published.parameters?.home_edge);
 const passes=Number(published.parameters?.passes);
 if(!Number.isFinite(homeEdge)||!Number.isInteger(passes)||passes<1||passes>300)
  return {rankings:null,pending:0};
 const all=[...published.events,...extra].sort((a,b)=>
  a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id)));
 const options={baseline:1500,homeEdge,passes};
 const result=engine.calculate(all,options);
 if(result.games!==all.length)return {rankings:null,pending:0};
 const latestDay=all.at(-1).date;
 const previous=engine.calculate(all.filter(g=>g.date<latestDay),options).ratings;
 const places=women?2:3;
 const rows=published.rankings.map(t=>{
  const id=String(t.team_id);
  const rating=result.ratings[id]??1500;
  const elo=Number(rating.toFixed(places));
  const dailyChange=(women?elo:rating)-(previous[id]??1500);
  return {...t,elo,daily_change:Number(dailyChange.toFixed(places))};
 });
 const index=new Map(rows.map(x=>[String(x.team_id),x]));
 for(const f of extra){
  const h=index.get(f.home_id),a=index.get(f.away_id);
  h.games_played=Number(h.games_played||0)+1;
  a.games_played=Number(a.games_played||0)+1;
  const winner=f.home_score>f.away_score?h:a,loser=winner===h?a:h;
  winner.wins=Number(winner.wins||0)+1;
  loser.losses=Number(loser.losses||0)+1;
  if(f.conference_game===true&&h.conference&&h.conference===a.conference&&!engine.isNonconferenceGame?.(f.date,f.home_id,f.away_id)){
   winner.conference_wins=Number(winner.conference_wins||0)+1;
   loser.conference_losses=Number(loser.conference_losses||0)+1;
  }
 }
 rows.sort((a,b)=>b.elo-a.elo||a.team.localeCompare(b.team));
 rows.forEach((t,i)=>{t.rank=i>0&&t.elo===rows[i-1].elo?rows[i-1].rank:i+1});
 return {rankings:rows,pending:extra.length,events:all,provisionalIds:extra.map(f=>f.id)};
}
// A refresh may move a game between sections, or change the height above it.
const ledgerCardKey=card=>{
 const d=card.querySelector('.sl-game-expansion');
 return d?gameKey(d.dataset.gameId,d.dataset.day):null;
};
function nodePath(parent,node){
 const path=[];
 for(let n=node;n&&n!==parent;n=n.parentElement){
  if(!n.parentElement)return [];
  path.unshift([...n.parentElement.children].indexOf(n));
 }
 return path;
}
function pathNode(parent,path){
 return path.reduce((n,i)=>n?.children[i],parent);
}
const ledgerReadingLine=()=>Math.max(12,Math.min(104,window.innerHeight/4));
function readingLedger(host,rect=host.getBoundingClientRect()){
 const y=ledgerReadingLine();
 return rect.width>0&&rect.top<=y&&rect.bottom>y;
}
function keepLedgerView(host,update){
 const rect=host.getBoundingClientRect();
 const y=ledgerReadingLine();
 const x=Math.min(rect.right-2,Math.max(rect.left+2,rect.left+rect.width/4));
 const visible=readingLedger(host,rect);
 const hit=visible?document.elementFromPoint(x,y):null;
 const pointedCard=hit?.closest?.('#sl-games > .sl-game');
 const adjacent=visible&&!pointedCard?[...host.children].find(c=>c.matches('.sl-game')&&
  c.getBoundingClientRect().top<window.innerHeight&&c.getBoundingClientRect().bottom>y):null;
 const card=pointedCard||adjacent;
 // A precise reading anchor inside an expanded Gamefile, not just its top.
 const pin=pointedCard?(hit.closest('tr, li, p, h3, h4, h5, h6, [data-inline-tab]')||hit):card;
 const key=card&&ledgerCardKey(card);
 const path=pin&&nodePath(card,pin);
 const before=pin?.getBoundingClientRect().top;
 const beforeCard=card?.getBoundingClientRect().top;
 const active=document.activeElement;
 const focused=active?.closest?.('#sl-games > .sl-game');
 const focusKey=focused&&ledgerCardKey(focused);
 const focusPath=focused&&nodePath(focused,active);
 update();
 const find=k=>k&&[...host.children].find(e=>e.matches('.sl-game')&&ledgerCardKey(e)===k);
 if(focused&&document.activeElement!==active){
  const next=active.isConnected?active:pathNode(find(focusKey),focusPath);
  if(next?.tagName===active.tagName&&next.getAttribute('href')===active.getAttribute('href'))next.focus({preventScroll:true});
 }
 const next=find(key);
 if(!next)return;
 const retained=pin.isConnected?pin:pathNode(next,path);
 const valid=retained?.tagName===pin.tagName&&retained.className===pin.className&&retained.getClientRects().length;
 const delta=valid?retained.getBoundingClientRect().top-before:next.getBoundingClientRect().top-beforeCard;
 if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'});
}
function replaceLedgerCards(host,markup){
 const fragment=document.createElement('template');
 fragment.innerHTML=markup;
 const previous=new Map([...host.children].filter(c=>c.matches('.sl-game')).map(c=>[ledgerCardKey(c),c]));
 for(const card of fragment.content.querySelectorAll('.sl-game')){
  const old=previous.get(ledgerCardKey(card));
  const panel=old?.querySelector('[data-inline-game-id]');
  const destination=card.querySelector('[data-inline-game-id]');
  if(panel&&destination)destination.replaceWith(panel);
 }
 host.replaceChildren(fragment.content);
}
// Keep existing card slots while someone is reading, but render the fresh
// score and phase. A live-to-final transition must not take them to the footer.
function stableLedgerSections(previous,current){
 const keyed=new Map(current.flatMap(([,games])=>games.map(g=>[gameKey(g.id,g.day),g])));
 const sections=new Map();
 for(const [title,games] of previous){
  const retained=[];
  for(const game of games){
   const key=gameKey(game.id,game.day),fresh=keyed.get(key);
   if(fresh){retained.push(fresh);keyed.delete(key);}
  }
  if(retained.length)sections.set(title,retained);
 }
 for(const [title,games] of current){
  for(const game of games){
   const key=gameKey(game.id,game.day);
   if(!keyed.delete(key))continue;
   if(!sections.has(title))sections.set(title,[]);
   sections.get(title).push(game);
  }
 }
 return [...sections];
}
// Championships require an exact, sourced fixture, not a conference flag,
// a rivalry marker, or a tournament name that also appears on earlier rounds.
const marqueeStakesKey=(day,id,away,home)=>[day,cleanId(id),away,home].join('|');
const marqueeFixtureId=id=>/^(?:ncaa:)?[0-9]{1,12}$/.test(cleanId(id));
function indexMarqueeStakes(source,gender){
 if(source?.season!=='2026-27'||!Array.isArray(source.games))return null;
 return new Set(source.games.filter(g=>g?.gender===gender&&
  ['conference-title','ncaa-automatic-bid'].includes(g.stakes)&&
  /^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(g.day)&&marqueeFixtureId(g.id)&&
  marqueeFixtureId(g.away_id)&&marqueeFixtureId(g.home_id)&&String(g.away_id)!==String(g.home_id)&&
  typeof g.source_url==='string'&&/^https:\/\/[^\s/]+\/\S+$/i.test(g.source_url))
  .map(g=>marqueeStakesKey(g.day,g.id,g.away_id,g.home_id)));
}
function marqueeEligible(away,home,underdog,hasVerifiedStakes=false){
 if(hasVerifiedStakes)return true;
 if(![away,home].every(r=>Number.isInteger(r)&&r>0))return false;
 const best=Math.min(away,home),other=Math.max(away,home);
 if(other<=25)return true;
 return Number.isFinite(underdog)&&underdog>=.25&&underdog<=.5&&
  (other<=50||(best<=25&&other<=75));
}
function selectMarqueeGames(slate,day,{ranked=new Map(),elo=new Map(),homeEdge=0,stakes=new Set(),polls=new Map()}={}){
 const pollRanked=team=>{
  const entry=polls.get(String(team.id));
  return ['ap','coaches'].some(kind=>Number.isInteger(entry?.[kind])&&entry[kind]>=1&&entry[kind]<=25&&
   /^\d{4}-\d{2}-\d{2}$/.test(entry[kind+'Date']||'')&&entry[kind+'Date']<=day);
 };
 const n=ranked.size;
 const quality=r=>Number.isFinite(r)?Math.max(0,1-(r-1)/Math.max(1,n-1)):0;
 const candidates=new Map();
 for(const g of slate){
  if(g.day!==day||g.kind==='exhibition'||!['upcoming','live','final'].includes(g.phase)||
   /cancel|postpon|suspend/i.test(String(g.status||'')))continue;
  const aid=String(g.away.canonical),hid=String(g.home.canonical);
  const away=ranked.get(aid)??Infinity,home=ranked.get(hid)??Infinity;
  const a=elo.get(aid),h=elo.get(hid);
  // Use the same RETRO estimate built from games completed before this date,
  // regardless of whether the card is pregame, live or final.
  const p=Number.isFinite(a)&&Number.isFinite(h)?1/(1+10**((a-h-(g.neutral===true||g.site_verified!==true?0:homeEdge))/400)):null;
  const underdog=p===null?null:Math.min(p,1-p);
  const hasStakes=stakes.has(marqueeStakesKey(day,g.id,aid,hid));
  const rankedMatchup=pollRanked(g.away)&&pollRanked(g.home);
  if(!rankedMatchup&&!marqueeEligible(away,home,underdog,hasStakes))continue;
  const score=40*(quality(away)+quality(home))/2+50*(underdog??0);
  candidates.set(String(g.id),{id:String(g.id),score,combined:away+home,hasStakes});
 }
 return new Set([...candidates.values()].sort((a,b)=>Number(b.hasStakes)-Number(a.hasStakes)||
  b.score-a.score||a.combined-b.combined||a.id.localeCompare(b.id)).map(g=>g.id));
}
function upcomingMarqueeGames(games,marquee){
 const upcoming=new Map(games.filter(g=>g.phase==='upcoming').map(g=>[String(g.id),g]));
 return marqueeTipoffOrder([...marquee].filter(id=>upcoming.has(id)).map(id=>upcoming.get(id)));
}
const frozenMenKey=(day,id,away,home)=>[day,cleanId(id),away,home].join('|');
function indexMenFrozenForecasts(archive){
 if(archive?.season!=='2026-27'||!Array.isArray(archive.predictions))return null;
 const index=new Map();
 for(const row of archive.predictions){
  const {date,id,away_id,home_id,home_win_probability:probability,projected_home_margin:margin}=row;
  const captured=Date.parse(row.captured_at_utc),tip=Date.parse(row.tipoff_at_utc);
  if(!validId(cleanId(id))||!away_id||!home_id||away_id===home_id||
    !Number.isFinite(captured)||!Number.isFinite(tip)||captured>=tip||isoDate(tip)!==date||
    !Number.isFinite(probability)||probability<0||probability>1||!Number.isFinite(margin))continue;
  const key=frozenMenKey(date,id,away_id,home_id);
  const venue=String(row.venue_verification||'').replace(/_/g,'-');
  if(!index.has(key))index.set(key,{margin,probability,captured,frozen:true,
   venue:['verified-home','verified-neutral','neutral','unverified'].includes(venue)?venue:null});
 }
 return index;
}
function menFrozenPregame(g,index){
 const away=g.away?.canonical,home=g.home?.canonical;
 if(!away||!home||away===home)return null;
 // The final archive can carry a synthetic noon date, not a tipoff.
 const currentTip=g.timed!==false&&String(g.date||'').includes('T')?Date.parse(g.date):NaN;
 const beforeTip=f=>f&&(!Number.isFinite(currentTip)||f.captured<currentTip);
 const exact=index?.get(frozenMenKey(g.day,g.id,away,home));
 if(exact)return beforeTip(exact)?exact:null;
 // A neutral fixture can switch nominal home/away between official feeds.
 // Match the same day, game ID, and two canonical teams. Only the frozen
 // archive's verified neutral classification allows a reversed match.
 if(g.kind!=='regular'||(g.site_verified===true&&g.neutral!==true))return null;
 const reversed=index?.get(frozenMenKey(g.day,g.id,home,away));
 if(!beforeTip(reversed)||!['neutral','verified-neutral'].includes(reversed.venue))return null;
 return {...reversed,margin:reversed.margin===0?0:-reversed.margin,probability:1-reversed.probability};
}
// Both the summary and Movement tab consume the same immutable pregame pick.
function applyMenFrozenPregame(g,frozen){
 if(!frozen||g.kind!=='regular'||!['upcoming','live'].includes(g.phase))return g;
 return {...g,probability:frozen.probability,projectedHomeMargin:frozen.margin,
  movementForecast:'frozen-pregame',movementForecastVenue:frozen.venue};
}
function start(){
const root=document.getElementById('slate-root');if(!root)return;
const url=new URL(location.href),women=url.searchParams.get('gender')==='women';
const hubEmbed=url.searchParams.get('embed')==='hub';
const initialLimit=hubEmbed?6:Number.POSITIVE_INFINITY;
let selected=/^\d{4}-\d\d-\d\d$/.test(url.searchParams.get('date')||'')?url.searchParams.get('date'):today();
const requestedGame=cleanId(url.searchParams.get('game'));
let pendingGame=/^(?:ncaa:)?\d{1,12}$/.test(requestedGame)?requestedGame:'';
let filter=['all','live','final','upcoming','exhibition'].includes(url.searchParams.get('view'))?url.searchParams.get('view'):'all';
// Recent form is an all-division regular-season ledger, separate from RETRO.
// It includes sourced non-DI finals, never exhibition games or unplayed fixtures.
function allDivisionRecentForm(games,events,ratings){
 const byGame=new Map();
 const validScore=n=>Number.isSafeInteger(n)&&n>=0&&n<=300;
 for(const e of events||[]){
  const id=cleanId(e?.id),day=String(e?.date||''),away=String(e?.away_id||''),home=String(e?.home_id||'');
  const as=e?.away_score,hs=e?.home_score;
  if(!validId(id)||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(day)||
     !away||!home||away===home||!validScore(as)||!validScore(hs)||as===hs)continue;
  byGame.set(day+'|'+id,{id,day,away:{canonical:away,name:ratings.get(away)?.team||'Opponent',score:as},
    home:{canonical:home,name:ratings.get(home)?.team||'Opponent',score:hs}});
 }
 for(const g of games||[]){
  if(g?.phase!=='final'||g.kind==='exhibition'||g.kind!=='regular'||!validId(g.id)||
    !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(String(g.day||'')))continue;
  const as=g.away?.score,hs=g.home?.score;
  if(!validScore(as)||!validScore(hs)||as===hs)continue;
  byGame.set(g.day+'|'+cleanId(g.id),g);
 }
 const form=new Map();
 const add=(id,item)=>{if(!id||!ratings.has(String(id)))return;
   const k=String(id),rows=form.get(k)||[];rows.push(item);form.set(k,rows)};
 for(const g of byGame.values()){
  const a=g.away,h=g.home;
  if(!a||!h)continue;
  for(const [own,other,home] of [[a,h,false],[h,a,true]]){
   const scored=Number(own.score),allowed=Number(other.score);
   add(own.canonical,{date:g.day,gameId:cleanId(g.id),result:scored>allowed?'W':'L',
     scored,allowed,opponent:String(other.name||'Opponent'),home});
  }
 }
 for(const values of form.values())values.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
 return form;
}
const preservedRetroForecasts=new Map();
let menFrozenForecasts=new Map();
let womenPregameArchive=new Map();
let retroCurrentEvents=[],retroProvisionalIds=[],retroMovementRevision=0,retroRatingDay='',seasonSeries=new Map(),seasonSeriesGamefiles=new Set();
let netSnapshot=null;
let search='',loaded=[],ratings=new Map(),retroTies=new Map(),retroPublished=null,retroPending=0,lastUpdate='',limit=initialLimit,loading=false,sourceError='';
function buildPollRankings(polls,registry,women,verifiedTeams){
 const result=new Map();
 if(polls?.season!=='2026-27')return result;
 const ids=new Map((registry?.teams||[]).map(t=>[String(t.id),String(t.espn_id)]));
 const valid=new Set((verifiedTeams||[]).map(t=>String(t.team_id)));
 for(const kind of ['ap','coaches']){
  const poll=polls.polls?.[kind],rows=poll?.rankings;
  if(!Array.isArray(rows)||!rows.length)continue;
  const date=poll.published_at||polls.as_of||'';
  const seen=new Map(),conflicts=new Set();
  for(const row of rows){
   const canonical=String(row.team_id??''),rank=Number(row.rank);
   if(!valid.has(canonical)||!Number.isInteger(rank)||rank<1||rank>25)continue;
   const id=women?canonical:ids.get(canonical);
   if(!id)continue;
   if(seen.has(id)&&seen.get(id)!==rank)conflicts.add(id);
   seen.set(id,rank);
  }
  for(const [id,rank] of seen){
   if(conflicts.has(id))continue;
   const value=result.get(id)||{};
   value[kind]=rank;value[kind+'Date']=date;result.set(id,value);
  }
 }
 return result;
}
let pollRankings=new Map();
let efficiencyByTeam=new Map(),efficiencyPlayersByTeam=new Map(),efficiencyDate='';
function loadEfficiencySnapshot(data){
 if(data?.season!=='2026-27'||data.gender!==(women?'women':'men')||!Array.isArray(data.teams))return;
 const next=new Map();
 for(const row of data.teams){
  if(!row.team_id)continue;
  next.set(String(row.team_id),row);
 }
 efficiencyByTeam=next;efficiencyDate=String(data.as_of||'');
 efficiencyPlayersByTeam=window.SLTRetroMatchup?.indexPlayers(data)||new Map();
}
const efficiencyRow=t=>efficiencyByTeam.get(String(t.canonical||''))||efficiencyByTeam.get(String(t.id||''));
function teamEfficiency(t){
 const row=efficiencyRow(t);
 if(!row)return null;
 return {offenseRank:row.offense_rank,defenseRank:row.defense_rank,adjO:row.adj_o,adjD:row.adj_d,games:row.games,asOf:efficiencyDate};
}

 // Authentic opponent marks outside the 365-school Division I RETRO registry.
 // ESPN event IDs are used only for logos/colors, never team membership.
 let outsideMarks={};
 const outsideMark=t=>!palette[String(t?.id)]?outsideMarks[String(t?.id)]||null:null;
let liveBoard=[],liveCheckedAt=0,liveCheckError='',liveRequest=false;
const sourcedVenueByGame=new Map(),venueCheckedAt=new Map();
// Date-specific source-backed future fixtures, independent of the rolling feed.
const futureFixturesByDate=new Map();
const verifiedLiveScores=new Map(), retroPlayStates=new Map();
let retroPlayPoll=false;
let cross={teams:[]},palette={},arenaRegistry={},womenTeams=new Map(),sourceFeed=null,seasonStats=new Map(),recentForm=new Map(),liveChanges=new Map(),scoreCalibration=null,verifiedOverall=new Map();
const insight=window.SLTBasketballInsights;
// Large source-backed identity and arena references remain stable during a
// page session; do not re-download them on every 90-second scoreboard tick.
const staticData=new Map();
const staticPaths=new Set(['data/ncaam-2026-27-espn-team-crosswalk.json',
  'data/dual-ring-team-palette.json','data/mbb-arena-registry.json']);
const fetchJSON=async path=>{
 if(staticPaths.has(path)&&staticData.has(path))return staticData.get(path);
 const c=new AbortController(),tm=setTimeout(()=>c.abort(),14000);
 try{const requestPath=path==='data/mbb-out-of-division-opponent-logos.json'?path+'?v=nov8-seven-opponents-20261108':path;
  const r=await fetch(requestPath,{cache:staticPaths.has(path)?'default':'no-store',signal:c.signal});
  if(!r.ok)throw Error('HTTP '+r.status);
  const data=await r.json();
  if(staticPaths.has(path))staticData.set(path,data);
  return data;
 }finally{clearTimeout(tm)}
};
const saveURL=()=>{const u=new URL(location.href);u.searchParams.set('date',selected);if(filter==='all')u.searchParams.delete('view');else u.searchParams.set('view',filter);history.replaceState({},'',u.pathname+u.search+u.hash)};
const brand=t=>{if(!t)return '#133a48';const p=palette[String(t.id)];const c=p?.primary||outsideMark(t)?.primary||'#234b62';return /^#[0-9a-f]{6}$/i.test(c)?c:'#234b62'};
const secondary=t=>{const c=palette[String(t?.id)]?.secondary||outsideMark(t)?.secondary||'#b49864';
  return /^#[0-9a-f]{6}$/i.test(c)&&c.toLowerCase()!=='#ffffff'?c:'#b49864'};
// Contrast-safe star ink: retain school color, brighten its tint only as needed.
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const hex=a=>'#'+a.map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('');
const mix=(a,b,p)=>hex(rgb(a).map((v,i)=>v*(1-p)+rgb(b)[i]*p));
const luminance=h=>{const v=rgb(h).map(x=>{x/=255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const starInk=t=>{
 const accent=secondary(t),base=brand(t),background=mix(base,'#152630',.32);
 // Mirror the darkest pennant gradient stop; account for the shadowed backdrop.
 const dark=mix(base,'#101f2a',.32);
 for(let tint=0;tint<=1.001;tint+=.05){
  const proposed=mix(accent,'#ffffff',tint);
  if(Math.min(contrast(proposed,background),contrast(proposed,dark))>=4.5)return proposed;
 }
 return mix(accent,'#ffffff',.95);
};
const mascot=t=>{const official=verifiedAffiliation(t)?.nickname;if(official)return official;const full=String(t?.full||'').trim(),school=String(t?.name||'').trim();
  if(!full||!school)return '';
  const canonical=cross?.teams?.find(x=>String(x.espn_id)===String(t?.id));
  const verified=String(canonical?.espn_name||full);
  const variants=[school,school.replace(/\s*\([^)]*\)/g,''),
    school.replace(/\bSt\.?(?=\s|$)/g,'State'),
    school.replace(/\bTenn\.?(?=\s|$)/g,'Tennessee')];
  let label='';
  for(const name of variants){
    if(verified.toLowerCase().startsWith(name.toLowerCase())){
      label=verified.slice(name.length).trim().replace(/^University\s+/i,'');
      if(label)break;
    }
  }
  // The full verified provider team display name is the fallback, not a
  // guessed first-letter code or an invented mascot designation.
  if(!label&&verified!==school){
    const suffix=verified.trim().split(/\s+/).at(-1)||'';
    if(suffix&&suffix.toLowerCase()!==school.toLowerCase())label=suffix;
  }
  return label&&label.length<=35?label:'';
};
const divisionTeams=new Map(),divisionTeamsById=new Map();
let verifiedAffiliations=new Map();
const verifiedAffiliation=t=>t&&!t.canonical?verifiedAffiliations.get(String(t.id)):null;
let divisionTeamRequest;
function loadDivisionTeams(onUpdate){
 const gender=women?'women':'men';
 const facts=fetchJSON('data/cbb-ledger-affiliations-2026-27.json?v=season-coverage-20261210').then(data=>{
  const parsed=indexLedgerAffiliations(data,gender);
  if(parsed?.size){verifiedAffiliations=parsed;onUpdate();}
 }).catch(()=>{});
 return Promise.all([facts,...['d2','d3'].map(async division=>{
  const data=await fetchJSON('data/'+division+'-'+gender+'-2026-27.json').catch(()=>null);
  const index=indexLedgerLowerDivision(data,gender,division);
  for(const [id,school] of index){
   divisionTeamsById.set(id,school);
   const key=schoolKey(school.name);
   divisionTeams.set(key,divisionTeams.has(key)?null:school);
  }
  if(index.size)onUpdate();
 })]);
}
const lowerDivisionTeam=t=>{
 if(!t||t.canonical)return null;
 const mark=outsideMark(t);
 return resolveLedgerLowerDivision(t,verifiedAffiliation(t),divisionTeamsById,divisionTeams,
  [mark?.school,mark?.corrected_name,...(mark?.aliases||[])]);
};
const teamPage=t=>lowerDivisionTeam(t)?.href||(women?
  (validId(t?.canonical)?'ncaaw-team.html?team='+encodeURIComponent(t.canonical):''):
  (String(t?.canonical||'').startsWith('ncaa:')?'ncaam-team.html?team='+encodeURIComponent(t.canonical):''));
const homeProfile=g=>{
  if(women||g.kind==='exhibition'||!g.home?.canonical)return null;
  const info=arenaRegistry[String(g.home.id)];
  const name=String(info?.home_arena||'').trim(),source=String(info?.home_arena_source||'');
  if(!name||!/^https:\/\/[^\s"'<>]+$/i.test(source))return null;
  return {name,source};
};
// These are editorial school pennants, not claims about actual arena
// banners, championship wins or physical architectural features.
// Editorial badges use a small vetted NCAA title ledger; unknown teams never get invented stars.
const ncaaTitleYears={"men":{"8":[1994],"12":[1997],"24":[1942],"25":[1959],"26":[1964,1965,1967,1968,1969,1970,1971,1972,1973,1975,1995],"30":[],"41":[1999,2004,2011,2014,2023,2024],"46":[1984],"57":[2006,2007,2025],"84":[1940,1953,1976,1981,1987],"96":[1948,1949,1951,1958,1978,1996,1998,2012],"97":[1980,1986],"107":[1947],"120":[2002],"127":[1979,2000],"130":[1989,2026],"150":[1991,1992,2001,2010,2015],"152":[1974,1983],"153":[1957,1982,1993,2005,2009,2017],"183":[2003],"194":[1960],"197":[1945,1946],"222":[1985,2016,2018],"239":[2021],"254":[1944],"258":[2019],"269":[1977],"275":[1941],"2132":[1961,1962],"2305":[1952,1988,2008,2022],"2325":[1954],"2350":[1963],"2439":[1990],"2483":[1939],"2539":[1955,1956],"2638":[1966],"2751":[1943]},"women":{"24":[1990,1992,2021],"26":[2026],"30":[1983,1984],"41":[1995,2000,2002,2003,2004,2009,2010,2013,2014,2015,2016,2025],"87":[2001,2018],"99":[2023],"120":[2006],"153":[1994],"239":[2005,2012,2019],"245":[2011],"251":[1986],"295":[1985],"2348":[1982,1988],"2509":[1999],"2579":[2017,2022,2024],"2633":[1987,1989,1991,1996,1997,1998,2007,2008],"2641":[1993]}};
const titleSource={men:'https://www.ncaa.com/history/basketball-men/d1',women:'https://www.ncaa.com/history/basketball-women/d1'};
const titleMarks=t=>{
 const years=(ncaaTitleYears[women?'women':'men']||{})[String(t.id)]||[];
 if(!years.length)return '<span class="sl-title-stars sl-title-stars--empty" aria-hidden="true"><span></span></span>';
 const heading=years.length+' NCAA Division I titles: '+years.join(', ');
 return '<span class="sl-title-stars" title="'+esc(heading)+'" aria-label="'+esc(heading)+'">'+
  '<span aria-hidden="true">'+years.map(y=>'<span class="sl-title-star" title="NCAA champion '+y+'">★</span>').join('')+'</span></span>';
};
const editorialBadges=g=>{
 if(g.kind==='exhibition')return '';
 const rivalry=rivalryFor(g);
 const tags=[];
 if(rivalry)tags.push('<a class="sl-editorial-badge sl-rivalry" href="'+esc(rivalryArchiveUrl(rivalry))+'" title="Explore rivalry history, records and results">RIVALRY · '+esc(rivalry.badgeName||rivalry.name)+' ↗</a>');
 if(g.phase==='upcoming'&&Number.isFinite(g.probability)){
  const underdog=Math.min(g.probability,1-g.probability),eloGap=Math.abs((rating(g.away)||1500)-(rating(g.home)||1500));
  if(underdog>=0.30&&underdog<=0.45&&eloGap>=40)
   tags.push('<span class="sl-editorial-badge sl-upset" title="USRS probability: underdog '+Math.round(underdog*100)+'%; threshold 30–45%, rating gap at least 40">UPSET WATCH · '+Math.round(underdog*100)+'% underdog chance</span>');
 }
 return tags.length?'<div class="sl-editorial-badges">'+tags.join('')+'</div>':'';
};
const pennant=t=>{
 const shape='point',link=teamPage(t);
 const open=link?'<a href="'+esc(link)+'" aria-label="View '+esc(t.name)+' team page"':'<div';
 const close=link?'</a>':'</div>';
 const elo=rating(t),nickname=mascot(t);
 return open+' class="sl-pennant sl-pennant--'+shape+
   '" style="--pennant:'+brand(t)+';--pennant-accent:'+secondary(t)+';--star-ink:'+starInk(t)+'">'+
   '<span class="sl-pennant-seam" aria-hidden="true"></span>'+
   '<span class="sl-pennant-rivet" aria-hidden="true"></span>'+
   titleMarks(t)+'<span class="sl-pennant-brand">'+emblem(t)+'</span>'+
   '<span class="sl-pennant-name">'+esc(t.name)+'</span>'+
   (nickname?'<strong class="sl-pennant-mascot">'+esc(nickname)+'</strong>':'')+
   (elo!==null?'<span class="sl-pennant-rating">USRS '+elo+'</span>':'')+close;
};
const arenaStage=g=>{
 const profile=homeProfile(g),venue=String(g.venue||'').trim();
 const intro=venue?'GAME VENUE':profile?'THE HOME-COURT FILE':'VENUE NOT REPORTED';
 const name=venue||profile?.name||'Venue not confirmed';
 const source=venue?'VENUE REPORTED BY GAME FEED':profile?
   'DOCUMENTED SCHOOL HOME COURT · NOT CONFIRMED FOR THIS GAME':'VENUE AWAITING SOURCE';
 const link=profile&&!venue?'<a href="'+esc(profile.source)+
   '" target="_blank" rel="noopener noreferrer">University source ↗</a>':'';
 // The Arena File documents the school's normal home court; never label a
 // neutral-site game as played at the campus venue.
 const courtFile=(!women&&String(g.home?.canonical||'').startsWith('ncaa:')&&validId(g.home.id))?
   '<a class="sl-arena-file-link" href="ncaam-arena.html?team='+encodeURIComponent(g.home.id)+
   '" aria-label="Read the sourced home arena profile for '+esc(g.home.name)+'">School Arena File ↗</a>':'';

  const phase=g.phase==='final'?'FINAL SCORE':g.phase==='live'?'LIVE FROM THE COURT':'THE MATCHUP';
 const homeLabel=mascot(g.home)||g.home.name;
 const awayLabel=mascot(g.away)||g.away.name;
 return '<div class="sl-arena-stage sl-stage-'+esc(g.phase)+'" aria-label="Team-specific school pennants, graphic hardwood court and sourced venue information">'+
  '<div class="sl-arena-gallery">'+
  '<div class="sl-stands" aria-hidden="true"></div>'+
  '<div class="sl-arena-wordmark sl-arena-wordmark-away" aria-hidden="true">'+esc(awayLabel)+'</div>'+
  '<div class="sl-arena-wordmark sl-arena-wordmark-home" aria-hidden="true">'+esc(homeLabel)+'</div>'+
  '<div class="sl-stage-beam" aria-hidden="true"><span>'+esc(phase)+'</span></div>'+
  '<div class="sl-pennant-row">'+pennant(g.away)+
  '<div class="sl-stage-mid" aria-hidden="true"><span>'+(g.phase==='final'?'FT':g.phase==='live'?'LIVE':'VS')+'</span><small>THE SLATE</small></div>'+
  pennant(g.home)+'</div>'+
  '<div class="sl-floor-graphic" aria-hidden="true"><span class="sl-floor-half"></span>'+
  '<span class="sl-floor-circle"></span><span class="sl-floor-key"></span></div>'+
  '<span class="sl-arena-spotlight" aria-hidden="true"></span></div>'+
  '<div class="sl-arena-caption"><div><small>'+esc(intro)+'</small>'+
  '<strong>'+esc(name)+'</strong><span>'+esc(source)+'</span></div>'+link+courtFile+'</div></div>';
};
const emblem=(t,g)=>{
  // Exact ESPN identity 2145: UCCS Mountain Lions (Division II), not CU Boulder.
  // Authentic UCCS athletic mark, verified against the UCCS Athletics media artwork.
  if(String(t?.id)==='2145'){
    const logo='https://images.seeklogo.com/logo-png/41/1/uccs-mountain-lions-logo-png_seeklogo-410018.png';
    return '<span class="sl-emblem" style="--ring1:#CFB87C;--ring2:#565A5C" data-fallback="UCCS">'+
      '<img loading="eager" decoding="async" src="'+logo+'" alt="UCCS Mountain Lions athletic crest" onerror="this.replaceWith(document.createTextNode(\'UCCS\'))">'+
      '</span>';
  }
  if(window.MBBLogos?.byESPN){
    const fixture=!women&&g?{day:g.day,opponentId:String(t===g.home?g.away.id:g.home.id)}:null;
    const mark=window.MBBLogos.byESPN(t.id,'featured',t.full||t.name,fixture);
    // Preserve the shared artwork and let unmatched outside opponents try verified alternate sources.
    if(t.canonical)return mark;
    if(!mark.includes('mbb-mark--missing'))return mark.replace('loading="lazy"','loading="eager"');
  }
  const obj=womenTeams.get(String(t.id))||ratings.get(String(t.id))||{};
  // The external mark comes from the verified opponent-ID registry, never a
  // guessed ESPN /teamlogos/ URL or a fuzzy match to a Division I school.
  const marked=outsideMark(t),division=lowerDivisionTeam(t);
  const slug=/^[a-z0-9-]+$/.test(division?.slug||'')?division.slug:'';
  const ncaaLogo=slug?'https://www.ncaa.com/sites/default/files/images/logos/schools/bgl/'+slug+'.svg':'';
  const feedLogo=String(t.feedLogo||'');
  const exactFeedLogo=validId(t.id)&&feedLogo==='https://a.espncdn.com/i/teamlogos/ncaa/500/'+t.id+'.png'?feedLogo:'';
  const logo=String(marked?.logo_url||division?.logo||ncaaLogo||obj.logo||exactFeedLogo);
  const primary=brand(t),accent=secondary(t);
  const safe=/^https:\/\/[^\s"'<>]+$/i.test(logo)?logo:'';
  const altLogo=String(marked?.logo_alternate_url||'');
  const alternate=/^https:\/\/[^\s"'<>]+$/i.test(altLogo)?altLogo:'';
  const initials=String(t.name).slice(0,2);
  // Try the vetted second host before returning to text if an image is blocked.
  const onError="if(this.dataset.logoAlternate){let next=this.dataset.logoAlternate;this.dataset.logoAlternate='';this.src=next}else this.replaceWith(document.createTextNode(this.parentElement.dataset.fallback))";
  return '<span class="sl-emblem" style="--ring1:'+esc(primary)+';--ring2:'+esc(accent)+'" data-fallback="'+esc(initials)+'">'+
    (safe?'<img loading="'+(t.canonical?'lazy':'eager')+'" decoding="async" src="'+esc(safe)+'" data-logo-alternate="'+esc(alternate)+'" alt="" onerror="'+esc(onError)+'">':
    '<span>'+esc(initials)+'</span>')+'</span>';
};
const rating=t=>{const r=rankOf(t,ratings,women);return r&&Number.isFinite(+r.elo)?Math.round(+r.elo):null};
// Display the published RETRO rank beside Elo; never manufacture standings from game-card order.
const retroLine=t=>{
 const profile=rankOf(t,ratings,women);
 return (window.SLTBasketballScorebug?.formatRetro(profile,retroTies,women?363:365)||'RETRO —')+
  (retroPending?' · RETRO PROVISIONAL':'');
};
const record=t=>{
  const r=rankOf(t,ratings,women);
  // Non-DI opponents lack an audited season ledger here; do not invent 0-0.
  if(!r&&!verifiedOverall.has(String(t?.canonical||'')))return 'Record unavailable';
  const wins=Number(r?.wins??0),losses=Number(r?.losses??0);
  if(!women){
    // Overall and RETRO share the same verified D-I results. Add only the
    // independent non-D-I totals so a newer RETRO release cannot be lost.
    const extra=verifiedOverall.get(String(t?.canonical||''));
    const ew=Number(extra?.verified_non_di_wins),el=Number(extra?.verified_non_di_losses);
    return (wins+(Number.isSafeInteger(ew)&&ew>=0?ew:0))+'–'+
      (losses+(Number.isSafeInteger(el)&&el>=0?el:0));
  }
  // Existing women's non-D-I safeguard is unchanged by this men's-only fix.
  const jsu=String(t?.canonical||t?.id)==='55';
  return (jsu?Math.max(1,wins):wins)+'–'+losses;
};
const team=t=>{const profile=rankOf(t,ratings,women),url=teamPage(t);
 const body='<span class="sl-team">'+emblem(t)+'<span class="sl-team-copy"><strong>'+esc(t.name)+'</strong>'+
  '<small>'+esc(mascot(t)||'')+'</small>'+
  '<span class="sl-record">'+esc(record(t))+' <span aria-hidden="true">·</span> '+retroLine(t)+'</span>'+
  (profile?.conference?'<span class="sl-conference">'+esc(profile.conference)+'</span>':'')+
  '</span></span>';
 return url?'<a class="sl-team-link" href="'+esc(url)+'" aria-label="Open '+esc(t.name)+' team page">'+body+'</a>':body;
};
const lens=g=>{
  const a=rating(g.away),h=rating(g.home),has=a!==null&&h!==null;
  const aw=rankOf(g.away,ratings,women),hm=rankOf(g.home,ratings,women);
  if(g.kind==='exhibition')return ['The preseason record','An exhibition final, kept separate from the regular-season standings and RETRO Elo.'];
  if(g.phase==='live'&&g.home.score!==null&&g.away.score!==null){
    const diff=g.home.score-g.away.score,leader=diff>0?g.home.name:g.away.name;
    return [diff===0?'Nothing between them':leader+' leads by '+Math.abs(diff),
      'Live score: '+g.away.name+' '+g.away.score+', '+g.home.name+' '+g.home.score+
      '. Scores follow the attributed live feed.'];
  }
  if(g.phase==='final'&&g.home.score!==null&&g.away.score!==null){
    const diff=g.home.score-g.away.score,leader=diff>0?g.home.name:g.away.name;
    return [diff===0?'Finished level':leader+' wins by '+Math.abs(diff),
      'The final: '+g.away.name+' '+g.away.score+', '+g.home.name+' '+g.home.score+
      '. Open the Gamefile for available sourced box-score detail.'];
  }
  if(!has)return ['The matchup file','Both teams do not yet have certified RETRO ratings.'];
  const leader=a>=h?g.away.name:g.home.name,diff=Math.abs(a-h);
  const combined=(Number(aw?.games_played)||0)+(Number(hm?.games_played)||0);
  if(!combined)return ['A clean slate','Both programs remain at the 1500 RETRO starting line. The first verified final will change that.'];
  if(Number(aw?.wins)>0&&Number(hm?.wins)>0&&Number(aw?.losses)===0&&Number(hm?.losses)===0)
    return ['Unbeaten starts meet','Neither team has lost a verified 2026–27 final. '+leader+
      ' carries the '+Math.round(diff)+'-point rating edge.'];
  if(g.conference_game===true&&aw?.conference&&hm?.conference&&aw.conference===hm.conference&&
     !window.MBB_RETRO?.isNonconferenceGame?.(g.day,g.away.canonical,g.home.canonical))
    return ['A conference test',g.away.name+' and '+g.home.name+
      ' share the '+aw.conference+'. The current RETRO gap is '+Math.round(diff)+' points.'];
  return [diff<=1?'The numbers are level':leader+' holds the RETRO edge',
    'A '+Math.round(diff)+'-point difference in independent in-season Elo. All programs started at 1500.'];
};
const matchupStats=g=>{
 if(g.kind==='exhibition')return '<div class="sl-matchup-facts"><span>EXHIBITION</span><strong>NOT PART OF RETRO</strong></div>';
 const a=rankOf(g.away,ratings,women),h=rankOf(g.home,ratings,women);
 if(!a||!h)return '';
 const vA=rating(g.away),vH=rating(g.home);
 const delta=vA!==null&&vH!==null?Math.abs(vA-vH):null;
 const leader=delta===0?'LEVEL':vA>vH?g.away.name:g.home.name;
 const matchTotal=(Number(a.games_played)||0)+(Number(h.games_played)||0);
 return '<div class="sl-matchup-facts">'+
  '<span><small>USRS GAP</small><strong>'+(delta===null?'—':delta+' pts')+'</strong></span>'+
  '<span><small>RATING EDGE</small><strong>'+esc(leader)+'</strong></span>'+
  '<span><small>COMBINED FINALS</small><strong>'+matchTotal+'</strong></span></div>';
};
const comparison=g=>{
 if(g.kind==='exhibition')return '';
 const x=seasonStats.get(String(g.away.canonical)),y=seasonStats.get(String(g.home.canonical));
 if(!x?.g&&!y?.g)return '<p class="sl-info-pending">In-season offense, defense and pace appear only after verified games and box scores are available.</p>';
 const line=(label,a,b,format)=>'<div class="sl-comparison-line"><span>'+esc(label)+'</span>'+
  '<strong>'+esc(a&&a.g?format(a):'—')+'</strong><i aria-hidden="true"></i>'+
  '<strong>'+esc(b&&b.g?format(b):'—')+'</strong></div>';
 const n=p=>(p.pf/p.g).toFixed(1),allowed=p=>(p.pa/p.g).toFixed(1);
 const form=p=>p.results.slice(-5).map(r=>r.result).join(' · ');
 return '<div class="sl-season-comparison"><div class="sl-comparison-title"><span>2026–27 VERIFIED FINALS</span>'+
  '<span>'+esc(g.away.name)+' / '+esc(g.home.name)+'</span></div>'+
  line('Points for / G',x,y,n)+line('Points against / G',x,y,allowed)+
  line('Last five',x,y,form)+
  line('Verified home W–L',x,y,p=>p.homeG?p.homeW+'–'+p.homeL:'—')+
  '<p>Regular-season verified finals only · sample sizes '+(x?.g||0)+' and '+(y?.g||0)+
  '. Home W–L excludes neutral sites and games without a verified court.</p></div>';
};
const projectedScoreCard=g=>{
 const projection=women?null:insight?.projectedScore(g,scoreCalibration,ratings);
 if(!projection)return '';
 return '<div class="sl-score-projection"><div><span>THE USRS SCORE FORECAST</span>'+
  '<strong>'+esc(g.away.name)+' '+projection.away+' · '+esc(g.home.name)+' '+projection.home+'</strong></div>'+
  '<p>'+esc(projection.caveat)+'</p></div>';
};
const liveEditorial=g=>{
 if(g.phase==='live'){
  const delta=liveChanges.get(g.id);
  const leader=g.home.score===g.away.score?'TIED':g.home.score>g.away.score?g.home.name:g.away.name;
  const diff=Math.abs(g.home.score-g.away.score);
  return '<div class="sl-live-desk"><div><span class="sl-live-pulse">● LIVE SCOREBOARD</span>'+
    '<strong>'+esc(leader)+(diff?' +'+diff:'')+'</strong>'+
    '<small>'+esc(g.status||'Game in progress')+'</small></div>'+
    (delta?'<div class="sl-update-graphic"><span>SINCE LAST SOURCE CHECK</span>'+
      '<strong>'+esc(g.away.name)+' +'+delta.away+' / '+esc(g.home.name)+' +'+delta.home+'</strong>'+
      '<small>Not a verified uninterrupted run</small></div>':
      '<div class="sl-update-graphic"><span>SCORING MOVEMENT</span>'+
      '<strong>Tracking verified score changes</strong><small>Play-by-play needed for exact scoring runs</small></div>')+
    '</div>';
 }
 const data=insight?.gameNumbers(g,sourceFeed,women?'women':'men');
 const leaders=insight?.gameLeaders(g,sourceFeed,women?'women':'men')||[];
 if(!data&&!leaders.length)return '';
 let html='<section class="sl-game-analytics"><div class="sl-comparison-title"><span>THE GAME IN NUMBERS</span>'+
   '<span>SOURCE-VERIFIED BOX</span></div>';
 if(data?.metrics?.length){
  html+='<div class="sl-game-metrics">'+data.metrics.map(m=>
   '<div class="sl-game-metric"><small>'+esc(m.label)+'</small><strong>'+
   esc(m.away)+(m.suffix||'')+' <span>—</span> '+esc(m.home)+(m.suffix||'')+
   '</strong></div>').join('')+'</div>'+
   '<p>'+esc(data.caveat)+'</p><a href="'+esc(data.source_url)+
   '" target="_blank" rel="noopener noreferrer">Attribution: NCAA-origin box score ↗</a>';
 }
 if(leaders.length)html+='<div class="sl-leading-players"><span>LEADING SCORERS</span>'+
   leaders.map(p=>'<div><strong>'+esc(p.name)+' ('+esc(p.school)+')</strong>'+
   '<b>'+esc(p.pts)+' PTS · '+esc(p.reb)+' REB · '+esc(p.ast)+' AST</b></div>').join('')+'</div>';
 return html+'</section>';
};
const meter=g=>{
  if(g.phase!=='upcoming'||!Number.isFinite(g.probability))return '';
  const home=Math.round(g.probability*100),away=100-home;
  return '<div class="sl-prob"><div class="sl-prob-caption"><span>'+esc(g.away.name)+' '+away+'%</span>'+
    '<b>USRS PREGAME</b><span>'+esc(g.home.name)+' '+home+'%</span></div>'+
    '<div class="sl-prob-track"><span style="width:'+away+'%;background:'+brand(g.away)+'"></span>'+
    '<span style="width:'+home+'%;background:'+brand(g.home)+'"></span></div></div>';
};
// Upright classic-broadcast scorebug, powered by the same game records as the cards.

/* The Daily Ledger scorecard — compact scoreboard, native in-place Gamefile. */

const rivalryEdition=women?'w':'m';
const rivalryFor=g=>window.SLTCBBRivalries?.forGame(g,rivalryEdition)??null;
const rivalryArchiveUrl=r=>'ncaam-rivalry.html?a='+encodeURIComponent(r.ids[0])+'&b='+encodeURIComponent(r.ids[1])+'&gender='+encodeURIComponent(women?'women':'men');
const rivalryDirectory=document.getElementById('sl-rivalry-directory');
if(rivalryDirectory&&window.SLTCBBRivalries){
 const rows=window.SLTCBBRivalries.registry.filter(row=>row.editions[rivalryEdition]);
 rivalryDirectory.querySelector('summary').textContent='Rivalry directory ('+rows.length+')';
 rivalryDirectory.addEventListener('toggle',()=>{
  if(!rivalryDirectory.open)return;
  rivalryDirectory.querySelector('ul').innerHTML=rows.map(row=>{
   const entry=row.editions[rivalryEdition];
   return '<li>'+esc(row.teams.join(' vs. '))+' · <a href="'+esc(rivalryArchiveUrl({...entry,ids:row.ids}))+'">'+esc(entry.name)+'</a></li>';
  }).join('');
 });
 rivalryDirectory.hidden=false;
}
const rivalryCard=r=>{
 if(!r)return '';
 const label=esc(r.name);
 const record=r.record?'<span style="font-size:11px;font-weight:700;letter-spacing:.02em">'+esc(r.record)+'</span>':'';
 return '<div class="ledger26-rivalry-identifier" role="note" aria-label="Historic rivalry: '+label+'" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;padding:7px 11px;background:linear-gradient(90deg,'+r.colors[0]+' 0 9px,#f8fafc 9px calc(100% - 9px),'+r.colors[1]+' calc(100% - 9px) 100%);color:#17263a;border-bottom:2px solid #64748b;font-family:Georgia,serif">'+
 '<a href="'+esc(rivalryArchiveUrl(r))+'" style="font-size:11px;font-weight:800;letter-spacing:.09em;color:inherit;text-decoration:underline;text-underline-offset:3px">★ HISTORIC RIVALRY · '+label+' ↗</a>'+record+'</div>';
};

const divisionThreeConferenceMarks=new Map([
 ["New England Women's and Men's Athletic Conference",{name:'New England Women’s and Men’s Athletic Conference',label:'NEWMAC',url:'https://dbukjj6eu5tsf.cloudfront.net/newmacsports.com/images/responsive_2022/logo-main.svg',href:'https://newmacsports.com/'}],
 ['Little East Conference',{name:'Little East Conference',label:'LEC',url:'https://dbukjj6eu5tsf.cloudfront.net/littleeast.com/images/responsive_2024/school-logo.svg',href:'https://littleeast.com/'}],
 ['American Southwest Conference',{name:'American Southwest Conference',label:'ASC',url:'https://dbukjj6eu5tsf.cloudfront.net/asc.sidearmsports.com/responsive_2019/images/svgs/main_logo.svg',href:'https://ascsports.org/'}]
]);
function conferenceMark(team){
 const school=lowerDivisionTeam(team);
 if(school?.division==='d3')return divisionThreeConferenceMarks.get(school.conference)||null;
 if(school?.division==='d2'&&school.conference){
  const mark=window.SLTD2ConferenceDesk?.conferenceInfo(school.conference);
  if(mark?.art)return {name:mark.name,label:mark.short,url:mark.art,
    href:'d2-'+(women?'womens':'mens')+'-basketball.html?'+new URLSearchParams({view:'conferences',conference:school.conference})};
 }
 const conference=rankOf(team,ratings,women)?.conference;
 const mark=window.SLTConferenceMarks?.lookup(conference);
 if(!mark)return null;
 return {...mark, href:(women?'ncaaw':'ncaam')+'-conference.html?conference='+encodeURIComponent(conference)};
}
const pregameKey=g=>['slt-pregame-v1',women?'women':'men',g.day,g.id,g.away.id,g.home.id].join('|');
function savedPregame(g){
 try{return JSON.parse(localStorage.getItem(pregameKey(g)));}catch{return null;}
}
function archivedPregame(g){
 if(women)return womenArchivedPregame(womenPregameArchive,g);
 const frozen=menFrozenPregame(g,menFrozenForecasts);
 if(frozen)return frozen;
 const forecast=preservedRetroForecasts.get(String(g.day)+'|'+cleanId(g.id));
 return forecast&&forecast.homeId===String(g.home.canonical)&&forecast.awayId===String(g.away.canonical)?forecast:null;
}
function retroLivePrior(g){
 const archive=archivedPregame(g);
 if(Number.isFinite(archive?.probability))return archive.probability;
 if(women)return null; // Same neutral fallback for every reader if there is no verified forecast.
 const saved=savedPregame(g);
 if(!Number.isFinite(saved?.probability))return null;
 return saved.team===g.home.name?saved.probability:saved.team===g.away.name?1-saved.probability:null;
}
// Conference records come from the current certified RETRO standings, never same-league inference.
function ledgerConferenceRecord(t,g){
 const p=rankOf(t,ratings,women);
 if(!p?.conference||!Number.isInteger(p.conference_wins)||!Number.isInteger(p.conference_losses))return null;
 const opponent=rankOf(t===g.home?g.away:g.home,ratings,women);
 const official=g.kind!=='exhibition'&&g.conference_game===true&&opponent?.conference===p.conference&&
   !window.MBB_RETRO?.isNonconferenceGame?.(g.day,g.away.canonical,g.home.canonical);
 const started=p.conference_wins+p.conference_losses>0||[...ratings.values()].some(r=>r.conference===p.conference&&Number(r.conference_wins||0)+Number(r.conference_losses||0)>0);
 return official||started?p.conference_wins+'–'+p.conference_losses:null;
}
const ledgerScorebug=(g,captureDetails,captureLiveTopline)=>{
 // A single first-party scorebug renderer serves both basketball desks.
 // A post-tipoff forecast must come from the immutable pregame archive.
 const matchedHistoricalForecast=g.phase==='upcoming'?null:archivedPregame(g);
 const net=window.SLTCBBNet;
 const classified=g.kind==='regular'&&g.site_verified===true&&typeof g.neutral==='boolean'&&
   !/cancel|postpon|suspend|disput|source conflict|review/i.test(String(g.status||''));
 const convert=t=>({id:String(t.id),name:verifiedAffiliation(t)?.nickname==='Bleu Devils'?t.name.replace(/Blue Devils/i,'Bleu Devils'):t.name,abbreviation:t.abbreviation||'',timeoutsRemaining:t.timeoutsRemaining,score:g.phase==='upcoming'?null:t.score,
   netQuadrant:(()=>{
     const rank=netSnapshot?.byTeam.get(String(t.canonical))?.rank;
     const quad=classified?net?.quadrant(women?'women':'men',rank,g.neutral?'neutral':t===g.away?'home':'away'):null;
     return quad?{quad,rank,asOf:netSnapshot.asOf}:null;
   })(),
   affiliation:ledgerRatingContext(t,rating(t)!==null,verifiedAffiliation(t),lowerDivisionTeam(t)),
   divisionRetro:lowerDivisionTeam(t)?.divisionRetro,
   conferenceMark:conferenceMark(t),crest:emblem(t,g),color:brand(t),record:record(t),conferenceRecord:ledgerConferenceRecord(t,g),retro:retroLine(t),
    retroSnapshot:(()=>{const q=rankOf(t,ratings,women);return g.kind!=='exhibition'&&q&&Number.isFinite(Number(q.elo))?{elo:Number(q.elo),rank:Number.isInteger(q.rank)&&q.rank>0?q.rank:null,tied:(retroTies.get(q.rank)||0)>1,teamId:String(q.team_id||t.canonical||''),ratingDay:retroRatingDay,dailyChange:q.daily_change==null?null:Number(q.daily_change)}:null})(),
   teamHref:teamPage(t),poll:pollRankings.get(String(t.id))||null,efficiency:g.kind==='exhibition'?null:teamEfficiency(t),
   scouting:(()=>{
     const p=seasonStats.get(String(t.canonical||''));
     const records=(recentForm.get(String(t.canonical||''))||[]).filter(r=>
       r.date<=g.day&&(r.gameId!==cleanId(g.id)||g.phase==='final'));
     if(!p?.g&&!records.length)return null;
     return {games:p?.g||0,pointsFor:p?.g?p.pf/p.g:null,pointsAgainst:p?.g?p.pa/p.g:null,
       // All regular-season games count here, including non-DI. RETRO is unchanged.
       lastFive:records.map(r=>{
         const rawId=String(r.gameId||'').replace(/^espn:/,'');
         const day=String(r.date||'');
         const gameHref=/^\d{1,12}$/.test(rawId)&&/^\d{4}-\d{2}-\d{2}$/.test(day)?
           'ncaam-slate.html?'+(women?'gender=women&':'')+
             'date='+encodeURIComponent(day)+'&game='+encodeURIComponent(rawId):'';
         return {result:r.result,date:day,scored:r.scored,allowed:r.allowed,
           opponent:r.opponent,home:r.home,gameHref};
       })};
   })()});
 const forecast=(()=>{
    const frozen=!women&&g.kind==='regular'&&g.phase==='upcoming'?menFrozenPregame(g,menFrozenForecasts):null;
    if(frozen)g=applyMenFrozenPregame(g,frozen);
    if(g.phase!=='upcoming'||typeof g.probability!=='number'||!Number.isFinite(g.probability)||g.probability<0||g.probability>1)return null;
    const homeFav=g.probability>=0.5,side=homeFav?g.home:g.away;
    const projection=insight?.projectedScore(g,scoreCalibration,ratings);
    const margin=Number.isFinite(g.projectedHomeMargin)?Math.abs(g.projectedHomeMargin):null;
    const team=String(side.name||'').trim();
    // Source-backed expected total, anchored to the actual matchup.
    // The central RETRO margin determines the winner and final score gap.
    // No per-page invention of another independent score forecast.
    const baseline=Number(scoreCalibration?.parameters?.mean_team_points);
    const leagueMean=Number.isFinite(baseline)&&baseline>30?baseline:(women?65:73);
    const awayProfile=seasonStats.get(String(g.away.canonical));
    const homeProfile=seasonStats.get(String(g.home.canonical));
    const homeMargin=Number.isFinite(g.projectedHomeMargin)?g.projectedHomeMargin:null;
    const aligned=g.forecastStatus==='PROVISIONAL'?null:
      insight?.forecastScorePair(homeMargin,awayProfile,homeProfile,leagueMean);
    return {team,probability:homeFav?g.probability:1-g.probability,
      // The visible margin MUST equal the difference in integer displayed scores.
      // The central half-point analytic margin is retained separately for model audits.
      margin:frozen?Math.abs(homeMargin):aligned?Math.abs(aligned.displayHomeMargin):
       Number.isFinite(margin)&&margin>0?margin:null,
      modelMargin:Number.isFinite(homeMargin)?homeMargin:null,
      forecastBasis:aligned?.basis||null,
      projectedAwayScore:!frozen||aligned?.displayHomeMargin===homeMargin?aligned?.away??null:null,
      projectedHomeScore:!frozen||aligned?.displayHomeMargin===homeMargin?aligned?.home??null:null};
  })();
 const forecastKey=pregameKey(g);
 let livePregameForecast=null;
 try{
   if(forecast&&!/\b(?:SOURCE CONFLICT|REVIEW|DISPUTED)\b/i.test(g.status||'')){
     localStorage.setItem(forecastKey,JSON.stringify(forecast));
   }else if(g.phase!=='upcoming'&&!matchedHistoricalForecast?.frozen){
     livePregameForecast=savedPregame(g);

   }
 }catch{/* The archived forecast is still available where published. */}
 return window.SLTBasketballScorebug?.render({
  gameId:String(g.id),phase:g.phase,gender:women?'women':'men',status:g.status||'LIVE',overtimePeriods:g.overtimePeriods,momentum:g.momentum||null,possession:g.possession||null,
  retroLivePlay:g.retroLivePlay,liveTimeout:g.liveTimeout===true,
  // Restore the original compact status/lead rail while leaving the full flow chart to the color Gamefile.
  pulseCompactOnly:true, compactFinal:true, showRetroDesk:true, showThreeRetroRanks:true, explainRetroMovement:true, leanLedger:true, singleLineTeamHeading:true, captureDetails,captureLiveTopline,
  date:g.day,tipoff:formatClock(g),venue:g.venue||'',network:g.broadcast||'',suppressPress:true,
  suppressMonogram:true,suppressTipoffFallback:true,
  historicalForecast:matchedHistoricalForecast,
  livePregameForecast,retroLivePrior:retroLivePrior(g),retroLiveEnabled:true,
  forecast,
  away:convert(g.away),home:convert(g.home)
 })||'<p class="sl-empty">Scorebug temporarily unavailable. Refresh the page.</p>';
};
// The independently refreshed slate can lag a verified game summary.
// Keep only newer, event-matched live scores when both teams have not decreased.
const currentScore=(original,now=Date.now())=>{
 if(original.phase!=='live')return original;
 const key=original.day+'|'+original.id;
 const g=window.SLTRetroLive?.withPlayState?.(original,retroPlayStates.get(key),women,now)||original;
 const s=verifiedLiveScores.get(key);
 if(!s||!Number.isSafeInteger(s.away)||!Number.isSafeInteger(s.home)||
    s.away<0||s.home<0||s.away>500||s.home>500||
    (g.away.score!==null&&s.away<g.away.score)||
    (g.home.score!==null&&s.home<g.home.score)||
    (g.away.score===s.away&&g.home.score===s.home))return g;
 return {...g,away:{...g.away,score:s.away},home:{...g.home,score:s.home},
  retroLivePlay:null,possession:null,liveTimeout:false};
};
function card(original,featured,opened=false,broadcastOpened=false){
 const g=currentScore(original);
 const external=g.kind==='exhibition';
 const rivalry=rivalryFor(g);
 const priorMeeting=previousSeasonMeeting(g,seasonSeries);
 const previous=seasonSeriesLink(priorMeeting,women,priorMeeting&&seasonSeriesGamefiles.has(gameKey(priorMeeting.id,priorMeeting.day)));
 let forecastDetails='',liveTopline='';
 const scorebug=ledgerScorebug(g,markup=>{forecastDetails=markup;},markup=>{liveTopline=markup;});
 const source=external?(g.evidence==='secondary'?'Published secondary result':'University / cited result'):
   g.phase==='final'?(g.evidence==='final-source'?'Attributed final':'Reported final'):
   g.phase==='live'?'Live scoreboard':'Sourced fixture + RETRO';
 // The shared scorebug rail is the only pregame forecast presentation.
 // The projected score now lives inside the collapsed forecast rail, not the expanded gamefile.
 return '<article class="sl-game ledger26-card'+(women?' ledger26-card--women':' ledger26-card--men')+(featured?' ledger26-featured':'')+(rivalry?' ledger26-card--rivalry':'')+'" data-game-phase="'+esc(g.phase)+'"'+(/cancel|postpon|suspend|delay/i.test(String(g.status||''))?' data-game-interrupted="true"':'')+(external?' data-exhibition="true"':'')+(rivalry?' data-historic-rivalry="true" style="--rivalry-away:'+rivalry.colors[0]+';--rivalry-home:'+rivalry.colors[1]+'"':'')+'>'+ (liveTopline?'':rivalryCard(rivalry))+
   broadcastStrip(g,broadcastOpened,featured,liveTopline)+(liveTopline?rivalryCard(rivalry):'')+
   '<details class="sl-game-expansion ledger26-expand" data-game-id="'+esc(g.id)+'" data-day="'+esc(g.day)+'" data-gender="'+(women?'women':'men')+'" data-home-id="'+esc(g.home.canonical||'')+'" data-away-id="'+esc(g.away.canonical||'')+'" data-home-name="'+esc(g.home.name)+'" data-away-name="'+esc(g.away.name)+'"'+(opened?' open':'')+'>'+
   '<summary class="ledger26-summary" aria-label="Expand '+esc(g.away.name)+' at '+esc(g.home.name)+' game details">'+
   scorebug+'<span class="ledger26-card-foot">'+previous+'<span class="ledger26-lean-open" aria-hidden="true">Gamefile ›</span></span></summary>'+
   '<div class="ledger26-expanded">'+
   (forecastDetails?'<div class="ledger26-forecast-details">'+forecastDetails+'</div>':'')+
   '<div class="sl-game-footer ledger26-links"><span>'+esc(source)+'</span>'+
   (external&&/^https:\/\/[^\s"'<>]+$/.test(g.sourceURL||'')?
     '<a class="sl-details" href="'+esc(g.sourceURL)+'" target="_blank" rel="noopener noreferrer">Cited exhibition result ↗</a>':'')+
   '</div>'+
   (external?'<p class="slt-gf-missing">Exhibition results are recorded separately from official RETRO ratings. Full statistical feeds may not be available.</p>':
     '<div class="sl-inline-gamefile ledger26-gamefile" data-inline-game-id="'+esc(g.id)+'"></div>')+
   '</div></details></article>';
}
function gamefileRetroMovement(g,request){
 const frozen=women?womenArchivedPregame(womenPregameArchive,g):menFrozenPregame(g,menFrozenForecasts);
 const subject=request?{...g,day:request.day,phase:'final',kind:'regular',status:'',away:{},home:{},retroDailyOnly:true}:
  {...(women?g:applyMenFrozenPregame(g,frozen)),marginScaleReference:frozen?.margin};
 return window.SLTRetroMovement?.analyse(subject,retroPublished,retroCurrentEvents,retroProvisionalIds,window.MBB_RETRO,women);
}
function gamefileRetroMatchup(g){
 const profile=t=>{
  const rating=rankOf(t,ratings,women),eff=efficiencyRow(t);
  return {name:t.name,record:record(t),elo:rating?.elo,eloRank:rating?.rank,
   adjO:eff?.adj_o,offRank:eff?.offense_rank,adjD:eff?.adj_d,defRank:eff?.defense_rank,
   pace:eff?.possessions_per_game,games:eff?.games,
   players:eff?efficiencyPlayersByTeam.get(String(eff.team_id)):null,
   colors:palette[String(t.id)]||outsideMark(t)||null};
 };
 return {away:profile(g.away),home:profile(g.home),eloDate:retroPublished?.as_of||'',efficiencyDate};
}
const openGamefile=(details,force=false,movementRequest=null,background=false)=>{
 const base=displayGames().find(x=>String(x.id)===details.dataset.gameId&&x.day===details.dataset.day);
 const panel=details.querySelector('[data-inline-game-id]');
 if(!base||!panel||!window.SLTInlineGamefile)return;
 const g=currentScore(base);
 const play=retroPlayStates.get(g.day+'|'+g.id);
 const sourceRevision=play?[play.playId,play.progress,play.possession??''].join(':'):'';
 const pending=window.SLTInlineGamefile.mount(panel,{...g,retroLiveEnabled:true,retroLivePrior:retroLivePrior(g),retroMatchup:gamefileRetroMatchup(g)},{women,feed:sourceFeed,force,background,sourceRevision,updateInView:fn=>keepLedgerView(document.getElementById('sl-games'),fn),movementVersion:retroMovementRevision,movementRequest,getMovement:request=>gamefileRetroMovement(g,request),onLiveScore:s=>{
   if(!details.isConnected||base.phase!=='live'||s.id!==base.id||s.day!==base.day)return;
   const prior=currentScore(base);
   if((prior.away.score!==null&&s.away<prior.away.score)||
      (prior.home.score!==null&&s.home<prior.home.score))return;
   verifiedLiveScores.set(base.day+'|'+base.id,{away:s.away,home:s.home});
   const points=details.querySelectorAll('.ledger26-points');
   if(points.length===2){
    points[0].textContent=String(s.away);points[1].textContent=String(s.home);
    const scorebug=details.querySelector('.ledger26-scorebug');
    window.SLTBasketballScorebug?.refreshUpsetRail?.(scorebug,s.away,s.home);
    window.SLTBasketballScorebug?.refreshLiveTeamLeads?.(scorebug,s.away,s.home);
   }
 }});
 if(movementRequest)void pending.then(()=>{if(panel.isConnected)panel.querySelector('[data-retro-focused-heading]')?.focus();});
};
document.addEventListener('click',event=>{
 const trigger=event.target.closest?.('[data-ledger-retro-change]');
 const details=trigger?.closest('.sl-game-expansion');
 if(!trigger||!details)return;
 const team=trigger.dataset.ledgerRetroChange,day=trigger.dataset.retroRatingDay;
 if(!ratings.has(team)||!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
 event.preventDefault();event.stopPropagation();
 if(!details.open){details.dataset.retroShortcutOpen='true';details.open=true;}
 openGamefile(details,false,{team,day,displayedElo:ratings.get(team)?.daily_change});
},true);
document.addEventListener('toggle',event=>{
 const d=event.target;
 if(d.matches?.('.sl-game-expansion')&&d.open){
  if(d.dataset.retroShortcutOpen){delete d.dataset.retroShortcutOpen;return;}
  openGamefile(d,false,null,true);
 }
},true);
// Broadcast listings are independent of whether a game has tipped off.
// Enrich by exact event ID AND date; never borrow another fixture's network.
const broadcastByDate=new Map(),finalOvertimeByDate=new Map();
const confirmedTipoffsByDate=new Map();
let broadcastRequestDay='';
const broadcastCheckedAt=new Map();
async function refreshBroadcasts(day,force=false){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||broadcastRequestDay===day)return;
 // Retry unconfirmed listings regularly: networks are often announced after fixtures.
 if(!force&&Date.now()-(broadcastCheckedAt.get(day)||0)<60000)return;
 broadcastRequestDay=day;
 try{
  const sport=women?'womens-college-basketball':'mens-college-basketball';
  const url='https://site.api.espn.com/apis/site/v2/sports/basketball/'+sport+'/scoreboard?groups=50&limit=1000&dates='+day.replaceAll('-','');
  const raw=await fetchJSON(url);
  const byId=new Map();
  const tipoffs=new Map();
  for(const event of raw?.events||[]){
   if(isoDate(event.date)!==day||!validId(event.id))continue;
   const competition=event.competitions?.[0];
   const status=[event.status?.type?.detail,event.status?.type?.shortDetail,event.status?.type?.description].filter(Boolean).join(' ');
   if(event.date&&Number.isFinite(Date.parse(event.date))&&!/\b(TBA|TBD|time to be announced)\b/i.test(status))tipoffs.set(String(event.id),event.date);
   const names=(competition?.broadcasts||[]).flatMap(b=>b.names||[]).filter(Boolean);
   if(names.length)byId.set(String(event.id),[...new Set(names)].join(' / '));
  }
  if(cross.teams?.length){
   const upcoming=liveEvents(raw,day,cross,women,retroPublished?.rankings,loaded,true).filter(g=>g.phase==='upcoming');
   futureFixturesByDate.set(day,upcoming);
  }
  broadcastByDate.set(day,byId);
  finalOvertimeByDate.set(day,indexFinalOvertime(raw,day,women));
  confirmedTipoffsByDate.set(day,tipoffs);
  broadcastCheckedAt.set(day,Date.now());
  if(selected===day)render();
 }catch(e){/* Preserve sourced schedule data if the broadcast endpoint is unavailable. */}
 finally{broadcastRequestDay=''}
}
const verifiedBroadcasts=new Map();
const publishedBroadcasts=new Map();
const broadcastPairKey=(gender,day,a,b)=>gender+'|'+day+'|'+[String(a),String(b)].sort((x,y)=>Number(x)-Number(y)).join('|');
// Add future date-specific fixtures without discarding the existing RETRO forecast.
 // A timestamp is not a reason to overwrite a forecast-bearing schedule record.
 const fixtureMerge=()=>{
  const games=loaded.slice();
  const key=g=>g.day+'|'+[String(g.away?.canonical||g.away?.id||''),String(g.home?.canonical||g.home?.id||'')].sort().join('|');
  for(const fixture of futureFixturesByDate.get(selected)||[]){
   const index=games.findIndex(g=>g.day===fixture.day&&
     (String(g.id)===String(fixture.id)||(g.away?.canonical&&g.home?.canonical&&
      fixture.away?.canonical&&fixture.home?.canonical&&key(g)===key(fixture))));
   if(index<0){games.push(fixture);continue;}
   const original=games[index];
   // Keep all original forecast and calibrated projection fields. Allow the
   // sourced future fixture to supply a real date, venue, and broadcaster.
   if(original.phase!=='upcoming')continue;
   games[index]={...original,
    date:fixture.timed&&fixture.date?fixture.date:original.date,
    timed:Boolean((fixture.timed&&fixture.date)||original.timed),
    venue:fixture.venue||original.venue,
    broadcast:fixture.broadcast||original.broadcast};
  }
  return games;
 };
 const displayGames=()=>reconcileLive(fixtureMerge(),liveBoard).map(g=>{
 const site=sourcedVenueByGame.get(gameKey(g.id,g.day));
 const official=verifiedBroadcasts.get(String(g.id));
 const broadcaster=(official?.day===g.day?official.network:'')||broadcastByDate.get(g.day)?.get(String(g.id));
 const cached=publishedBroadcasts.get(broadcastPairKey(women?'women':'men',g.day,g.away.id,g.home.id));
 const confirmedTime=confirmedTipoffsByDate.get(g.day)?.get(String(g.id));
 const game=enrichGameLocation({...g,broadcast:broadcaster||g.broadcast||cached||'',date:g.timed?g.date:(confirmedTime||g.date),timed:g.timed||Boolean(confirmedTime)},site);
 const withEnding=withFinalOvertime(game,finalOvertimeByDate.get(g.day));
 return women?fillWomenForecast(withEnding,rankOf(game.home,ratings,true),rankOf(game.away,ratings,true),scoreCalibration,retroPublished):withEnding;
});

function addCardExtras(shown){
 const cards=[...document.querySelectorAll('#sl-games > .sl-game')];
 const gender=women?'women':'men';
 shown.forEach((original,i)=>{
  const g=currentScore(original),card=cards[i];
  const radio=card?.querySelector('[data-ledger-radio]');
  if(radio&&window.SLTRadioCalendar)void window.SLTRadioCalendar.mountGame(radio,g,gender);

 });
}
// Use only certified results before the slate date, so today's finals cannot
// displace a marquee matchup or change its label after tipoff.
let marqueeRankCache;
let marqueeStakes=new Set();
function marqueeGames(slate,day){
 const published=retroPublished,engine=window.MBB_RETRO;
 if(!Array.isArray(published?.events)||typeof engine?.calculate!=='function')return selectMarqueeGames(slate,day,{stakes:marqueeStakes,polls:pollRankings});
 if(marqueeRankCache?.published!==published||marqueeRankCache.day!==day){
  const events=published.events.filter(event=>event.date<day);
  const homeEdge=Number(published.parameters?.home_edge),passes=Number(published.parameters?.passes);
  const ranked=new Map(),elo=new Map();
  if(events.length&&Number.isFinite(homeEdge)&&Number.isInteger(passes)&&passes>0&&passes<=300){
   const snapshot=engine.calculate(events,{baseline:1500,homeEdge,passes});
   const teams=Object.entries(snapshot.ratings).sort((a,b)=>b[1]-a[1]);
   teams.forEach(([id,value],i)=>{ranked.set(id,i>0&&value===teams[i-1][1]?ranked.get(teams[i-1][0]):i+1);elo.set(id,value);});
  }
  marqueeRankCache={published,day,ranked,elo,homeEdge};
 }
 return selectMarqueeGames(slate,day,{...marqueeRankCache,stakes:marqueeStakes,polls:pollRankings});
}
function ledgerSections(games,marquee){
 const sections=new Map([
  ['Live Games',[]],['Marquee Matchups',[]],['Rivalry Showcase',[]],
  ['Remaining Schedule',[]],['Completed Games',[]]
 ]);
 const featured=upcomingMarqueeGames(games,marquee);
 const headliners=new Set(featured.map(g=>String(g.id)));
 sections.set('Marquee Matchups',featured);
 for(const g of games){
  if(headliners.has(String(g.id)))continue;
  const section=g.phase==='live'?'Live Games':g.phase==='final'?'Completed Games':
   g.phase==='upcoming'&&rivalryFor(g)?'Rivalry Showcase':'Remaining Schedule';
  sections.get(section).push(g);
 }
 return [...sections].filter(([,games])=>games.length);
}
const ledgerJumpControl=document.getElementById('sl-jump-game');
let ledgerJumpItems=new Map(),ledgerJumpSignature='';
function ledgerSectionLabel(title,games){
 return title==='Live Games'&&games.some(g=>g.phase==='final')?'Live & Recently Finished':title;
}
function ledgerJumpEntries(sections){
 const groups=[],times=new Map();
 let index=0;
 for(const [title,games] of sections){
  if(!games.length)continue;
  groups.push({value:'section:'+title,label:ledgerSectionLabel(title,games)+' ('+games.length+')',index:groups.length});
  for(const game of games){
   const time=game.phase==='upcoming'&&game.timed?Date.parse(game.date):NaN;
   if(Number.isFinite(time)){
    const minute=Math.floor(time/60000);
    if(!times.has(minute))times.set(minute,{value:'tip:'+minute,label:formatClock(game),index,count:0});
    times.get(minute).count++;
   }
   index++;
  }
 }
 return [
  ['Game sections',groups],
  ['Upcoming tipoffs (ET)',[...times].sort(([a],[b])=>a-b).map(([,t])=>({...t,label:t.label+' ('+t.count+')'}))]
 ].filter(([,entries])=>entries.length);
}
function updateLedgerJumps(sections){
 if(hubEmbed||!ledgerJumpControl)return;
 const groups=ledgerJumpEntries(sections);
 ledgerJumpItems=new Map(groups.flatMap(([,entries])=>entries.map(entry=>[entry.value,entry])));
 // Do not replace the options on each live score tick if the choices are unchanged.
 const signature=JSON.stringify(groups.map(([label,entries])=>[label,entries.map(({value,label})=>[value,label])]));
 if(signature===ledgerJumpSignature)return;
 ledgerJumpSignature=signature;
 const options=groups.map(([label,entries])=>{
  const group=document.createElement('optgroup');
  group.label=label;
  group.append(...entries.map(entry=>new Option(entry.label,entry.value)));
  return group;
 });
 ledgerJumpControl.replaceChildren(new Option('Jump to',''),...options);
 ledgerJumpControl.disabled=!options.length;
}
function jumpToLedgerTarget(target){
 if(!target)return;
 target.classList.add('sl-ledger-jump-target');
 target.tabIndex=-1;
 target.focus({preventScroll:true});
 target.scrollIntoView({block:'start',behavior:'instant'});
}
document.getElementById('sl-jump-top')?.addEventListener('click',()=>{
 document.getElementById('sl-page-start')?.focus({preventScroll:true});
 window.scrollTo({top:0,behavior:'instant'});
});
document.getElementById('sl-jump-bottom')?.addEventListener('click',()=>{
 document.getElementById('sl-page-end')?.focus({preventScroll:true});
 window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'});
});
ledgerJumpControl?.addEventListener('change',()=>{
 const item=ledgerJumpItems.get(ledgerJumpControl.value);
 ledgerJumpControl.value='';
 if(!item)return;
 const selector=item.value.startsWith('section:')?'.sl-ledger-section-heading':'.sl-game';
 jumpToLedgerTarget(document.querySelectorAll('#sl-games > '+selector)[item.index]);
});
let renderedSections=[];
const render=(preserveView=true)=>{
 const host=document.getElementById('sl-games');
 const slate=displayGames();
 if(!divisionTeamRequest&&slate.some(game=>[game.away,game.home].some(team=>!team.canonical))){
  divisionTeamRequest=loadDivisionTeams(()=>render());
 }
 const marquee=marqueeGames(slate,selected);
 const canonicalSections=ledgerSections(selectGames(slate,selected,filter,search),marquee);
 const sections=preserveView&&!pendingGame&&!hubEmbed&&readingLedger(host)?
  stableLedgerSections(renderedSections,canonicalSections):canonicalSections;
 const games=sections.flatMap(([,games])=>games);
 const target=pendingGame&&games.find(g=>[g.id,g.espnId,g.ncaaId&&'ncaa:'+g.ncaaId].some(id=>cleanId(id)===pendingGame));
 if(target)limit=Math.max(limit,games.indexOf(target)+1);
 const shown=games.slice(0,limit);
 const recent=hubEmbed?slate.filter(g=>g.phase==='final'&&g.kind!=='exhibition'&&g.day<=today()&&g.day!==selected)
   .sort((a,b)=>String(b.date||b.day).localeCompare(String(a.date||a.day))).slice(0,6):[];
 const opened=new Set([...document.querySelectorAll('.sl-game-expansion[open]')].map(d=>d.dataset.day+'|'+d.dataset.gameId));
 const broadcastOpened=new Set([...document.querySelectorAll('[data-ledger-broadcast][open]')].map(d=>d.dataset.ledgerBroadcast));
 document.getElementById('sl-date').textContent=dateLabel(selected,window.matchMedia('(max-width:700px)').matches);
 document.getElementById('sl-count').textContent=games.length+' '+(games.length===1?'game':'games');
 for(const b of document.querySelectorAll('[data-filter]')){const active=b.dataset.filter===filter;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));
  const number=b.querySelector('[data-filter-count]');
  if(number)number.textContent=selectGames(slate,selected,b.dataset.filter,search).length;
 }
 const empty=sourceError?'<div class="sl-empty"><strong>Data source unavailable.</strong><p>'+esc(sourceError)+'</p><button type="button" id="sl-retry">Retry connection</button></div>':
 '<div class="sl-empty"><strong>No games match this view.</strong><p>Change the date or filter. Only source-backed fixtures are shown.</p></div>';
 let remaining=shown.length;
 renderedSections=sections.flatMap(([title,games])=>{
   const visible=games.slice(0,remaining);
   remaining-=visible.length;
   return visible.length?[[title,visible]]:[];
 });
 const currentMarkup=shown.length?renderedSections.map(([title,visible])=>{
   const heading=ledgerSectionLabel(title,visible);
   return '<h3 class="sl-ledger-section-heading">'+esc(heading)+'</h3>'+
   visible.map(g=>card(g,marquee.has(String(g.id)),g===target||opened.has(g.day+'|'+g.id),broadcastOpened.has(gameKey(g.id,g.day)))).join('');
 }).join(''):empty;
 const recentMarkup=hubEmbed?'<h2 class="sl-ledger-section-heading">Recent Finals</h2>'+
   (recent.length?recent.map(g=>card(g,false,opened.has(g.day+'|'+g.id),broadcastOpened.has(gameKey(g.id,g.day)))).join(''):
     '<div class="sl-empty">No other verified finals are available.</div>'):'';
 const update=()=>replaceLedgerCards(host,currentMarkup+recentMarkup);
 if(preserveView&&!target)keepLedgerView(host,update);else update();
 addCardExtras([...shown,...recent]);
 updateLedgerJumps(renderedSections);

 if(target){
   pendingGame='';
   const details=document.querySelectorAll('.sl-game-expansion')[shown.indexOf(target)];
   if(details)requestAnimationFrame(()=>details.scrollIntoView({block:'center'}));
 }
 // School names navigate; the rest of the scorebug retains the native details toggle.
 document.querySelectorAll('#sl-games .ledger26-team-link').forEach(link=>
   link.addEventListener('click',event=>event.stopPropagation()));
 document.querySelectorAll('.sl-game-expansion[open]').forEach(d=>openGamefile(d,false,null,true));
 document.getElementById('sl-more').hidden=games.length<=shown.length;
 document.getElementById('sl-more').textContent='Show more games ('+(games.length-shown.length)+' remaining)';
 document.getElementById('sl-coverage').textContent=women?
  'Women’s RETRO Elo follows verified women-only finals. Win probabilities and expected scores use the independent 2025–26 held-out calibration when available; otherwise probabilities are marked provisional.':
  'Men’s coverage combines the published scoreboard, verified fixtures and independent 1500-reset RETRO. Exhibitions are excluded from Elo.';
 const liveClock=liveCheckedAt?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(liveCheckedAt))+' ET':'not yet checked';
 document.getElementById('sl-coverage').textContent+=' Published '+(lastUpdate||'snapshot time unavailable')+' · Live scores checked '+liveClock+(liveCheckError?' · '+liveCheckError:'');
 saveURL();
};
async function refresh(){
 if(loading)return;loading=true;
 try{
  try{
    const published=await fetchJSON('data/cbb-published-networks-2026-27.json');
    if(published?.season==='2026-27'&&Array.isArray(published.entries)){
      const next=new Map();
      for(const row of published.entries){
        if(!row?.network||!['women','men'].includes(row.gender)||!row.day||row.team_ids?.length!==2)continue;
        next.set(broadcastPairKey(row.gender,row.day,row.team_ids[0],row.team_ids[1]),row.network);
      }
      publishedBroadcasts.clear();for(const [k,v] of next)publishedBroadcasts.set(k,v);
    }
  }catch{/* Keep previous cache when the newest broadcast publication is unavailable. */}
  const menFiles=['data/mbb-live.json','data/ncaam-2026-27-upcoming-forecasts.json','data/ncaam-2026-27-retro-primary.json','data/ncaam-2026-27-espn-team-crosswalk.json','data/dual-ring-team-palette.json','data/mbb-exhibition-finals-2026-27.json','data/mbb-arena-registry.json','data/ncaam-score-calibration.json','data/ncaam-2026-27-national-polls.json','data/mbb-out-of-division-opponent-logos.json','data/mbb-retro-live-finals.json','data/mbb-overall-records-2026-27.json','data/mbb-non-di-verified-finals-2026-27.json','data/retro-pregame-archive-2026-27.json'];
  const womenFiles=['data/ncaaw-2026-27-games.json','data/ncaaw-2026-27-retro-primary.json','data/ncaam-2026-27-espn-team-crosswalk.json','data/dual-ring-team-palette.json','data/ncaaw-2026-27-teams.json','data/mbb-live.json','data/mbb-out-of-division-opponent-logos.json','data/ncaaw-score-calibration.json','data/ncaaw-2026-27-national-polls.json','data/ncaaw-retro-pregame-archive-2026-27.json'];
  const paths=women?womenFiles:menFiles;
  if(!women){try{const b=await fetchJSON('data/cbb-verified-broadcasts-2026-27.json');verifiedBroadcasts.clear();for(const e of b.entries||[])if(e.network&&e.id)verifiedBroadcasts.set(String(e.id),e)}catch{}}
  const [output,efficiency,stakes]=await Promise.all([Promise.all(paths.map(p=>fetchJSON(p).catch(()=>null))),
   fetchJSON('data/cbb-retro-efficiency-'+(women?'women':'men')+'.json').catch(()=>null),
   fetchJSON('data/cbb-marquee-stakes-2026-27.json').catch(()=>null)]);
  marqueeStakes=indexMarqueeStakes(stakes,women?'women':'men')??marqueeStakes;
  loadEfficiencySnapshot(efficiency);
  if(women){
    const [results,rank,c,pal,wTeams,feed,otherLogos,womenCoefficients,polls,pregameArchive]=output;
     outsideMarks=otherLogos?.teams||{};
    if(!results||rank?.gender!=='women'||rank.starting_elo!==1500)throw Error('Women’s game or rating data unavailable');
    cross=c||{teams:[]};retroPublished=rank;ratings=rankingsMap(rank);updateRetroTies();palette=pal?.wbb||pal?.mbb||{};
    womenTeams=new Map((wTeams?.teams||[]).map(t=>[String(t.team_id),t]));
    if(polls?.season==='2026-27')pollRankings=buildPollRankings(polls,cross,true,rank.rankings);
    sourceFeed=feed||null;seasonStats=insight?.seasonProfiles(rank.events)||new Map();
    scoreCalibration=womenCoefficients;
    loaded=dedupeFixtures(normalizeWomen(results,rank,cross,womenCoefficients));
    recentForm=allDivisionRecentForm(loaded,rank.events,ratings);
    womenPregameArchive=indexWomenPregameArchive(pregameArchive)??womenPregameArchive;
    lastUpdate='women’s rolling fixture ledger';
  }else{
    const [feed,forecast,rank,c,pal,ex,arenas,calibration,polls,otherLogos,archivedFinals,overall,outside,frozenArchive]=output;
    menFrozenForecasts=indexMenFrozenForecasts(frozenArchive)??menFrozenForecasts;
     outsideMarks=otherLogos?.teams||{};
    if(!feed||rank?.model!=='retro-clean-slate'||rank.starting_elo!==1500||rank.rankings?.length!==365)
      throw Error('Men’s scoreboard or certified RETRO feed unavailable');
    cross=c||{teams:[]};retroPublished=rank;ratings=rankingsMap(rank);updateRetroTies();palette=pal?.mbb||{};
    verifiedOverall=new Map(overall?.season==='2026-27'?Object.entries(overall.records||{}):[]);
    if(polls?.season==='2026-27')pollRankings=buildPollRankings(polls,cross,false,rank.rankings);
    arenaRegistry=arenas?.teams||{};scoreCalibration=calibration;
    const before=new Map(loaded.filter(g=>g.phase==='live'&&g.kind==='regular').map(g=>
      [g.id,{id:g.id,day:g.day,away_score:g.away.score,home_score:g.home.score}]));
    sourceFeed=feed;seasonStats=insight?.seasonProfiles(rank.events)||new Map();
    // Snapshot preserved before tipoff; never recalculate prior predictions from updated Elo.
    try{
      const archive=await fetchJSON('data/retro-spread-accuracy-2026-27.json');
      preservedRetroForecasts.clear();
      for(const entry of archive?.games||[]){
        const id=cleanId(entry.id),day=String(entry.date||'');
        const margin=Number(entry.predicted_home_margin);
        if(!validId(id)||!/[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)||
           entry.predicted_home_margin==null||!Number.isFinite(margin))continue;
        preservedRetroForecasts.set(day+'|'+id,{margin,
          homeId:String(entry.home_id||''),awayId:String(entry.away_id||''),
          probability:entry.predicted_home_win_probability==null?null:Number(entry.predicted_home_win_probability)});
      }
    }catch{preservedRetroForecasts.clear();}
    // Prospective audit freezes baseline projected scores before actual tipoff.
    // Use ONLY the live baseline (never the wider-margin challenger).
    try{
      const audit=await fetchJSON('data/ncaam-retro-prospective-audit-2026-27.json');
      for(const f of audit?.forecasts||[]){
        const id=cleanId(f.id),day=String(f.date||'');
        const captured=Date.parse(f.captured_at_utc||''),tip=Date.parse(f.tipoff_at_utc||'');
        if(!validId(id)||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(day)||
          !Number.isFinite(captured)||!Number.isFinite(tip)||captured>=tip||
          !Number.isFinite(Number(f.baseline?.margin)))continue;
        const key=day+'|'+id;
        const prior=preservedRetroForecasts.get(key);
        preservedRetroForecasts.set(key,{
          margin:Number(f.baseline.margin),
          homeId:String(f.home_id||''),awayId:String(f.away_id||''),
          probability:prior?.probability??null,
          homeScore:Number.isFinite(Number(f.baseline.home))?Number(f.baseline.home):null,
          awayScore:Number.isFinite(Number(f.baseline.away))?Number(f.baseline.away):null
        });
      }
    }catch{/* Preserve existing archived captures. */}
    const menGames=normalizeMen(feed,forecast,cross,outsideMarks,archivedFinals);
    loaded=[...menGames,...normalizeOutsideFinals(outside,cross,menGames),...normalizeExhibitions(ex,cross)];
    recentForm=allDivisionRecentForm(loaded,rank.events,ratings);
    liveChanges=new Map(loaded.filter(g=>g.phase==='live').flatMap(g=>{
      const delta=insight?.scoreDelta(before.get(g.id),g);
      return delta?[[g.id,delta]]:[];
    }));
    lastUpdate=feed.scores_updated_at?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(feed.scores_updated_at)):'source refresh pending';
  }
  // Load the shared NCAA logo identities for both men's and women's ledgers.
  await window.MBBLogos?.ready;
  refreshRETRO();sourceError='';
 }catch(err){if(!loaded.length)sourceError=String(err.message||'Unable to retrieve fixtures');}
 finally{loading=false;render();void refreshBroadcasts(selected);void refreshVenues(selected);if(shouldRefreshScoreboard(selected))void refreshLive()}
}
// When a score becomes fully final, immediately replay the exact independent
// RETRO method. The next certified JSON release replaces these provisional
// figures without double counting the same game.
function updateRetroTies(){
 retroTies=new Map();
 for(const row of ratings.values()){
  const position=Number(row.rank);
  if(Number.isInteger(position))retroTies.set(position,(retroTies.get(position)||0)+1);
 }
}
function refreshRETRO(){
 seasonSeries=indexSeasonSeries(retroPublished?.events);
 seasonSeriesGamefiles=new Set(loaded.filter(g=>g.phase==='final'&&g.kind==='regular').map(g=>gameKey(cleanId(g.id),g.day)));
 const result=provisionalRetro(retroPublished,liveBoard,window.MBB_RETRO,women);
 retroPending=result.pending;
 retroCurrentEvents=result.events||retroPublished?.events||[];
 retroProvisionalIds=result.provisionalIds||[];
 retroRatingDay=result.events?.at(-1)?.date||retroPublished?.as_of||'';
 retroMovementRevision++;
 ratings=rankingsMap(result.rankings?{rankings:result.rankings}:retroPublished);
 updateRetroTies();
}
// Enrich men's pregame and past-date cards directly from event-scoped site reports.
// No home-arena fallback: neutral or off-campus games must retain their true sites.
async function refreshVenues(day,force=false){
 if(document.hidden||!cross.teams?.length||!/^202[67]-\d\d-\d\d$/.test(day))return;
 const checked=venueCheckedAt.get(day)||0;
 if(!force&&Date.now()-checked<15*60*1000)return;
 venueCheckedAt.set(day,Date.now());
 try{
  const sport=women?'womens-college-basketball':'mens-college-basketball';
  const url='https://site.api.espn.com/apis/site/v2/sports/basketball/'+sport+'/scoreboard?limit=1000&dates='+day.replaceAll('-','');
  const data=await fetchJSON(url);
  if(selected!==day)return;
  const sites=sourcedGameLocations(data,day,reconcileLive(fixtureMerge(),liveBoard));
  for(const [key,site] of sites)sourcedVenueByGame.set(key,site);
  if(sites.size)render();
 }catch{venueCheckedAt.delete(day);}
}
// Independently fetch live scores without waiting for scheduled GitHub JSON updates.
async function refreshLive(){
 if(liveRequest||document.hidden||!shouldRefreshScoreboard(selected)||(!women&&!cross.teams?.length))return;
 liveRequest=true;
 const day=selected,cache=Math.floor(Date.now()/30000);
 const endpoint='https://site.api.espn.com/apis/site/v2/sports/basketball/'+
  (women?'womens-college-basketball':'mens-college-basketball')+'/scoreboard';
 const dateQuery='limit=1000&dates='+day.replaceAll('-','')+'&_='+cache;
 const publishedPath=women?'data/wbb-live.json':'data/mbb-live.json';
 let hadPublished=false,hadDirect=false;
 function apply(games,raw,observedAt=Date.now()){
  if(selected!==day)return;
  if(raw)for(const [key,site] of sourcedGameLocations(raw,day,[...loaded,...liveBoard]))
   sourcedVenueByGame.set(key,site);
  liveBoard=reconcileLive(liveBoard.filter(g=>g.day===day),games.map(g=>({...g,scoreObservedAt:observedAt})));
  refreshRETRO();
  liveCheckedAt=Date.now();
  liveCheckError='';
  render();
 }
 function normalize(raw){
  return liveEvents(raw,day,cross,women,retroPublished?.rankings,loaded);
 }
 const readDirect=url=>fetchJSON(url).then(raw=>{
  if(!Array.isArray(raw?.events))return;
  hadDirect=true;
  apply(normalize(raw),raw);
 });
 try{
  await Promise.allSettled([
   fetchJSON(publishedPath+'?tick='+cache).then(feed=>{
    if(women?feed?.edition!=='women'||!Array.isArray(feed.events):!Array.isArray(feed?.games))return;
    hadPublished=true;
    const games=women?normalize(feed):normalizeMen(feed,null,cross,outsideMarks).filter(g=>g.day===day&&g.phase!=='upcoming');
    apply(games,women?feed:null,Date.parse(feed.checked_at||feed.scores_updated_at));
   }),
   readDirect(endpoint+'?groups=50&'+dateQuery),
   readDirect(endpoint+'?'+dateQuery)
  ]);
  if(selected===day&&!hadDirect)
   liveCheckError=hadPublished?'Using the published scoreboard because the direct feed is unavailable':'Live score feeds unavailable';
 }finally{
  liveRequest=false;
  if(selected===day)render();
  else if(shouldRefreshScoreboard(selected))void refreshLive();
 }
}
function chooseDate(day){
 if(!day)return;
 selected=day;limit=initialLimit;liveBoard=[];liveCheckedAt=0;
 render(false);void refreshBroadcasts(selected);if(shouldRefreshScoreboard(selected))void refreshLive();void refreshVenues(selected);
}
document.getElementById('sl-prev').addEventListener('click',()=>chooseDate(shift(selected,-1)));
document.getElementById('sl-next').addEventListener('click',()=>chooseDate(shift(selected,1)));
document.getElementById('sl-today').addEventListener('click',()=>chooseDate(today()));
document.getElementById('sl-picker').addEventListener('change',e=>chooseDate(e.target.value));
document.getElementById('sl-search').addEventListener('input',e=>{search=e.target.value;limit=initialLimit;render(false)});
document.getElementById('sl-filters').addEventListener('click',e=>{const b=e.target.closest('[data-filter]');if(!b)return;filter=b.dataset.filter;limit=initialLimit;render(false)});
document.getElementById('sl-more').addEventListener('click',()=>{limit+=18;render()});
document.getElementById('sl-reload').addEventListener('click',()=>{void refresh();void refreshBroadcasts(selected,true);if(shouldRefreshScoreboard(selected))void refreshLive();void refreshVenues(selected,true)});
// A missing image must not turn a conference action into a broken icon.
document.getElementById('sl-games').addEventListener('error',event=>{
 const img=event.target;
 if(!img.matches?.('.ledger26-conference-mark'))return;
 const link=img.closest('a.ledger26-conference-link');
 if(!link)return;
 const marks=window.SLTConferenceMarks;
 const label=img.dataset.conferenceLabel||marks?.buttonLabel?.(marks.keyForLogo(img.src));
 if(label)link.dataset.conferenceFallback=label;
},true);
document.getElementById('sl-games').addEventListener('click',e=>{
 const button=e.target.closest?.('[data-slt-ledger-press-open]');
 if(button){
  e.preventDefault();e.stopPropagation();
  const game=displayGames().find(g=>String(g.id)===button.dataset.gameId&&g.day===button.dataset.day);
  if(game&&window.SLTBasketballScorebug?.openPress){
   window.SLTBasketballScorebug.openPress({
    phase:'upcoming',gender:women?'women':'men',date:game.day,tipoff:formatClock({...game,phase:'upcoming'}),
    venue:game.venue||'',network:game.broadcast||'',away:{name:game.away.name},home:{name:game.home.name}
   });
  }
  return;
 }
 if(e.target.id==='sl-retry')refresh();
});
document.getElementById('sl-picker').value=selected;
const originalRender=render;
const refreshPicker=()=>{document.getElementById('sl-picker').value=selected};
const changeObserver=new MutationObserver(refreshPicker);changeObserver.observe(document.getElementById('sl-date'),{childList:true});
document.title=(women?'Women’s':'Men’s')+' College Basketball Games | The Sporting Life & Times';
const net=window.SLTCBBNet;
if(net){
 const gender=women?'women':'men';
 const updateNet=snapshot=>{
  if(!snapshot?.asOf)return;
  const previous=netSnapshot;
  if(previous?.asOf===snapshot.asOf&&previous.byTeam.size===snapshot.byTeam.size&&
    [...snapshot.byTeam].every(([id,team])=>previous.byTeam.get(id)?.rank===team.rank))return;
  netSnapshot=snapshot;
  if(loaded.length)render();
 };
 void net.load(gender).then(updateNet);
 net.watch(gender,updateNet);
}
// Poll only visible live scorebugs, not every game across a busy slate. The
// expandable Gamefile uses the same identity-checked, single-flight feed.
// Updates use the existing anchored Ledger render so open Gamefiles and the
// reader's scroll/focus are preserved. Late/out-of-order packets do nothing.
async function refreshVisibleRetroPlays(){
 const model=window.SLTRetroLive, feed=window.SLTInlineGamefile;
 if(hubEmbed||document.hidden||retroPlayPoll||!model?.playState||!feed?.getSummary)return;
 const cards=[...document.querySelectorAll('#sl-games > [data-game-phase="live"]')];
 const day=selected,height=window.innerHeight;
 const games=new Map(renderedSections.flatMap(([,list])=>list).filter(g=>g.phase==='live').map(g=>[gameKey(g.id,g.day),g]));
 if(!cards.length)return;
 let dirty=false;
 for(const [key,state] of retroPlayStates){
  if(state.day!==day||!games.has(gameKey(state.gameId,state.day)))retroPlayStates.delete(key);
  else {
   const g=games.get(gameKey(state.gameId,state.day));
   const element=cards.find(c=>c.querySelector('[data-ledger-broadcast]')?.dataset.ledgerBroadcast===gameKey(g.id,g.day));
   const current=currentScore(g);
   if(element?.querySelector('[data-retro-live-play]')&&!current.retroLivePlay)dirty=true;
   if(element?.querySelector('[data-retro-timeout]')&&!current.liveTimeout)dirty=true;
  }
 }
 const tracked=cards.flatMap(card=>{
  const summary=card.querySelector('.sl-broadcast-summary--live');
  if(!summary||card.dataset.gameInterrupted==='true')return [];
  const r=summary.getBoundingClientRect();
  const active=card.querySelector('.sl-game-expansion[open] [data-inline-panel="summary"]:not([hidden]) [data-retro-game-audit]');
  const box=active?.getBoundingClientRect();
  const reading=Boolean(box&&box.bottom>0&&box.top<height);
  if(!reading&&(r.bottom<=0||r.top>=height))return [];
  const g=games.get(card.querySelector('[data-ledger-broadcast]')?.dataset.ledgerBroadcast);
  return g?.kind==='regular'&&g.playByPlayAvailable!==false&&!/halftime|half\s*time|intermission/i.test(g.status||'')?[{g,reading}]:[];
 }).sort((a,b)=>Number(b.reading)-Number(a.reading)).slice(0,3).map(x=>x.g);
 if(!tracked.length){if(dirty)render();return;}
 retroPlayPoll=true;
 try{
  await Promise.all(tracked.map(async g=>{
   const raw=await feed.getSummary(g,women,true);
   if(selected!==day||document.hidden)return;
   const snapshot=model.playState(raw,g,women),key=g.day+'|'+g.id;
   const old=retroPlayStates.get(key),next=model.acceptPlay(old,snapshot);
   if(next&&next!==old){
    retroPlayStates.set(key,next);
    dirty=true;
   }
  }));
 }finally{
  retroPlayPoll=false;
  if(dirty&&selected===day&&!document.hidden)render();
 }
}
refresh();setInterval(()=>{if(!document.hidden)refresh()},90000);
setInterval(()=>{if(!document.hidden&&shouldRefreshScoreboard(selected))void refreshLive()},30000);
setInterval(()=>{void refreshVisibleRetroPlays()},8000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void refreshVenues(selected);if(shouldRefreshScoreboard(selected))void refreshLive();void refreshVisibleRetroPlays()}});
// Detailed live feeds update while expanded, without refreshing or navigating the page.
setInterval(()=>{if(document.hidden||!window.SLTInlineGamefile)return;
 document.querySelectorAll('.sl-game-expansion[open]').forEach(d=>{
  const g=displayGames().find(x=>String(x.id)===d.dataset.gameId&&x.day===d.dataset.day);
  const panel=d.querySelector('[data-inline-game-id]');
  if(g?.phase==='live'&&panel)openGamefile(d,true,null,true);
 });
},30000);
}
return{indexSeasonSeries,previousSeasonMeeting,seasonSeriesLink,indexLedgerAffiliations,ledgerRatingContext,indexLedgerLowerDivision,resolveLedgerLowerDivision,keepLedgerView,replaceLedgerCards,stableLedgerSections,indexMarqueeStakes,marqueeEligible,selectMarqueeGames,indexWomenPregameArchive,womenArchivedPregame,indexMenFrozenForecasts,menFrozenPregame,applyMenFrozenPregame,sourcedGameVenues,sourcedGameLocations,enrichGameLocation,indexFinalOvertime,withFinalOvertime,normalizeMen,normalizeOutsideFinals,normalizeWomen,fillWomenForecast,liveEvents,reconcileLive,provisionalRetro,normalizeExhibitions,selectGames,gameDetailsHref,formatClock,isoDate,shift,tvLinks,broadcastStrip,marqueeTipoffOrder,upcomingMarqueeGames,start};
});
