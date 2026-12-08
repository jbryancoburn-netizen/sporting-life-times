(() => {
'use strict';
const season='2026-27';
const limits={
 men:{home:[30,75,160],neutral:[50,100,200],away:[75,135,240]},
 women:{home:[25,55,90],neutral:[35,65,105],away:[45,80,130]}
};
const venues=['home','neutral','away'];
const memo=new Map();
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
const read=async path=>{try{const response=await fetch(path,{cache:'no-store'});return response.ok?await response.json():null;}catch{return null;}};
function quadrant(gender,rank,venue){
 const cutoff=limits[gender]?.[venue];
 if(!cutoff||!Number.isInteger(rank)||rank<1)return null;
 const bucket=cutoff.findIndex(max=>rank<=max);
 return bucket===-1?4:bucket+1;
}
function build(gender,net,retro){
 const byTeam=new Map();
 const seen=new Set(); let gamesThrough=net?.as_of;
 if(net?.season!==season||net.source_url!==source(gender)||!Array.isArray(net.rankings)||!retro?.rankings)return {byTeam,asOf:null};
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
  byTeam.set(id,{rank:row.rank,official,records:official?[...row.quadrants]:null,
   counts:Array.from({length:4},()=>[0,0]),games:Array.from({length:4},()=>[]),classified:0,skipped:0});
 }
 for(const event of retro.events||[]){
  if(!event.date)continue;
  const homeId=String(event.home_id),awayId=String(event.away_id);
  const home=byTeam.get(homeId),away=byTeam.get(awayId);
  const homeScore=event.home_score,awayScore=event.away_score;
  if(homeScore==null||awayScore==null||!Number.isFinite(Number(homeScore))||
     !Number.isFinite(Number(awayScore))||Number(homeScore)===Number(awayScore))continue;
  const eventKey=[event.date.slice(0,10),homeId,awayId].join('|');
  if(seen.has(eventKey))continue;
  seen.add(eventKey);
  const homeWin=Number(homeScore)>Number(awayScore);
  for(const [team,opp,opponentId,venue,won,points,allowed] of [
   [home,away,awayId,'home',homeWin,homeScore,awayScore],
   [away,home,homeId,'away',!homeWin,awayScore,homeScore]
  ]){
   if(!team)continue;
   const q=event.site_verified===true?quadrant(gender,opp?.rank,event.neutral===true?'neutral':venue):null;
   if(q===null){team.skipped++;continue;}
   team.counts[q-1][won?0:1]++;
   if(event.date.slice(0,10)>net.as_of && team.official){
    const pair=team.records[q-1].split('-').map(Number); pair[won?0:1]++;
    team.records[q-1]=pair.join('-'); team.live=true;
   }
   if(event.date.slice(0,10)>gamesThrough)gamesThrough=event.date.slice(0,10);
   team.games[q-1].push({name:schoolNames.get(opponentId),rank:opp.rank,venue:event.neutral?'neutral':venue,
    date:event.date.slice(0,10),won,points,allowed});
   team.classified++;
  }
 }
 return {byTeam,asOf:net.as_of,gamesThrough};
}
function load(gender,retro){
 if(!memo.has(gender)){
  const prefix=gender==='women'?'ncaaw':'ncaam';
  memo.set(gender,Promise.all([read('data/ncaa-net-'+gender+'-'+season+'.json'),
   retro||read('data/'+prefix+'-'+season+'-retro-primary.json')]).then(([net,ratings])=>build(gender,net,ratings)));
 }
 return memo.get(gender);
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
 const verified=team.counts[index].join('-');
 if(team.official&&team.records[index]!==verified)popup.append(node('p','The verified game list may be incomplete for this NCAA record.','cbb-net-note'));
 wrap.append(button,popup);
 return wrap;
}
function records(team,interactive=false){
 const group=node('div','','cbb-net-badges');
 const values=team.records||(team.classified?team.counts.map(pair=>pair.join('–')):[]);
 for(let i=0;i<4;i++)group.append(interactive?quadrantRecord(team,i,values[i]||'—'):
  node('span','Q'+(i+1)+' '+(values[i]||'—'),'cbb-net-q'+(i+1)));
 return group;
}
function detail(team){
 if(team.live)return 'Live quadrant records · NCAA baseline + verified finals';
 if(team.official)return 'NCAA quadrant records';
 if(team.classified)return 'Site calculation · '+team.classified+' verified games'+(team.skipped?' · '+team.skipped+' unclassified':'');
 return 'Quadrant records unavailable';
}
function rules(gender){
 const details=node('details','','cbb-net-rules');
 details.append(node('summary','NET rules and quadrant cutoffs'));
 details.append(node('p','The NCAA Evaluation Tool uses game results and adjusted efficiency. A game’s quadrant uses the opponent’s current NET rank and whether your team played at home, at a neutral site, or away. Quadrants can change as ranks move. Non-Division I games have no NET quadrant.'));
 const table=node('table');
 const head=table.createTHead().insertRow();
 for(const label of ['Quadrant','Home','Neutral','Away'])head.append(node('th',label));
 const body=table.createTBody();
 for(let i=0;i<4;i++){
  const row=body.insertRow();
  row.append(node('th','Q'+(i+1)));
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
async function render(gender,retro,root=document){
 const hosts=[...root.querySelectorAll('[data-net-resume]:not([data-net-rendered])')];
 if(!hosts.length)return;
 const snapshot=await load(gender,retro);
 for(const host of hosts){
  if(host.dataset.netRendered)continue;
  host.dataset.netRendered='true';
  const team=snapshot.byTeam.get(host.dataset.netResume);
  if(!team){if(host.dataset.netResume)host.append(node('small','NET not available','cbb-net-note'));continue;}
  host.append(badges(gender,team),records(team,host.id==='team-net-resume'),node('small',detail(team)+(' · NET through '+snapshot.asOf)+(team.live?' · finals through '+snapshot.gamesThrough:''),'cbb-net-note'));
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
window.SLTCBBNet={quadrant,reverse,build,load,render,rules};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',teamPage);
else teamPage();
})();
