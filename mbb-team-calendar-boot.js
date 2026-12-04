/* Independent college basketball schedule renderer.
   Runs even when rankings, article feeds, or MBB newsroom bootstrap fail. */
(async function refreshCalendar(){
'use strict';
const host=document.getElementById('mbb-calendar-host');
if(!host)return;
const selected=new URLSearchParams(location.search).get('team');
if(!selected)return;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
await window.MBBLogos.ready;
const load=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(url+' HTTP '+r.status);return r.json();};
try{
 const cross=await load('data/ncaam-2026-27-espn-team-crosswalk.json');
 const team=(cross.teams||[]).find(t=>t.id===selected||String(t.espn_id)===selected);
 if(!team)throw Error('Unknown basketball team '+selected);
 // Shared page identity must follow the selected program, never a fixed school.
 document.title=team.name+' Basketball | The Sporting Life & Times';
 const icon=document.querySelector('link[rel="icon"]')||document.createElement('link');
 icon.rel='icon';icon.type='image/png';icon.href='https://a.espncdn.com/i/teamlogos/ncaa/500/'+encodeURIComponent(team.espn_id)+'.png';
 if(!icon.parentNode)document.head.appendChild(icon);
 const path='data/mbb-schedules-2026-27/'+encodeURIComponent(team.espn_id)+'.json';
 host.hidden=false;
 if(!host.dataset.scheduleLoaded)host.innerHTML='<section class="panel victorian-team-calendar" id="full-season-schedule"><h2>2026–2027 Schedule</h2><p class="note">Loading published games…</p></section>';
 const polls=await load('data/ncaam-2026-27-national-polls.json').catch(()=>null);
 const rankNorm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const pollAliases={michiganst:'michiganstate',pennst:'pennstate',ohiost:'ohiostate',southerncalifornia:'usc',connecticut:'uconn',miamifl:'miami',stjohnsny:'stjohns'};
 const canon=x=>pollAliases[rankNorm(x)]||rankNorm(x);
 const rankMaps=Object.fromEntries(['coaches','ap'].map(k=>[k,new Map((polls?.polls?.[k]?.rankings||[]).map(p=>[canon(p.team),p.rank]))]));
 const badges=(...names)=>{const n=names.map(canon),find=k=>{for(const v of n){const r=rankMaps[k].get(v);if(r)return r;}return null;};const c=find('coaches'),a=find('ap');return c||a?'<span class="victorian-poll-rank" title="Coaches / AP rankings">'+(c?'#'+c:'—')+'/'+(a?'#'+a:'—')+'</span>':'';};
 const data=await load(path);
 // Verified finals against D-II, D-III, NAIA, and other outside-D-I
 // opponents count toward a school record, never its RETRO Elo.
 const outside=await load('data/mbb-non-di-verified-finals-2026-27.json').catch(()=>null);
 const verifiedOutsideGames=outside?.season==='2026-27'&&outside.counts_for_retro===false?
  (outside.games||[]).filter(g=>g.verified===true&&g.classification==='regular-season'&&
   g.counts_for_retro===false&&
   Number.isSafeInteger(g.team_score)&&Number.isSafeInteger(g.opponent_score)&&
   g.team_score!==g.opponent_score&&/^https:\/\/[^\s"'<>]+$/.test(g.source_url||'')):[];
 const outsideGames=verifiedOutsideGames.filter(g=>String(g.division_i_espn_id)===String(team.espn_id));
 const calendarRows=data.events||[];
 const comparable=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const divisionOneIds=new Set((cross.teams||[]).map(t=>String(t.espn_id)));
 for(const g of outsideGames){
  // First try exact event identity. University calendars often abbreviate a
  // non-D-I opponent (West Coast Baptist vs West Coast Baptist Eagles).
  // When a date contains only one outside-D-I opponent, matching that unique
  // fixture is safer than adding a duplicate game.
  const candidates=calendarRows.filter(e=>{
   if(e.exhibition===true||/exhibition|scrimmage/i.test(e.name||''))return false;
   const comps=e.competitions?.[0]?.competitors||[];
   const self=comps.find(x=>String(x.team?.id)===String(team.espn_id));
   const other=comps.find(x=>x!==self);
   return self&&other&&!divisionOneIds.has(String(other.team?.id||''))&&
    (String(e.id||'').replace(/^espn:/,'')===String(g.id)||
     String(e.date||'').slice(0,10)===g.date);
  });
  const match=candidates.find(e=>{
   const parts=e.competitions?.[0]?.competitors||[];
   const other=parts.find(x=>String(x.team?.id)!==String(team.espn_id));
   const name=comparable(other?.team?.displayName);
   const feedName=comparable(g.opponent_name);
   const certified=e.verified_non_d1_result;
   return String(e.id||'').replace(/^espn:/,'')===String(g.id)||
    String(other?.team?.id||'')===String(g.opponent_espn_id)||
    (name&&feedName&&(name===feedName||name.startsWith(feedName)||feedName.startsWith(name)))||
    (certified?.verified===true&&certified.team_score===g.team_score&&
     certified.opponent_score===g.opponent_score);
  })||(candidates.length===1?candidates[0]:null);
  const final={verified:true,classification:'regular-season',counts_for_retro:false,
    team_score:g.team_score,opponent_score:g.opponent_score,
    source_url:g.source_url,source_tier:'independent_secondary'};
  if(match){
    if(!match.verified_non_d1_result)match.verified_non_d1_result=final;
    continue; // University-verified score has precedence.
  }
  const home=String(g.home_espn_id)===String(team.espn_id);
  const own=team.espn_name||team.name;
  calendarRows.push({id:String(g.id),date:g.date+'T17:00:00Z',
   name:own+' vs '+g.opponent_name,site_verified:false,neutralSite:g.neutral===true,
   verified_non_d1_result:final,status:{type:{state:'post',completed:true}},
   competitions:[{competitors:[
    {homeAway:home?'home':'away',team:{id:String(team.espn_id),displayName:own},score:g.team_score},
    {homeAway:home?'away':'home',team:{id:String(g.opponent_espn_id),displayName:g.opponent_name},score:g.opponent_score}
   ]}]});
 }

 const verified=await load('data/cbb-verified-broadcasts-2026-27.json').catch(()=>({entries:[]}));
 const verifiedNetworks=new Map((verified.entries||[]).filter(x=>x.network).map(x=>[String(x.id),x.network]));
 for(const event of data.events||[]){const network=verifiedNetworks.get(String(event.id||'').replace(/^espn:/,''));if(network&&!event.broadcast)event.broadcast=network;}

 const valid=(data.events||[]).filter(e=>e.date&&e.competitions?.[0]?.competitors?.length>=2);
 const officialClock=s=>/^(?:(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*(?:a\.?m\.?|p\.?m\.?))?|\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?)|noon|midnight)(?:\s*(?:ET|CT|MT|PT|EST|EDT|CST|CDT|MST|MDT|PST|PDT))?$/i.test(String(s||'').trim());
 const dateLabel=s=>/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}$/i.test(String(s||'').trim());
 const quality=e=>{const c=e.competitions[0],v=c.venue?.fullName||'';
  const schoolTime=e.official_school_time||e.official_time||'';
  const validTime=officialClock(schoolTime);
  const networks=[...(c.broadcasts||[]),...(e.broadcasts||[])];
  return (/Choose A Location|All Games Home|Select Location/i.test(v)||dateLabel(v)?0:v?4:0)
    +(validTime?8:0)+(networks.length?3:0)+(e.site_verified===true?2:0);
 };
 const distinct=new Map();
 for(const e of valid){const opponent=e.competitions[0].competitors.find(p=>String(p.team?.id)!==String(team.espn_id));const key=e.date.slice(0,10)+'|'+String(opponent?.team?.id||opponent?.team?.displayName||e.name||'').toLowerCase().trim();const old=distinct.get(key);if(!old||quality(e)>quality(old))distinct.set(key,e);}
 const games=[...distinct.values()].sort((a,b)=>a.date.localeCompare(b.date));
 if(!games.length)throw Error('No games in '+path);
 const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const matches=new Map();
 for(const entry of cross.teams||[]){for(const n of [entry.name,entry.espn_name]){const k=norm(n);if(!k)continue;if(!matches.has(k))matches.set(k,new Set());matches.get(k).add(String(entry.espn_id));}}
 // Reviewed official-school abbreviations, never fuzzy or guessed logos.
 const schoolAliases={'mdeasternshore':'2379','marylandeasternshore':'2379','etsu':'2193','utchattanooga':'236','universityofmississippi':'145','centralconnecticutstateuniversity':'2115','northcarolinaatstateuniversity':'2448','bethunecookmanuniversity':'2065','texasarlington':'250','tennesseemartin':'2630','universityoftennesseeatmartin':'2630','universityoftennesseeatchattanooga':'236','universityofsouthernmississippi':'2572','southernmississippi':'2572','universityofnebraskaatomaha':'2437','umkc':'140','missourikansascity':'140','californiastateuniversityatfullerton':'2239','universityofnorthcarolinawilmington':'350','universityofillinoischicago':'82','stephenfaustin':'2617','mcneesestate':'2377','mcneesestateuniversity':'2377','sanjosestate':'23','brighamyoung':'252','arkansasstateuniversity':'2032','arkansaslittlerock':'2031','universityofcaliforniasantabarbara':'2540','centralconnecticutstate':'2115','northcarolinaatstate':'2448','texasamcorpuschristi':'357','texasamcorpuschristi':'357','univofwashington':'264','univofseattle':'2547','floridainternationaluniversity':'2229','longbeachstateuniversity':'299','virginiacommonwealthuniversity':'2670','southcarolinastateuniversity':'2569','scstate':'2569','ragincajuns':'309','universityofnorthcarolinaatwilmington':'350','universityofcaliforniaatsantabarbara':'2540','universityofcaliforniasantabarbara':'2540','californiastateuniversityfullerton':'2239'};
 const exactId=n=>{const ids=matches.get(norm(n));if(ids?.size===1)return [...ids][0];
   const reviewed=schoolAliases[norm(n)];return reviewed&&schoolByCross.has(reviewed)?reviewed:'';};
 const schoolByCross=new Map((cross.teams||[]).map(t=>[String(t.espn_id),t]));
 const [ratings,efficiency,conferenceGames]=await Promise.all([
  load('data/ncaam-2026-27-retro-primary.json').catch(()=>null),
  window.SLTCBBTeamScorebug?.loadEfficiency('men'),
  window.SLTCBBTeamScorebug?.loadConferenceGames('men')
 ]);
 const ratingBySchool=new Map((ratings?.rankings||[]).map(x=>[String(x.team_id),x]));
 // Non-counting October results are maintained in their own evidence ledger.
 // NEVER feed these scores to the RETRO model or call them regular-season finals.
 const exhibitionData=await load('data/mbb-exhibition-finals-2026-27.json').catch(()=>null);
 // Indiana is the canonical calendar for the full 365-school men's edition.
 const ncaaByEspn=new Map((cross.teams||[]).map(x=>[String(x.espn_id),String(x.id)]));
 const schoolByEspn=new Map((cross.teams||[]).map(x=>[String(x.espn_id),x]));
 const espnByNcaa=new Map((cross.teams||[]).map(x=>[String(x.id),String(x.espn_id)]));
 // Join on exact NCAA/ESPN identities AND official event date, never a fuzzy school name.
 const intervalDate=d=>/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d||'');
 const gameKey=(date,a,b)=>[date,...[String(a),String(b)].sort()].join('|');
 const conferenceResults=new Map();
 for(const event of ratings?.events||[]){
  if(typeof event.conference_game!=='boolean')continue;
  const a=espnByNcaa.get(String(event.away_id)),h=espnByNcaa.get(String(event.home_id));
  if(a&&h&&intervalDate(event.date))conferenceResults.set(gameKey(event.date,a,h),event.conference_game);
 }
 const verifiedFinals=new Map(),exhibitionFinals=new Map();
 if(exhibitionData?.season==='2026-27'&&exhibitionData.retro_included===false&&Array.isArray(exhibitionData.games)){
  for(const g of exhibitionData.games){
   const a=String(g.away_espn_id||''),h=String(g.home_espn_id||''),day=String(g.date||'');
   const score=n=>n!==''&&n!=null&&Number.isSafeInteger(Number(n))&&Number(n)>=0&&Number(n)<=300;
   if(g.classification!=='exhibition'||g.counts_for_retro!==false||g.verified!==true||
      !/^2026-10-[0-3][0-9]$/.test(day)||!schoolByCross.has(a)||!schoolByCross.has(h)||
      a===h||!score(g.away_score)||!score(g.home_score)||
      !/^https:\/\/[^\s"'<>]+$/.test(g.source_url||''))continue;
   const key=gameKey(day,a,h),old=exhibitionFinals.get(key);
   if(exhibitionFinals.has(key)){
    if(!old||old.away!==a||old.home!==h||old.away_score!==Number(g.away_score)||
       old.home_score!==Number(g.home_score))exhibitionFinals.set(key,null);
    continue;
   }
   exhibitionFinals.set(key,{away:a,home:h,away_score:Number(g.away_score),
    home_score:Number(g.home_score),source_url:g.source_url,
    source_tier:g.source_tier||'official'});
  }
 }
 const validRatings=ratings?.season==='2026-27'&&ratings?.model==='retro-clean-slate'&&
  ratings?.starting_elo===1500&&ratings?.rankings?.length===365&&
  Array.isArray(ratings?.events)&&ratings.events.length===ratings.games_played;
 if(validRatings)for(const result of ratings.events){
  const away=espnByNcaa.get(String(result.away_id)),home=espnByNcaa.get(String(result.home_id));
  const score=n=>n!==null&&n!==undefined&&Number.isInteger(Number(n))&&Number(n)>=0;
  if(!away||!home||away===home||!intervalDate(result.date)||
    !score(result.away_score)||!score(result.home_score)||
    Number(result.away_score)===Number(result.home_score)||
    !/^espn:[0-9]+$/.test(result.id||''))continue;
  const key=gameKey(result.date,away,home),previous=verifiedFinals.get(key);
  if(verifiedFinals.has(key)){
   if(!previous||previous.away!==away||previous.home!==home||
      previous.away_score!==Number(result.away_score)||previous.home_score!==Number(result.home_score))
    verifiedFinals.set(key,null);
   continue;
  }
  verifiedFinals.set(key,{away,home,away_score:Number(result.away_score),
   home_score:Number(result.home_score),date:result.date,id:String(result.id).slice(5)});
 }
 // Source venue verification does NOT determine whether a final score is valid.
 // School-site midnight openers can be dated one day later than the ESPN
 // event archive. Permit a one-day rollover ONLY for an exact unique matchup.
 const finalArchive=[...verifiedFinals.values()].filter(Boolean);
 const schoolFinal=(date,opponentId,midnight)=>{
   const direct=verifiedFinals.get(gameKey(date,team.espn_id,opponentId));
   if(direct)return direct;
   if(!midnight)return null;
   const epoch=Date.parse(date+'T12:00:00Z');
   const possible=finalArchive.filter(g=>
     [g.home,g.away].includes(String(team.espn_id))&&
     [g.home,g.away].includes(String(opponentId))&&
     Math.abs(Date.parse(g.date+'T12:00:00Z')-epoch)===86400000);
   return possible.length===1?possible[0]:null;
 };
 // Historical D-I records are reconstructed strictly before the game date.
 // Do not use current season totals as if they were historical.
 const enteringRecord=(espnId,day)=>{
  if(!espnId||!validRatings)return '—';
  let wins=0,losses=0;
  for(const result of verifiedFinals.values()){
   if(!result||result.date>=day)continue;
   if(result.home!==String(espnId)&&result.away!==String(espnId))continue;
   const selfHome=result.home===String(espnId);
   const myScore=selfHome?result.home_score:result.away_score;
   const theirScore=selfHome?result.away_score:result.home_score;
   if(myScore>theirScore)wins++;else if(myScore<theirScore)losses++;
  }
  for(const g of outsideGames){
   if(String(g.division_i_espn_id)!==String(espnId)||g.date>=day)continue;
   if(g.team_score>g.opponent_score)wins++;
   else if(g.team_score<g.opponent_score)losses++;
  }
  return wins+'–'+losses;
 };
const formGames=finalArchive.map(g=>({...g,home_id:ncaaByEspn.get(g.home),away_id:ncaaByEspn.get(g.away)}));
 const formNames=new Map((cross.teams||[]).map(t=>[String(t.id),t.name]));
 for(const g of verifiedOutsideGames){const id='outside:'+g.opponent_espn_id;formNames.set(id,g.opponent_name);formGames.push({id:g.id,date:g.date,home_id:ncaaByEspn.get(String(g.division_i_espn_id)),away_id:id,home_score:g.team_score,away_score:g.opponent_score});}
 const retroHistory=window.SLTScheduleLights.retroHistory(validRatings?ratings:null);
 // Players Era publishes one game per entrant per round, including consolation.
 // Bracket sources: https://www.playersera.com/events/players-era-8
 // and https://www.playersera.com/events/players-era-16.
 const playersEraFields=[
  {size:8,days:[17,18,19],pairs:[['248','164'],['57','87'],['2305','2439'],['277','2']]},
  {size:16,days:[24,26,27],pairs:[['2633','120'],['21','66'],['2599','2483'],['97','2641'],
   ['2250','2306'],['239','333'],['130','156'],['2628','2390']]}
 ];
 const teamId=String(team.espn_id);
 const era=playersEraFields.find(field=>field.pairs.some(pair=>pair.includes(teamId)));
 if(era&&data.season==='2026-27'){
  const day=n=>'2026-11-'+n;
  const findFinal=(n,a,b)=>verifiedFinals.get(gameKey(day(n),a,b));
  const winner=g=>g.home_score>g.away_score?g.home:g.away;
  const loser=g=>winner(g)===g.home?g.away:g.home;
  const pick=(pair,n,won)=>{
   const final=findFinal(n,...pair);
   return final?[won?winner(final):loser(final)]:pair;
  };
  const pairIndex=era.pairs.findIndex(pair=>pair.includes(teamId));
  const groupStart=Math.floor(pairIndex/4)*4;
  const [opening,second,third]=era.days;
  const ownPair=era.pairs[pairIndex];
  const opener=findFinal(opening,...ownPair);
  const wonOpening=opener?winner(opener)===teamId:null;
  const roundTwoPair=era.pairs[pairIndex^1];
  const publishedEightRoundTwo=[
   {ids:['164','87'],tip:'2:00 p.m. ET',network:'ESPN',won:false},
   {ids:['248','57'],tip:'4:30 p.m. ET',network:'ESPN',won:true},
   {ids:['2305','277'],tip:'7:30 p.m. ET',network:'ESPN2',won:true},
   {ids:['2439','2'],tip:'10:00 p.m. ET',network:'ESPN2',won:false}
  ];
  const published=era.size===8?publishedEightRoundTwo.find(g=>g.ids.includes(teamId)):null;
  const upper=published?.won??wonOpening;
  const secondIds=published?published.ids.filter(id=>id!==teamId):
   upper===null?roundTwoPair:pick(roundTwoPair,opening,upper);
  const secondFinal=secondIds.map(id=>findFinal(second,teamId,id)).find(Boolean);
  const wonSecond=secondFinal?winner(secondFinal)===teamId:null;
  const otherHalfStart=groupStart+((pairIndex-groupStart<2)?2:0);
  const otherHalf=era.pairs.slice(otherHalfStart,otherHalfStart+2);
  const thirdCandidates=otherHalf.map(pair=>upper===null?pair:pick(pair,opening,upper));
  const opposingGame=thirdCandidates[0].flatMap(a=>thirdCandidates[1].map(b=>findFinal(second,a,b))).find(Boolean);
  const thirdIds=opposingGame&&wonSecond!==null?
   [wonSecond?winner(opposingGame):loser(opposingGame)]:thirdCandidates.flat();
  const thirdFinal=thirdIds.map(id=>findFinal(third,teamId,id)).find(Boolean);
  const thirdLabel=upper===null?'Placement game':upper?
   wonSecond===null?'Championship or third place':wonSecond?'Championship':'Third place':
   wonSecond===null?'Fifth or seventh place':wonSecond?'Fifth place':'Seventh place';
  const arena=era.size===8||groupStart===0?'Michelob ULTRA Arena':'T-Mobile Arena';
  const nameFor=id=>schoolByEspn.get(id)?.name||'Opponent TBD';
  const source='https://www.playersera.com/events/players-era-'+era.size;
  const isExistingSlot=(event,n,ids)=>{
   if(event.date.slice(0,10)!==day(n))return false;
   const competition=event.competitions[0];
   const opponent=competition.competitors.find(entry=>String(entry.team?.id)!==teamId);
   if(ids.includes(String(opponent?.team?.id))||ids.includes(exactId(opponent?.team?.displayName)))return true;
   return /players era|las vegas|michelob ultra|t-mobile arena/i.test(
    [event.name,event.tournament,competition.venue?.fullName].join(' '));
  };
  const addRound=(n,ids,label,{final,tip,network,venue=arena,conditional=false}={})=>{
   const rows=games.filter(event=>isExistingSlot(event,n,ids));
   const confirmed=rows.find(event=>/^\d+$/.test(String(event.id))&&
    event.conditionalTournamentGame===false&&event.site_verified===true&&
    event.competitions[0].competitors.some(entry=>/^\d+$/.test(String(entry.team?.id))&&
      String(entry.team.id)!==teamId));
   if(confirmed){
    for(const row of rows)if(row!==confirmed)games.splice(games.indexOf(row),1);
    return;
   }
   const existing=rows.find(event=>ids.includes(String(event.competitions[0].competitors.find(
     entry=>String(entry.team?.id)!==teamId)?.team?.id)))||rows[0];
   const opponentId=final?(final.home===teamId?final.away:final.home):ids.length===1?ids[0]:'';
   const opponentName=opponentId?nameFor(opponentId):ids.map(nameFor).join(' or ');
   const competition=existing?.competitions[0];
   for(const row of rows)games.splice(games.indexOf(row),1);
   games.push({id:final?.id||existing?.id||'players-era-'+era.size+'-'+n+'-'+teamId,
    date:day(n)+'T12:00:00-05:00',name:opponentName,
    tournament:'Players Era '+era.size+' · '+label,conditionalTournamentGame:conditional,
    neutralSite:true,site_verified:true,site_source_url:source,
    official_school_time:tip||(opponentId&&existing?.official_school_time)||'',
    competitions:[{competitors:[
     {homeAway:final?.away===teamId?'away':'home',team:{id:teamId,displayName:team.name}},
     {homeAway:final?.home===opponentId?'home':'away',team:{id:opponentId,displayName:opponentName}}
    ],venue:{fullName:venue,arenaName:venue,official_school_city:'Las Vegas, Nev.'},
    broadcasts:network?[{names:[network]}]:competition?.broadcasts||[]}]});
  };
  for(const event of games){
   if(isExistingSlot(event,opening,ownPair.filter(id=>id!==teamId)))
    event.tournament='Players Era '+era.size+' · Opening round';
  }
  addRound(second,secondIds,upper===null?'Second round':upper?'Semifinal':'Consolation semifinal',
   {final:secondFinal,tip:published?.tip,network:published?.network});
  addRound(third,thirdIds,era.size===16&&upper===true&&wonSecond===true?'Bracket '+thirdLabel.toLowerCase():thirdLabel,
   {final:thirdFinal,tip:era.size===8&&upper===true&&wonSecond!==null?
    (wonSecond?'11:00 p.m. ET':'2:30 p.m. ET'):undefined});
  if(era.size===16&&upper!==false&&wonSecond!==false&&(!thirdFinal||winner(thirdFinal)===teamId)){
   const otherGroup=era.pairs.slice(groupStart===0?4:0,groupStart===0?8:4).flat();
   const championshipFinal=otherGroup.map(id=>findFinal(28,teamId,id)).find(Boolean);
   const otherChamp=otherGroup.flatMap((a,i)=>otherGroup.slice(i+1).map(b=>findFinal(third,a,b))).find(g=>
    g&&[g.home,g.away].every(id=>{
     const prior=finalArchive.find(event=>event.date===day(second)&&winner(event)===id);
     const first=finalArchive.find(event=>event.date===day(opening)&&winner(event)===id);
     return prior&&first;
    }));
   addRound(28,otherChamp?[winner(otherChamp)]:otherGroup,'Championship'+
    (thirdFinal||championshipFinal?'':' (if bracket winner)'),
    {final:championshipFinal,venue:'Michelob ULTRA Arena',conditional:!thirdFinal&&!championshipFinal});
  }
  games.sort((a,b)=>a.date.localeCompare(b.date));
 }
 // Published bracketed MTEs outside Players Era. The last round always has a
 // slot even when the school feed omits its opponent-dependent fixture.
 const otherBrackets=[
  ['Baha Mar Hoops Bahamas Championship','Nassau, Bahamas','Baha Mar Convention Center','11-19','11-20',null,[[93,152],[2550,275]]],
  ['Paradise Jam','St. Thomas, U.S. Virgin Islands','University of the Virgin Islands','11-20',['11-21','11-22'],'11-23',[[218,2393],[282,2617],[2630,79],[151,3084]]],
  ['Acrisure Series','Palm Desert, Calif.','Acrisure Arena','11-22','11-23',null,[[2547,28],[23,2350]]],
  ['Acrisure Series','Palm Desert, Calif.','Acrisure Arena','11-24','11-25',null,[[2253,139],[24,38]]],
  ['Maui Invitational','Lahaina, Hawaii','Lahaina Civic Center','11-23','11-24','11-25',[[145,228],[264,252],[2670,2507],[36,12]]],
  ['Cancún Challenge · Mayan Division','Cancún, Mexico','','11-24','11-25',null,[[2545,2458],[155,2174]]],
  ['Cancún Challenge · Riviera Division','Cancún, Mexico','','11-24','11-25',null,[[2199,338],[2638,232]]],
  ['Battle 4 Atlantis Championship','Paradise Island, Bahamas','Imperial Arena','11-25','11-27',null,[[235,213],[154,344]]],
  ['Rady Children’s Invitational','San Diego, Calif.','','11-26','11-27',null,[[46,251],[26,2608]]],
  ['Don Haskins Sun Bowl Invitational','El Paso, Texas','Don Haskins Center','12-20','12-21',null,[[2309,2437],[47,2638]]]
 ];
 if(data.season==='2026-27')for(const [label,city,arena,opening,roundTwo,roundThree,pairs] of otherBrackets){
  const idPairs=pairs.map(pair=>pair.map(String));
  const index=idPairs.findIndex(pair=>pair.includes(teamId));
  if(index<0)continue;
  const day=value=>'2026-'+value;
  const field=idPairs.flat();
  const result=(dates,ids,others)=>dates.flatMap(date=>ids.flatMap(a=>others.map(b=>
   verifiedFinals.get(gameKey(day(date),a,b))))).find(Boolean);
  const winner=g=>g.home_score>g.away_score?g.home:g.away;
  const advance=(game,ids,wins)=>{
   if(!game||wins===null)return ids;
   return ids.filter(id=>(winner(game)===id)===wins);
  };
  const openingResult=result([opening],[teamId],idPairs[index]);
  const upper=openingResult?winner(openingResult)===teamId:null;
  const secondDates=Array.isArray(roundTwo)?roundTwo:[roundTwo];
  const secondDate=Array.isArray(roundTwo)?upper===null?null:roundTwo[Number(upper)]:roundTwo;
  const secondPair=idPairs[index^1];
  const next=advance(result([opening],[secondPair[0]],[secondPair[1]]),secondPair,upper);
  const secondResult=result(secondDates,[teamId],next);
  const addSlot=(dates,date,candidates,round,final)=>{
   const existing=games.filter(e=>dates.some(d=>e.date.slice(0,10)===day(d))&&(()=>{
    const c=e.competitions[0];
    const other=c.competitors.find(x=>String(x.team?.id)!==teamId)?.team;
    const words=[e.name,e.tournament,c.venue?.fullName,other?.displayName].join(' ');
    const token=norm(label.split(' · ')[0]);
    return field.includes(String(other?.id))||field.includes(exactId(other?.displayName))||
     norm(words).includes(token)||(arena&&norm(words).includes(norm(arena)))||norm(words).includes(norm(city));
   })());
   const known=final?(final.home===teamId?final.away:final.home):candidates.length===1?candidates[0]:'';
   const linked=existing.find(e=>e.competitions[0].competitors.some(x=>String(x.team?.id)===known&&known));
   const row=linked||existing[0];
   const opponent=known?schoolByEspn.get(known)?.name:candidates.map(id=>schoolByEspn.get(id)?.name).join(' or ');
   const slotDate=final?.date||((date&&day(date))||row?.date.slice(0,10)||day(dates[0]));
   const c=row?.competitions[0];
   const ambiguousDate=!final&&!date&&!row;
   const sunBowl=label.startsWith('Don Haskins');
   for(const old of existing)games.splice(games.indexOf(old),1);
   games.push({...row,id:final?.id||row?.id||'mte-'+norm(label)+'-'+slotDate+'-'+teamId,
    date:slotDate+'T12:00:00-05:00',dateWindow:ambiguousDate?dates.map(day):undefined,
    name:opponent,tournament:label+' · '+round,
    official_school_time:linked?.official_school_time||'',official_time:linked?.official_time||'',
    neutralSite:sunBowl?row?.neutralSite:true,site_verified:sunBowl?row?.site_verified:true,
    competitions:[{...c,competitors:[
     {homeAway:sunBowl?c?.competitors.find(x=>String(x.team?.id)===teamId)?.homeAway:'neutral',team:{id:teamId,displayName:team.name}},
     {homeAway:'neutral',team:{id:known,displayName:opponent||'Opponent TBD'}}
    ],venue:{...c?.venue,fullName:arena||c?.venue?.fullName||city,
     arenaName:arena||c?.venue?.arenaName,official_school_city:city}}]});
  };
  const wonSecond=secondResult?winner(secondResult)===teamId:null;
  addSlot(secondDates,secondDate,next,roundThree?(upper===null?'Second round':upper?'Semifinal':'Consolation semifinal'):
   upper===null?'Championship or consolation':upper?'Championship':'Consolation',secondResult);
  if(roundThree){
   const opposite=idPairs.slice(index<2?2:0,index<2?4:2).map(ids=>
    advance(result([opening],[ids[0]],[ids[1]]),ids,upper));
   const nextResult=result(secondDates,opposite[0],opposite[1]);
   const candidates=advance(nextResult,opposite.flat(),wonSecond);
   addSlot([roundThree],roundThree,candidates,upper===null?'Placement game':upper?
    wonSecond===null?'Championship or third place':wonSecond?'Championship':'Third place':
    wonSecond===null?'Fifth or seventh place':wonSecond?'Fifth place':'Seventh place',
    result([roundThree],[teamId],candidates));
  }
 }
 games.sort((a,b)=>a.date.localeCompare(b.date));
 const month=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'America/New_York'});
 const cells=games.map(e=>{
  const c=e.competitions[0],contestants=c.competitors||[];
  const self=contestants.find(x=>String(x.team?.id)===String(team.espn_id));
  const opponent=contestants.find(x=>x!==self)||{};
  const opponentName=opponent.team?.displayName||opponent.team?.name||e.name||'Opponent TBD';
  const knownId=String(opponent.team?.id||'').trim();
  const opponentId=knownId||exactId(opponentName);
  // Recover exact Division I identities when an imported opponent has no ID.
  // Non-Division I opponents retain initials instead of a guessed crest.
  const accent=window.MBBLogos.colorForESPN?.(opponentId)?.primary||window.MBBLogos.colorForESPN?.(team.espn_id)?.primary;
  const accentStyle=/^#[0-9a-f]{6}$/i.test(accent||'')?' style="--schedule-team-color:'+accent+'"':'';
  const emblem=window.MBBLogos.byESPN(opponentId,'schedule',opponentName);
  const date=new Date(intervalDate(e.date)?e.date+'T12:00:00Z':e.date);
  const day=e.dateWindow?e.dateWindow[0].slice(5,7)+'/'+e.dateWindow[0].slice(8,10)+' or '+e.dateWindow[1].slice(5,7)+'/'+e.dateWindow[1].slice(8,10):Number.isFinite(+date)?date.toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric'}):e.date.slice(0,10);
  const verifiedTip=[e.official_school_time,e.official_time].find(officialClock)||'';
  const confirmed=Boolean(verifiedTip);
  const tip=escape(verifiedTip||'TBA'); // Never present placeholder imported noon as an official tip.
  // Tournament feeds may designate a nominal home team even on neutral courts.
  const certifiedNeutral=e.neutralSite===true&&e.site_verified===true;
  const vs=e.site_verified===true?(certifiedNeutral?'NEUTRAL':self?.homeAway==='away'?'AWAY':self?.homeAway==='home'?'HOME':'SITE TBA'):'SITE UNVERIFIED';
  const broadcastLabels=[...(c.broadcasts||[]),...(e.broadcasts||[])].flatMap(x=>{
   if(typeof x==='string')return [x];
   return [...(Array.isArray(x?.names)?x.names:x?.names?[x.names]:[]),x?.name,x?.media?.shortName,x?.media?.name].filter(Boolean);
  });
  // Published school sources may also carry a direct broadcast label.
  if(typeof e.broadcast==='string')broadcastLabels.push(e.broadcast);
  const namedNetwork=[...new Set(broadcastLabels.map(x=>String(x).trim()).filter(x=>x&&!/^(?:TBA|TBD|unknown|network tba)$/i.test(x)))].join(' / ');
  const watchURL=/^https:\/\/[^\s"'<>]+$/i.test(e.official_watch_url||'')?e.official_watch_url:'';
  const watchLink=watchURL?'<a href="'+escape(watchURL)+'" target="_blank" rel="noopener noreferrer">Stream link ↗</a>':'';
  const network=(namedNetwork?escape(namedNetwork):'Not announced')+(watchLink?' · '+watchLink:'');
  const rawVenue=(c.venue?.fullName||'').trim();
  const cleanVenue=/Choose A Location|All Games Home|Select Location/i.test(rawVenue)||dateLabel(rawVenue)?'':rawVenue;
  const address=c.venue?.address||{};
  const venueCity=[address.city,address.state].filter(Boolean).join(', ');
  const cityOnly=/^[A-Za-z .'-]+,\s*[A-Z]{2}(?:\s.*)?$/.test(cleanVenue)||/^[A-Za-z .'-]+,\s*(?:Ohio|Florida|California|Texas|New York|Pennsylvania|Virginia|Georgia|Indiana|Kentucky|Tennessee|Illinois|Michigan|Wisconsin|Alabama|Arkansas|Missouri|Oklahoma|Iowa|Utah|Colorado|Arizona|Nevada|Oregon|Washington|Louisiana|Mississippi|Idaho|Kansas|Nebraska|Minnesota|Maryland|Connecticut|Montana|Maine|Vermont|Hawaii|Alaska|Wyoming|Delaware|Carolina|Dakota|Jersey|Mexico)(?:\s.*)?$/i.test(cleanVenue);
  const embedded=cleanVenue.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  const embeddedArena=embedded&&/Arena|Center|Centre|Coliseum|Gymnasium|Fieldhouse|Pavilion|Forum|Convocation|Stadium|Dome|Auditorium/i.test(embedded[2])?embedded[2].trim():'';
  const locationLabel=/^[A-Za-z .'-]+,\s*(?:[A-Z]{2}|Fla\.|Calif\.|N\.Y\.|N\.C\.|S\.C\.|Ga\.|Tenn\.|Tex\.|Pa\.|Ill\.|Mich\.|Mass\.|Ariz\.|Nev\.|Ore\.|Wash\.)\s*$/i.test(cleanVenue);
  const officialLocation=(c.venue?.official_school_location||'').trim();
  const officialFacility=officialLocation.match(/\(([^()]+)\)/);
  const officialArena=officialFacility&&/Arena|Center|Centre|Coliseum|Gymnasium|Fieldhouse|Pavilion|Forum|Convocation|Stadium|Dome|Auditorium/i.test(officialFacility[1])?officialFacility[1].trim():'';
  const arenaFromOfficialLine=cleanVenue.match(/(?:^|\s)((?:[A-Za-z0-9'.&-]+\s+){0,6}(?:Arena|Center|Centre|Coliseum|Gymnasium|Fieldhouse|Pavilion|Forum|Convocation Center|Indoor Stadium|Dome|Auditorium))\s*$/i)?.[1]||'';
  let arena=(dateLabel(c.venue?.arenaName)?'':c.venue?.arenaName)||officialArena||embeddedArena||arenaFromOfficialLine||((cityOnly||locationLabel)?'Arena TBA':cleanVenue||'Arena TBA');
  const schoolCity=dateLabel(c.venue?.official_school_city)?'':c.venue?.official_school_city;
  const rawCity=schoolCity||venueCity||(embedded&&embeddedArena?embedded[1].trim():((cityOnly||locationLabel)?cleanVenue:'City TBA'));
  const cityState=(address.state||'').trim();
   const city=cityState&&rawCity!=='City TBA'&&!rawCity.includes(',')?rawCity+', '+cityState:rawCity;
  if(rawCity&&rawCity!=='City TBA'&&arena.startsWith(rawCity))arena=arena.slice(rawCity.length).replace(/^[\s/|,]+/,'')||arena;
  const scheduledDate=e.date.slice(0,10);
  // Archive keys use the event's Eastern calendar day, never UTC rollover dates.
  const forecastDate=Number.isFinite(date.getTime())?
    date.toLocaleDateString('sv-SE',{timeZone:'America/New_York'}):scheduledDate;
  const exhibition=e.exhibition===true||scheduledDate<'2026-11-01'||
    /\b(?:exhibition|exh\.|preseason|scrimmage)\b/i.test(e.name||'');
  const canceled=e.exhibition_canceled===true||e.status?.type?.state==='canceled';
  // For non-D-I opponents, an exact university-attested source result may
  // be carried by the schedule record without assigning a false NCAA ID.
  const special=e.exhibition_result;
  // A sourced regular-season result versus a non-Division I opponent is a final
  // on the team calendar, but does not enter the Division I RETRO game ledger.
  const otherDivisionResult=e.verified_non_d1_result;
  const verifiedNonD1=!exhibition&&!canceled&&!schoolByEspn.has(String(opponentId))&&
    otherDivisionResult?.verified===true&&
    otherDivisionResult?.classification==='regular-season'&&
    otherDivisionResult?.counts_for_retro===false&&
    /^https:\/\/[^\s"'<>]+$/.test(otherDivisionResult?.source_url||'')&&
    [otherDivisionResult?.team_score,otherDivisionResult?.opponent_score].every(n=>
      n!==''&&n!=null&&Number.isSafeInteger(Number(n))&&Number(n)>=0&&Number(n)<=300)?
    otherDivisionResult:null;
  const verifiedSpecial=exhibition&&!canceled&&special?.verified===true&&
    special?.counts_for_retro===false&&
    /^https:\/\/[^\s"'<>]+$/.test(special?.source_url||'')&&
    [special?.team_score,special?.opponent_score].every(n=>n!==''&&n!=null&&Number.isSafeInteger(Number(n))&&Number(n)>=0&&Number(n)<=300)?special:null;
  const midnight=/^12:0[0-9]\s*A\.?M\.?/i.test(verifiedTip.trim());
  const final=!exhibition&&!canceled&&opponentId?schoolFinal(scheduledDate,opponentId,midnight):null;
  const exhibitionFinal=exhibition&&!canceled&&opponentId?
    exhibitionFinals.get(gameKey(scheduledDate,team.espn_id,opponentId)):null;
  const completed=!!final||!!exhibitionFinal||!!verifiedSpecial||!!verifiedNonD1||
    e.status?.type?.completed===true||e.status?.type?.state==='post';
  const resultRecord=exhibitionFinal||final;
  const teamPoints=verifiedNonD1?verifiedNonD1.team_score:verifiedSpecial?verifiedSpecial.team_score:
    resultRecord?(resultRecord.home===String(team.espn_id)?
    resultRecord.home_score:resultRecord.away_score):(exhibition?null:self?.score);
  const opponentPoints=verifiedNonD1?verifiedNonD1.opponent_score:verifiedSpecial?verifiedSpecial.opponent_score:
    resultRecord?(resultRecord.home===String(team.espn_id)?
    resultRecord.away_score:resultRecord.home_score):(exhibition?null:opponent?.score);
  const hasScore=completed&&teamPoints!=null&&opponentPoints!=null&&
    String(teamPoints).trim()!==''&&String(opponentPoints).trim()!==''&&
    Number.isFinite(Number(teamPoints))&&Number.isFinite(Number(opponentPoints))&&
    (exhibition?(!!exhibitionFinal||!!verifiedSpecial):Number(teamPoints)!==Number(opponentPoints));
  const gameState=canceled?'CANCELED':exhibition?(hasScore?'EXHIBITION FINAL':
    /closed.scrimmage/i.test(e.name||'')?'CLOSED SCRIMMAGE':'EXHIBITION'):
    hasScore?'FINAL':completed?'RESULT PENDING':e.status?.type?.state==='in'?'LIVE':'UPCOMING';
  const winning=Number(teamPoints)>Number(opponentPoints),tied=Number(teamPoints)===Number(opponentPoints);
  const scoreText=hasScore?'<strong class="sched-result-score '+(tied?'sched-tie':winning?'sched-win':'sched-loss')+'">'+
    (tied?'T ':winning?'W ':'L ')+escape(teamPoints)+'–'+escape(opponentPoints)+'</strong>':
    '<span class="sched-result-pending">'+(canceled?'Event canceled':exhibition?'Exhibition result not reported':'Not final')+'</span>';
  const resultSource=exhibitionFinal||verifiedSpecial||verifiedNonD1;
  const sourceLink=resultSource?'<br><a class="mbb-exhibition-source" href="'+escape(resultSource.source_url)+
    '" rel="noopener noreferrer" target="_blank">'+(resultSource.source_tier==='independent_secondary'?
      'Published score ↗':'University result ↗')+'</a>':'';
  const result=scoreText+sourceLink;
  const statId=String(final?.id||e.id||'').replace(/^espn:/,'');
  const expandable=hasScore&&/^\d+$/.test(statId);
  const school=schoolByEspn.get(opponentId);
  // The record ledger always uses the verified school + mascot identity.
  // Keep these full names separate from abbreviated opponent heading labels.
  const teamFullName=team.full_team_name||team.espn_name||team.name;
  const opponentFullName=school?.full_team_name||school?.espn_name||opponent.team?.displayName||opponentName;
  const historicalRecords=
   '<span class="victorian-at-game-records"><span class="victorian-record-label">Records entering game</span>'+
   '<span class="victorian-record-line"><span>'+escape(teamFullName)+'</span><b>'+escape(enteringRecord(team.espn_id,scheduledDate))+'</b></span>'+
   '<span class="victorian-record-line"><span>'+escape(opponentFullName)+'</span><b>'+escape(enteringRecord(opponentId,scheduledDate))+'</b></span></span>';
  const label=escape(school?.name||opponentName);
  const ownConference=ratingBySchool.get(String(team.id))?.conference;
  const opponentConference=school?ratingBySchool.get(String(school.id))?.conference:null;
  const conferenceTag=window.SLTCBBTeamScorebug?.conferenceBadge({
    league:ownConference,opponentLeague:opponentConference,day:forecastDate,teamId:team.espn_id,opponentId,
    index:conferenceGames,explicit:conferenceResults.get(gameKey(forecastDate,team.espn_id,opponentId))??
      e.conference_game??e.competitions?.[0]?.conferenceCompetition,
    exhibition,canceled,neutral:certifiedNeutral||e.neutralSite===true||e.competitions?.[0]?.neutralSite===true,
    tournament:!!e.tournament
  })||'';
  const opponentRank=badges(school?.name,school?.espn_name,opponentName);
  const shortNames={'Southern California':'USC','Michigan State':'Mich. St.','Ohio State':'Ohio St.','Penn State':'Penn St.','Western Illinois':'Western Ill.','Bowling Green':'Bowling Green','Northwestern':'Northwestern','Tennessee Tech':'Tennessee Tech','Central Michigan':'Central Mich.','Eastern Michigan':'Eastern Mich.','Western Michigan':'Western Mich.',"St. John's (NY)":"St. John's"};
  const rawOpponent=school?.name||opponentName;
  const compactMichigan=/^michigan\s*(?:state|st\.?)$/i.test(rawOpponent)||/^michigan\s*(?:state|st\.?)$/i.test(opponentName);
  const displayName=escape(compactMichigan?'Mich. St.':(shortNames[rawOpponent]||rawOpponent));
  const title='<span class="victorian-opponent-heading'+(opponentRank?' has-poll-rank':'')+'">'+(opponentRank?'<span class="victorian-heading-rank">'+opponentRank+'</span>':'')+'<span class="victorian-heading-school">'+(school?'<a href="ncaam-team.html?team='+encodeURIComponent(school.id)+'" title="'+label+'">'+displayName+'</a>':'<span class="victorian-school-name" title="'+label+'">'+displayName+'</span>')+'</span></span>';
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/New_York'});
  const live=e.status?.type?.state==='in'&&!completed&&!canceled;
  const scheduleState=hasScore?'final':canceled?'canceled':live?'live':scheduledDate>=today?'upcoming':'past';
  const gameRatings=exhibition?new Map():retroHistory(final?.date||scheduledDate,final?.id,team.id,school?.id);
  const form=exhibition?'':window.SLTScheduleLights.form(formGames,[[team.id,team.name],[school?.id,school?.name]],final?.date||scheduledDate,gameRatings,escape,false,formNames);
  // Neutral-site school calendars can label both competitors "neutral".
  // Use a stable display order on both team pages when no home side is designated.
  const teamIsHome=self?.homeAway==='home'||(self?.homeAway!=='away'&&
    opponent?.homeAway!=='home'&&(opponent?.homeAway==='away'||String(team.id)<String(school?.id)));
  const scheduleHome=teamIsHome?team.id:school?.id;
  const scheduleAway=teamIsHome?school?.id:team.id;
  const renderer=window.SLTCBBTeamScorebug;
  const scorebug=renderer&&['upcoming','live','final'].includes(scheduleState)?renderer.render({
    school:renderer.team({name:team.name,id:team.id,espnId:team.espn_id,
      crest:window.MBBLogos.byESPN(team.espn_id,'schedule',team.name),
      rating:exhibition?null:ratingBySchool.get(String(team.id)),
      efficiency:exhibition?null:efficiency?.get(String(team.id))}),
    opponent:renderer.team({name:school?.name||opponentName,id:school?.id,espnId:opponentId,
      crest:emblem,rating:exhibition?null:ratingBySchool.get(String(school?.id)),
      efficiency:exhibition?null:efficiency?.get(String(school?.id))}),
    schoolIsHome:teamIsHome,schoolScore:hasScore||live?teamPoints:null,
    opponentScore:hasScore||live?opponentPoints:null,
    phase:hasScore?'final':live?'live':'upcoming',
    status:e.status?.type?.shortDetail||e.status?.type?.detail,gender:'men',neutral:vs==='NEUTRAL'
  }):'';

  return '<tr'+accentStyle+' data-sched-team="'+escape(team.id)+'" data-sched-opponent="'+escape(school?.id||'')+'" data-cbb-forecast-id="'+escape(String(final?.id||e.id||''))+'" data-cbb-forecast-day="'+escape(String(final?.date||forecastDate))+'" data-home-id="'+escape(String(scheduleHome||''))+'" data-away-id="'+escape(String(scheduleAway||''))+'" data-cbb-home-name="'+escape(teamIsHome?team.name:opponentName)+'" data-cbb-away-name="'+escape(teamIsHome?opponentName:team.name)+'" data-cbb-final-home-margin="'+(final&&Number.isFinite(Number(final.home_score))&&Number.isFinite(Number(final.away_score))?Number(final.home_score)-Number(final.away_score):'')+'" '+'data-game-site="'+(vs==='HOME'?'home':vs==='AWAY'?'away':vs==='NEUTRAL'?'neutral':'unknown')+'" '+(expandable?'class="victorian-completed-game" data-stat-id="'+escape(statId)+'" tabindex="0" aria-label="Expand statistics for '+escape(opponentName)+'" ':'')+'data-calendar-state="'+scheduleState+'" data-exhibition="'+(exhibition?'true':'false')+
    '" data-opponent="'+escape((school?.name||opponentName).toLowerCase())+'">'+
    '<td class="sched-date-cell"><span class="sched-month" hidden>'+escape(Number.isFinite(+date)?month.format(date):'')+'</span><time datetime="'+escape(scheduledDate)+'">'+escape(day)+'</time><span class="sched-site-stamp">'+escape(vs==='SITE UNVERIFIED'||vs==='SITE TBA'?'Site TBA':vs)+'</span><span class="sched-game-status sched-status--'+(canceled?'canceled':exhibition?'exhibition':hasScore?'final':completed?'pending':live?'live':'upcoming')+'">'+gameState+'</span>'+conferenceTag+'</td>'+
    '<td class="sched-matchup-cell">'+(scorebug?'<div class="team-desk-scorebug">'+scorebug+'</div>':'')+'<div class="sched-matchup"'+accentStyle+'>'+emblem+'<span class="sched-opponent"><strong>'+title+'</strong><small>'+vs.replace('SITE UNVERIFIED','LOCATION UNCONFIRMED')+'</small>'+(e.tournament?'<span class="sched-event-name">'+escape(e.tournament)+'</span>':'')+historicalRecords+(form?'<span class="sched-form">'+form+'</span>':'')+'</span></div></td>'+
    '<td class="sched-venue-cell"><div class="sched-venue"><strong>'+escape(arena)+'</strong><small>'+escape(city)+'</small></div></td>'+
    '<td class="sched-time-cell"><span class="sched-tip-value">'+tip+'</span></td>'+
    '<td class="sched-network-cell">'+network+'</td>'+
    '<td class="sched-elo-cell">'+(exhibition||verifiedNonD1?'Not applicable':escape(gameRatings.get(String(school?.id))?.elo??'Not rated'))+'</td>'+
    '<td class="sched-result-cell">'+(scheduleState==='upcoming'&&(!e.tournament||(opponentId&&!e.conditionalTournamentGame))?'<button type="button" class="slt-team-press-btn" data-press-home="'+escape(vs==='HOME'?team.name:(school?.name||opponentName))+'" data-press-away="'+escape(vs==='HOME'?(school?.name||opponentName):team.name)+'">PREGAME PRESS ›</button>':'')+result+(expandable?'<button type="button" class="victorian-stat-toggle" aria-expanded="false">GAME STATS ▾</button>':'')+window.SLTScheduleLights.corner(formGames,team.id,school?.id,scheduledDate,false,escape)+'</td></tr>'+(expandable?'<tr class="victorian-stat-detail" hidden><td colspan="7"><div class="victorian-stat-content">Open for game statistics.</div></td></tr>':'');
 }).join('');
 const scoredExhibitions=games.filter(e=>{
  if(e.date.slice(0,10)>='2026-11-01')return false;
  const opponents=e.competitions?.[0]?.competitors||[];
  const other=opponents.find(x=>String(x.team?.id)!==String(team.espn_id));
  const special=e.exhibition_result;
  const sourcedNonDI=special?.verified===true&&special.counts_for_retro===false&&
    /^https:\/\/[^\s"'<>]+$/.test(special.source_url||'');
  return !!(sourcedNonDI||(other&&exhibitionFinals.get(gameKey(e.date.slice(0,10),team.espn_id,other.team?.id))));
 }).length;
 const method=data.verified_from_school?'Official university athletics calendar':data.verified_by_opponents?'Opponent universities confirmed these games; partial coverage':'Published schedule feed; official verification pending';
 const source=/^https:\/\/[^\s"'<>]+$/.test(data.source_url||'')&&!/espn\.com|realgm\.com|wikipedia\.org/i.test(data.source_url)?'<a href="'+escape(data.source_url)+'" target="_blank" rel="noopener">School athletics source ↗</a>':'';
 const savedSearch=host.querySelector('#calendar-opponent')?.value||'';
 const savedView=host.querySelector('#calendar-view')?.value||'all';
 host.innerHTML='<section class="panel victorian-team-calendar" id="full-season-schedule"><div class="panel-head"><h2>2026–2027 Schedule</h2></div>'+'<div class="calendar-controls"><label>Opponent <input id="calendar-opponent" class="input" type="search" placeholder="Find an opponent…"></label><label>Show <select id="calendar-view"><option value="all">All games</option><option value="upcoming">Upcoming games</option><option value="final">Finals</option><option value="exhibition">Exhibitions</option></select></label><span id="calendar-count" class="note" aria-live="polite"></span></div><div class="table-wrap"><table class="mbb-schedule-table"><thead><tr><th>Date</th><th>Matchup</th><th>Arena / City</th><th>Tipoff (school listing)</th><th>TV / Stream</th><th>Opp. pregame RETRO</th><th>Result</th></tr></thead><tbody>'+cells+'</tbody></table></div></section>';
 const search=host.querySelector('#calendar-opponent'),view=host.querySelector('#calendar-view');
 search.value=savedSearch;view.value=savedView;
 const filter=()=>{let shown=0,lastMonth='';for(const row of host.querySelectorAll('#full-season-schedule > .table-wrap > .mbb-schedule-table > tbody > tr[data-cbb-forecast-id]')){row.hidden=!(row.dataset.opponent.includes(search.value.toLowerCase().trim())&&(view.value==='all'||(view.value==='exhibition'?row.dataset.exhibition==='true':row.dataset.calendarState===view.value)));if(!row.hidden){shown++;const heading=row.querySelector('.sched-month');if(heading){heading.hidden=heading.textContent===lastMonth;lastMonth=heading.textContent;}}const detail=row.nextElementSibling;if(detail?.classList.contains('victorian-stat-detail'))detail.hidden=row.hidden||row.querySelector('.victorian-stat-toggle')?.getAttribute('aria-expanded')!=='true';const forecast=detail?.classList.contains('victorian-stat-detail')?detail.nextElementSibling:detail;if(forecast?.classList.contains('cbb-schedule-forecast-row'))forecast.hidden=row.hidden;}host.querySelector('#calendar-count').textContent=shown+' of '+games.length+' games';};
 if(host.querySelector('.victorian-completed-game')){
  const statTable=(heading,entries)=>'<div class="victorian-stat-block"><h3>'+escape(heading)+'</h3><table><tbody>'+entries.map(([label,values])=>'<tr><th>'+escape(label)+'</th>'+values.map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  host.querySelectorAll('.victorian-completed-game').forEach(row=>{
   const button=row.querySelector('.victorian-stat-toggle'),detail=row.nextElementSibling;
   const toggle=async()=>{
    const opening=button.getAttribute('aria-expanded')!=='true';
    button.setAttribute('aria-expanded',String(opening));button.textContent=opening?'CLOSE STATS ▴':'GAME STATS ▾';detail.hidden=!opening;
    if(!opening||detail.dataset.loaded)return;
    const body=detail.querySelector('.victorian-stat-content');body.textContent='Retrieving verified game statistics…';
    try{
     const data=await load('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event='+encodeURIComponent(row.dataset.statId));
     const box=data.boxscore||{},teamStats=box.teams||[];
     const periods=data.header?.competitions?.[0]?.competitors||[];
     let html='';
     if(periods.some(t=>t.linescores?.length)){
      const max=Math.max(...periods.map(t=>t.linescores?.length||0));
      html+='<div class="victorian-stat-block"><h3>Period by Period</h3><table><thead><tr><th>Team</th>'+Array.from({length:max},(_,i)=>'<th>'+(i+1)+'</th>').join('')+'<th>Final</th></tr></thead><tbody>'+periods.map(t=>'<tr><th>'+escape(t.team?.shortDisplayName||t.team?.name||t.team?.displayName||'Team')+'</th>'+Array.from({length:max},(_,i)=>'<td>'+escape(t.linescores?.[i]?.displayValue??t.linescores?.[i]?.value??'—')+'</td>').join('')+'<td>'+escape(t.score??'—')+'</td></tr>').join('')+'</tbody></table></div>';
     }
     if(teamStats.length){
      const labels=[...new Set(teamStats.flatMap(t=>(t.statistics||[]).map(v=>v.label||v.name).filter(Boolean)))];
      const teamHeading=t=>{
       const full=String(t.team?.displayName||t.team?.shortDisplayName||t.team?.name||'Team');
       const short=String(t.team?.abbreviation||full.replace(/[^a-z]/gi,'').slice(0,4).toUpperCase()||'TEAM');
       return '<th scope="col"><span class="victorian-team-full">'+escape(full)+'</span><abbr class="victorian-team-short" title="'+escape(full)+'">'+escape(short)+'</abbr></th>';
      };
      if(labels.length)html+='<div class="victorian-stat-block victorian-team-box-block"><h3>Team Box Score</h3><table class="victorian-team-box"><thead><tr><th scope="col">Statistic</th>'+teamStats.map(teamHeading).join('')+'</tr></thead><tbody>'+labels.map(label=>'<tr><th scope="row">'+escape(label)+'</th>'+teamStats.map(t=>{const stat=(t.statistics||[]).find(x=>(x.label||x.name)===label);return '<td>'+escape(stat?.displayValue??stat?.value??'—')+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div>';
     }
     // Full player box scores, grouped by team, stay inside the expanded game card.
     for(const teamBox of box.players||[]){
      const players=teamBox.statistics?.[0];
      const athletes=players?.athletes||[];
      if(!athletes.length)continue;
      const columns=players.labels||[];
      const playerName=p=>{
       const name=escape(p.athlete?.displayName||p.athlete?.shortName||'Player');
       const href=window.SLTCBBPlayer?.href(p.athlete,data.header?.season?.year,'men',row.dataset.statId,
        data.header?.competitions?.[0]?.date?.slice(0,10)||'',selected);
       return href?'<a href="'+escape(href)+'">'+name+'</a>':name;
      };
      html+='<div class="victorian-stat-block"><h3>'+escape(teamBox.team?.displayName||teamBox.team?.name||'Player Box Score')+'</h3><table class="victorian-player-box"><thead><tr><th>Player</th>'+columns.map(c=>'<th>'+escape(c)+'</th>').join('')+'</tr></thead><tbody>'+
       athletes.map(p=>'<tr><th scope="row">'+playerName(p)+'</th>'+
        columns.map((label,i)=>'<td data-label="'+escape(label||'Stat '+(i+1))+'">'+escape(p.stats?.[i]??'—')+'</td>').join('')+'</tr>').join('')+
       '</tbody></table></div>';
     }
     const details=data.header?.competitions?.[0]||{};
     const venue=details.venue||{};
     if(venue.fullName||venue.address?.city||details.attendance){
      html+='<div class="victorian-stat-block"><h3>Game Details</h3><p>'+
       [venue.fullName,[venue.address?.city,venue.address?.state].filter(Boolean).join(', '),details.attendance?'Attendance: '+Number(details.attendance).toLocaleString('en-US'):''].filter(Boolean).map(escape).join(' · ')+'</p></div>';
     }
     const leaders=data.leaders||[];
     if(leaders.length){
      html+='<div class="victorian-stat-block"><h3>Game Leaders</h3>'+
       leaders.map(t=>'<p><strong>'+escape(t.team?.displayName||'Team')+'</strong> · '+(t.leaders||[]).map(v=>escape(v.displayName||v.name||'')+': '+(v.leaders||[]).slice(0,2).map(p=>escape(p.athlete?.displayName||'')+' '+escape(p.displayValue||'')).join(', ')).join(' | ')+'</p>').join('')+'</div>';
     }
     body.innerHTML=html||'<p>Detailed statistics have not been published for this game.</p>';
     detail.dataset.loaded='true';
    }catch(error){body.textContent='Game statistics are currently unavailable from the source.';}
   };
   button.addEventListener('click',toggle);
   row.addEventListener('click',e=>{if(e.target.closest('button, a, .team-desk-scorebug'))return;toggle();});
   row.addEventListener('keydown',e=>{if(e.target===row&&(e.key==='Enter'||e.key===' ')){e.preventDefault();toggle();}});
  });
 }
 if(typeof host.addEventListener==='function')host.addEventListener('click',e=>{const btn=e.target.closest('.slt-team-press-btn');if(!btn)return;e.preventDefault();e.stopPropagation();window.SLTSportsScorebug?.openPress({gender:'men',home:{name:btn.dataset.pressHome},away:{name:btn.dataset.pressAway}});},true);
 search.addEventListener('input',filter);view.addEventListener('change',filter);filter();
 const requestedGame=new URLSearchParams(location.search).get('game');
 if(/^\d+$/.test(requestedGame||'')){
  host.querySelector('[data-stat-id="'+requestedGame+'"] .victorian-stat-toggle')?.click();
 }
 host.dataset.scheduleLoaded=selected;
 if(!host.dataset.calendarPolling){host.dataset.calendarPolling='true';setInterval(()=>{if(!document.hidden)refreshCalendar();},60000);}
}catch(err){
 console.error('Standalone team calendar load failed',err);
 if(host.dataset.scheduleLoaded)return; // Retain the last successful calendar during a refresh outage.
 host.hidden=false;
 host.innerHTML='<section class="panel" id="full-season-schedule"><h2>Team Calendar Unavailable</h2><p class="note">Schedule could not be loaded. Please refresh this page.</p></section>';
}
})();
