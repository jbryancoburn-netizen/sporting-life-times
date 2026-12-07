/* Shared RETRO efficiency register, team/conference and matchup panels. */
(()=>{
'use strict';
const bothRanks=(team,cutoff=25)=>[team.offense_rank,team.defense_rank]
 .every(rank=>Number.isInteger(rank)&&rank>=1&&rank<=cutoff);
if(typeof module==='object'&&module.exports){module.exports={bothRanks};return;}
const nationalModes=['offense','defense','both25'];
const q=new URLSearchParams(location.search),path=location.pathname.split('/').pop(),gender=path.startsWith('ncaaw')||q.get('gender')==='women'?'women':'men';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>x==null?'—':Number(x).toFixed(1),rank=x=>x==null?'—':'#'+x;
const link=(mode)=>'ncaam-rankings.html?gender='+gender+'&poll='+mode;
const nav='<p><a href="'+link('retro')+'">Overall RETRO</a> · <a href="'+link('offense')+'">RETRO Offense</a> · <a href="'+link('defense')+'">RETRO Defense</a></p>';
const prefix=gender==='women'?'ncaaw':'ncaam';
let espnIds=new Map();
const schoolHref=t=>prefix+'-team.html?team='+encodeURIComponent(t.team_id);
const schoolId=t=>espnIds.get(String(t.team_id))||'';
const color=t=>{const p=window.MBBLogos?.colorForESPN?.(schoolId(t))?.primary;return /^#[0-9a-f]{6}$/i.test(p||'')?p:'#75583e'};
const crest=t=>/^\d+$/.test(schoolId(t))?'<img class="re-crest" src="assets/cbb-embossed-crests/'+schoolId(t)+'.png" alt="" loading="lazy" width="58" height="58" onerror="this.hidden=true">':'';
const watermark=t=>{
 const logo=window.MBBLogos?.byESPN?.(schoolId(t),'featured',t.team)||'';
 const raw=logo.match(/\bdata-watermark-art=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&')||'';
 return /^(?:assets\/|https:\/\/)[^\s<>"']+$/i.test(raw)&&!/\bcbb-embossed-crests\//i.test(raw)?
  '<img class="re-watermark" src="'+esc(raw)+'" alt="" aria-hidden="true" loading="lazy" decoding="async" onload="window.SLTBasketballScorebug?.cleanWatermark(this)">':'';
};
const rankTier=n=>{
 const t=window.SLTSportsScorebug?.retroRankTier?.(Number(n));
 return n!=null&&/^\d+$/.test(t||'')?' data-retro-tier="'+t+'"':'';
};
const school=t=>'<a class="re-school" href="'+schoolHref(t)+'">'+crest(t)+'<span><strong>'+esc(t.team)+'</strong><small>'+esc(t.conference||'Independent')+'</small></span></a>';
const metric=(label,value,r,local,kind)=>'<div class="re-metric re-'+kind+'"><div class="re-metric-pill"'+rankTier(r)+'><small>'+label+'</small><span class="re-metric-numbers"><b class="re-rank">'+rank(r)+'</b><strong>'+fmt(value)+'</strong></span></div>'+(local!=null?'<small>Conf. '+rank(local)+'</small>':'')+'</div>';
const rankGap=t=>t.offense_rank!=null&&t.defense_rank!=null?t.defense_rank-t.offense_rank:null;
const gapLabel=t=>{
 const gap=rankGap(t);
 return gap===null?'—':gap===0?'Even':(gap>0?'Offense ':'Defense ')+'by '+Math.abs(gap);
};
const details=(t,comparison)=>'<div class="re-secondary"><span>Overall <b>'+rank(t.overall_rank)+'</b></span><span>Net <b>'+fmt(t.adj_em)+'</b></span><span>Poss/G <b>'+fmt(t.possessions_per_game)+'</b></span><span>Player O/D <b>'+fmt(t.player_offense)+' / '+fmt(t.player_defense)+'</b></span><span>Boxes <b>'+t.games+'/'+t.verified_finals+'</b></span>'+(comparison?'<span>Rank gap <b>'+gapLabel(t)+'</b></span>':'')+'</div>';
const tile=(t,mode,conf,comparison=false)=>'<article class="re-card" style="--re-team:'+color(t)+'"><div class="re-identity">'+watermark(t)+'<span class="re-place"'+rankTier(t[mode+'_rank'])+' aria-label="National '+mode+' rank '+esc(t[mode+'_rank']??'unavailable')+'">'+rank(t[mode+'_rank'])+'</span>'+school(t)+'</div>'+metric('OFFENSE · AdjO',t.adj_o,t.offense_rank,conf?t.conference_offense_rank:null,'off')+metric('DEFENSE · AdjD',t.adj_d,t.defense_rank,conf?t.conference_defense_rank:null,'def') +details(t,comparison)+'</article>';
const table=(rows,mode='offense',conf=false)=>'<div class="re-register">'+[...rows].sort((a,b)=>(a[mode+'_rank']??1e9)-(b[mode+'_rank']??1e9)||a.team.localeCompare(b.team)).map(t=>tile(t,mode,conf)).join('')+'</div>';
const register=(target,rows,mode,conf,coverage)=>{
 target.innerHTML='<div class="re-toolbar"><label>Order by <select data-re-order><option value="offense">Offensive rank</option><option value="defense">Defensive rank</option></select></label><label>Find school <input type="search" placeholder="School or conference" data-re-search></label><span data-re-count></span></div><div data-re-results></div>'+coverage;
 const order=target.querySelector('[data-re-order]'),search=target.querySelector('[data-re-search]');order.value=mode;
 const paint=()=>{const term=search.value.trim().toLowerCase(),filtered=rows.filter(t=>(t.team+' '+t.conference).toLowerCase().includes(term));target.querySelector('[data-re-results]').innerHTML=table(filtered,order.value,conf);target.querySelector('[data-re-count]').textContent=filtered.length+' schools';};
 order.onchange=paint;search.oninput=paint;paint();
 // Preserve the filters while upgrading artwork if the registry arrived after first paint.
 window.MBBLogos?.ready?.then(()=>{
  if(target.isConnected&&target.querySelector('.re-card')&&!target.querySelector('.re-watermark'))paint();
 }).catch(()=>{});

};
function compareNational(target,rows,mode,coverage,onlyBoth=false){
 target.innerHTML='<div class="re-toolbar">'+
  (onlyBoth?'':'<label>Compare <select data-compare-filter><option value="all">All schools</option><option value="25">Top 25 in both</option><option value="50">Top 50 in both</option><option value="offense">Offense ahead by 50+ spots</option><option value="defense">Defense ahead by 50+ spots</option></select></label>')+
  '<label>Order by <select data-re-order><option value="offense">Offensive rank</option><option value="defense">Defensive rank</option><option value="overall">Overall RETRO rank</option><option value="net">Net efficiency</option><option value="gap">Absolute rank gap</option><option value="offenseGap">Offense ahead of defense</option><option value="defenseGap">Defense ahead of offense</option></select></label>'+
  '<label>Direction <select data-re-direction><option value="1">Best or largest first</option><option value="-1">Reverse order</option></select></label>'+
  '<label>Find school <input type="search" placeholder="School or conference" data-re-search></label>'+
  '<span data-re-count role="status"></span></div><div data-re-results></div>'+coverage;
 const filter=target.querySelector('[data-compare-filter]');
 const order=target.querySelector('[data-re-order]');
 const direction=target.querySelector('[data-re-direction]');
 const search=target.querySelector('[data-re-search]');
 const results=target.querySelector('[data-re-results]');
 const count=target.querySelector('[data-re-count]');
 const methods={
  offense:t=>t.offense_rank,
  defense:t=>t.defense_rank,
  overall:t=>t.overall_rank,
  net:t=>t.adj_em==null?null:-t.adj_em,
  gap:t=>rankGap(t)===null?null:-Math.abs(rankGap(t)),
  offenseGap:t=>rankGap(t)===null?null:-rankGap(t),
  defenseGap:rankGap
 };
 order.value=mode;
 function paint(){
  const term=search.value.trim().toLowerCase(),selection=onlyBoth?'25':filter.value;
  const shown=rows.filter(t=>{
   if(!(t.team+' '+t.conference).toLowerCase().includes(term))return false;
   if(selection==='all')return true;
   const gap=rankGap(t);
   if(gap===null)return false;
   if(selection==='offense')return gap>=50;
   if(selection==='defense')return gap<=-50;
   return bothRanks(t,Number(selection));
  });
  const value=methods[order.value];
  shown.sort((a,b)=>{
   const left=value(a),right=value(b);
   if(left==null||right==null)return Number(left==null)-Number(right==null)||a.team.localeCompare(b.team);
   return Number(direction.value)*(left-right)||a.team.localeCompare(b.team);
  });
  results.innerHTML=shown.length?'<div class="re-register">'+shown.map(t=>tile(t,mode,false,true)).join('')+'</div>':onlyBoth&&!term?'<p>No schools are currently ranked in the national top 25 in both offense and defense.</p>':'<p>No schools match these filters.</p>';
  count.textContent=shown.length+(shown.length===1?' school':' schools');
 }
 if(filter)filter.onchange=()=>{
  if(filter.value==='offense'||filter.value==='defense'){
   order.value=filter.value+'Gap';
   direction.value='1';
  }
  paint();
 };
 order.onchange=direction.onchange=search.oninput=paint;
 paint();
}
const norm=s=>String(s||'').toLowerCase().replace(/conference/g,'').replace(/[^a-z0-9]/g,'').replace('atlanticcoast','acc').replace('southeastern','sec');
function host(anchor,title){let box=document.createElement('section');box.id='retro-efficiency-panel';box.className='re-panel';box.innerHTML='<div class="re-mast"><small>SPORTING LIFE &amp; TIMES · THE HARDWOOD CHRONICLE</small><h2>'+title+'</h2></div>'+nav+'<div data-efficiency-body>Loading verified box scores…</div>';anchor.prepend(box);if(path.endsWith('-team.html')){box.dataset.cbbFormAttachment='efficiency';window.SLTCBBTeamForm?.attach(box);}return box.querySelector('[data-efficiency-body]');}
async function run(){
 const national=path==='ncaam-rankings.html',mode=q.get('poll'),onlyBoth=mode==='both25';
 const root=document.querySelector('[data-retro-efficiency-root]')||document.querySelector('main');if(!root)return;
 let target=null;
 if(national&&nationalModes.includes(mode)){
  target=document.getElementById('rank-content');
  const title=onlyBoth?'RETRO Top 25 in Offense & Defense':'RETRO '+(mode==='offense'?'Offense':'Defense');
  document.getElementById('rank-heading').textContent=title;
  if(onlyBoth){
   document.title=(gender==='women'?'Women’s ':'Men’s ')+title+' | Sporting Life & Times';
   document.getElementById('rank-intro').textContent='Teams ranked in the national top 25 in both RETRO offense and defense. The original ranks are shown, including ties at No. 25.';
  }
 }
 else if(path==='ncaam-slate.html'){} 
 else if(path==='cbb-player.html'&&q.get('season')&&q.get('season')!=='2027')return;
 else {let wrap=root; if(root.id==='app'||root.id==='desk'){wrap=document.createElement('div');if(path.endsWith('-team.html'))root.after(wrap);else root.before(wrap);}target=host(wrap,'RETRO Offensive & Defensive Ratings');}
 let d;try{const r=await fetch('data/cbb-retro-efficiency-'+gender+'.json',{cache:'no-store'});if(!r.ok)throw Error();d=await r.json();if(d.season!=='2026-27'||d.gender!==gender||!Array.isArray(d.teams))throw Error();}catch{if(target)target.textContent='Verified efficiency data unavailable.';return;}
 espnIds=new Map(Object.entries(d.espn_to_team||{}).map(([k,v])=>[String(v),k]));
 if(window.MBBLogos?.ready){try{await Promise.race([window.MBBLogos.ready,new Promise(r=>setTimeout(r,1200))]);}catch{}}
 const lookup=new Map(d.teams.map(t=>[String(t.team_id),t]));
 const byId=id=>lookup.get(String(id))||lookup.get(d.espn_to_team[String(id)]);
 const coverage='<p class="re-coverage">Verified box scores: '+d.games+' of '+d.expected+' D-I finals in the '+esc(d.as_of||'current')+' RETRO snapshot. Three covered games required to rank. Lower AdjD is better. Player Impact is a box-score estimate, not isolated defensive ability. Poss/G is not overtime-adjusted.</p>';
 if(path==='ncaam-slate.html'){
  const mount=()=>{for(const el of document.querySelectorAll('details[data-home-id][data-away-id]')){if(el.previousElementSibling?.classList.contains('retro-efficiency-matchup'))continue;const a=byId(el.dataset.awayId),h=byId(el.dataset.homeId);if(!a||!h)continue;const b=document.createElement('div');b.className='retro-efficiency-matchup';b.innerHTML='<div class="re-match-title">RETRO · OFFENSE vs. DEFENSE <small>Current ratings</small></div>'+[a,h].map(t=>'<div class="re-match-row" style="--re-team:'+color(t)+'">'+school(t)+'<span class="re-match-stat re-off"><small>OFF</small><b>'+rank(t.offense_rank)+'</b><small>'+fmt(t.adj_o)+'</small></span><span class="re-match-stat re-def"><small>DEF</small><b>'+rank(t.defense_rank)+'</b><small>'+fmt(t.adj_d)+'</small></span></div>').join('');el.before(b);}};
  mount();new MutationObserver(mount).observe(root,{childList:true,subtree:true});return;
 }
 if(!target)return;
 if(path.endsWith('-team.html')){target.closest('.re-panel')?.classList.add('re-team-panel');const t=byId(q.get('team'));target.innerHTML=t?table([t],'offense',true)+coverage:'Select a team to view efficiency.';return;}
 if(path.endsWith('-conference.html')){const conf=q.get('conference');if(conf)register(target,d.teams.filter(t=>norm(t.conference)===norm(conf)),'offense',true,coverage);else target.textContent='Choose a conference to view the conference efficiency table.';return;}
 if(path==='cbb-player.html'||path==='cbb-impact.html'){
  let players=d.players.filter(p=>p.games>=3);if(path==='cbb-player.html')players=d.players.filter(p=>p.player_id===q.get('player'));
  const render=field=>{const sorted=[...players].sort((a,b)=>b[field]-a[field]).slice(0,50);body.innerHTML='<div class="re-player-scroll"><table class="re-player-table"><thead><tr><th>Player</th><th>Off. Impact/G (rank)</th><th>Def. Impact/G (rank)</th><th>Games</th></tr></thead><tbody>'+sorted.map(p=>'<tr><td><a href="cbb-player.html?gender='+gender+'&season=2027&player='+encodeURIComponent(p.player_id)+'">'+esc(p.name)+'</a></td><td>'+fmt(p.offensive_impact)+' ('+rank(p.offense_rank)+')</td><td>'+fmt(p.defensive_impact)+' ('+rank(p.defense_rank)+')</td><td>'+p.games+'</td></tr>').join('')+'</tbody></table></div>'+coverage;};
  target.innerHTML='<label class="re-player-sort">Rank by <select><option value="offensive_impact">Offensive Impact</option><option value="defensive_impact">Defensive Impact</option></select></label><div></div>';const body=target.lastElementChild;target.querySelector('select').onchange=e=>render(e.target.value);render('offensive_impact');return;
 }
 if(national&&nationalModes.includes(mode)){
  if(!onlyBoth)document.getElementById('rank-intro').textContent=d.method;
  document.getElementById('rank-status').textContent=d.games+' verified box scores'+(onlyBoth&&d.as_of?' · As of '+d.as_of:'');
  compareNational(target,d.teams,onlyBoth?'offense':mode,coverage,onlyBoth);
  return;
 }
 if(national||path==='ncaam-elo.html'){target.innerHTML=coverage+'<p>Use the national offense and defense tables above to compare both ranks.</p>';return;}
 register(target,d.teams,'offense',false,coverage);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();