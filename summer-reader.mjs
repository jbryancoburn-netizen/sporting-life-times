const DARK_CRESTS=new Set(["0:0:6","0:1:3","0:1:7","0:3:1","0:4:2","0:5:6","0:5:8","0:6:1","0:7:5","0:9:1","10:1:8","10:3:2","10:7:0","10:7:4","10:7:5","1:0:9","1:1:4","1:6:0","1:7:7","1:9:6","2:3:7","2:4:3","3:0:3","3:0:4","3:1:5","3:2:9","3:4:8","4:0:2","4:0:4","4:0:8","4:2:3","4:5:5","4:7:8","4:9:0","5:1:1","5:2:5","5:5:3","5:6:0","5:9:1","6:0:1","6:2:9","6:3:0","6:3:4","6:5:2","6:8:5","7:0:6","7:0:8","7:5:7","7:5:8","7:6:3","7:6:4","7:7:5","7:7:7","7:9:5","8:0:0","8:1:6","8:2:0","8:4:3","8:4:7","8:6:9","8:9:3","8:9:4","9:0:4","9:4:1","9:6:0","9:8:0"]);
const ROOT = new URL('./', import.meta.url);
const asset = path => new URL(path, ROOT);
const DAYS = [
  ['2027-07-19','Jul 19','Regional window 1'],['2027-07-21','Jul 21','Regional window 2'],
  ['2027-07-23','Jul 23','Regional window 3'],['2027-07-25','Jul 25','Regional window 4'],
  ['2027-07-27','Jul 27','Regional qualifiers'],['2027-07-28','Jul 28','National redraw'],
  ['2027-07-29','Jul 29','Round of 64'],['2027-07-31','Jul 31','Round of 32'],
  ['2027-08-02','Aug 2','Sweet 16'],['2027-08-04','Aug 4','Elite Eight'],
  ['2027-08-06','Aug 6','Final Four'],['2027-08-08','Aug 8','Championships']
];
const dates = new Map(DAYS.map(row => [row[0], row]));
const drawDay = '2027-07-28';
const hosts = ['Boston','Philadelphia','Chicago','Indianapolis','Atlanta','Dallas','Denver','Las Vegas'];
const palette = ['DI','DII','DIII'];
const $ = id => document.getElementById(id);
const h = s => String(s ?? '').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const query = new URL(location.href).searchParams;
let edition = query.get('gender') === 'women' ? 'women' : 'men';
let selectedDate = dates.has(query.get('date')) ? query.get('date') : DAYS[0][0];
let selectedCity = 'all', summary = null, field = {}, crests = {};
let fetched = false;
const record = () => summary?.editions?.[edition];
const fmt = s => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z'));
function asDate(v) {
  return typeof v==='string' && /^2027-(07|08)-[0-3][0-9]$/.test(v) && !isNaN(Date.parse(v)) ? v : null;
}
const released = () => asDate(summary?.publishedThrough);
function rowsFor(day) {
  const asOf = released(), entry=record();
  const draw=Array.isArray(entry?.draw)?entry.draw:[];
  if(day===drawDay) return draw.filter(game=>game?.date===DAYS[6][0]);
  const finals=asOf && day<=asOf && Array.isArray(entry?.games)
      ? entry.games.filter(game=>game?.date===day) : [];
  const records=new Map(draw.filter(game=>game?.date===day)
     .map(g=>[g.id,{...g,scoreHome:null,scoreAway:null}]));
  for(const game of finals) records.set(game.id,game);
  return [...records.values()];
}
function setQuery() {
  const href = new URL(location.href);
  href.searchParams.set('gender',edition);
  href.searchParams.set('date',selectedDate);
  if (href.href !== location.href) history.replaceState(null,'',href.href);
}
function setStatus() {
  const status=$('summer-status');
  status.textContent=!fetched?'Checking published results…':!summary?'Feed unavailable · Showing calendar':released()?'Published through '+fmt(released()):'Awaiting the July 19 opener';
  for(const button of $('summer-edition').querySelectorAll('button[data-edition]'))button.setAttribute('aria-pressed',String(button.dataset.edition===edition));
  $('summer-replay').href='cbb-hoops-cup.html?gender='+edition;
  if($('summer-bracket-link'))$('summer-bracket-link').href='summer-cup-bracket.html?gender='+edition;
}
function getCalendarButton([day,label,title]) {
 return '<button type="button" class="date-button'+(day===drawDay?' draw':'')+'" data-day="'+day+'" aria-pressed="'+(day===selectedDate)+'" aria-label="'+h(label+' · '+title)+'">'+label+(day===drawDay?' · Draw':'')+'</button>';
}
function calendar() {
 $('summer-calendar').innerHTML=[
  [DAYS.slice(0,6),'Regional rounds + reveal'],
  [DAYS.slice(6),'National rounds']
 ].map(([list,label])=>'<div class="calendar-group"><p>'+label+'</p><div class="date-list">'+list.map(getCalendarButton).join('')+'</div></div>').join('');
}
function readTeam(value) {
 if(!value || value==='TBD')return {name:'To be determined'};
 if(typeof value==='object') return field[edition]?.get(String(value.id)) ?? value;
 const s=String(value);
 return summary?.editions?.[edition]?.teams?.[s] ?? field[edition]?.get(s) ?? {name:/^[123]:/.test(s)?s.split(':').slice(1).join(':').replace(/-/g,' '):s,div: /^[123]:/.test(s)?Number(s[0]):null};
}
function crest(team) {
 const initials = (team.name||'TBD').match(/[\p{L}\d]+/gu)?.slice(0,2).map(x=>x[0]).join('').toUpperCase() || '–';
 const p = crests[edition]?.[team.id];
 if(!Array.isArray(p)||p.length!==3||p.some(x=>!Number.isInteger(x))||p[0]<0||p[0]>40||p[1]<0||p[1]>9||p[2]<0||p[2]>9)
   return '<span class="crest" aria-hidden="true">'+h(initials)+'</span>';
 const img='assets/cbb-hoops-cup/tiles/crests-v2-'+String(p[0]).padStart(2,'0')+'.webp';
 return '<span class="crest crest--img'+(DARK_CRESTS.has(p.join(':'))?' crest--dark':'')+'" aria-hidden="true"><span>'+h(initials)+'</span><img loading="lazy" alt="" data-crest="true" src="'+h(asset(img).href)+'" style="left:'+(-24*p[1])+'px;top:'+(-24*p[2])+'px"></span>';
}
function teamRow(id,score,won) {
 const team=readTeam(id), d=Number(team.div);
 return '<div class="team'+(won?' winner':'')+'">'+crest(team)+'<span class="team-name">'+h(team.name||'To be determined')+'</span>'+(d>=1&&d<=3?'<span class="badge d'+d+'">'+palette[d-1]+'</span>':'<span></span>')+'<span class="score">'+(Number.isFinite(score)?score:'')+'</span></div>';
}
function gameCard(game,isDraw) {
 const [home,away]=isDraw?[null,null]:[game.scoreHome,game.scoreAway];
 const final=Number.isFinite(home)&&Number.isFinite(away), ot=Number(game.overtime)||0;
 const planned=game.releaseAt && !isNaN(Date.parse(game.releaseAt))?
   new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'}).format(new Date(game.releaseAt))+' ET':'';
 const caption=isDraw?'Draw pairing':final?'Simulated final'+(ot>0?' · '+(ot===1?'OT':ot+'OT'):''):(planned?'Release '+planned:'Scheduled');
 const periods=final&&Array.isArray(game.periods)?game.periods.filter(p=>Array.isArray(p)&&p.length>=3):[];
 const box=periods.length?'<details class="gamefile"><summary>Period scores</summary><table><caption class="visually-hidden">Simulated period scores</caption><thead><tr><th>Period</th><th>'+h(readTeam(game.away).name)+'</th><th>'+h(readTeam(game.home).name)+'</th></tr></thead><tbody>'+periods.map(p=>'<tr><th scope="row">'+h(p[0])+'</th><td>'+h(p[2])+'</td><td>'+h(p[1])+'</td></tr>').join('')+'</tbody></table></details>':'';
 const stats=final?[[game.away,1],[game.home,0]].map(([id,n])=>{
  const t=readTeam(id);
  if(!t.rosterSource)return '';
  let url;
  try{const u=new URL(t.rosterSource);if(u.protocol==='https:'&&!u.username&&!u.password)url=u.href;}catch{}
  if(!url)return '';
  const names=Array.isArray(game.leaders?.[n])?game.leaders[n].filter(x=>Array.isArray(x)&&Number.isFinite(x[1])):[];
  return '<div class="roster-line"><a href="'+h(url)+'">'+h(t.name)+' roster</a> · '+(t.scoringProfiles?names.map(p=>h(p[0])+' '+h(p[1])+' pts').join(', ')||'No named scorers in this simulation':'Verified team-level data only')+'</div>';
 }).join(''):'';
 return '<article class="game"><span class="game-status">'+h(caption)+'</span>'+teamRow(game.away,away,final&&away>home)+teamRow(game.home,home,final&&home>away)+box+stats+'</article>';
}
function cityOrder(a,b) {
 const i=hosts.indexOf(a),j=hosts.indexOf(b);
 return i<0&&j<0?a.localeCompare(b):(i<0?99:i)-(j<0?99:j);
}
function renderRound() {
 const [day,label,round]=dates.get(selectedDate), isDraw=day===drawDay, rows=rowsFor(day);
 const groups=new Map();
 for(const game of rows) {
  if(!game || typeof game!=='object')continue;
  const c=(typeof game.city==='string' && game.city.trim())||'City to be determined';
  if(!groups.has(c))groups.set(c,[]);
  groups.get(c).push(game);
 }
 const names=[...groups.keys()].sort(cityOrder);
 if(!groups.has(selectedCity))selectedCity='all';
 const cities = names.length>1? '<label for="summer-city">Show city <select id="summer-city"><option value="all">All cities</option>'+names.map(n=>'<option value="'+h(n)+'"'+(n===selectedCity?' selected':'')+'>'+h(n)+'</option>').join('')+'</select></label>':'';
 let description=day===drawDay ? 'A fresh national draw assigns the 64 qualifiers to eight city pods. The reveal is not a game day.' :
   day<DAYS[6][0] ? 'Regional games lead to 16 qualifiers per region. Regions with shorter brackets may skip early windows.' :
   day<=DAYS[8][0] ? 'Teams stay in their assigned host city through the Sweet 16.' :
   day===DAYS[9][0] ? 'Two pod winners meet at each of four Elite Eight sites.' : 'Both brackets finish in Indianapolis.';
 let results=names.filter(n=>selectedCity==='all'||selectedCity===n).map(city=>'<section class="city-group" aria-label="'+h(city)+'"><h4>'+h(city)+' <small>'+groups.get(city).length+' '+(isDraw?'pairing':'game')+(groups.get(city).length!==1?'s':'')+'</small></h4><div class="games">'+groups.get(city).map(game=>gameCard(game,isDraw)).join('')+'</div></section>').join('');
 if(!results) results='<p class="empty">'+(!fetched?'Checking this slate…':!summary?'The results feed couldn’t be loaded. The schedule is still available above.':released()&&day<=released()?'No entries were published for this edition and date.':isDraw?'The draw will appear here when it’s released.':'Published scores will appear here on game day.')+'</p>';
 $('summer-panel').innerHTML='<div class="round-head"><div><p class="kicker">'+h(label)+' · '+h(edition==='women'?'Women’s tournament':'Men’s tournament')+'</p><h3 id="summer-round-title">'+h(round)+'</h3></div>'+cities+'</div><p class="round-copy">'+h(description)+'</p>'+results;
}
function render() {setStatus();calendar();renderRound();}
$('summer-edition').addEventListener('click', event=>{
 const button=event.target.closest('button[data-edition]');
 if(!button||button.dataset.edition===edition)return;
 edition=button.dataset.edition;selectedCity='all';setQuery();render();
});
$('summer-calendar').addEventListener('click', event=>{
 const button=event.target.closest('button[data-day]');
 if(!button||!dates.has(button.dataset.day))return;
 selectedDate=button.dataset.day;selectedCity='all';setQuery();render();
 $('summer-calendar').querySelector('[data-day="'+selectedDate+'"]')?.focus();
});
$('summer-panel').addEventListener('change', event=>{
 if(event.target.id!=='summer-city')return;
 selectedCity=event.target.value;renderRound();$('summer-city')?.focus();
});
$('summer-panel').addEventListener('error', event=>{
 if(event.target.dataset?.crest!=='true')return;
 event.target.parentElement.classList.remove('crest--img','crest--dark');event.target.remove();
},true);
async function get(file) {
 const response=await fetch(asset(file));
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
}
render();
Promise.allSettled([
 get('data/summer-hoops-cup-2027.json').then(x=>{if(!x?.editions?.men||!x?.editions?.women)throw Error('Invalid results feed');summary=x;}),
 get('assets/cbb-hoops-cup/field.json').then(x=>{for(const g of ['men','women']) {field[g]=new Map((x.editions?.[g]?.teams||[]).map(t=>[String(t.id),t]));}}),
 get('assets/cbb-hoops-cup/tiles/crest-coordinates-v2.json').then(x=>{crests=x;})
]).then(()=>{fetched=true;if(!dates.has(query.get('date'))&&released())selectedDate=record()?.draw&&released()<drawDay?drawDay:([...DAYS].reverse().find(x=>x[0]<=released())?.[0]||selectedDate);render();});
