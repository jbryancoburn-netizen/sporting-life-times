(async()=>{
if(new URLSearchParams(location.search).get('gender')==='women')return;
'use strict';
await window.MBBLogos.ready;
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=(v,n=1)=>v!==null&&v!==undefined&&Number.isFinite(Number(v))?Number(v).toFixed(n):'—';
const url=s=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)?esc(u.href):''}catch{return ''}};
const get=async p=>{try{const r=await fetch(p,{cache:'no-store',signal:AbortSignal.timeout(10000)});return r.ok?await r.json():null}catch{return null}};
const when=s=>{const d=new Date(s);return Number.isFinite(+d)?d.toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'Time unavailable'};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const easternGameDay=value=>{
 const raw=String(value||'');
 if(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw))return raw; // Calendar-only date.
 const date=new Date(raw);
 return Number.isFinite(+date)?new Intl.DateTimeFormat('en-CA',{
  timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'
 }).format(date):'';
};
const page=document.body.dataset.page,params=new URLSearchParams(location.search);
const files=['data/ncaam-2026-27-preseason-player-quality-live.json','data/ncaam-2026-27-current-provisional.json','data/ncaam-2026-27-espn-team-crosswalk.json','data/ncaam-2026-27-game-ledger.json','data/ncaam-2026-27-upcoming-forecasts.json','data/ncaam-2026-27-national-polls.json','data/cbb-national-news.json','multi_scoreboards.json','data/mbb-live.json','data/mbb-current-player-stats.json','data/mbb-overall-records-2026-27.json'];
let [pre,current,cross,ledger,schedule,polls,news,scoreboards,wire,currentPlayers,verifiedOverall]=await Promise.all(files.map(get));
// Prefer the dedicated, source-verified basketball newsroom rather than the unrelated general sports archive.
let archiveNews=await get('articles.json');
const selectedTeam=(cross?.teams||[]).find(x=>x.id===params.get('team')||String(x.espn_id)===params.get('team'));
if(page==='team'&&selectedTeam)params.set('team',selectedTeam.id);
let bigTenNews=page==='conference'&&params.get('conference')==='Big Ten'?await get('data/mbb-team-news/big-ten.json'):null;
let teamNews=page==='team'?await get('data/mbb-team-news/'+encodeURIComponent(selectedTeam?.espn_id||'')+'.json'):null;
const valid=d=>d?.season==='2026-27'&&d.rankings?.length===365&&new Set(d.rankings.map(t=>t.team_id)).size===365&&d.rankings.every(t=>Number.isFinite(t.elo));

