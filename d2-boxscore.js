/* Archived DII team/individual boxes. No downloads until the game is opened. */
((root,factory)=>{
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SLTD2BoxScore=api;
})(typeof globalThis==='object'?globalThis:this,root=>{
 'use strict';
 const season='2026-27', selector='[data-d2-boxscore]';
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const int=x=>Number.isSafeInteger(x)&&x>=0;
 const edition=x=>x==='men'||x==='women';
 const dated=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 const source=x=>typeof x==='string'&&/^https:\/\/[a-z0-9.-]+(?:[/:?#]|$)/i.test(x)&&!/[\s<>\\]/.test(x)?x:'';
 const optional=v=>int(v)?String(v):'—';
 const shot=(r,m,a)=>int(r?.[m])&&int(r?.[a])&&r[m]<=r[a]?r[m]+'–'+r[a]:'—';
 const minutes=v=>typeof v==='string'&&/^(?:\d{1,3}(?::[0-5]\d|\.\d{1,2})?|DNP|DNS)$/i.test(v)?v:int(v)?String(v):'—';
 const playerFields=[['MIN',x=>minutes(x.minutes)],['PTS',x=>optional(x.points)],['FG',x=>shot(x,'fgm','fga')],['3PT',x=>shot(x,'tpm','tpa')],['FT',x=>shot(x,'ftm','fta')],
  ['OREB',x=>optional(x.orb)],['REB',x=>optional(x.reb)],['AST',x=>optional(x.ast)],['STL',x=>optional(x.stl)],['BLK',x=>optional(x.blk)],['TO',x=>optional(x.to)],['PF',x=>optional(x.pf)]];
 const teamFields=[['Points','points'],['Field goals',r=>shot(r,'fgm','fga')],['3-pointers',r=>shot(r,'tpm','tpa')],['Free throws',r=>shot(r,'ftm','fta')],
  ['Offensive rebounds','orb'],['Total rebounds','reb'],['Assists','ast'],['Steals','stl'],['Blocks','blk'],['Turnovers','to'],['Personal fouls','pf']];
 const empty='This final does not have a verified archived box score yet.';
 const orientationTag='d2-two-school-site-orientation-v1';
 const reviewedBoxUrls=new Set([
  'https://vuusports.com/sports/mens-basketball/stats/2026-27/winston-salem-state-university/boxscore/5339',
  'https://wssurams.com/boxscore.aspx?id=5319&path=mbball'
 ]);
 const reviewedOrientations=new Map([
  ['6664847',['2026-11-21','virginia-union','winston-salem-state',65,36,reviewedBoxUrls]],
  ['d2schoolgrid-2026-men-anderson-2026-11-19-clayton-state',
   ['2026-11-19','anderson','clayton-state',81,82,new Set(['https://claytonstatesports.com/sports/mens-basketball/stats/2026-27/anderson-university-sc-/boxscore/7715'])]]
 ]);
 function scoresFirstBox(g,match){
  // A score release can precede the box archive. Keep the approved older
  // archive bound to each team; never reverse an unreviewed box source.
  if(match.siteOrientation!==orientationTag||match.gender!=='men')return g;
  const review=reviewedOrientations.get(match.id);
  if(!review)return g;
  const [date,away,home,awayScore,homeScore,urls]=review;
  if(match.date!==date||match.away!==away||match.home!==home||
    match.away_score!==awayScore||match.home_score!==homeScore||g?.source_type!=='school'||
    !urls.has(g.official_url)||g.away!==home||g.home!==away||
    g.away_score!==homeScore||g.home_score!==awayScore)return g;
  return {...g,away:g.home,home:g.away,away_score:g.home_score,home_score:g.away_score,
    away_stats:g.home_stats,home_stats:g.away_stats,away_players:g.home_players,home_players:g.away_players};
 }
 function lookup(payload,match){
  if(payload?.schema!==1||payload.season!==season||payload.division!=='II'||payload.gender!==match.gender||payload.date!==match.date)return null;
  if(!payload.games||!Object.hasOwn(payload.games,String(match.id)))return null;
  const g=scoresFirstBox(payload.games[String(match.id)],match);
  if(!g||String(g.id)!==String(match.id)||g.date!==match.date||
    g.away!==match.away||g.home!==match.home||g.away_score!==match.away_score||g.home_score!==match.home_score||
    g.away_stats?.points!==match.away_score||g.home_stats?.points!==match.home_score)return null;
  return g;
 }
 function slot(g,away,home,gender){
  if(g?.status!=='final'||g.verified!==true||!edition(gender)||!dated(g.date)||!g.id||
    !int(g.away_score)||!int(g.home_score)||g.away_score===g.home_score||!g.away||!g.home||g.away===g.home)return '';
  const request={id:String(g.id),date:g.date,away:g.away,home:g.home,
    away_score:g.away_score,home_score:g.home_score,gender,awayName:away.name,homeName:home.name,
    awaySlug:away.slug,homeSlug:home.slug,source_url:source(g.source_url)};
  if(g.site_orientation_correction?.method===orientationTag)request.siteOrientation=orientationTag;
  return '<section class="d2-boxscore" aria-label="Verified box score" data-d2-boxscore="'+esc(JSON.stringify(request))+'"><h3>Box Score</h3><p role="status">Waiting for verified box score…</p></section>';
 }
 function playerRows(rows){
  return Array.isArray(rows)?rows.filter(x=>x&&typeof x.name==='string'&&x.name.trim()):[];
 }
 function playerTable(rows,name,gender,team){
  const profile=n=>typeof team==='string'&&/^[a-z0-9][a-z0-9_-]{0,120}$/i.test(team)?
   '<a href="d2-players.html?'+esc(new URLSearchParams({gender,team,name:n}))+'">'+esc(n)+'</a>':esc(n);
  if(!rows.length)return '<section class="d2-boxscore-team"><h4>'+esc(name)+'</h4><p>Verified player totals are not available for this team.</p></section>';
  return '<section class="d2-boxscore-team"><h4>'+esc(name)+'</h4>'+
    '<div class="d2-boxscore-scroll" tabindex="0" role="region" aria-label="'+esc(name)+' player box score, scroll for more columns"><table>'+
    '<thead><tr><th scope="col">Player</th>'+playerFields.map(([h])=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(r=>'<tr><th scope="row">'+profile(r.name)+'</th>'+playerFields.map(([,get])=>'<td>'+esc(get(r))+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div></section>';
 }
 function impactGroup(rows,name,score){
  return {name,points:score,rows:rows.map((r,i)=>[String(i+1),r.name,r.points,r.orb,
    int(r.reb)&&int(r.orb)&&r.reb>=r.orb?r.reb-r.orb:null,r.ast,r.stl,r.blk,r.to,r.fga,r.fta])};
 }
 function render(g,match){
  const stat=(team,metric)=>esc(typeof metric==='function'?metric(team):optional(team[metric]));
  const url=source(g.official_url), support=source(g.boxscore_support_url);
  const away=playerRows(g.away_players),home=playerRows(g.home_players);
  const impact=root.SLTCBBImpact?.boxMarkup([impactGroup(away,match.awayName,g.away_score),impactGroup(home,match.homeName,g.home_score)])||'';
  return '<h3>Verified Box Score</h3>'+
   '<div class="d2-boxscore-scroll" role="region" aria-label="Team box score" tabindex="0"><table><thead><tr><th scope="col">Team totals</th>'+
   '<th scope="col">'+esc(match.awayName)+'</th><th scope="col">'+esc(match.homeName)+'</th></tr></thead><tbody>'+
   teamFields.map(([label,get])=>'<tr><th scope="row">'+esc(label)+'</th><td>'+stat(g.away_stats,get)+'</td><td>'+stat(g.home_stats,get)+'</td></tr>').join('')+
   '</tbody></table></div><div class="d2-boxscore-players">'+playerTable(away,match.awayName,match.gender,match.away)+playerTable(home,match.homeName,match.gender,match.home)+'</div>'+
   (typeof g.boxscore_note==='string'&&g.boxscore_note?'<p class="d2-boxscore-note">'+esc(g.boxscore_note)+
     (support?' <a href="'+esc(support)+'" target="_blank" rel="noopener noreferrer">Supporting scorebook ↗</a>':'')+'</p>':'')+
   '<p class="d2-boxscore-note">FG, 3PT and FT show made–attempted. A dash means the source did not supply the stat.'+
   (url?' <a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Box-score source ↗</a>':'')+'</p>'+impact;
 }
 const pending=new Map();
 function loadDay(match){
  const path='data/d2-boxscores/'+match.gender+'/'+match.date+'.json';
  if(!pending.has(path))pending.set(path,root.fetch(path,{cache:'no-cache',signal:AbortSignal.timeout(10000)}).then(async r=>{
   if(!r.ok)throw Error('Archive unavailable');
   return r.json();
  }).catch(e=>{pending.delete(path);throw e;}));
  return pending.get(path);
 }
 function visible(node){
  for(let el=node.parentElement;el;el=el.parentElement)if(el.localName==='details'&&!el.open)return false;
  return true;
 }
 function unavailable(node,match){
  node.innerHTML='<h3>Box Score</h3><p role="status">'+empty+'</p>';
  // Preserve the previous per-game player data/Impact fallback for source-linked games while the archive fills.
  if(root.SLTBoxImpact?.ncaaSlot&&match.awaySlug&&match.homeSlug){
   const legacy=root.SLTBoxImpact.ncaaSlot(match,{name:match.awayName,slug:match.awaySlug},
     {name:match.homeName,slug:match.homeSlug},match.gender,2);
   const staging=root.document.createElement('template');
   staging.innerHTML=legacy;
   const fallback=staging.content.querySelector('[data-verified-impact]');
   if(fallback){node.append(fallback);void root.SLTBoxImpact.fill(fallback);}
  }
 }
 async function load(node){
  if(node.dataset.boxscoreState||!visible(node))return;
  let match;try{match=JSON.parse(node.dataset.d2Boxscore);}catch{return;}
  if(!dated(match.date)||!edition(match.gender))return;
  node.dataset.boxscoreState='loading';
  let g;try{g=lookup(await loadDay(match),match);}catch{/* an unverified or absent archive stays missing */}
  if(g){node.innerHTML=render(g,match);node.dataset.boxscoreState='loaded';}
  else{unavailable(node,match);node.dataset.boxscoreState='unavailable';}
 }
 function mount(doc){
  function visit(el){
   if(el.nodeType!==1)return;
   if(el.matches(selector))void load(el);
   el.querySelectorAll(selector).forEach(node=>void load(node));
  }
  doc.addEventListener('toggle',event=>{
   if(event.target.localName==='details'&&event.target.open)visit(event.target);
  },true);
  new root.MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(visit))).observe(doc.body,{childList:true,subtree:true});
  visit(doc.body);
 }
 if(root.document?.body)mount(root.document);
 return {lookup,slot,render};
});
