/* Division II adapter for the Conference Desk register and scorebug layout. */
(() => {
 'use strict';
 const leagues = [
  ['CACC','Central Atlantic Collegiate Conference','CACC'],
  ['CCAA','California Collegiate Athletic Association','CCAA'],
  ['CIAA','Central Intercollegiate Athletic Association','CIAA'],
  ['Carolinas','Conference Carolinas','CC'],
  ['ECC','East Coast Conference','ECC'],
  ['GAC','Great American Conference','GAC'],
  ['GLIAC','Great Lakes Intercollegiate Athletic Conference','GLIAC'],
  ['GLVC','Great Lakes Valley Conference','GLVC'],
  ['G-MAC','Great Midwest Athletic Conference','G-MAC'],
  ['GNAC','Great Northwest Athletic Conference','GNAC'],
  ['GSC','Gulf South Conference','GSC'],
  ['LSC','Lone Star Conference','LSC'],
  ['MIAA','Mid-America Intercollegiate Athletics Association','MIAA'],
  ['MEC','Mountain East Conference','MEC'],
  ['NE-10','Northeast 10 Conference','NE10'],
  ['NSIC','Northern Sun Intercollegiate Conference','NSIC'],
  ['PacWest','Pacific West Conference','PacWest'],
  ['PBC','Peach Belt Conference','PBC'],
  ['PSAC','Pennsylvania State Athletic Conference','PSAC'],
  ['RMAC','Rocky Mountain Athletic Conference','RMAC'],
  ['SAC','South Atlantic Conference','SAC'],
  ['SIAC','Southern Intercollegiate Athletic Conference','SIAC','Southern Intercol. Ath. Conf.'],
  ['Sunshine State','Sunshine State Conference','SSC'],
  ['Independent [ b ]','Independent','IND']
 ];
 // Official marks are sourced from the associated conference’s own site.
 const marks = {
  "CACC":{"site":"https://caccathletics.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/caccathletics.org/images/responsive_2024/logo_main.svg"},
  "CCAA":{"site":"https://goccaa.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/goccaa.sidearmsports.com/images/responsive_2023/logo_main.svg","dark":true},
  "CIAA":{"site":"https://theciaa.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/theciaa.com/images/responsive/nav_logo.svg"},
  "Carolinas":{"site":"https://conferencecarolinas.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/conferencecarolinas.com/images/responsive_2024/logo_main.svg","dark":true},
  "ECC":{"site":"https://eccsports.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/eccsports.org/images/responsive_2023/logo_main.svg"},
  "G-MAC":{"site":"https://greatmidwestsports.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/gmac.sidearmsports.com/images/responsive_2024/logo_main.png"},
  "GAC":{"site":"https://greatamericanconference.com/","art":"https://greatamericanconference.com/images/responsive/nav_logo.png"},
  "GLIAC":{"site":"https://gliac.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/gliac.org/images/responsive_2024/logo_main.svg"},
  "GLVC":{"site":"https://glvcsports.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/glvcsports.com/images/responsive_2021/logo-primary.svg"},
  "GNAC":{"site":"https://gnacsports.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/gnacsports.com/images/responsive_2024/footer-gnac.svg"},
  "GSC":{"site":"https://gscsports.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/gulfsouthconference.com/images/responsive_2022/logo_initials.svg"},
  "LSC":{"site":"https://lonestarconference.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/lonestarconference.org/images/responsive/main-logo-stacked.png"},
  "MEC":{"site":"https://mountaineast.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/mountaineast.org/images/responsive_2021/nav_main.svg"},
  "MIAA":{"site":"https://themiaa.com/","art":"https://themiaa.com/images/logos/site/site.png"},
  "NE-10":{"site":"https://northeast10.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/northeast10.org/images/responsive_2024/logo_main.svg"},
  "NSIC":{"site":"https://northernsun.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/northernsun.org/images/responsive_2020/main_logo_scroll.svg","dark":true},
  "PBC":{"site":"https://peachbeltconference.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/peachbeltconference.org/images/responsive/logo_main_small.svg"},
  "PSAC":{"site":"https://psacsports.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/psacsports.org/images/responsive_2021/logo_main.svg"},
  "PacWest":{"site":"https://thepacwest.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/pacificwestsports.org/images/responsive_2024/logo_main.png"},
  "RMAC":{"site":"https://rmacsports.org/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/rmacsports.org/images/responsive_2022/new_logo.svg"},
  "SAC":{"site":"https://thesac.com/","art":"https://thesac.com/images/logos/site/site.png"},
  "SIAC":{"site":"https://thesiac.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/thesiac.com/images/responsive/siac-logo_2021.svg"},
  "Sunshine State":{"site":"https://sunshinestateconference.com/","art":"https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/sunshinestateconference.com/images/responsive_2020/sunshinest_logo.svg"},
 };
 const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
 const resolve = name => leagues.find(row => row.some(key => normalize(key) === normalize(name)));
 const info = name => {
  const row = resolve(name);
  if (!row) return {name, short:name};
  const [key, full, short] = row;
  return {name:full,short,...marks[key]};
 };
 const pct = value => value == null ? '—' : (100*value).toFixed(1)+'%';
 const fields = [['place','Conference standings'],['school','School A–Z'],['league','Conference win %'],['overall','Overall win %'],['retro','Overall RETRO']];
 const mark = (conf,e) => '<span class="d2-conference-emblem'+(conf.dark?' d2-conference-emblem--dark':'')+'" aria-hidden="true">'+
  (conf.art?'<img src="'+e(conf.art)+'" alt="" class="slt-conference-crest" data-logo-watermark onerror="this.nextElementSibling.hidden=false;this.remove()">':'')+
  '<b'+(conf.art?' hidden':'')+'>'+e(conf.short)+'</b></span>';
 const dateLabel = day => new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'America/New_York'});
 function schedule(teams, games, compare, leagueIds){
  const members = new Set(teams.map(t => t.id));
  const fixtures = new Map();
  const priority = g => (g.status==='final'&&g.verified===true?16:g.status==='live'?8:0)+(g.verified===true?4:0)+(leagueIds.has(g.id)?2:0)+(g.start_time?1:0);
  for (const g of games) {
   if (!/^\d{4}-\d{2}-\d{2}$/.test(g.date||'') || !['live','final','scheduled'].includes(g.status) ||
    ![g.home,g.away].some(id=>members.has(id)) || g.exhibition || (g.status==='final'&&g.verified!==true)) continue;
   const key=g.date+'|'+[g.home,g.away].sort().join('|');
   const ex=fixtures.get(key);
   if (!ex || priority(ex)<priority(g)) fixtures.set(key,g);
  }
  return [...fixtures.values()].sort(compare);
 }
 function render({root,teams,games,model,href,teamHref,gameHref,crest,watermark,rank,compare,today,edition,renderGame,esc,setEditionLink}){
  const params=new URLSearchParams(location.search), requested=params.get('conference')||'';
  const names=[...new Set(teams.map(t=>t.conference).filter(Boolean))].sort((a,b)=>info(a).name.localeCompare(info(b).name));
  const matched=resolve(requested);
  const selected=names.find(name=>name===requested||(matched&&resolve(name)===matched));
  const section=(kicker,title)=>'<div class="panel-head"><div class="eyebrow">'+kicker+'</div><h2>'+title+'</h2></div>';
  if(!selected){
   const counts=new Map(names.map(c=>[c,teams.filter(t=>t.conference===c)]));
   root.innerHTML='<div class="eyebrow">From opening night to the conference race</div><h1>The conference desks.</h1>'+
    '<p>Verified standings, schools and schedules for '+esc(edition.toLowerCase())+' Division II basketball.</p>'+
    (requested?'<p class="note" role="status">Conference not found. Choose a league from the directory below.</p>':'')+
    '<div class="conf-grid">'+names.map(name=>{
     const conf=info(name), members=counts.get(name);
     return '<a class="conf-card" href="'+esc(href(name))+'">'+mark(conf,esc)+
      '<div class="eyebrow">'+members.length+' programs</div><h3>'+esc(conf.name)+'</h3>'+
      '<span class="logos">'+members.slice(0,5).map(t=>crest(t).replace(/ data-cbb-team-href="[^"]*"/,'')).join('')+'</span>'+
      '<small>Open conference desk →</small></a>';
    }).join('')+'</div>';
   return;
  }
  const conf=info(selected), data=model.board(teams,games,selected), leagueIds=new Set(data.fixtures.map(g=>g.id));
  if(setEditionLink)setEditionLink(conf.short);
  const rated=data.rows.filter(t=>rank(t)!=null&&Number.isFinite(t.rating));
  const avg=rated.length?(rated.reduce((sum,t)=>sum+t.rating,0)/rated.length).toFixed(1):'—';
  const confGames=schedule(data.rows,games,compare,leagueIds);
  const remaining=confGames.filter(g=>g.date>=today&&(g.status==='scheduled'||g.status==='live'));
  const allDays=[...new Set(confGames.map(g=>g.date))];
  const openingDay=allDays.includes(today)?today:remaining[0]?.date||allDays.at(-1)||today;
  const leader=data.verifiedFinals?data.rows.find(t=>t.leagueRate!=null)?.name:'To be determined';
  const transitions=data.rows.filter(t=>t.not_eligible_for_dii_elo).length;
  const hasEfficiency=data.rows.some(t=>Number.isFinite(t.efficiency?.adj_o));
  const metric=(value,label)=>'<div class="metric"><strong>'+esc(value)+'</strong><span>'+label+'</span></div>';
  document.title=conf.name+' Basketball | The Sporting Life & Times';
  root.innerHTML='<nav class="d2-conference-nav" aria-label="Conference navigation"><a href="'+esc(href(''))+'">← All conferences</a>'+
   '<label>Switch conference <select id="conference-select">'+names.map(name=>'<option value="'+esc(name)+'"'+(name===selected?' selected':'')+'>'+esc(info(name).name)+'</option>').join('')+'</select></label></nav>'+
   '<div class="conference-identity"><div class="conference-identity-main">'+mark(conf,esc)+
   '<div class="conference-nameplate"><p>'+esc(edition)+' basketball · Division II · 2026–27</p><h1>'+esc(conf.name)+'</h1></div></div>'+
   '<div class="conference-identity-meta"><span>'+data.rows.length+' listed programs</span><span>Conference leader: '+esc(leader)+'</span></div></div>'+
   '<div class="metrics">'+metric(data.rows.length,'Listed programs')+metric(avg,'Average RETRO')+metric(data.verifiedFinals,'Verified league finals')+metric(remaining.length,'Upcoming member games')+'</div>'+
   '<section class="panel victorian-seed-order victorian-unified-ledger"><div class="victorian-seed-crown" aria-hidden="true">❦ &nbsp; THE CONFERENCE REGISTER &nbsp; ❦</div>'+
   section('The conference race','Current Standings')+'<div id="conference-board"></div></section>'+
   '<div class="grid two conference-editorial-row"><div class="column"><section class="panel conference-news-edition">'+section('The league notebook','Conference Notebook')+
   '<div id="d2-conference-notebook"></div></section></div>'+
   '<div class="column"><section class="panel teal">'+section('Next on the schedule','Conference Game Book')+
   '<div class="slt-game-day-picker"><label for="conference-game-day">Games for</label><input id="conference-game-day" type="date" value="'+openingDay+'" aria-label="Choose conference game date">'+
   '<label for="d2-conference-game-filter">Show</label><select id="d2-conference-game-filter"><option value="all">All member games</option><option value="league">League games only</option></select></div>'+
   '<div class="d2-conference-date-nav"><button type="button" id="d2-conference-prev">← Previous game day</button><button type="button" id="d2-conference-next">Next game day →</button></div>'+
   '<div id="conference-slate" aria-live="polite"></div></section></div></div>';
  const $=id=>root.querySelector('#'+id);
  const picker=$('conference-select');
  picker.addEventListener('change',()=>location.assign(href(picker.value)));
  const board=$('conference-board');
  board.innerHTML='<div class="cfp-register d2-conference-register"><div class="cfp-toolbar"><label><span class="cfp-sort-label">Sort by</span><select id="d2-conf-sort">'+
   (hasEfficiency?[...fields,['offense','RETRO Offense'],['defense','RETRO Defense']]:fields).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label><button type="button" class="cfp-direction" id="d2-conf-direction"></button>'+
   '<span class="cfp-status">'+data.rows.length+' schools · '+(data.verifiedFinals?data.verifiedFinals+' verified league finals':'No verified league finals; ordered by RETRO')+'</span></div>'+
   '<ol class="cfp-list" id="d2-conference-pill-list" aria-label="Division II conference standings"></ol>'+
   '<p class="cfp-note">Overall reflects verified results in the Ledger and can lag the school’s official record. RETRO uses eligible DII games only. # in the RETRO chip is the national DII rank. Order is not an official tiebreaker.'+
   (transitions?' '+transitions+' transition or future program'+(transitions===1?' is':'s are')+' listed for reference, but excluded from DII RETRO.':'')+'</p></div>';
  let sort='place', reversed=false;
  const list=$('d2-conference-pill-list'),sorter=$('d2-conf-sort'),direction=$('d2-conf-direction');
  const nodes=new Map(data.rows.map(t=>{
   const shell=document.createElement('template');shell.innerHTML=crest(t);
   const badge=shell.content.firstElementChild;
   if(badge)badge.dataset.watermarkArt=watermark(t);
   const placeLabel=String(t.place), national=rank(t);
   const row={id:t.id,school:t.name,href:teamHref(t),mark:badge,placeLabel,confText:t.leagueRate==null?'—':t.leagueWins+'–'+t.leagueLosses,
    overallText:t.overallRate==null?'—':t.w+'–'+t.l,confPct:pct(t.leagueRate),overallPct:pct(t.overallRate),
    retroText:national!=null?t.rating.toFixed(1):'—',retroRank:national!=null?'#'+national:'—',
    offense:t.efficiency?.adj_o,defense:t.efficiency?.adj_d,
    offenseRank:t.efficiency?.offense_rank,defenseRank:t.efficiency?.defense_rank};
   const node=window.SLTConferencePills.pill(row,{efficiency:hasEfficiency});
   if(t.not_eligible_for_dii_elo){
    const flag=document.createElement('small');
    flag.className='d2-conference-transition';
    flag.textContent='Not rated';
    flag.title=t.membership_status||t.membership_note||'Not eligible for 2026–27 DII Elo';
    node.querySelector('.cfp-school-name').append(flag);
   }
   return [t.id,node];
  }));
  function renderStandings(){
   const order=model.sort(data.rows,sort,reversed);
   list.replaceChildren(...order.map(t=>nodes.get(t.id)));
   direction.textContent=sort==='school'?(reversed?'Z → A':'A → Z'):sort==='place'?(reversed?'Leader last ↓':'Leader first ↑'):sort==='defense'?(reversed?'High first ↓':'Low first ↑'):(reversed?'Low first ↑':'High first ↓');
   direction.setAttribute('aria-label','Reverse sort order. Current order: '+direction.textContent);
  }
  sorter.addEventListener('change',()=>{sort=sorter.value;reversed=false;renderStandings();});
  direction.addEventListener('click',()=>{reversed=!reversed;renderStandings();});
  renderStandings();
  const byId=new Map(teams.map(t=>[t.id,t]));
  const recent=confGames.filter(g=>g.status==='final'&&leagueIds.has(g.id)&&Number.isInteger(g.away_score)&&Number.isInteger(g.home_score)).slice(-4).reverse();
  $('d2-conference-notebook').innerHTML=(conf.site?'<p><a href="'+esc(conf.site)+'">Official '+esc(conf.short)+' reporting ↗</a></p>':'')+
   (recent.length?'<h3>Recent league finals</h3><ul class="d2-conference-recent">'+recent.map(g=>'<li><time datetime="'+g.date+'">'+esc(dateLabel(g.date))+
    '</time><a href="'+esc(gameHref(g))+'">'+esc((byId.get(g.away)?.name||'Away')+' '+g.away_score+'–'+g.home_score+' '+(byId.get(g.home)?.name||'Home'))+'</a></li>').join('')+'</ul>':
    '<p class="note">No verified league finals are available in the published feed.</p>');
  const day=$('conference-game-day'), filter=$('d2-conference-game-filter'), prev=$('d2-conference-prev'), next=$('d2-conference-next');
  let previous='',following='';
  function renderSlate(){
   const fixtures=filter.value==='league'?confGames.filter(g=>leagueIds.has(g.id)):confGames;
   const dates=[...new Set(fixtures.map(g=>g.date))];
   const selectedGames=fixtures.filter(g=>g.date===day.value);
   previous=dates.findLast(value=>value<day.value)||'';
   following=dates.find(value=>value>day.value)||'';
   prev.disabled=!previous;next.disabled=!following;
   $('conference-slate').innerHTML=selectedGames.length?selectedGames.map(renderGame).join(''):'<p class="note">No published games for this date and filter. Choose another game day.</p>';
  }
  day.addEventListener('change',renderSlate);filter.addEventListener('change',renderSlate);
  prev.addEventListener('click',()=>{if(previous){day.value=previous;renderSlate();}});
  next.addEventListener('click',()=>{if(following){day.value=following;renderSlate();}});
  renderSlate();
 }
 window.SLTD2ConferenceDesk={render,conferenceInfo:info};
})();