// The 2026-27 MBB RETRO season is a clean slate: all 365 schools start at 1500.
// No 2025-26 Elo, transfer, roster or historical strengths may seed this season.
const [retroPublication,bracketVenueSnapshot]=await Promise.all([
 get('data/ncaam-2026-27-retro-primary.json'),
 get('data/mbb-bracket-venue-usage.json')
]);
const bracketVenueUsage=bracketVenueSnapshot?.season==='2026-27'?bracketVenueSnapshot:{};
const retroValid=retroPublication?.season==='2026-27'&&retroPublication?.model==='retro-clean-slate'&&retroPublication?.rankings?.length===365&&new Set(retroPublication.rankings.map(t=>t.team_id)).size===365&&retroPublication.rankings.every(t=>t.base_elo===1500&&Number.isFinite(t.elo));
if(!retroValid&&!valid(pre)){ $('#app').innerHTML='<div class="error">2026–27 basketball ratings could not be loaded. <button onclick="location.reload()">Try again</button></div>';return; }
const retroPreseason=retroValid&&retroPublication.games_played===0&&retroPublication.rankings.every(t=>t.elo===1500);
const retroInSeason=retroValid&&retroPublication.games_played>0&&retroPublication.starting_elo===1500&&retroPublication.status!=='preseason-all-tied';
let live=Boolean(retroInSeason);
let data=(retroPreseason||retroInSeason)?retroPublication:pre;
const referenceById=new Map((valid(pre)?pre.rankings:valid(current)?current.rankings:[]).map(t=>[t.team_id,t]));
// Verified cross-division results supplement RETRO; a stale overall-records snapshot
// must NEVER replace newer Division I final-game results in any newspaper view.
const enrichRankings=rankings=>rankings.map(t=>{
 const v=verifiedOverall?.season==='2026-27'?verifiedOverall.records?.[t.team_id]:null;
 const wins=t.wins??0,losses=t.losses??0;
 const nonDiWins=Number.isSafeInteger(v?.verified_non_di_wins)&&v.verified_non_di_wins>=0?v.verified_non_di_wins:0;
 const nonDiLosses=Number.isSafeInteger(v?.verified_non_di_losses)&&v.verified_non_di_losses>=0?v.verified_non_di_losses:0;
 return {...referenceById.get(t.team_id),...t,wins,losses,
  conference_wins:t.conference_wins??0,conference_losses:t.conference_losses??0,
  overall_wins:wins+nonDiWins,overall_losses:losses+nonDiLosses};
});
let teams=enrichRankings(data.rankings);
if(!teams.every(t=>t.conference)){console.warn('MBB: conference reference is missing for some teams');}
const ratingMethod=(retroPreseason||retroInSeason)?'RETRO · 1500 clean slate':'Legacy Elo fallback — RETRO feed unavailable';
const teamMap=new Map(teams.map(t=>[t.team_id,t])),ids=new Map((cross?.teams||[]).map(t=>[t.id,t.espn_id]));
const confs=[...new Set(teams.map(t=>t.conference).filter(Boolean))].sort();
let games=MBBEngine.verifiedGames(retroPublication,ledger);
let projection;try{projection=MBBEngine.field(teams,games,{venueUsage:bracketVenueUsage})}catch(e){console.error(e)}
const resumes=new Map(MBBEngine.resume(teams,games).map(t=>[t.team_id,t.resume]));
const teamURL=t=>'ncaam-team.html?team='+encodeURIComponent(t.team_id),confURL=c=>'ncaam-conference.html?conference='+encodeURIComponent(c);
const logo=(t,size='small')=>window.MBBLogos.byNCAA(t?.team_id,size,t?.team);
const name=t=>t?'<a class="team-name" href="'+teamURL(t)+'">'+logo(t)+'<span>'+esc(t.team)+'</span></a>':'Unknown team';
const rec=t=>(t.overall_wins??t.wins??0)+'–'+(t.overall_losses??t.losses??0);
const empty=s=>'<div class="empty">'+esc(s)+'</div>';
const header=(k,h,link='',label='Explore →')=>'<div class="panel-head"><div><div class="eyebrow">'+k+'</div><h2>'+h+'</h2></div>'+(link?'<a href="'+link+'">'+label+'</a>':'')+'</div>';
const metric=(n,l)=>'<div class="metric"><b>'+n+'</b><span>'+l+'</span></div>';
const rankRows=(list,kind='elo')=>list.map((t,i)=>'<div class="rank-row"><span class="rank">'+(kind==='elo'&&!live?'—':kind==='elo'?t.rank:i+1)+'</span>'+name(t)+'<span class="rank-score">'+(kind==='elo'?number(t.elo):esc(t.conference))+'<small>'+rec(t)+'</small></span></div>').join('');
const pollRankBadge=t=>{
 const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const aliases={michiganst:'michiganstate',pennst:'pennstate',ohiost:'ohiostate',southerncalifornia:'usc',connecticut:'uconn',miamifl:'miami',stjohnsny:'stjohns'};
 const key=x=>aliases[norm(x)]||norm(x);
 const keys=[t.team,...(cross?.teams||[]).filter(x=>x.id===t.team_id).map(x=>x.espn_name)].map(key);
 const rank=k=>(polls?.polls?.[k]?.rankings||[]).find(x=>keys.includes(key(x.team)))?.rank;
 const c=rank('coaches'),a=rank('ap');
 return c||a?'<span class="victorian-poll-rank" title="Coaches / AP rankings">'+(c?'#'+c:'—')+'/'+(a?'#'+a:'—')+'</span>':'';
};
const seedFor=t=>{if(!projection)return '—';for(const [region,slots] of Object.entries(projection.bracket))for(const s of Object.values(slots))if(s.teams.some(x=>x.team_id===t.team_id))return '#'+s.seed+' · '+region+(s.opening?' · Opening round':'');return 'Outside field'};
function stamp(){ $('#access-stamp').textContent='Viewed '+when(new Date().toISOString());$('#data-stamp').innerHTML='<span class="pulse"></span>'+(live?'Ratings through '+esc(data.as_of):'Preseason edition')+' · News '+when(wire?.news_updated_at||news?.updated_at); }
stamp();
const gid=g=>[g.home_id||g.home,g.away_id||g.away];
// The same Daily Ledger renderer owns every men's basketball score.
const retroTies=new Map();
teams.forEach(t=>retroTies.set(t.rank,(retroTies.get(t.rank)||0)+1));
function teamProfile(t,score=null){
 const palette=window.MBBLogos.colorForESPN(ids.get(t.team_id));
 return {name:t.team,crest:logo(t,'score'),color:palette?.primary||'#655239',
   record:rec(t),retro:window.SLTSportsScorebug.formatRetro(t,retroTies,365),score};
}
function gamefileCard(g,upcoming=false,conference=false){
 if(String(g.id).replace(/^espn:/,'')==='401909496'||g.cancelled||/cancel/i.test(g.status||''))return '';
 const [h,a]=gid(g),home=teamMap.get(h),away=teamMap.get(a);
 if(!home||!away)return '';
 const event=String(g.id||'').match(/^espn:([0-9]+)$/);
 const day=String(g.date||'').slice(0,10);
 const final=!upcoming&&g.away_score!=null&&g.home_score!=null&&Number.isFinite(Number(g.away_score))&&Number.isFinite(Number(g.home_score));
 const phase=final?'final':'upcoming';
 const link=event?'ncaam-slate.html?date='+encodeURIComponent(day)+'&game='+event[1]:'';
 const id=event?event[1]:'';
 const meta=conference?' slt-fixture-meta':'';
 const attrs=conference?' data-fixture-event="'+esc(id)+'" data-fixture-day="'+esc(day)+'"':'';
 const tip=g.fixture?.official_time||g.fixture?.official_school_time||'TIME TBA';
 const networks=g.fixture?.competitions?.[0]?.broadcasts?.flatMap(b=>b.names||[])||[];
 const secondary=conference?'<span class="slt-fixture-tipoff">'+esc(tip)+'</span><span class="slt-fixture-network">'+esc(networks.join(' / ')||'TV TBA')+'</span>':'';
 const data=id?'<div class="slt-mbb-inline" data-mbb-id="'+esc(id)+'" data-mbb-day="'+esc(day)+'" data-mbb-away="'+esc(away.team)+'" data-mbb-home="'+esc(home.team)+'" data-mbb-away-score="'+(final?esc(g.away_score):'')+'" data-mbb-home-score="'+(final?esc(g.home_score):'')+'" data-mbb-phase="'+phase+'"><p>Open this game to retrieve verified scoring and game statistics.</p></div>':'<p>Verified event-level statistics are not linked for this fixture.</p>';
 return '<article class="ledger26-card'+(conference?' slt-conference-game':'')+'"><div class="ledger26-meta'+meta+'"'+attrs+'><span class="ledger26-time">'+esc(day)+'</span>'+secondary+'</div>'+
  '<details class="ledger26-expand"><summary class="ledger26-summary">'+
  window.SLTSportsScorebug.render({phase,suppressMonogram:conference,suppressPress:conference,away:teamProfile(away,final?g.away_score:null),home:teamProfile(home,final?g.home_score:null)})+
  '<span class="ledger26-instruction">OPEN GAME DETAILS +</span></summary><div class="ledger26-expanded">'+data+
  (link?'<div class="slt-conference-game-link"><a href="'+esc(link)+'">VIEW IN DAILY LEDGER ↗</a></div>':'')+
  (g.source_url?'<div class="slt-conference-game-link"><a href="'+url(g.source_url)+'" target="_blank" rel="noopener">GAME SOURCE ↗</a></div>':'')+
  '</div></details></article>';
}
function gameCard(g,final=false){return gamefileCard(g,!final,false);}
function conferenceScoreCard(g){return gamefileCard(g,true,true);}
document.addEventListener('toggle',async e=>{
 const details=e.target;
 if(!details.matches?.('.ledger26-expand[open]'))return;
 const node=details.querySelector('.slt-mbb-inline');
 if(!node||node.dataset.loaded||!window.SLTInlineGamefile)return;
 node.dataset.loaded='true';
 const getScore=k=>node.dataset[k]!==''?Number(node.dataset[k]):null;
 const g={id:node.dataset.mbbId,day:node.dataset.mbbDay,kind:'regular',phase:node.dataset.mbbPhase,
 away:{name:node.dataset.mbbAway,score:getScore('mbbAwayScore')},
 home:{name:node.dataset.mbbHome,score:getScore('mbbHomeScore')}};
 try{await window.SLTInlineGamefile.mount(node,g,{women:false});}
 catch(error){node.textContent='Game statistics could not be retrieved. Check the Daily Ledger for available details.';}
},true);
// Resolve confirmed tipoff and broadcasts by ESPN event ID; never invent missing times/networks.
// Use the same published school calendars as Team Desks, then ESPN by exact event ID.
async function hydrateConferenceTipoffs(){
 const cards=[...document.querySelectorAll('.slt-conference-game .slt-fixture-meta')];
 const eventIds=new Set(cards.map(x=>x.dataset.fixtureEvent).filter(Boolean));
 const gameById=new Map();
 const addEvent=e=>{if(e?.id&&eventIds.has(String(e.id)))gameById.set(String(e.id),e);};
 const days=[...new Set(cards.map(x=>x.dataset.fixtureDay).filter(Boolean))];
 await Promise.all(days.map(async day=>{
  const feed=await get('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=1000&dates='+day.replaceAll('-',''));
  (feed?.events||[]).forEach(addEvent);
 }));
 // School calendars are the primary site source. Check them for missing time/TV.
 const calendarIds=[...new Set((schedule?.games||[]).filter(g=>eventIds.has(String(g.id||'').replace(/^espn:/,''))).flatMap(g=>gid(g)).map(id=>ids.get(id)).filter(Boolean))];
 await Promise.all(calendarIds.map(async eid=>{
  const local=await get('data/mbb-schedules-2026-27/'+encodeURIComponent(eid)+'.json');
  const localEvents=local?.events||[];
  for(const e of localEvents){
   const id=String(e.id||'');if(!eventIds.has(id))continue;
   const previous=gameById.get(id);
   if(!previous||e.official_time||e.competitions?.[0]?.broadcasts?.length)gameById.set(id,{...previous,...e});
  }
 }));
 // If a published school calendar lacks a needed field, check the live team feed.
 const unresolved=()=>cards.filter(el=>{
  const e=gameById.get(el.dataset.fixtureEvent),c=e?.competitions?.[0]||{};
  const hasTime=Boolean(e?.official_time||e?.date&&e.date.includes('T')&&!e?.official_time_tba);
  return !hasTime||!(c.broadcasts?.length||e?.broadcasts?.length||c.geoBroadcasts?.length);
 });
 if(unresolved().length){
  await Promise.all(calendarIds.map(async eid=>{
   const feed=await get('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/'+encodeURIComponent(eid)+'/schedule?season=2027&limit=400');
   for(const e of feed?.events||[]){
    const id=String(e.id||'');if(!eventIds.has(id))continue;
    const original=gameById.get(id)||{};
    const oc=original.competitions?.[0]||{},nc=e.competitions?.[0]||{};
    gameById.set(id,{...original,...e,official_time:original.official_time||e.official_time,competitions:[{...oc,...nc,broadcasts:nc.broadcasts?.length?nc.broadcasts:oc.broadcasts,geoBroadcasts:nc.geoBroadcasts?.length?nc.geoBroadcasts:oc.geoBroadcasts}]});
   }
  }));
 }
 for(const el of cards){
  const e=gameById.get(el.dataset.fixtureEvent);if(!e)continue;
  const time=el.querySelector('.slt-fixture-tipoff'),tv=el.querySelector('.slt-fixture-network');
  if(e.official_time&&!e.official_time_tba)time.textContent=String(e.official_time);
  else if(e.date&&e.date.includes('T')&&!e.official_time_tba&&e.timeValid!==false&&Number.isFinite(+new Date(e.date)))
   time.textContent=new Date(e.date).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})+' ET';
  const c=e.competitions?.[0]||{};
  const nets=[...(c.broadcasts||[]),...(e.broadcasts||[]),...(c.geoBroadcasts||[])].flatMap(b=>[...(b.names||[]),b.name,b.media?.shortName,b.media?.name].filter(Boolean));
  if(nets.length)tv.textContent=[...new Set(nets)].join(' / ');
 }
}
const ncaaByESPN=new Map((cross?.teams||[]).map(t=>[String(t.espn_id),t.id]));
function fitLedgerFrame(frame){
 let observer;
 frame.addEventListener('load',()=>{
  observer?.disconnect();
  const shell=frame.contentDocument?.querySelector('.sl-shell');
  if(!shell)return;
  const resize=()=>{frame.style.height=Math.ceil(shell.getBoundingClientRect().height)+'px';};
  observer=new ResizeObserver(resize);
  observer.observe(shell);
  resize();
 });
 frame.src='ncaam-slate.html?gender=men&embed=hub';
}
function stories(team=null,conference=null){
 const teamHeadline=a=>a.category!=='CFB'&&!/\b(?:all time basketball recruits|basketball scholarship distribution|basketball (?:visits|offers|commits|prospects) in|football roster)\b/i.test(a.title||'');
 const curated=(team&&teamNews?.team_id===team.team_id)?teamNews.articles||[]:[];
 const conferenceCurated=conference==='Big Ten'?(bigTenNews?.articles||[]):[];
 const list=[...curated,...conferenceCurated,...(news?.articles||[]),...(wire?.articles||[]),...(archiveNews?.articles||[])].filter(a=>a.category!=='WBB'&&a.title&&url(a.url)&&(!team||teamHeadline(a))&&(curated.includes(a)||conferenceCurated.includes(a)||/college basketball|ncaa basketball|march madness|ncaam|men.s basketball/i.test([a.title,a.summary,a.category].join(' '))||a.category==='MBB'));
 const seen=new Set(),headlines=new Set();let filtered=list.sort((a,b)=>(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0)).filter(a=>{const key=String(a.title).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();if(seen.has(a.url)||headlines.has(key))return false;seen.add(a.url);headlines.add(key);return true;});
 if(team||conference){const names=team?[team.team,...((cross?.teams||[]).find(t=>t.id===team.team_id)?.espn_name?[cross.teams.find(t=>t.id===team.team_id).espn_name]:[])]:teams.filter(t=>t.conference===conference).map(t=>t.team);filtered=filtered.filter(a=>curated.includes(a)||conferenceCurated.includes(a)||names.some(n=>String(a.title||'').toLowerCase().includes(n.toLowerCase()))||(conference==='Big Ten'&&/\bbig ten\b|\bb1g\b|\bpenn state\b|\bohio state\b|\bmichigan state\b|\bboilermakers\b|\bhoosiers\b|\bbruins\b|\bspartans\b/i.test(a.title||''))).filter(a=>!conference||!/ex[- ](?:purdue|michigan|indiana|ucla|illinois|wisconsin|iowa|nebraska|rutgers|maryland|oregon|washington|northwestern|penn state|usc) (?:star|player)|former (?:purdue|michigan|indiana|ucla|illinois) (?:star|player)/i.test(a.title||''));}
 return filtered.length?filtered.slice(0,team||conference?12:9).map((a,i)=>'<article class="story '+(!i?'lead':'')+'">'+(!i&&url(a.image_url)?'<img class="story-img" alt="" loading="lazy" src="'+url(a.image_url)+'">':'')+'<div class="source">'+esc(a.source||'Reporting')+' · '+when(a.published_at)+'</div><h3><a href="'+url(a.url)+'" target="_blank" rel="noopener">'+esc(a.title)+'</a></h3>'+(i<3&&a.summary?'<p>'+esc(a.summary.slice(0,210))+'</p>':'')+'</article>').join(''):empty(team||conference?'No matching stories in the current reporting feed.':'No current attributed basketball stories were returned. Last successful stories will remain when a feed fails.');
}
function standings(c,compact=false){const list=teams.filter(t=>t.conference===c);const cw=t=>t.conference_wins||0,cl=t=>t.conference_losses||0,ow=t=>t.overall_wins??t.wins??0,ol=t=>t.overall_losses??t.losses??0;
 const completedGames=games.filter(g=>{const [h,a]=gid(g);return h&&a&&g.home_score!=null&&g.away_score!=null&&Number.isFinite(+g.home_score)&&Number.isFinite(+g.away_score)&&+g.home_score!==+g.away_score;});
 const ppgFor=t=>{
  const played=completedGames.filter(g=>gid(g).includes(t.team_id));
  return played.length?number(played.reduce((sum,g)=>sum+Number(gid(g)[0]===t.team_id?g.home_score:g.away_score),0)/played.length,1):'—';
 };
 const streakFor=t=>{
  const played=completedGames.filter(g=>gid(g).includes(t.team_id)).sort((a,b)=>Date.parse(b.date||b.start_time||0)-Date.parse(a.date||a.start_time||0));
  if(!played.length)return '—';
  const result=g=>{const [h]=gid(g);return ((h===t.team_id?+g.home_score:+g.away_score)>(h===t.team_id?+g.away_score:+g.home_score))?'W':'L';};
  const kind=result(played[0]);let count=0;for(const g of played){if(result(g)!==kind)break;count++;}
  return kind+count;
 };
 const leader=()=>list[0];
 const gamesBehind=t=>!conferencePlayed?'—':((cw(leader())-cw(t))+(cl(t)-cl(leader())))/2;
 const formatGB=t=>{const value=gamesBehind(t);return value==='—'?'—':value===0?'—':Number.isInteger(value)?String(value):value.toFixed(1);};
 const conferencePlayed=list.some(t=>cw(t)+cl(t)>0);
 const ratio=(w,l)=>w+l?w/(w+l):0;
 const compareRecord=(a,b,conf)=>{const w=conf?cw:ow,l=conf?cl:ol;return ratio(w(b),l(b))-ratio(w(a),l(a))||w(b)-w(a)||l(a)-l(b)};
 const compared=(a,b)=>(conferencePlayed?compareRecord(a,b,true):0)||
  compareRecord(a,b,false)||Number(b.elo||0)-Number(a.elo||0);
 list.sort((a,b)=>compared(a,b)||a.team.localeCompare(b.team));if(compact)return '<div class="table-wrap"><table class="compact-conference-table"><thead><tr><th>Team</th><th>Conf</th><th>Overall</th><th>RETRO</th></tr></thead><tbody>'+list.map(t=>'<tr><td>'+name(t)+'</td><td>'+(t.conference_wins||0)+'–'+(t.conference_losses||0)+'</td><td>'+rec(t)+'</td><td>'+number(t.elo,0)+'</td></tr>').join('')+'</tbody></table></div>';return '<div class="conference-ledger-scroll"><table class="conference-ledger"><colgroup><col class="ledger-place-col"><col class="ledger-team-col"><col class="ledger-conf-col"><col class="ledger-conf-pct-col"><col class="ledger-gb-col"><col class="ledger-overall-col"><col class="ledger-overall-pct-col"><col class="ledger-streak-col"><col class="ledger-retro-col"><col class="ledger-projection-col"><col class="ledger-ppg-col"></colgroup><thead><tr><th>Place*</th><th>University</th><th>Conference</th><th>Conf. PCT</th><th>GB</th><th>Overall</th><th>Overall PCT</th><th>Streak</th><th>RETRO</th><th>Projected NCAA seed</th><th>PPG</th></tr></thead><tbody>'+list.map(t=>{const place=1+list.filter(x=>compared(x,t)<0).length,tied=list.filter(x=>compared(x,t)===0).length>1;return '<tr><td><span class="ledger-place">'+(tied?'T':'')+place+'</span></td><td class="ledger-university">'+name(t)+'</td><td>'+(t.conference_wins||0)+'–'+(t.conference_losses||0)+'</td><td class="ledger-pct">'+(cw(t)+cl(t)?ratio(cw(t),cl(t)).toFixed(3).replace(/^0/,'') :'—')+'</td><td class="ledger-gb">'+formatGB(t)+'</td><td>'+rec(t)+'</td><td class="ledger-pct">'+(ow(t)+ol(t)?ratio(ow(t),ol(t)).toFixed(3).replace(/^0/,'') :'—')+'</td><td class="ledger-streak">'+streakFor(t)+'</td><td class="ledger-retro"><span class="ledger-retro-value">'+number(t.elo,0)+'</span><span class="ledger-retro-rank">('+(retroPreseason?'T-1':(Number.isFinite(Number(t.rank))&&Number(t.rank)>0?'#'+t.rank:'—'))+')</span></td><td class="ledger-projection">'+esc(seedFor(t))+'</td><td class="ledger-ppg">'+ppgFor(t)+'</td></tr>';}).join('')+'</tbody></table></div><p class="note victorian-seed-note">*Conference record determines the order once league play begins. Overall record breaks conference ties and sets the order before league play. RETRO breaks equal records. GB = conference games behind the leader; PPG = points per game from verified finals; streak uses verified final-game results. A dash indicates no confirmed data. Projected NCAA seeds are model forecasts, not earned conference-tournament seeds.</p>';}
