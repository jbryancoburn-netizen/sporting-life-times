/* DII Player Desk. Fetch only the edition index or a single team's player shard. */
((root,factory)=>{
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else if(root.document)api.init().catch(error=>api.unavailable(error));
})(typeof globalThis==='object'?globalThis:this,root=>{
 'use strict';
 const SEASON='2026-27';
 const STATS=[['points','PTS','Points'],['reb','REB','Rebounds'],['ast','AST','Assists'],['stl','STL','Steals'],
  ['blk','BLK','Blocks'],['to','TO','Turnovers'],['orb','OREB','Offensive rebounds'],['fg','FG','Field goals'],
  ['three','3PT','Three-pointers'],['ft','FT','Free throws'],['pf','PF','Personal fouls'],
  ['retro_impact','Impact','RETRO Game Impact'],['retro_offense_impact','OFF','RETRO offensive impact'],
  ['retro_defense_impact','DEF','RETRO defensive impact']];
 const PRODUCTION=[['minutes_seconds','MIN','Minutes played'],...STATS];
 const pair={fg:['fgm','fga'],three:['tpm','tpa'],ft:['ftm','fta']};
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const teamKey=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9_-]{0,120}$/i.test(s);
 const edition=s=>s==='women'?'women':'men';
 const int=v=>Number.isSafeInteger(v)&&v>=0;
 const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 const text=x=>typeof x==='string'?x.trim():'';
 const norm=x=>text(x).normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
 const dated=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 const absolute=x=>{
  if(typeof x!=='string'||!/^[\w:/?.%&=#;~!+$,*()@\[\]'-]+$/u.test(x))return '';
  try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
 };
 const portrait=x=>absolute(x)||(/^assets\/(?:[\w.-]+\/)*[\w.-]+\.(?:jpe?g|png|webp|avif)$/i.test(x||'')&&!x.split('/').some(v=>v==='..'||v==='.')?x:'');
 const query=(path,obj)=>path+'?'+new URLSearchParams(Object.entries(obj).filter(([,v])=>v!==undefined&&v!==null&&v!=='')).toString();
 const playerHref=(gender,team,id)=>query('d2-players.html',{gender,team,player:id});
 const teamHref=(gender,team)=>query('d2-team.html',{gender,team});
 const gameHref=(gender,id)=>query('d2-game.html',{gender,game:String(id)});
 const validRow=(p,team)=>p&&typeof p.id==='string'&&!!p.id&&!!text(p.name)&&teamKey(p.team_id)&&(!team||p.team_id===team);
 const rowList=(payload,gender,team)=>{
  if(!payload||payload.schema!==1||payload.division!=='II'||payload.season!==SEASON||payload.gender!==gender||
    (team&&payload.team_id!==team)||!Array.isArray(payload.players))return null;
  if(!payload.players.every(p=>validRow(p,team)))return null;
  const list=payload.players;
  if(new Set(list.map(p=>p.team_id+'\u0000'+p.id)).size!==list.length)return null;
  return list;
 };
 function pick(rows,id,name){
  if(id){const hits=rows.filter(p=>p.id===id);return hits.length===1?hits[0]:null;}
  if(name){const hits=rows.filter(p=>norm(p.name)===norm(name));return hits.length===1?hits[0]:null;}
  return null;
 }
 function fmt(v,average=false){return (average?num(v):int(v))?(average?v.toFixed(1):String(v)):'—';}
 function stat(row,key,average=false){
  if(key==='minutes_seconds'){
   const val=row?.[key];
   if(!num(val))return '—';
   const s=Math.round(val);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  }
  if(pair[key]){const [m,a]=pair[key].map(x=>row?.[x]);if(!(average?num(m)&&num(a):int(m)&&int(a))||m>a)return '—';
   return fmt(m,average)+'–'+fmt(a,average);}
  if(/^retro_/.test(key))return typeof row?.[key]==='number'&&Number.isFinite(row[key])?row[key].toFixed(1):'—';
  return fmt(row?.[key],average);
 }
 function shotPct(row,key){
  const [m,a]=pair[key].map(x=>row?.[x]);
  return int(m)&&int(a)&&a>0&&m<=a?(100*m/a).toFixed(1)+'%':'—';
 }
 const minutes=v=>int(v)?String(v):typeof v==='string'&&/^(?:\d{1,3}(?::[0-5]\d|\.\d{1,2})?|DNP|DNS)$/i.test(v)?v:'—';
 const dates=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
 function dateLabel(value){
  const d=new Date(value+'T00:00:00Z');
  return dated(value)&&Number.isFinite(+d)?dates.format(d):'—';
 }
 const initial=name=>text(name).split(/\s+/u).slice(0,2).map(n=>[...n][0]||'').join('').toUpperCase()||'•';
 function photo(p,large=false){
  const src=portrait(p.photo_url), official=absolute(p.photo_source_url)||absolute(p.player_source_url);
  return '<span class="d2pl-portrait'+(large?' d2pl-portrait--large':'')+'" aria-hidden="true">'+
   '<span>'+esc(initial(p.name))+'</span>'+(src&&official?'<img '+(large?'':'loading="lazy" ')+'decoding="async" referrerpolicy="no-referrer" alt="" src="'+esc(src)+'">':'')+'</span>';
 }
 function wirePhotos(section){
  for(const img of section.querySelectorAll('.d2pl-portrait img')){const fail=()=>{img.remove()};
   img.addEventListener('error',fail,{once:true});if(img.complete&&!img.naturalWidth)fail();}
 }
 const pointsOf=p=>int(p?.games)?p.games:null;
 function directory(section,payload,rows,gender,team){
  const title=team?text(payload.team_name)||team:'Player Directory';
  const schools=new Set(rows.map(p=>p.team_id)).size;
  const coverage=payload.coverage||{};
  const progress=!team&&int(coverage.teams_in_edition)?' out of '+coverage.teams_in_edition+' listed DII schools':'';
  const counts=(!team&&int(coverage.players_with_photos)?' · '+coverage.players_with_photos+' verified headshots':'')+
    (!team&&int(coverage.players_with_logs)?' · '+coverage.players_with_logs+' players with game logs':'');
  const count=p=>pointsOf(p)===null?'Game count unavailable':p.games?String(p.games)+' verified games':'Roster only';
  section.innerHTML='<div class="d2pl-title"><p class="d2pl-kicker">'+(team?'TEAM PLAYER DIRECTORY':'DII '+(gender==='women'?'WOMEN’S':'MEN’S')+' PLAYER DESK')+' · 2026–27</p><h1>'+esc(title)+'</h1>'+
   (team?'<p><a href="'+esc(teamHref(gender,team))+'">Back to Team Desk</a> · <a href="'+esc(playerHref(gender))+'">All DII players</a></p>':
    '<p>Find a player by name or school. Game totals include verified archived player lines only.</p>')+'</div>'+
   '<div class="d2pl-tools"><label for="d2pl-search">Search players'+(team?'':' or schools')+'</label><input id="d2pl-search" type="search" autocomplete="off" placeholder="Search…" /></div>'+
   '<p role="status" id="d2pl-count" class="d2pl-muted"></p><ol class="d2pl-grid" id="d2pl-list"></ol>'+
   '<button class="d2pl-more" id="d2pl-more" type="button" hidden>Show more players</button>'+
   '<p class="d2pl-muted d2pl-coverage">Coverage: '+rows.length+' listed players'+(team?'':' across '+schools+' schools'+progress)+counts+
   '. A player can be listed from an official roster before any verified player lines are available.</p>';
  const input=section.querySelector('#d2pl-search'), out=section.querySelector('#d2pl-list'), button=section.querySelector('#d2pl-more'), status=section.querySelector('#d2pl-count');
  const sorted=rows.slice().sort((a,b)=>a.name.localeCompare(b.name)||String(a.team_name||a.team_id).localeCompare(b.team_name||b.team_id));
  let limit=48;
  function draw(){
   const q=norm(input.value);
   const matching=sorted.filter(p=>!q||norm(p.name).includes(q)||(!team&&norm(p.team_name||p.team_id).includes(q)));
   out.innerHTML=matching.slice(0,limit).map(p=>'<li><a href="'+esc(playerHref(gender,p.team_id,p.id))+'">'+photo(p)+
    '<span class="d2pl-row-name"><strong>'+esc(p.name)+'</strong><span>'+esc(team?(text(p.position)||'Division II'):(p.team_name||p.team_id))+'</span></span>'+
    '<span class="d2pl-row-context">'+esc(count(p))+'</span></a></li>').join('');
   status.textContent=matching.length?'Showing '+Math.min(limit,matching.length)+' of '+matching.length+' players.':'No matching players in the published data.';
   button.hidden=limit>=matching.length;wirePhotos(out);
  }
  input.addEventListener('input',()=>{limit=48;draw()});
  button.addEventListener('click',()=>{limit+=48;draw()}); draw();
 }
 function statGames(counts,key){
  if(pair[key]){const [m,a]=pair[key].map(x=>counts?.[x]);return int(m)&&m===a?String(m):'—';}
  return fmt(counts?.[key]);
 }
 function seasonTable(p){
  const headers=PRODUCTION.map(([,short,label])=>'<th scope="col"><abbr title="'+esc(label)+'">'+short+'</abbr></th>').join('');
  return '<div class="d2pl-scroll" tabindex="0" role="region" aria-label="Season stats, scroll for more columns">'+
   '<table><thead><tr><th scope="col">Sample</th>'+headers+'</tr></thead><tbody>'+
   [['Totals',p.totals,false],['Per game',p.averages,true]].map(([label,row,avg])=>'<tr><th scope="row">'+label+'</th>' +PRODUCTION.map(([k])=>'<td>'+esc(stat(row,k,avg))+'</td>').join('')+'</tr>').join('')+(p.stat_games?'<tr><th scope="row">Games with stat</th>' +PRODUCTION.map(([k])=>'<td>'+statGames(p.stat_games,k)+'</td>').join('')+'</tr>':'')+'</tbody></table></div>';
 }
 function gameLog(p,gender){
  const rows=Array.isArray(p.game_log)?p.game_log.filter(x=>x&&dated(x.date)&&x.id).slice().sort((a,b)=>b.date.localeCompare(a.date)||String(a.id).localeCompare(String(b.id))):[];
  if(!rows.length)return '<p class="d2pl-muted">No verified individual box-score lines are published for this player yet.</p>';
  return '<div class="d2pl-scroll" tabindex="0" role="region" aria-label="Game log, scroll for more columns"><table><thead><tr>'+
   '<th scope="col">Game</th><th scope="col">Result</th><th scope="col">MIN</th>'+
   STATS.map(([,short,label])=>'<th scope="col"><abbr title="'+esc(label)+'">'+short+'</abbr></th>').join('')+'</tr></thead><tbody>'+
   rows.map(g=>{
    const site=text(g.site).toLowerCase();
    const tag=site==='away'||site==='@'?'at ':site==='neutral'||site==='(n)'?'vs. (N) ':site==='home'||site==='vs'?'vs. ':'';
    const result=int(g.team_score)&&int(g.opponent_score)?(g.team_score>g.opponent_score?'W ':g.team_score<g.opponent_score?'L ':'')+g.team_score+'–'+g.opponent_score:'—';
    return '<tr><th scope="row"><a href="'+esc(gameHref(gender,g.id))+'">'+esc(tag+(text(g.opponent_name)||text(g.opponent)||'View game'))+'</a><small>'+esc(dateLabel(g.date))+'</small></th>'+
     '<td>'+esc(result)+'</td><td>'+esc(minutes(g.minutes))+'</td>'+STATS.map(([k])=>'<td>'+esc(stat(g,k))+'</td>').join('')+'</tr>';
   }).join('')+'</tbody></table></div>';
 }
 function profile(section,p,gender){
  const official=absolute(p.photo_source_url)||absolute(p.player_source_url), shot=portrait(p.photo_url);
  const roster=absolute(p.roster_url)||official;
  const pct=k=>{const v=p.shooting?.[k];return num(v)&&v<=100?v.toFixed(1)+'%':'—';};
  const bio=[p.position,p.height,p.class_year].map(text).filter(Boolean).join(' · ');
  const gp=pointsOf(p);
  const headline=(k,label)=>'<div><dt>'+label+'</dt><dd>'+fmt(p.averages?.[k],true)+'</dd></div>';
  section.innerHTML='<p class="d2pl-crumb"><a href="'+esc(playerHref(gender,p.team_id))+'">Team players</a> · <a href="'+esc(teamHref(gender,p.team_id))+'">Team Desk</a></p>'+
   '<header class="d2pl-profile">'+photo(p,true)+'<div><p class="d2pl-kicker">DII PLAYER · 2026–27</p><h1>'+esc(p.name)+'</h1><p><a href="'+esc(teamHref(gender,p.team_id))+'">'+esc(p.team_name||p.team_id)+'</a>'+(bio?' · '+esc(bio):'')+'</p>'+
   (roster?'<a class="d2pl-photo-source" href="'+esc(roster)+'" target="_blank" rel="noopener noreferrer">Official roster ↗</a>':'')+
   (shot&&official?'':'<span class="d2pl-muted">No verified headshot available</span>')+'</div></header>'+
   '<dl class="d2pl-highlights"><div><dt>Box-score games</dt><dd>'+fmt(gp)+'</dd></div>'+
   headline('points','Points / game')+headline('reb','Rebounds / game')+headline('ast','Assists / game')+'</dl>'+
   '<section class="d2pl-section"><h2>Season production</h2><p class="d2pl-muted">2026–27 · Verified box-score appearances only, not official season games played. Missing stats are shown as dashes, not zeroes.</p>'+seasonTable(p)+
   '<p class="d2pl-splits"><span><b>FG%</b> '+pct('fg_pct')+'</span><span><b>3PT%</b> '+pct('tp_pct')+'</span><span><b>FT%</b> '+pct('ft_pct')+'</span></p></section>'+
   '<section class="d2pl-section"><h2>Game log</h2>'+gameLog(p,gender)+'</section>';
  wirePhotos(section);
 }
 function unavailable(error){
  const section=root.document.getElementById('d2pl-content');
  if(!section)return;
  section.setAttribute('aria-busy','false');
  section.innerHTML='<h1>Player data unavailable</h1><p role="status">'+esc(error?.message||'The verified DII player data is unavailable.')+'</p>';
 }
 async function init(){
  const d=root.document, section=d.getElementById('d2pl-content');
  const params=new URLSearchParams(root.location.search);
  const gender=edition(params.get('gender')), rawTeam=params.get('team');
  const team=teamKey(rawTeam)?rawTeam:null, id=params.get('player'), name=params.get('name');
  const editionHome='d2-'+(gender==='women'?'womens':'mens')+'-basketball.html';
  d.getElementById('d2pl-home').href=editionHome;
  d.getElementById('d2pl-teams').href=editionHome+'?view=teams';
  d.querySelector('[data-edition="'+gender+'"]').setAttribute('aria-current','page');
  if(rawTeam&&!team||!team&&(id||name))throw Error('Choose a team before opening a player profile.');
  const path='data/d2-players/'+gender+'/'+(team?'teams/'+team+'.json':'index.json');
  let response;
  try{response=await root.fetch(path,{cache:'no-cache',signal:AbortSignal.timeout(12000)});}
  catch{throw Error('The verified player archive could not be loaded.');}
  if(!response.ok)throw Error(team?'No verified player archive is published for this team yet.':'The verified player archive is not published yet.');
  const payload=await response.json();
  const players=rowList(payload,gender,team);
  if(!players)throw Error('The player file did not match the requested Division II edition.');
  section.setAttribute('aria-busy','false');
  if(team&&(id||name)){
   const p=pick(players,id,name);
   if(p){d.title=p.name+' | DII Player Desk | Sporting Life & Times'; profile(section,p,gender);return;}
   section.innerHTML='<h1>Player not found</h1><p role="status">The archive has no unique match. <a href="'+esc(playerHref(gender,team))+'">Browse this team’s published players</a>.</p>';return;
  }
  directory(section,payload,players,gender,team);
 }
 return {init,unavailable,playerHref,pick,rowList,shotPct,stat,portrait};
});
