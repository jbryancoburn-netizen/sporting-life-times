(() => {
'use strict';
const season='2026-27';
const limits={
 men:{home:[30,75,160],neutral:[50,100,200],away:[75,135,240]},
 women:{home:[25,55,90],neutral:[35,65,105],away:[45,80,130]}
};
const venues=['home','neutral','away'];
const memo=new Map();
const easternDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',
 year:'numeric',month:'2-digit',day:'2-digit'});
function gameDay(value){
 if(typeof value!=='string')return null;
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 if(!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))return null;
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return null;
 const parts=Object.fromEntries(easternDay.formatToParts(date).map(({type,value})=>[type,value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
const norm=name=>String(name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const schoolWords=name=>String(name||'').toLowerCase()
 .replace(/\bsaint\b/g,'st').replace(/\bstate\b/g,'st')
 .replace(/\s*\((?:ny|ca|fl|oh|pa|il|md)\)$/,'').replace(/[^a-z0-9 ]/g,'').trim();
const aliases={uconn:['Connecticut'],connecticut:['UConn'],usc:['Southern California','Southern Cal'],
 southerncal:['USC','Southern California'],southerncalifornia:['USC','Southern Cal'],
 uic:['Illinois Chicago'],illinoischicago:['UIC'],olemiss:['Mississippi'],
 umass:['Massachusetts'],penn:['Pennsylvania'],lsuneworleans:['New Orleans']};
const source=gender=>'https://www.ncaa.com/rankings/basketball-'+gender+'/d1/ncaa-'+gender+'s-basketball-net-rankings';
const reverse=venue=>({home:'away',away:'home',neutral:'neutral'})[venue];
const read=async path=>{try{const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(15000)});return response.ok?await response.json():null;}catch{return null;}};
function quadrant(gender,rank,venue){
 const cutoff=limits[gender]?.[venue];
 if(!cutoff||!Number.isInteger(rank)||rank<1)return null;
 const bucket=cutoff.findIndex(max=>rank<=max);
 return bucket===-1?4:bucket+1;
}
function build(gender,net,retro){
 const byTeam=new Map();
 const seen=new Set(), seenIds=new Set();
 const hasFinals=Array.isArray(retro?.events);
 if(net?.season!==season||net.source_url!==source(gender)||!/^\d{4}-\d{2}-\d{2}$/.test(net.as_of)||!Array.isArray(net.rankings)||!Array.isArray(retro?.rankings))return {byTeam,asOf:null};
 const schoolNames=new Map(retro.rankings.map(team=>[String(team.team_id),team.team]));
 const teamsByRank=new Map();
 if(gender==='women'){
  const identity=window.SLTCBBNetIdentity;
  const edition=identity?.netEdition(net,gender);
  if(!edition)return {byTeam,asOf:null};
  const leagues=new Map();
  for(const team of retro.rankings){
   const league=identity.leagueKey(team.conference);
   if(!league)continue;
   if(!leagues.has(league))leagues.set(league,[]);
   leagues.get(league).push({id:String(team.team_id),school:team.team});
  }
  for(const [league,teams] of leagues){
   for(const [id,rank] of identity.netRanks(teams,edition,league))teamsByRank.set(rank,id);
  }
 }else{
  const exact=new Map(retro.rankings.map(team=>[norm(team.team),team]));
  for(const row of net.rankings){
   const names=[row.team,...(aliases[norm(row.team)]||[])];
   const choices=retro.rankings.filter(t=>names.some(name=>{
    const word=schoolWords(name);
    return word&&schoolWords(t.team)===word;
   }));
   const team=names.map(name=>exact.get(norm(name))).find(Boolean)||(choices.length===1?choices[0]:null);
   if(team)teamsByRank.set(row.rank,String(team.team_id));
  }
 }
 for(const row of net.rankings){
  const id=teamsByRank.get(row.rank);
  if(!id||!Number.isInteger(row.rank)||row.rank<1)continue;
  const official=Array.isArray(row.quadrants)&&row.quadrants.length===4&&row.quadrants.every(v=>/^\d+-\d+$/.test(v));
  byTeam.set(id,{rank:row.rank,officialRecords:official?[...row.quadrants]:null,
   records:null,counts:Array.from({length:4},()=>[0,0]),games:Array.from({length:4},()=>[]),
   through:null,classified:0,skipped:0});
 }
 // Unscored fixtures never enter the season ledger. Its older men's rows omit
 // status, while women's finals explicitly carry it.
 for(const event of hasFinals?retro.events:[]){
  const day=gameDay(event.date);
  if(!day||day<'2026-11-01'||day>'2027-04-30'||(event.status&&event.status!=='final')||event.exhibition===true)continue;
  const homeId=String(event.home_id),awayId=String(event.away_id);
  const home=byTeam.get(homeId),away=byTeam.get(awayId);
  if(homeId===awayId||(!home&&!away))continue;
  const homeScore=Number(event.home_score),awayScore=Number(event.away_score);
  if(!Number.isInteger(homeScore)||!Number.isInteger(awayScore)||Math.min(homeScore,awayScore)<1||homeScore===awayScore)continue;
  const eventKey=[day,...[homeId,awayId].sort()].join('|');
  const id=event.id==null?'':String(event.id).replace(/^espn:/,'');
  if(seen.has(eventKey)||(id&&seenIds.has(id)))continue;
  seen.add(eventKey);
  if(id)seenIds.add(id);
  const homeWin=homeScore>awayScore;
  for(const [team,opp,opponentId,venue,won,points,allowed] of [
   [home,away,awayId,'home',homeWin,homeScore,awayScore],
   [away,home,homeId,'away',!homeWin,awayScore,homeScore]
  ]){
   if(!team)continue;
   const site=event.neutral===true?'neutral':venue;
   const q=event.site_verified===true&&typeof event.neutral==='boolean'?quadrant(gender,opp?.rank,site):null;
   if(q===null){team.skipped++;continue;}
   team.counts[q-1][won?0:1]++;
   if(!team.through||day>team.through)team.through=day;
   team.games[q-1].push({name:schoolNames.get(opponentId),rank:opp.rank,venue:site,date:day,won,points,allowed});
   team.classified++;
  }
 }
 for(const team of byTeam.values()){
  if(hasFinals)team.records=team.counts.map(pair=>pair.join('-'));
 }
 return {byTeam,asOf:net.as_of};
}
function readSnapshot(gender,retro){
 const prefix=gender==='women'?'ncaaw':'ncaam';
 return Promise.all([read('data/ncaa-net-'+gender+'-'+season+'.json'),
  retro||read('data/'+prefix+'-'+season+'-retro-primary.json')]).then(([net,ratings])=>build(gender,net,ratings));
}
function load(gender,retro){
 if(!memo.has(gender))memo.set(gender,readSnapshot(gender,retro));
 return memo.get(gender);
}
const refreshes=new Map();
async function refresh(gender){
 if(!refreshes.has(gender)){
  const pending=readSnapshot(gender).then(snapshot=>{
   if(!snapshot.asOf||![...snapshot.byTeam.values()].some(team=>team.records))return null;
   return load(gender).then(current=>{
    if(current.asOf&&snapshot.asOf<current.asOf)return null;
    memo.set(gender,Promise.resolve(snapshot));
    return snapshot;
   });
  }).finally(()=>refreshes.delete(gender));
  refreshes.set(gender,pending);
 }
 return refreshes.get(gender);
}
function watch(gender,update){
 const check=async()=>{
  if(document.hidden)return;
  const snapshot=await refresh(gender);
  if(snapshot)update(snapshot);
 };
 setInterval(check,120000);
 document.addEventListener('visibilitychange',check);
}
function node(tag,text,className){
 const el=document.createElement(tag);
 if(text)el.textContent=text;
 if(className)el.className=className;
 return el;
}
function badges(gender,team){
 const group=node('div','','cbb-net-badges');
 group.append(node('strong','NET #'+team.rank),node('small','When opponents play this team:'));
 for(const venue of venues){
  const q=quadrant(gender,team.rank,venue);
  const badge=node('span',venue+' Q'+q,'cbb-net-q'+q);
  badge.title='Quadrant for an opponent playing '+venue+' against this school';
  group.append(badge);
 }
 return group;
}
function quadrantRecord(team,index,value){
 const label='Q'+(index+1)+' '+value;
 const wrap=node('div','','cbb-net-record');
 const button=node('button',label,'cbb-net-q'+(index+1));
 button.type='button';
 const popup=node('div','','cbb-net-record-games');
 popup.id='net-quadrant-games-'+(index+1);
 button.setAttribute('aria-controls',popup.id);
 button.setAttribute('aria-expanded','false');
 button.setAttribute('aria-label',label+' · See opponents');
 button.addEventListener('click',()=>button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true')));
 wrap.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
   button.setAttribute('aria-expanded','false');
   wrap.classList.add('cbb-net-record--dismissed');
  }
 });
 wrap.addEventListener('pointerleave',()=>wrap.classList.remove('cbb-net-record--dismissed'));
 button.addEventListener('click',()=>wrap.classList.remove('cbb-net-record--dismissed'));
 for(const [heading,won] of [['Wins',true],['Losses',false]]){
  const games=team.games[index].filter(game=>game.won===won).sort((a,b)=>b.date.localeCompare(a.date));
  popup.append(node('strong',heading));
  if(!games.length)popup.append(node('p','No verified '+heading.toLowerCase()+' listed.'));
  else{
   const list=node('ul');
   for(const game of games){
    const site={home:'vs.',neutral:'vs. (N)',away:'at'}[game.venue];
    list.append(node('li',site+' '+game.name+' · NET #'+game.rank+' · '+game.points+'–'+game.allowed+' · '+game.date));
   }
   popup.append(list);
  }
 }
 wrap.append(button,popup);
 return wrap;
}
function records(team,interactive=false){
 const group=node('div','','cbb-net-badges');
 group.classList.add('cbb-net-records');
 const values=team.records||[];
 for(let i=0;i<4;i++)group.append(interactive?quadrantRecord(team,i,values[i]||'—'):
  node('span','Q'+(i+1)+' '+(values[i]||'—'),'cbb-net-q'+(i+1)));
 return group;
}
function detail(team){
 if(!team.records)return 'Local quadrant records unavailable';
 return 'Local quadrant records · '+team.classified+' classified finals'+
  (team.skipped?' · '+team.skipped+' unclassified':'');
}
function rules(gender){
 const details=node('details','','cbb-net-rules');
 details.append(node('summary','NET rules and quadrant cutoffs'));
 details.append(node('p','The NCAA Evaluation Tool uses game results and adjusted efficiency. A game’s quadrant uses the opponent’s current NET rank and whether your team played at home, at a neutral site, or away. Quadrants can change as ranks move. Local records use classified Division I finals with verified venues. The NCAA publishes official ranks and its own records on its release schedule.'));
 const table=node('table');
 const head=table.createTHead().insertRow();
 for(const label of ['Quadrant','Home','Neutral','Away'])head.append(node('th',label));
 const body=table.createTBody();
 for(let i=0;i<4;i++){
  const row=body.insertRow();
  row.append(node('th','Q'+(i+1),'cbb-net-q'+(i+1)));
  for(const venue of venues){
   const cut=limits[gender][venue],start=i===0?1:cut[i-1]+1;
   row.insertCell().textContent=i===3?start+'+':start+'–'+cut[i];
  }
 }
 details.append(table);
 const link=node('a','NCAA NET methodology');link.href='https://www.ncaa.org/news/march-basketball/media-center-how-do-net-rankings-work-in-ncaa-tournament-selection/';
 details.append(link);
 return details;
}
async function render(gender,retro,root=document,updated){
 const hosts=[...root.querySelectorAll(updated?'[data-net-resume]':'[data-net-resume]:not([data-net-rendered])')];
 if(!hosts.length)return;
 const snapshot=updated||await load(gender,retro);
 for(const host of hosts){
  if(!updated&&host.dataset.netRendered)continue;
  const team=snapshot.byTeam.get(host.dataset.netResume);
  const state=JSON.stringify([snapshot.asOf,team?.rank,team?.records,team?.classified,team?.skipped,team?.through]);
  if(host.dataset.netRendered===state)continue;
  if(updated)host.replaceChildren();
  host.dataset.netRendered=state;
  if(!team){if(host.dataset.netResume)host.append(node('small','NET not available','cbb-net-note'));continue;}
  const isTeamPage=host.id==='team-net-resume';
  const current=records(team,isTeamPage);
  current.setAttribute('aria-label','Locally calculated quadrant records');
  current.title=detail(team)+' · NET through '+snapshot.asOf+(team.through?' · finals through '+team.through:'');
  host.append(badges(gender,team),current,node('small',detail(team)+(' · NET through '+snapshot.asOf)+(team.through?' · finals through '+team.through:''),'cbb-net-note'));
  if(isTeamPage&&team.officialRecords){
   const official=node('details','','cbb-net-rules');
   official.append(node('summary','NCAA-published quadrant records · through '+snapshot.asOf),
    records({records:team.officialRecords}));
   host.append(official);
  }
 }
}
function monitorScheduleQuadrants(gender,snapshot){
 const scheduleRows='tr[data-sched-opponent][data-game-site]';
 function paint(){
  for(const row of document.querySelectorAll(scheduleRows)){
   const cell=row.querySelector('.sched-date-cell');
   if(!cell)continue;
   const previous=cell.querySelector('[data-game-quadrant]');
   const {schedOpponent,gameSite,calendarState,exhibition,forecastVenue}=row.dataset;
   const opponent=snapshot.byTeam.get(schedOpponent);
   const q=exhibition==='true'||calendarState==='canceled'||forecastVenue==='disputed'
    ?null:quadrant(gender,opponent?.rank,gameSite);
   if(q===null){
    previous?.remove();
    continue;
   }
   const label='Q'+q;
   const title=label+' game · Opponent NET #'+opponent.rank+' · '+gameSite+
    ' · NCAA NET through '+snapshot.asOf;
   if(previous?.title===title)continue;
   const badge=node('span',label,'cbb-net-schedule-badge cbb-net-q'+q);
   badge.dataset.gameQuadrant=String(q);
   badge.title=title;
   badge.setAttribute('aria-label',title);
   if(previous)previous.replaceWith(badge);
   else cell.append(badge);
  }
 }
 paint();
 let pending=false;
 const watcher=new MutationObserver(changes=>{
  if(pending||!changes.some(change=>change.type==='attributes'||
    Array.from(change.addedNodes).some(el=>el.nodeType===1&&(el.matches(scheduleRows)||el.querySelector(scheduleRows)))))return;
  pending=true;
  requestAnimationFrame(()=>{pending=false;paint();});
 });
 watcher.observe(document.body,{subtree:true,childList:true,attributes:true,
  attributeFilter:['data-sched-opponent','data-game-site','data-calendar-state','data-exhibition','data-forecast-venue']});
}
async function teamPage(){
 const powerRules=document.getElementById('elo-net-rules');
 if(powerRules)powerRules.append(rules('men'));
 const host=document.getElementById('team-net-resume');
 if(!host)return;
 const gender=host.dataset.gender;
 const params=new URLSearchParams(location.search);
 let id=params.get('team')||params.get('id');
 if(!id){host.hidden=true;return;}
 if(gender==='men'&&/^\d+$/.test(id)){
  const cross=await read('data/ncaam-2026-27-espn-team-crosswalk.json');
  id=cross?.teams?.find(t=>String(t.espn_id)===id)?.id||id;
 }
 host.dataset.netResume=id;
 await render(gender);
 const snapshot=await load(gender);
 if(snapshot.asOf){
  monitorScheduleQuadrants(gender,snapshot);
  host.append(node('p','Schedule badges use the opponent’s NET through '+snapshot.asOf+
   ' and the game location. Past games can move between quadrants as NET changes.','cbb-net-note'));
 }
 host.append(rules(gender));
 const link=node('a','Official NCAA NET rankings');link.href=source(gender);host.append(link);
}
window.SLTCBBNet={quadrant,reverse,build,load,watch,render,rules};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',teamPage);
else teamPage();
})();