function directory(q='',pageIndex=0){return teams.filter(t=>[t.team,t.conference].join(' ').toLowerCase().includes(q.toLowerCase())).slice(pageIndex*24,pageIndex*24+24).map(t=>'<a href="'+teamURL(t)+'"><span class="team-name">'+logo(t)+esc(t.team)+'</span><small>'+esc(t.conference)+' · '+(live?'RETRO #'+t.rank:'Unranked preseason')+' · '+number(t.elo,0)+'</small></a>').join('')||empty('No matching teams.');}
let externalTop25=null;
get('data/mbb-external-top25.json').then(d=>{if(d&&d.season==='2026-27'){externalTop25=d;const active=document.querySelector('[data-poll].active');if(active&&['net','kenpom'].includes(active.dataset.poll)&&$('#poll-table'))$('#poll-table').innerHTML=rankingTop25(active.dataset.poll);}});
function rankingTop25(which){
 if(which==='retro'){
  if(!live)return '<p class="note">RETRO · '+(retroPreseason?'all 365 teams start at 1500 · no pregame strength rankings':'verified rating feed unavailable')+'</p>'+preseasonPowerboard();
  const ordered=[...teams].sort((a,b)=>Number(b.elo)-Number(a.elo)||a.team.localeCompare(b.team)).slice(0,25);
  return '<p class="note">RETRO · independent 1500-start Elo · verified games only</p>'+ordered.map(t=>'<div class="rank-row"><span class="rank">'+(t.rank??'—')+'</span>'+name(t)+'<span class="rank-score">'+number(t.elo,0)+'</span></div>').join('');
 }
 if(which==='net'||which==='kenpom'){
  const info=externalTop25?.[which],label=which==='net'?'NCAA NET':'KenPom',source=which==='net'?'https://www.ncaa.com/rankings/basketball-men/d1/ncaa-mens-basketball-net-rankings':'https://kenpom.com/index.php?y=2027';
  const records=info?.season==='2026-27'&&info?.status==='published'&&Array.isArray(info.rankings)&&info.rankings.length===25?info.rankings:[];
  const cite='<p class="note">'+esc(label)+' · '+(records.length?'Source checked '+esc(info.source_date||(info.retrieved_at||'').slice(0,10)):'2026–27 rankings not yet available in verified feed')+' · <a href="'+source+'" target="_blank" rel="noopener noreferrer">Source ↗</a></p>';
  if(!records.length)return cite+'<p>'+ (which==='net'?'The NCAA has not released the 2026–27 NET rankings yet.':'KenPom is awaiting a successful verified daily source refresh.')+'</p>';
  const normalize=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  return cite+records.map(x=>{const q=normalize(x.team);const t=teams.find(t=>normalize(t.team)===q)||teams.find(t=>{const c=(cross?.teams||[]).find(z=>z.id===t.team_id);return c&&(normalize(c.name)===q||normalize(c.espn_name).startsWith(q));});return '<div class="rank-row"><span class="rank">'+x.rank+'</span>'+(t?name(t):'<strong>'+esc(x.team)+'</strong>')+'<span></span></div>';}).join('');
 }
 return poll(which);
}
function poll(which='ap'){const rows=polls?.polls?.[which]?.rankings||[];return rows.length?'<div class="note">Poll dated '+esc(polls.as_of)+' · <a href="'+url(polls.polls[which].source_url)+'">Source ↗</a></div>'+rows.map(x=>{const normalize=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');const pollAlias={'michiganstate':'michiganst','iowastate':'iowast','stjohns':'stjohnsny','usc':'southerncalifornia','connecticut':'uconn','brighamyoung':'byu','miamifl':'miamifl','olemiss':'mississippi','pitt':'pittsburgh'};const q=normalize(x.team);const target=pollAlias[q]||q;const t=teams.find(t=>normalize(t.team)===q)||teams.find(t=>normalize(t.team)===target)||teams.find(t=>{const c=(cross?.teams||[]).find(z=>z.id===t.team_id);return c&&(normalize(c.name)===q||normalize(c.name)===target||normalize(c.espn_name).startsWith(q)||normalize(c.espn_name).startsWith(target));});return '<div class="rank-row"><span class="rank">'+x.rank+'</span>'+(t?name(t):'<strong>'+esc(x.team)+'</strong>')+'<span></span></div>';}).join(''):empty('This poll is not available.');}
function featuredRatings(){
 if(!live&&!retroPreseason)return '<div class="hero-slate"><div class="hero-slate-dash">RETRO / SOURCE CHECK</div><p>The clean-slate RETRO rating feed is not currently verified. No power order is displayed.</p><small>Historical records are not a substitute for current ratings.</small></div>';
 if(!live)return '<div class="hero-slate"><div class="hero-slate-dash">RETRO / SEASON ZERO</div>'+
  '<div class="hero-slate-number"><strong>365</strong><span>PROGRAMS</span><strong>1500</strong><span>STARTING ELO</span></div>'+
  '<p>Every program starts level. No preseason strength rankings, carryover ratings or alphabetical leaders.</p>'+
  '<small>Verified final scores establish the first independent RETRO standings.</small></div>';
 const leaders=[...teams].sort((a,b)=>Number(b.elo)-Number(a.elo)||a.team.localeCompare(b.team)).slice(0,4);
 return '<div class="hero-rated-caption">RETRO RATINGS · VERIFIED FINALS</div>'+
  leaders.map(t=>'<a class="hero-team" href="'+teamURL(t)+'">'+logo(t,'featured')+
   '<strong>'+number(t.elo,0)+'</strong><small>'+(t.rank==null?'ELO':('#'+t.rank))+' '+esc(t.team)+'</small></a>').join('');
}
function preseasonPowerboard(){if(!retroPreseason)return '<div class="mbb-clean-slate"><span>RATING DATA NOT VERIFIED</span><p>The clean-slate RETRO feed is unavailable. Power rankings are withheld until verification.</p></div>';
 return '<div class="mbb-clean-slate"><span>ALL 365 TEAMS TIED</span>'+
 '<strong>1500</strong><p>Ratings begin equal. The first power rankings will follow verified final scores.</p>'+
 '<a href="ncaam-elo.html">Explore methodology and all schools →</a></div>';}
function conferenceLeaderText(members){
 if(!members.length)return 'No member schools verified';
 const ordered=[...members].sort((a,b)=>Number(b.elo)-Number(a.elo)||a.team.localeCompare(b.team));
 const best=ordered[0],n=ordered.filter(t=>Number(t.elo)===Number(best.elo)).length;
 if(!live)return retroPreseason?'Every team begins at 1500 Elo':'RETRO power order not verified';
 if(n>1)return n+' schools tied for the Elo lead at '+number(best.elo,0);
 return 'RETRO Elo leader: '+best.team+' ('+number(best.elo,0)+')';
}
const directoryView=location.pathname.endsWith('/college-basketball.html');
const directoryAliases=new Map((cross?.teams||[]).map(t=>[String(t.id),[t.name,t.espn_name]]));
const searchWords=value=>String(value||'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase()
 .replace(/[‘’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function directoryTeamPill(t){
 const logoArt=logo(t,'score');
 const art=String(logoArt).match(/\bdata-watermark-art=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&')||'';
 const watermark=/^(?:assets\/|https:\/\/)[^\s<>"']+$/i.test(art)?
  '<img class="cbb-team-pill-watermark" src="'+esc(art)+'" alt="" aria-hidden="true" loading="lazy">':'';
 const color=window.MBBLogos.colorForESPN(ids.get(t.team_id))?.primary;
 const school=/^#[0-9a-f]{6}$/i.test(color||'')?color:'#425671';
 const rank=live&&Number.isInteger(t.rank)&&t.rank>0&&t.rank<=365?t.rank:null;
 const tier=window.SLTSportsScorebug?.retroRankTier?.(rank);
 const rankText=rank?(retroTies.get(rank)>1?'T-':'#')+rank:'—';
 const rating=live||retroPreseason?number(t.elo):'—';
 const retro='<span class="cbb-team-pill-retro"><span>RETRO</span>'+
  '<b class="cbb-team-pill-rank"'+(tier?' data-retro-tier="'+tier+'"':'')+' title="National RETRO rank">'+esc(rankText)+'</b>'+
  '<span class="cbb-team-pill-rating" title="RETRO rating">'+esc(rating)+'</span></span>';
 const marks=window.SLTConferenceMarks, mark=marks?.lookup(t.conference);
 const conference=t.conference?'<a class="cbb-team-pill-conference" href="'+esc(confURL(marks?.key(t.conference)||t.conference))+'" title="'+esc(mark?.name||t.conference)+' standings" aria-label="Open '+esc(mark?.name||t.conference)+' standings">'+
  (mark?'<img class="cbb-team-pill-conference-mark" src="'+esc(mark.url)+'" alt="" loading="lazy">':'')+
  '<b data-team-pill-fallback>'+esc(marks?.buttonLabel(t.conference)||t.conference)+'</b></a>':'';
 return '<article class="cbb-team-pill" style="--team-pill-color:'+school+'">'+watermark+
  '<a class="cbb-team-pill-school" href="'+esc(teamURL(t))+'"><span class="cbb-team-pill-crest">'+logoArt+'</span>'+
  '<span class="cbb-team-pill-identity"><strong class="cbb-team-pill-name">'+esc(t.team)+'</strong>'+retro+'</span></a>'+conference+'</article>';
}
function renderTeamDirectory(){
 if(!$('#team-conference')){
  document.body.classList.add('cbb-directory-view');
  $('#app').innerHTML='<section class="panel" id="teams" aria-labelledby="teams-heading"><div class="cbb-directory-heading">'+
   '<div><p class="eyebrow">Men’s Division I · 2026–27</p><h1 id="teams-heading">Find a team</h1></div>'+
   '<a href="ncaam-slate.html?gender=men">Open Daily Ledger →</a></div>'+
   '<div class="cbb-directory-controls"><label for="team-search">School or nickname<input id="team-search" class="input" type="search" placeholder="e.g. Indiana or Hoosiers"></label>'+
   '<label for="team-conference">Conference<select id="team-conference"><option value="">All conferences</option>'+
   confs.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('')+'</select></label>'+
   '<button id="team-clear" type="button" disabled>Clear filters</button></div>'+
   '<div class="cbb-directory-pagination"><p id="teams-page" role="status" aria-atomic="true"></p>'+
   '<div class="cbb-directory-page-actions"><button id="team-directory-view" type="button" aria-controls="team-directory"></button>'+
   '<div id="teams-pagination" role="group" aria-label="Team results pages"><button id="teams-prev" type="button">Previous</button>'+
   '<button id="teams-next" type="button">Next</button></div></div></div><div id="team-directory" class="directory"></div></section>';
  $('#team-directory').addEventListener('load',event=>{
   const img=event.target;
   if(!img.matches?.('.cbb-team-pill-conference-mark'))return;
   img.dataset.ready='true';
   const fallback=img.parentElement.querySelector('[data-team-pill-fallback]');
   if(fallback)fallback.hidden=true;
  },true);
  $('#team-directory').addEventListener('error',event=>{
   const img=event.target;
   if(!img.matches?.('.cbb-team-pill-conference-mark'))return;
   img.hidden=true;
   const fallback=img.parentElement.querySelector('[data-team-pill-fallback]');
   if(fallback)fallback.hidden=false;
  },true);
  $('#team-search').oninput=()=>{teamDirectoryPage=0;renderTeamDirectory()};
  $('#team-conference').onchange=()=>{teamDirectoryPage=0;renderTeamDirectory()};
  $('#team-clear').onclick=()=>{
   $('#team-search').value='';$('#team-conference').value='';
   teamDirectoryPage=0;renderTeamDirectory();$('#team-search').focus();
  };
  $('#team-directory-view').onclick=()=>{
   teamDirectoryBrowseAll=!teamDirectoryBrowseAll;
   $('#team-search').value='';$('#team-conference').value='';
   teamDirectoryPage=0;renderTeamDirectory();
  };
  $('#teams-prev').onclick=()=>{teamDirectoryPage--;renderTeamDirectory()};
  $('#teams-next').onclick=()=>{teamDirectoryPage++;renderTeamDirectory()};
 }
 const raw=$('#team-search').value, conference=$('#team-conference').value;
 const query=searchWords(raw), terms=query.split(' ').filter(Boolean);
 const top25=!teamDirectoryBrowseAll&&!query&&!conference;
 const eligibleRank=t=>Number.isInteger(t.rank)&&t.rank>=1&&t.rank<=25;
 const filtered=top25?(live?teams.filter(eligibleRank).sort((a,b)=>a.rank-b.rank||a.team.localeCompare(b.team)):[]):teams.filter(t=>{
  if(conference&&t.conference!==conference)return false;
  const text=searchWords([t.team,t.conference,...(directoryAliases.get(String(t.team_id))||[])].join(' '));
  return terms.every(word=>text.includes(word))||
   (query.length>=2&&text.replaceAll(' ','').includes(query.replaceAll(' ','')));
 }).sort((a,b)=>a.team.localeCompare(b.team));
 // Show the complete ranked field at once, including any schools tied at #25.
 const size=top25?Math.max(25,filtered.length):24,pages=Math.max(1,Math.ceil(filtered.length/size));
 teamDirectoryPage=Math.max(0,Math.min(teamDirectoryPage,pages-1));
 const start=teamDirectoryPage*size,visible=filtered.slice(start,start+size);
 $('#team-directory').innerHTML=visible.map(directoryTeamPill).join('')||
  empty(top25?'Verified RETRO ranks are not available. Browse all teams or use the filters.':
   'No matching teams. Try another school, nickname, or conference.');
 $('#team-directory-view').textContent=teamDirectoryBrowseAll?'Back to RETRO Top 25':'Browse all '+teams.length+' teams';
 $('#teams-prev').disabled=teamDirectoryPage===0;
 $('#teams-next').disabled=teamDirectoryPage>=pages-1;
 $('#teams-pagination').hidden=pages===1;
 $('#team-clear').disabled=!raw&&!conference;
 $('#teams-page').textContent=top25?'RETRO Top 25':filtered.length?'Showing '+(start+1)+'–'+(start+visible.length)+' of '+filtered.length+
  (filtered.length===1?' team':' teams'):'No teams found';
}
let teamDirectoryPage=0,teamDirectoryBrowseAll=false;
function home(){
 if(directoryView){renderTeamDirectory();return;}
 $('#app').innerHTML='<div class="hero"><div class="hero-intro"><div class="eyebrow">MEN’S DIVISION I · 2026–27</div>'+
'<h1>College basketball</h1><p>Scores, standings and independent ratings for every Division I program.</p>'+
'<a class="cta" href="ncaam-tournament.html">Bracket watch →</a></div>'+
'<div class="hero-facts"><div><strong>365</strong><span>PROGRAMS</span></div>'+
'<div><strong>'+(live?number(data.games_played||0,0):'1500')+'</strong><span>'+(live?'VERIFIED FINALS':'ELO BASELINE')+'</span></div></div></div>'+
'<div class="grid"><div class="column"><section class="panel">'+header('The national conversation','Across the Sport')+'<div id="news-list">'+stories()+'</div></section></div><div class="column"><section class="panel teal">'+header('Independent strength ratings',ratingMethod+' Power Board','ncaam-elo.html','All 365 →')+(live?rankRows(teams.slice(0,12)):preseasonPowerboard())+'<p class="note">2026–27 RETRO begins with every program at 1500. No previous-season or roster-strength carryover. Ratings change only through verified completed games.</p></section><section class="panel orange">'+header('The road to Detroit','Bracket Watch','ncaam-tournament.html')+'<div class="metrics">'+metric(76,'Projected field')+metric(32,'Automatic bids')+metric(44,'At-large bids')+metric(12,'Opening games')+'</div><p>First-round pairings, regional seed lines, opening-round paths and projected host sites.</p><p class="note">All 365 programs begin at 1500 under the clean-slate RETRO policy. Any preseason field order is provisional, not a demonstrated strength ranking.</p></section><section class="panel">'+header('National polls','The Top 25')+'<div class="tabs"><button data-poll="ap" class="active">AP</button><button data-poll="coaches">Coaches</button><button data-poll="retro">RETRO</button><button data-poll="net">NCAA NET</button><button data-poll="kenpom">KenPom</button></div><div id="poll-table">'+rankingTop25('ap')+'</div></section></div><div class="column"><section class="panel">'+header('Every league. Every race.','Conference Standings')+'<select id="conf-pick" aria-label="Conference">'+confs.map(c=>'<option '+(c==='Big Ten'?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select><div id="conf-table">'+standings('Big Ten',true)+'</div><a id="conf-link" href="'+confURL('Big Ten')+'">Open conference desk →</a></section><section class="panel teal">'+header('The scouting notebook','Know the Players','ncaam-players.html')+'<p>Scoring, rebounds, assists, steals, blocks and shooting. Browse 5,011 observed player-season records.</p><span class="archive-label">2025–26 STAT ARCHIVE</span><p class="note">Current rosters appear on team desks. Historical production is labeled by season.</p></section></div></div><section class="panel" id="teams">'+header('Your colors. Your campus.','Every Team Has a Desk')+'<input id="team-search" class="input" type="search" placeholder="Find a team or conference…" aria-label="Find team or conference"><div id="team-directory" class="directory">'+directory()+'</div><div class="tabs" style="margin-top:15px"><button id="teams-prev">Previous</button><span id="teams-page" class="note"></span><button id="teams-next">Next</button></div></section>';
 if(!$('#home-ledger')){
  const frame=document.createElement('iframe');
  frame.id='home-ledger';
  frame.title='Daily Ledger and Recent Finals';
  const desk=document.createElement('section');
  desk.id='home-score-desk';
  desk.setAttribute('aria-label',frame.title);
  desk.append(frame);
  $('#app').before(desk);
  fitLedgerFrame(frame);
 }
 $('#conf-pick').onchange=e=>{$('#conf-table').innerHTML=standings(e.target.value,true);$('#conf-link').href=confURL(e.target.value)};
 let directoryPage=0;const showDirectory=()=>{const q=$('#team-search').value;const count=teams.filter(t=>[t.team,t.conference].join(' ').toLowerCase().includes(q.toLowerCase())).length;$('#team-directory').innerHTML=directory(q,directoryPage);$('#teams-prev').disabled=directoryPage===0;$('#teams-next').disabled=(directoryPage+1)*24>=count;$('#teams-page').textContent=count+' teams · Page '+(directoryPage+1)+' of '+Math.max(1,Math.ceil(count/24));};$('#team-search').oninput=()=>{directoryPage=0;showDirectory()};$('#teams-prev').onclick=()=>{directoryPage--;showDirectory()};$('#teams-next').onclick=()=>{directoryPage++;showDirectory()};showDirectory();
 document.querySelectorAll('[data-poll]').forEach(b=>b.onclick=()=>{$('#poll-table').innerHTML=rankingTop25(b.dataset.poll);document.querySelectorAll('[data-poll]').forEach(x=>x.classList.toggle('active',x===b))});
}
function conference(){const c=params.get('conference');if(!c){$('#app').innerHTML='<div class="eyebrow">From opening night to the automatic bid</div><h1>The conference desks.</h1><p>Standings, programs, schedules, projected seed order and the latest reporting for every league.</p><div class="conf-grid di-conference-grid">'+confs.map(c=>{const members=teams.filter(t=>t.conference===c);return '<a class="conf-card" href="'+confURL(c)+'">'+(window.SLTConferenceMarks?.directoryBadge?.(c)||'')+'<div class="eyebrow">'+members.length+' programs</div><h3>'+esc(c)+'</h3><div class="logos">'+members.slice(0,5).map(logo).join('')+'</div><small>'+esc(conferenceLeaderText(members))+' →</small></a>';}).join('')+'</div>';return;}
 const matched=confs.find(name=>window.SLTConferenceMarks?.key(name)===window.SLTConferenceMarks?.key(c));
 if(matched&&matched!==c){params.set("conference",matched);conference();return;}
 if(!confs.includes(c)){ $('#app').innerHTML=empty('Conference not found. Please choose one from the conference directory.');return;}
 const members=teams.filter(t=>t.conference===c);
 let upcoming=(schedule?.games||[])
  .filter(g=>easternGameDay(g.date||g.start_time)>=today()&&gid(g).some(id=>teamMap.get(id)?.conference===c))
  .sort((a,b)=>String(a.date||a.start_time).localeCompare(String(b.date||b.start_time)));
 const upcomingDates=[...new Set(upcoming.map(g=>easternGameDay(g.date||g.start_time)))].filter(Boolean);
 const selectedDay=upcomingDates[0]||today();
 const dayGames=day=>upcoming.filter(g=>easternGameDay(g.date||g.start_time)===day);
 const dayMarkup=day=>{const games=dayGames(day);return games.length?games.map(g=>conferenceScoreCard(g)).join(''):empty('No conference games on this date. Choose another date.');};
 const calendar='<div class="slt-game-day-picker"><label for="conference-game-day">Games for</label><input id="conference-game-day" type="date" value="'+selectedDay+'" min="'+today()+'" aria-label="Choose conference game date"></div><div id="conference-day-games">'+dayMarkup(selectedDay)+'</div>';
 document.body.dataset.conference=c==='Big Ten'?'big-ten':c==='Pac-12'?'pac-12':'other';
 const bigTen=c==='Big Ten';
 const schoolStrip=bigTen?'<nav class="big-ten-schools" aria-label="Big Ten team desks">'+members.slice().sort((a,b)=>a.team.localeCompare(b.team)).map(t=>'<a href="'+teamURL(t)+'" title="'+esc(t.team)+'" aria-label="'+esc(t.team)+' team desk">'+logo(t)+'</a>').join('')+'</nav>':'';
 document.title=c+' Basketball | The Sporting Life & Times';
 $('#app').innerHTML='<div class="conference-identity"><div class="conference-identity-main">'+(window.SLTConferenceMarks?.header(c)||'')+'<div class="conference-nameplate"><p>Men’s Basketball · 2026–27</p><h1>'+esc(c)+(c.endsWith('Conference')?'':' Conference')+'</h1></div></div><div class="conference-identity-meta"><span>'+members.length+' member schools</span><span>Conference leader: '+esc((members.slice().sort((a,b)=>(b.conference_wins||0)-(a.conference_wins||0)||(a.conference_losses||0)-(b.conference_losses||0)||(b.elo||0)-(a.elo||0))[0]||{}).team||'To be determined')+'</span>'+(c==='Big Ten'?'<span>Championship · March 9–14, 2027</span>':'')+'</div></div>'+schoolStrip+'<div class="metrics">'+metric(members.length,'Programs')+metric(number(members.reduce((a,t)=>a+t.elo,0)/members.length,0),'Average Elo')+metric(members.filter(t=>projection?.selected.some(x=>x.team_id===t.team_id)).length,'Projected NCAA bids')+metric(members.reduce((a,t)=>a+(t.conference_wins||0),0),'Conference finals')+'</div><section class="panel victorian-seed-order victorian-unified-ledger"><div class="victorian-seed-crown" aria-hidden="true">❦ &nbsp; '+(bigTen?'THE BIG TEN REGISTER':'THE CONFERENCE REGISTER')+' &nbsp; ❦</div>'+header('The conference race',bigTen?'Big Ten Standings':'Current & Projected Standings')+standings(c)+'</section><div class="grid two conference-editorial-row"><div class="column"><section class="panel conference-news-edition">'+header(bigTen?'Around the eighteen':'The league notebook',bigTen?'Big Ten Notebook':'Conference News')+stories(null,c)+'</section></div><div class="column"><section class="panel teal">'+header(bigTen?'The Big Ten game book':'Next on the schedule','Upcoming Games')+calendar+'</section></div></div><div id="conference-impact"></div>';
 window.SLTConferenceImpact?.mount($('#conference-impact'),members,'men',ids);
 const batch=members.map(t=>ids.get(t.team_id)).filter(Boolean);
 const existing=new Set(upcoming.map(g=>[easternGameDay(g.date||g.start_time),...gid(g).sort()].join('|')));
 const finalKeys=new Set(games.map(g=>[easternGameDay(g.date||g.start_time),...gid(g).sort()].join('|')));
 upcoming=upcoming.filter(g=>!finalKeys.has([easternGameDay(g.date||g.start_time),...gid(g).sort()].join('|')));
 Promise.all(batch.map(id=>get('data/mbb-schedules-2026-27/'+encodeURIComponent(id)+'.json'))).then(docs=>{
  const host=$('#conference-day-games'),input=$('#conference-game-day');
  if(!host||!input||params.get('conference')!==c)return;
  for(const doc of docs)for(const event of doc?.events||[]){
   const day=easternGameDay(event.date);
   if(day<today()||event.status?.type?.completed||['in','post'].includes(event.status?.type?.state))continue;
   const contestants=event.competitions?.[0]?.competitors||[];
   const pick=side=>ncaaByESPN.get(String(contestants.find(t=>t.homeAway===side)?.team?.id));
   const home=pick('home'),away=pick('away');
   if(!home||!away||home===away)continue;
   const key=[day,...[home,away].sort()].join('|');
   if(existing.has(key)||finalKeys.has(key))continue;
   existing.add(key);
   upcoming.push({id:/^\d+$/.test(event.id)?'espn:'+event.id:event.id,date:day,home_id:home,away_id:away,
    source_url:event.school_source_url||doc.source_url, fixture:event});
  }
  if(input.value===selectedDay){
   const dates=upcoming.map(g=>easternGameDay(g.date||g.start_time)).sort();
   input.value=dates[0]||today();
  }
  host.innerHTML=dayMarkup(input.value);
  hydrateConferenceTipoffs();
 });
 const picker=document.getElementById('conference-game-day');
 if(picker)$('#conference-day-games').innerHTML=dayMarkup(picker.value);
 if(picker)picker.addEventListener('change',()=>{
  const host=document.getElementById('conference-day-games');
  if(host)host.innerHTML=dayMarkup(picker.value);
  hydrateConferenceTipoffs();
 });
 hydrateConferenceTipoffs();
}
function tournament(){if(!projection){$('#app').innerHTML=empty('The bracket could not be assembled from the current conference registry.');return;}
 const f=projection;
 const {regional,slotHTML,seedList}=window.SLTBracketWatch.render(f,name);
 const miles=n=>Number.isFinite(n)?number(n,0)+' mi':'Not verified';
 const topDetails=new Map((f.geographicReview?.topSeeds||[]).map(t=>[t.trueSeed,t]));
 const teamsBySeed=new Map(f.selected.map(t=>[t.trueSeed,t]));
 const venues=[...(f.firstWeekendReview?.pods||[])].sort((a,b)=>a.trueSeed-b.trueSeed);
 const finalFour=f.geographicReview?.semifinalPaths||[];
 const routeRows=venues.map(x=>{
  const t=teamsBySeed.get(x.trueSeed),top=topDetails.get(x.trueSeed);
  const teamColor=t&&window.MBBLogos.colorForESPN(ids.get(t.team_id))?.primary;
  const hue=/^#[0-9a-f]{6}$/i.test(teamColor||'')?' style="--geo-team:'+esc(teamColor)+'"':'';
  const regionalCity=(f.regionSites?.[x.region]||'').split(' · ')[0];
  const alternate=x.firstChoice&&x.site!==x.firstChoice;
  return '<li class="bracket-geo-pill"'+hue+'>'+
   '<span class="bracket-geo-rank"><span class="seed-sr-only">Overall seed </span>#'+esc(x.trueSeed)+'</span>'+
   '<div class="bracket-geo-team">'+(t?name(t):esc(x.team))+'</div>'+
   '<div class="bracket-geo-stop bracket-geo-stop--weekend"><div class="bracket-geo-stop-label">First weekend</div>'+
   '<strong>'+esc(x.site||'Site pending')+'</strong><span class="bracket-geo-foot">'+
    (x.arena?'<span>'+esc(x.arena)+'</span>':'')+'<span class="bracket-geo-mile">'+esc(miles(x.miles))+'</span></span>'+
   (alternate?'<small class="bracket-geo-alt">'+esc(x.firstChoice)+' unavailable in this bracket</small>':'')+'</div>'+
   '<span class="bracket-geo-arrow" aria-hidden="true">→</span>'+
   '<div class="bracket-geo-stop bracket-geo-stop--regional"><div class="bracket-geo-stop-label">Regional</div>'+
   '<strong>'+esc(x.region||'Region pending')+'</strong><span class="bracket-geo-foot">'+
   (regionalCity?'<span>'+esc(regionalCity)+'</span>':'')+
   (Number.isFinite(top?.miles)?'<span class="bracket-geo-mile">'+esc(miles(top.miles))+'</span>':'')+'</span></div></li>';
 }).join('');
 const details='<section class="panel bracket-geo" id="geography" aria-labelledby="bracket-geo-title"><header class="seed-section-heading">'+
  '<p class="seed-section-kicker">Campus to venue · 16 protected seeds</p><h2 id="bracket-geo-title">Geography audit</h2>'+
  '<p class="muted">First-weekend sites and regionals are separate decisions. We project the closest eligible choices for No. 1 overall unless another preference is known. Later seeds get the best remaining legal options. Distances are approximate and straight-line.</p></header>'+
  (routeRows?'<ol class="bracket-geo-list" role="list" aria-label="Projected routes in overall seed order">'+routeRows+'</ol>':
   '<p class="bracket-geo-empty" role="status">First-weekend sites are under review: no legal allocation was found with the current inputs.</p>')+
  '<footer class="bracket-geo-summary">'+(finalFour.length?'<p><strong>Projected semifinals</strong> '+
   finalFour.map(p=>'<span class="bracket-geo-summary-pill">'+esc(p.join(' vs. '))+'</span>').join('')+'</p>':'')+
  '<p><span class="bracket-geo-summary-pill">Campus locations: '+esc(f.geographicReview?.verifiedCampuses||0)+'/76</span>'+
  '<span class="bracket-geo-summary-pill">Venue data: '+esc(f.firstWeekendReview?.venueEvidenceAsOf||'unavailable')+'</span></p></footer></section>';
 $('#app').innerHTML='<header class="tournament-dek"><div class="eyebrow">2027 NCAA tournament · Men’s Division I</div><h1>Bracket Watch</h1>'+
 '<p>A projected 76-team field. The NCAA has not selected or seeded these teams.</p>'+
 '<dl class="tournament-numbers"><div><dt>Projected teams</dt><dd>76</dd></div><div><dt>Projected AQs</dt><dd>32</dd></div><div><dt>At-large bids</dt><dd>44</dd></div><div><dt>Opening-round games</dt><dd>12</dd></div></dl></header>'+
 '<p class="tournament-disclaimer"><strong>Editorial projection · '+esc(f.mode)+'.</strong> NCAA conference-separation and rematch checks are applied to verified results to date; eligibility and site assignments remain provisional. <a href="#method">Methodology</a>.</p>'+
 '<nav class="tournament-index" aria-label="Bracket sections"><a href="#field">Four regions</a><a href="#opening">Opening Round</a><a href="#s-curve">S-Curve 1–76</a><a href="#geography">Geography</a><a href="#bubble">Bubble</a><a href="#committee-vs-elo">Model comparison</a></nav><section class="panel" id="field">'+header('Projected first and second rounds','Regional bracket')+regional+'</section><section class="panel orange" id="opening">'+header('12 games for the last places in the field','Opening-round games')+'<p class="muted">Six automatic-qualifier games and six at-large games. Winners feed the corresponding seed line; no winner is assumed.</p><div class="opening-grid">'+f.opening.map(o=>'<div class="match"><small>'+esc(o.openingSite||'Site under review')+' · '+esc(o.openingDate||'Date under review')+' · '+o.bid+'</small>'+slotHTML({...o,teams:[o.teams[0]]})+slotHTML({...o,teams:[o.teams[1]]})+'<small>Winner → '+esc(o.region||'Regional assignment pending')+' #'+o.seed+' · '+esc(o.site?.city||'Site pending')+'</small></div>').join('')+'</div></section>' +seedList+details+'<section class="panel" id="bubble">'+header('Life on the cut line','The Bubble')+'<div class="bubble"><div class="bubble-box"><h3>Last four in</h3>'+rankRows(f.at.slice(-4))+'</div><div class="bubble-box out"><h3>First four out</h3>'+rankRows(f.bubble.slice(0,4))+'</div></div></section><section class="panel" id="method">'+header('The selection desk','What This Projection Uses')+'<p>The NCAA committee evaluates team résumés and votes on selection and seeding. There is no official formula that converts Elo or NET directly into a seed. Our current preseason field selects one projected representative per conference and 44 at-large teams using published RETRO strength.</p><p>Once verified games arrive, the experimental résumé view measures wins above a fixed Elo bubble benchmark, opponent strength and road wins. It is not a trained committee simulator. Official NET quadrants are withheld until a verified NET feed is available.</p><p>The bracket uses 76 teams, the lowest 12 projected automatic qualifiers and lowest 12 at-large teams in the opening round, four 16-slot regions, and shared sites for each four-team pod. Later-round winners are left open. Geography uses campus-to-venue mileage, with the overall No. 1 seed’s preference projected rather than assumed to be an announced choice. The field balances seed strength and conference separation; first-weekend groups are checked for venue eligibility, site capacity and Opening Round turnaround. This is not a fully rules-certified committee forecast.</p><details id="bracket-audit" open><summary>NCAA bracket compliance audit</summary><p><strong>'+((f.audit||[]).filter(a=>a.pass).length)+' / '+((f.audit||[]).length)+' automated checks passed</strong></p><table class="table"><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody>'+((f.audit||[]).map(a=>'<tr><td>'+esc(a.label)+'</td><td>'+ (a.pass?'PASS':'REVIEW')+'</td></tr>').join(''))+'</tbody></table>'+((f.meetingIssues||[]).length?'<div class="note"><strong>Matchups to review</strong><ul>'+f.meetingIssues.map(issue=>'<li>'+esc(issue)+'</li>').join('')+'</ul></div>':'<p class="note">No conference-placement or known early rematch conflicts found in the current projection.</p>')+((f.placementNotes||[]).length?'<div class="note"><strong>Placement notes</strong><ul>'+f.placementNotes.map(issue=>'<li>'+esc(issue)+'</li>').join('')+'</ul></div>':'')+'<p class="note">Checks apply to the current projected field and verified results to date, not future games or a full NCAA eligibility/site certification.</p></details><details><summary>Remaining certification</summary><p>Still required: current postseason eligibility audit, full conference tournament rules, committee-model validation, incomplete or disputed venue-use evidence, future regular-season and conference-tournament meetings, and exceptional two-line seed movements. Conference separation uses verified meetings to date; regional balance targets a six-point spread.</p></details><p><a href="https://www.ncaa.org/championships/march-madness/selections-101/division-i-mens-basketball-championship/" target="_blank" rel="noopener">NCAA selection and bracketing principles ↗</a> · <a href="https://www.ncaa.com/mens-final-four/future-info" target="_blank" rel="noopener">Official tournament sites ↗</a></p></section>';
 window.SLTBracketWatch.bind($('#app'));

}
let archive;
async function loadArchive(){if(!archive)archive=await get('data/mbb-newspaper-archive.json');return archive;}
let renderTeamProduction, refreshNextMeeting;
function marchResume(r){
 if(!r?.n)return '<p class="note">Awaiting verified regular-season results.</p>';
 return '<div class="cbb-form-stats">'+
  [['Experimental Elo WAB',(r.wab>0?'+':'')+number(r.wab,2)],['Benchmark wins',number(r.w-r.wab,2)],
   ['Opponent Elo',number(r.sos,0)],['Road wins',r.road]].map(([label,value])=>
    '<div class="cbb-form-stat"><small>'+label+'</small><strong>'+value+'</strong></div>').join('')+
  '</div><p class="note">'+r.w+' actual wins over '+r.n+' verified games. Elo WAB subtracts the expected wins of a 1650 RETRO team on the same schedule, using current opponent ratings.</p>';
}
async function teamPage(){const t=teamMap.get(params.get('team'))||teams.find(t=>t.team===params.get('team'));if(!t){$('#app').innerHTML=empty('Choose a team from the directory.')+'<div class="directory">'+directory()+'</div>';return;}
 document.title=t.team+' Basketball | The Sporting Life & Times';
 // Browser-tab icon follows the selected team's real logo (not a letter badge).
 const faviconId=ids.get(t.team_id);
 if(faviconId){let fav=document.querySelector('link[rel="icon"]');if(!fav){fav=document.createElement('link');fav.rel='icon';document.head.appendChild(fav);}fav.type='image/png';fav.href='https://a.espncdn.com/i/teamlogos/ncaa/500/'+encodeURIComponent(faviconId)+'.png';}
 // The standalone calendar bootstrap is the sole schedule renderer.
 // The newsroom may reposition its host, but must never overwrite its contents.
 let calendarHost=document.getElementById('mbb-calendar-host');
 if(!calendarHost){calendarHost=document.createElement('div');calendarHost.id='mbb-calendar-host';$('#app').parentNode.insertBefore(calendarHost,$('#app'));}
 const [a, rosterFeed, rosterSnapshot] = await Promise.all([
   loadArchive(),
   get('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/'+encodeURIComponent(ids.get(t.team_id)||'')+'/roster?season=2027'),
   ids.get(t.team_id)?get('data/mbb-rosters-2026-27/'+encodeURIComponent(ids.get(t.team_id))+'.json'):Promise.resolve(null)
 ]);
 const official = rosterSnapshot?.season==='2026-27' && rosterSnapshot.team_id===t.team_id &&
   Array.isArray(rosterSnapshot.players) && rosterSnapshot.players.some(p=>p?.name);
 const athletes = Number(rosterFeed?.season?.year)===2027 && String(rosterFeed.team?.id)===String(ids.get(t.team_id))
   ? (rosterFeed.athletes||[]).flatMap(x=>Array.isArray(x?.items)?x.items:[x]).filter(p=>p?.displayName)
   : [];
 const rosterTools = window.SLTCBBRosterProduction;
 const rosterRows = official
   ? rosterSnapshot.players.filter(p=>p?.name).map(p=>({name:p.name,position:p.position,year:p.year,jersey:p.jersey,image:p.headshot_url}))
   : athletes.map(p=>({name:p.displayName,position:p.position?.abbreviation,year:p.experience?.abbreviation,jersey:p.jersey,image:p.headshot?.href,athleteId:p.id}));
 for(const {player,stats} of rosterTools.join(rosterRows,athletes.map(p=>({name:p.displayName,id:p.id,jersey:p.jersey})))){
   if(!player)continue;
   const photoId=rosterTools.portraitId(player.image,'men');
   const feedId=stats&&String(stats.jersey??'')===String(player.jersey??'')?String(stats.id||''):'';
   player.athleteId=player.athleteId||(photoId&&feedId&&photoId!==feedId?'':feedId||photoId);
 }
 const history=[...(a?.games||[]),...games].filter(g=>gid(g).includes(t.team_id)).sort((a,b)=>b.date.localeCompare(a.date));
const branding=await get('data/mbb-branding.json');const color=branding?.teams?.[ids.get(t.team_id)]?.color||window.MBBLogos.colorForESPN(ids.get(t.team_id))?.primary?.replace('#','');if(/^[a-f0-9]{6}$/i.test(color||''))document.documentElement.style.setProperty('--team','#'+color);
 $('#app').innerHTML='<div class="eyebrow"><a href="'+confURL(t.conference)+'">'+esc(t.conference)+'</a> / Team desk</div><div class="team-hero">'+logo(t,'hero')+'<div><div class="eyebrow">2026–27</div><h1>'+pollRankBadge(t)+esc(t.team)+'</h1><p>'+esc(t.conference)+' · '+rec(t)+' overall · '+(t.conference_wins||0)+'–'+(t.conference_losses||0)+' conference</p></div></div><div class="metrics">'+metric(live?'#'+t.rank:'Tied','RETRO national rank')+metric(number(t.elo,0),'RETRO Elo')+metric((t.overall_wins??t.wins??0)+(t.overall_losses??t.losses??0),'2026–27 games played')+metric(esc(seedFor(t)),'Projected NCAA placement')+'</div><div class="grid two"><div class="column"><section class="panel" id="team-247-desk" hidden><h2>247Sports Basketball Headlines</h2><a id="cbb-247-school-link" target="_blank" rel="noopener noreferrer" hidden>Open the 247Sports school desk ↗</a><p id="cbb-247-status" class="note"></p><div id="cbb-247-headlines"></div></section><section class="panel">'+header('The team notebook','Latest Reporting')+'<div id="news-list">'+stories(t)+'</div></section><section class="panel team-matchup-panel" id="team-series">'+header('Head-to-head history','Who Has the Edge?')+'<label class="team-opponent-picker" for="opponent">Choose an opponent <select class="input" id="opponent">'+teams.filter(x=>x.team_id!==t.team_id).sort((a,b)=>a.team.localeCompare(b.team)).map(x=>'<option value="'+esc(x.team_id)+'">'+esc(x.team)+'</option>').join('')+'</select></label><div id="series"></div></section></div><div class="column">' + '<section class="team-matchup-panel" id="team-march-file" data-cbb-form-attachment="march"><h3>The March File</h3><div data-team-march-resume>'+marchResume(resumes.get(t.team_id))+'</div>'+
 '<p class="note"><a href="ncaam-elo.html">RETRO rankings</a> · <a href="ncaam-tournament.html">Bracket Watch</a></p></section>'+
 '<section class="panel team-matchup-panel" id="team-recent-meetings">'+header('Series history','Recent Meetings')+'<div data-next-meeting role="status">Checking the next opponent…</div></section></div></div>';
 window.SLTCBBTeamForm?.attach($('#team-march-file'));
 window.SLTCBB247?.mount($('#team-247-desk'), t.team, 'men');
 const production = document.createElement('section');
 production.id = 'team-player-production';
 production.className = 'panel victorian-player-production';
 const rosterSource = official ? url(rosterSnapshot.source) : '';
 const options = field => [...new Set(rosterRows.map(p=>p[field]).filter(Boolean))].sort()
   .map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join('');
 production.innerHTML = header('2026–27 Season Register','Team Roster & Player Production')+
   '<div class="mbb-production-filters"><label>Find a player <input type="search" class="input" data-roster-search></label> '+
   '<label>Position <select data-roster-position><option value="">All positions</option>'+options('position')+'</select></label> '+
   '<label>Class <select data-roster-year><option value="">All classes</option>'+options('year')+'</select></label></div>'+
   '<div id="team-player-production-table"></div>'+
   '<p class="note">Dashes indicate unavailable statistics. Players listed only in box scores have unconfirmed roster details.</p>'+
   (rosterSource?'<p class="note"><a href="'+rosterSource+'">Roster source</a> · Verified '+when(rosterSnapshot.fetched_at||rosterSnapshot.verified_on)+'</p>':'')+
   '<p class="note victorian-production-source"></p>';
 $('#app > .grid.two').before(production);
 const search = production.querySelector('[data-roster-search]');
 const positionFilter = production.querySelector('[data-roster-position]');
 const yearFilter = production.querySelector('[data-roster-year]');
 const tableHost = production.querySelector('#team-player-production-table');
 let playerImpact=()=>null;
 const filterPlayers = () => {
   const query = search.value.trim().toLowerCase();
   for (const row of tableHost.querySelectorAll('tbody tr')) {
     row.hidden = !row.cells[0].textContent.toLowerCase().includes(query) ||
       (positionFilter.value!=='' && row.dataset.position!==positionFilter.value) ||
       (yearFilter.value!=='' && row.dataset.year!==yearFilter.value);
   }
 };
 search.addEventListener('input',filterPlayers);
 positionFilter.addEventListener('change',filterPlayers);
 yearFilter.addEventListener('change',filterPlayers);
 renderTeamProduction = () => {
   const activeTable = tableHost.querySelector('table');
   const sortKey = activeTable?.dataset.sortKey;
   const sortDir = activeTable?.dataset.sortDir;
   const rows = (currentPlayers?.season==='2026-27' ? currentPlayers.players||[] : []).filter(p=>p.team_id===t.team_id && p.name);
   const merged = window.SLTCBBRosterProduction.join(rosterRows, rows)
     .map(({player,stats})=>({...stats,name:player?.name||stats?.name,roster:player,team_id:t.team_id,impact:playerImpact(player?.athleteId,player?.name||stats?.name)}))
     .sort((a,b)=>(b.pts??-Infinity)-(a.pts??-Infinity)||a.name.localeCompare(b.name));
   tableHost.innerHTML = playerTable(merged,true);
   if (sortKey) {
     const heading = tableHost.querySelector('[data-sort="'+sortKey+'"]');
     heading?.click();
     if (heading?.closest('table').dataset.sortDir!==sortDir) heading?.click();
     const selector = tableHost.querySelector('.slt-mobile-production-sort');
     if (selector) selector.value=sortKey;
   }
   production.querySelector('.victorian-production-source').textContent =
     'Season averages from completed-game box scores · Last collection: '+when(currentPlayers?.as_of)+'. Impact covers verified appearances.';
   filterPlayers();
 };
 renderTeamProduction();
 window.SLTCBBPlayerPortraits?.load('men',ids.get(t.team_id)).then(added=>{
   if(added&&production.isConnected)renderTeamProduction();
 });
 window.SLTCBBImpact?.teamSeason('men',t.team_id).then(lookup=>{
   if(production.isConnected){playerImpact=lookup;renderTeamProduction();}
 }).catch(()=>{});
 $('#app').querySelector('.metrics')?.after(calendarHost);
 const select=$('#opponent');
 let seriesArchive,seriesRevision=0,nextRevision=0,selectedOpponent=false,nextKey='';
 const seasonHistory=()=>[...games.filter(g=>gid(g).includes(t.team_id)),...history];
 function verifiedMeetings(list){
  const seen=new Set();
  return list.filter(g=>{
   const [h,a]=gid(g),home=g.home_score,away=g.away_score;
   if(!h||!a||h===a||!g.date||home==null||away==null||
      home===''||away===''||!Number.isInteger(Number(home))||!Number.isInteger(Number(away))||
      Number(home)<0||Number(away)<0||Number(home)===Number(away))return false;
   const key=[easternGameDay(g.date),...[h,a].sort()].join('|');
   if(seen.has(key))return false;
   seen.add(key);
   return true;
  }).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 }
 function meetingList(rows){
  if(!rows.length)return empty('No verified meetings in the available archive.');
  return '<ol class="team-meeting-list">'+rows.map(g=>{
   const [home,away]=gid(g),ours=home===t.team_id?Number(g.home_score):Number(g.away_score);
   const theirs=home===t.team_id?Number(g.away_score):Number(g.home_score);
   const other=home===t.team_id?away:home,opp=teamMap.get(other);
   const opponent=opp?.team||(home===t.team_id?g.away_team:g.home_team)||'Archived opponent';
   const day=easternGameDay(g.date),id=/^espn:(\d+)$/.exec(String(g.id||''))?.[1];
   const link=id&&day?'ncaam-slate.html?'+new URLSearchParams({gender:'men',date:day,game:id}):'';
   const result=ours>theirs?'win':'loss';
   const info='<span class="team-meeting-name">'+(opp?logo(opp):'')+'<span>'+esc(opponent)+
     '<time datetime="'+esc(day)+'">'+esc(day)+'</time></span></span>'+
     '<strong class="team-meeting-score">'+(ours>theirs?'W':'L')+' '+ours+'–'+theirs+'</strong>';
   return '<li class="team-meeting-pill is-'+result+'">'+(link?'<a href="'+esc(link)+'">'+info+'</a>':'<div>'+info+'</div>')+'</li>';
  }).join('')+'</ol>';
 }
 function readSeriesArchive(){
  seriesArchive ||= get('data/mbb-head-to-head-1985/'+encodeURIComponent(t.team_id.replace(':','-'))+'.json');
  return seriesArchive.then(archive=>{if(!archive)seriesArchive=null;return archive;});
 }
 function opponentSeries(archive,choice){
  const isPair=g=>gid(g).includes(t.team_id)&&gid(g).includes(choice);
  const historical=Array.isArray(archive?.games)?archive.games.filter(isPair):[];
  return {historical,rows:verifiedMeetings([...seasonHistory().filter(isPair),...historical])};
 }
 async function series(){
  const choice=select.value,opp=teamMap.get(choice),node=$('#series');
  if(!opp||!node)return;
  const revision=++seriesRevision;
  node.innerHTML='<p class="note" role="status">Checking the historical archive…</p>';
  const archive=await readSeriesArchive();
  if(revision!==seriesRevision||!node.isConnected)return;
  const {rows,historical}=opponentSeries(archive,choice);
  const wins=rows.filter(g=>gid(g)[0]===t.team_id?Number(g.home_score)>Number(g.away_score):Number(g.away_score)>Number(g.home_score)).length;
  const losses=rows.length-wins;
  const badge=(team,count)=>'<div class="team-series-score">'+logo(team,'small')+'<span>'+esc(team.team)+
    '</span><strong>'+count+'</strong><small>Wins</small></div>';
  const coverage=historical.length?'Documented archive coverage is partial.':'Showing available recent results. Historical coverage is incomplete.';
  node.innerHTML=(rows.length?'<div class="team-series-scoreboard">'+badge(t,wins)+badge(opp,losses)+'</div>':'')+
    '<p class="note">'+rows.length+' verified '+(rows.length===1?'meeting':'meetings')+' · '+coverage+'</p>'+
    meetingList(rows.slice(0,5))+(rows.length>5?'<details class="team-series-more"><summary>Show '+(rows.length-5)+' earlier meetings</summary>'+meetingList(rows.slice(5))+'</details>':'');
 }
 const espnTeam=String(ids.get(t.team_id)||'');
 const byESPN=new Map([...ids].map(([key,value])=>[String(value),key]));
 const blockedStatus=value=>/cancel|postpon|forfeit|suspend|final|exhibition|scrimmage/i.test(String(value||''));
 function nextOpponent(calendar,wireGames,forecastGames,today){
  const completed=new Set(),active=new Set(), candidates=[];
  const key=(day,id)=>day+'|'+id;
  const add=(day,opponent,eventId)=>{if(day>=today&&opponent?.id&&opponent.id!==espnTeam)
   candidates.push({day,opponent,eventId:/^\d+$/.test(String(eventId))?String(eventId):''});};
  for(const g of games){
   const pair=gid(g);
   if(pair.includes(t.team_id)){
    const other=String(ids.get(pair.find(id=>id!==t.team_id))||'');
    completed.add(key(easternGameDay(g.date),other));
   }
  }
  for(const g of wireGames||[]){
   const sides=g.teams||[],other=sides.find(x=>String(x.id)!==espnTeam);
   if(sides.length!==2||!other||!sides.some(x=>String(x.id)===espnTeam))continue;
   const day=easternGameDay(g.date),op={id:String(other.id),name:other.name};
   if(g.state==='post'||blockedStatus(g.status))completed.add(key(day,op.id));
   else if(g.state==='in')active.add(key(day,op.id));
   else if(g.state==='pre')add(day,op,g.id);
  }
  for(const event of calendar?.events||[]){
   if(calendar.season!=='2026-27')break;
   const sides=(event.competitions?.[0]?.competitors||[]).map(x=>x.team);
   const other=sides.find(x=>String(x?.id)!==espnTeam);
   if(!other||!sides.some(x=>String(x?.id)===espnTeam))continue;
   const day=easternGameDay(event.date),op={id:String(other.id),name:other.displayName||other.name};
   const state=event.status?.type;
   if(event.exhibition||event.isExhibition||/exh\b|exhibition|scrimmage/i.test(event.name||''))continue;
   if(state?.completed||state?.state==='post'||event.canceled||event.cancelled||
      blockedStatus([state?.name,state?.description,state?.detail].join(' ')))completed.add(key(day,op.id));
   else if(state?.state==='in')active.add(key(day,op.id));
   else add(day,op,event.id);
  }
  for(const fixture of forecastGames||[]){
   const pair=gid(fixture);
   if(!pair.includes(t.team_id)||blockedStatus(fixture.status)||fixture.cancelled||fixture.canceled)continue;
   if(fixture.home_score!=null&&fixture.away_score!=null)continue;
   const opponent=teamMap.get(pair.find(id=>id!==t.team_id)), id=String(ids.get(opponent?.team_id)||'');
   if(opponent&&id)add(easternGameDay(fixture.date),{id,name:opponent.team},String(fixture.id||'').replace(/^espn:/,''));
  }
  return candidates.filter(g=>!completed.has(key(g.day,g.opponent.id))&&!active.has(key(g.day,g.opponent.id)))
   .sort((a,b)=>a.day.localeCompare(b.day)||Number(Boolean(b.eventId))-Number(Boolean(a.eventId)))[0];
 }
 refreshNextMeeting=async()=>{
  const node=$('[data-next-meeting]');
  if(!node)return;
  const revision=++nextRevision;
  const calendar=espnTeam?await get('data/mbb-schedules-2026-27/'+encodeURIComponent(espnTeam)+'.json'):null;
  if(revision!==nextRevision||!node.isConnected)return;
  const next=nextOpponent(calendar,wire?.games,schedule?.games,today());
  if(!next){
   if(nextKey!=='unavailable'){nextKey='unavailable';node.innerHTML='<p class="note">No next opponent is listed in the published schedule.</p>';}
   return;
  }
  const choice=byESPN.get(next.opponent.id),opponent=teamMap.get(choice);
  if(!selectedOpponent&&choice&&select.value!==choice){select.value=choice;void series();}
  const archive=choice?await readSeriesArchive():null;
  if(revision!==nextRevision||!node.isConnected)return;
  const rows=choice?opponentSeries(archive,choice).rows.slice(0,5):[];
  const signature=JSON.stringify([next,rows]);
  if(signature===nextKey)return;
  nextKey=signature;
  const label=esc(opponent?.team||next.opponent.name||'Opponent to be announced');
  const link='ncaam-slate.html?'+new URLSearchParams({gender:'men',date:next.day,...(next.eventId?{game:next.eventId}:{})});
  node.innerHTML='<p class="note"><strong>Next opponent: '+label+'</strong> · <a href="'+esc(link)+'">'+esc(next.day)+'</a></p>'+
   (rows.length?meetingList(rows)+'<p class="note">Most recent verified meetings in the available archive.</p>':
    '<p class="note">No verified meetings with this opponent in the available archive.</p>');
 };
 select.addEventListener('change',event=>{if(event.isTrusted)selectedOpponent=true;void series();});
 void series();
 void refreshNextMeeting();
 // Calendar renders through persistent #mbb-calendar-host above the team content.
}
function playerTable(rows,teamRoster=false){
 if(!rows.length)return empty('No verified player production has been published yet.');
 const stats=[['GP','games'],[teamRoster?'PPG':'PTS','pts'],[teamRoster?'RPG':'REB','reb'],[teamRoster?'APG':'AST','ast'],[teamRoster?'SPG':'STL','stl'],[teamRoster?'BPG':'BLK','blk'],['FG%','fg'],['TS%','ts']];
 if(teamRoster)stats.push(['Impact','impact']);
 const headings=[[teamRoster?'Player':'Player / team','name'],...stats];
 const mobileSort='<label class="slt-mobile-production-tools">Sort players <select class="slt-mobile-production-sort" aria-label="Sort player production"><option value="pts">Points</option><option value="reb">Rebounds</option><option value="ast">Assists</option><option value="stl">Steals</option><option value="blk">Blocks</option><option value="fg">Field-goal percentage</option><option value="ts">True-shooting percentage</option><option value="games">Games played</option>'+(teamRoster?'<option value="impact">RETRO Game Impact</option>':'')+'<option value="name">Name</option></select></label>';
 const playerCell = p => {
   if (!teamRoster) return '<strong>'+esc(p.name)+'</strong><br><small>'+
     (teamMap.has(p.team_id)?'<a href="'+teamURL(teamMap.get(p.team_id))+'">'+esc(teamMap.get(p.team_id).team)+'</a>':'')+'</small>';
   const roster = p.roster;
   const details = roster ? [roster.jersey!=null&&roster.jersey!==''?'#'+roster.jersey:'',roster.position,roster.year].filter(Boolean).join(' · ') : 'Roster unconfirmed';
   const existingImage = url(roster?.image);
   const recoveredImage = roster ? url(window.SLTCBBPlayerPortraits?.url('men',ids.get(p.team_id),p.name,roster.athleteId)) : '';
   const image = recoveredImage || existingImage;
   const fallback = recoveredImage && existingImage && recoveredImage!==existingImage ? existingImage : '';
   const initials = p.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('');
   const profile=window.SLTCBBRosterProduction.profileHref(roster?.athleteId,p.name,'men',p.team_id);
   const name=profile?'<a class="slt-player-profile-link" href="'+esc(profile)+'">'+esc(p.name)+'</a>':esc(p.name);
   return '<div class="mbb-production-player"><span class="mbb-player-image-wrap">'+
     (image?'<img class="mbb-player-photo" loading="lazy" decoding="async" width="64" height="72" src="'+image+'" alt=""'+(fallback?' data-fallback="'+fallback+'"':'')+' onerror="if(this.dataset.fallback){const src=this.dataset.fallback;delete this.dataset.fallback;this.src=src}else{this.remove()}">':'')+
     '<span class="mbb-photo-missing" aria-hidden="true">'+esc(initials)+'</span></span>'+
     '<span><strong>'+name+'</strong><small>'+esc(details)+'</small></span></div>';
 };
 return mobileSort+'<div class="table-wrap'+(teamRoster?' roster-table-wrap':'')+'"><table class="slt-sortable-production"><thead><tr>'+
 headings.map(([label,key])=>'<th scope="col" aria-sort="none"><button type="button" class="slt-sort-heading" data-sort="'+key+'" aria-label="Sort by '+label+'">'+label+' <span class="slt-sort-arrow" aria-hidden="true">↕</span></button></th>').join('')+
 '</tr></thead><tbody>'+rows.map(p=>'<tr'+(teamRoster?' data-position="'+esc(p.roster?.position)+'" data-year="'+esc(p.roster?.year)+'"':'')+ '>'+
 '<td data-label="Player">'+playerCell(p)+'</td>'+
 '<td data-label="GP"><span>'+esc(p.games??'—')+'</span></td>'+
 stats.slice(1).map(([label,key])=>key==='impact'?
  '<td data-label="Impact" title="'+(p.impact?p.impact.games+' verified appearances':'No verified Impact appearances')+'"><span>'+number(p.impact?.average,2)+'</span></td>':
  '<td data-label="'+label+'"><span>'+number(p[key])+'</span></td>').join('')+'</tr>').join('')+
 '</tbody></table></div>';
}
// Mobile uses the same sort buttons as desktop; one shared ordering algorithm.
document.addEventListener('change',event=>{
 const select=event.target.closest('.slt-mobile-production-sort');if(!select)return;
 const section=select.closest('.victorian-player-production');
 const heading=section?.querySelector('.slt-sortable-production .slt-sort-heading[data-sort="'+select.value+'"]');
 if(!heading)return;
 const table=heading.closest('table');
 if(table.dataset.sortKey===select.value&&table.dataset.sortDir==='desc')return;
 // Changing the selector always selects descending numeric order or alphabetical name.
 table.dataset.sortKey='';
 heading.click();
});
// Sort the actual production table rows, preserving links and all other table content.
document.addEventListener('click',e=>{
 const button=e.target.closest('.slt-sortable-production .slt-sort-heading');if(!button)return;
 const table=button.closest('table'),body=table.tBodies[0],key=button.dataset.sort;
 const keys=['name','games','pts','reb','ast','stl','blk','fg','ts','impact'],col=keys.indexOf(key);
 if(col<0||!body)return;
 const ascending=table.dataset.sortKey===key?table.dataset.sortDir!=='asc':key==='name';
 const arr=[...body.rows];
 const value=row=>col===0?row.cells[0]?.querySelector('strong')?.textContent?.trim().toLocaleLowerCase()||'':Number(row.cells[col]?.textContent?.trim().replace(/,/g,''));
 arr.sort((a,b)=>{
  let va=value(a),vb=value(b);if(col===0)return (ascending?1:-1)*va.localeCompare(vb);
  const aOk=Number.isFinite(va),bOk=Number.isFinite(vb);
  if(!aOk&&!bOk)return 0;if(!aOk)return 1;if(!bOk)return -1;
  return (ascending?1:-1)*(va-vb);
 });
 body.replaceChildren(...arr);table.dataset.sortKey=key;table.dataset.sortDir=ascending?'asc':'desc';
 for(const th of table.tHead.rows[0].cells){const b=th.querySelector('button');th.setAttribute('aria-sort',b===button?(ascending?'ascending':'descending'):'none');b.querySelector('.slt-sort-arrow').textContent=b===button?(ascending?'▲':'▼'):'↕';}
});
async function playersPage(){const a=await loadArchive();$('#app').innerHTML='<div class="eyebrow">The statistical notebook</div><h1>The playmakers.</h1><p>Explore scoring, rebounding, creation and defense across Division I.</p><label for="stat-season">Season</label> <select id="stat-season"><option value="current">2026–27 current season</option><option value="archive" selected>2025–26 archive</option></select><div class="warning" id="stat-note">2025–26 observed player statistics. These are historical season totals and averages, not 2026–27 results or forecasts.</div><div class="tabs">'+[['pts','Scoring'],['reb','Rebounds'],['ast','Assists'],['stl','Steals'],['blk','Blocks'],['ts','True shooting']].map(([k,l])=>'<button data-stat="'+k+'" class="'+(k==='pts'?'active':'')+'">'+l+'</button>').join('')+'</div><input id="player-search" class="input" placeholder="Search player or team…" aria-label="Search players"><p class="note">Archive: minimum 10 games. Current season: minimum 1 game. First 100 matches. Archive source: NCAA-origin box scores via SportsDataverse; current box scores: live game data.</p><div id="player-table"></div>';let stat='pts';const render=()=>{const q=$('#player-search').value.toLowerCase();const isCurrent=$('#stat-season').value==='current';$('#stat-note').textContent=isCurrent?'2026–27 season statistics from verified final box scores. Last collection: '+when(currentPlayers?.as_of):'2025–26 historical statistics, not current-season results.';const rows=(isCurrent?(currentPlayers?.players||[]):(a?.players||[])).filter(p=>p.games>=(isCurrent?1:10)&&[p.name,teamMap.get(p.team_id)?.team].join(' ').toLowerCase().includes(q)).sort((a,b)=>(b[stat]??-Infinity)-(a[stat]??-Infinity));$('#player-table').innerHTML=playerTable(rows.slice(0,100));};$('#player-search').oninput=render;$('#stat-season').onchange=render;document.querySelectorAll('[data-stat]').forEach(b=>b.onclick=()=>{stat=b.dataset.stat;document.querySelectorAll('[data-stat]').forEach(x=>x.classList.toggle('active',x===b));render()});render();}
try{if(page==='home')home();else if(page==='conference')conference();else if(page==='team')await teamPage();else if(page==='players')await playersPage();else if(page==='tournament')tournament();}catch(e){console.error(e);$('#app').innerHTML=empty('This desk could not render its latest dataset. Please reload.');}
document.querySelectorAll('.nav a').forEach(a=>{if(a.pathname===location.pathname)a.setAttribute('aria-current','page')});


async function refreshRatings(){
 const [next,log,up,nextOverall]=await Promise.all([get('data/ncaam-2026-27-retro-primary.json'),get(files[3]),get(files[4]),get('data/mbb-overall-records-2026-27.json')]);
 const approved=next?.season==='2026-27'&&next.model==='retro-clean-slate'&&next.starting_elo===1500&&next.rankings?.length===365&&next.rankings.every(t=>t.base_elo===1500&&Number.isFinite(t.elo))&&next.games_played>=0;
 const changed=approved&&JSON.stringify(next.rankings.map(t=>[t.team_id,t.elo,t.games_played]))!==JSON.stringify(teams.map(t=>[t.team_id,t.elo,t.games_played]));
 const scheduleChanged=up&&JSON.stringify(up.games)!==JSON.stringify(schedule?.games);
 const overallChanged=nextOverall?.records&&JSON.stringify(nextOverall.records)!==JSON.stringify(verifiedOverall?.records);
 if(up)schedule=up;
 if(page==='team')void refreshNextMeeting?.();
 if(overallChanged)verifiedOverall=nextOverall;
 if(!changed&&!scheduleChanged&&!overallChanged)return;
 if(changed||overallChanged){if(changed){current=next;data=next;live=next.games_played>0;}
  teams=enrichRankings(data.rankings);teamMap.clear();teams.forEach(t=>teamMap.set(t.team_id,t));
  if(changed){if(log?.season==='2026-27')ledger=log;games=MBBEngine.verifiedGames(next,ledger);projection=MBBEngine.field(teams,games,{venueUsage:bracketVenueUsage});resumes.clear();MBBEngine.resume(teams,games).forEach(t=>resumes.set(t.team_id,t.resume));}}
 const scroll=window.scrollY,query=$('#team-search')?.value,opponent=$('#opponent')?.value,conf=$('#conf-pick')?.value;
 if(page==='home')home();else if(page==='conference')conference();else if(page==='team'){
  // Fresh ratings must update visible team information without destroying the
  // schedule filters, roster section, or the reader's chosen historical opponent.
  const t=teamMap.get(params.get('team')),card=$('#app .metrics');
  if(t&&card&&(changed||overallChanged)){
   const subtitle=$('#app .team-hero p');
   if(subtitle)subtitle.textContent=t.conference+' · '+rec(t)+
    ' overall · '+(t.conference_wins||0)+'–'+(t.conference_losses||0)+' conference';
   const values=[live?'#'+t.rank:'Tied',number(t.elo,0),
    String((t.overall_wins??t.wins??0)+(t.overall_losses??t.losses??0)),seedFor(t)];
   [...card.querySelectorAll('.metric>b')].slice(0,4).forEach((node,i)=>node.textContent=values[i]);
   const march=$('[data-team-march-resume]');
   if(march)march.innerHTML=marchResume(resumes.get(t.team_id));
   card.dataset.eloUpdated=String(Date.now());
  }
 }else if(page==='tournament')tournament();
 if(changed)window.dispatchEvent(new Event('mbb:ratings-updated'));
 if(!directoryView&&query&&$('#team-search')){$('#team-search').value=query;$('#team-directory').innerHTML=directory(query)}
 if(conf&&$('#conf-pick')){$('#conf-pick').value=conf;$('#conf-pick').dispatchEvent(new Event('change'))}
 if(opponent&&$('#opponent')){$('#opponent').value=opponent;$('#opponent').dispatchEvent(new Event('change'))}
 window.scrollTo(0,scroll);stamp();
}

// Refresh data in-place without replacing searches or jumping the reader's scroll.
let refreshing=false;setInterval(async()=>{if(document.hidden||refreshing)return;refreshing=true;try{const [nextWire,nextNews,nextScores,nextTeamNews]=await Promise.all([get('data/mbb-live.json'),get('data/cbb-national-news.json?refresh='+Date.now()),get('multi_scoreboards.json'),page==='team'&&teamNews?.team_id?get('data/mbb-team-news/'+encodeURIComponent(ids.get(teamNews.team_id)||'')+'.json'):Promise.resolve(null)]);if(nextTeamNews)teamNews=nextTeamNews;
 const nextPlayers=await get('data/mbb-current-player-stats.json');
 if(nextPlayers?.season==='2026-27'&&nextPlayers?.as_of!==currentPlayers?.as_of){
   currentPlayers=nextPlayers;
   if(page==='team')renderTeamProduction?.();
 }if(page==='conference'&&params.get('conference')==='Big Ten'){const nextBigTen=await get('data/mbb-team-news/big-ten.json');if(nextBigTen)bigTenNews=nextBigTen;}if(nextWire)wire=nextWire;if(nextNews)news=nextNews;if(nextScores)scoreboards=nextScores;if($('#news-list'))$('#news-list').innerHTML=stories(page==='team'?teamMap.get(params.get('team')):null,page==='conference'?params.get('conference'):null);stamp();await refreshRatings();}finally{refreshing=false}},60000);
})();

/* Conference desk date selector: restrained Victorian newspaper controls. */


