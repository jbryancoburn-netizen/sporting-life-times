/* Shared RETRO efficiency register, team/conference and matchup panels. */
(()=>{
'use strict';
const q=new URLSearchParams(location.search),path=location.pathname.split('/').pop(),gender=path.startsWith('ncaaw')||q.get('gender')==='women'?'women':'men';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>x==null?'—':Number(x).toFixed(1),rank=x=>x==null?'—':'#'+x;
const link=(mode)=>'ncaam-rankings.html?gender='+gender+'&poll='+mode;
const nav='<p><a href="'+link('retro')+'">Overall RETRO</a> · <a href="'+link('offense')+'">RETRO Offense</a> · <a href="'+link('defense')+'">RETRO Defense</a></p>';
const prefix=gender==='women'?'ncaaw':'ncaam';
const table=(rows,mode='offense',conf=false)=>'<div style="overflow-x:auto"><table class="rank-table"><thead><tr><th>School</th><th>Overall</th><th>Off. rank</th><th>AdjO</th><th>Def. rank</th><th>AdjD</th><th>Net</th><th>Poss/G</th><th>Player O/D Impact per 100</th><th>Boxes/finals</th></tr></thead><tbody>'+[...rows].sort((a,b)=>(a[mode+'_rank']??1e9)-(b[mode+'_rank']??1e9)||a.team.localeCompare(b.team)).map(t=>'<tr><td><a href="'+prefix+'-team.html?team='+encodeURIComponent(t.team_id)+'">'+esc(t.team)+'</a></td><td>'+rank(t.overall_rank)+'</td><td>'+rank(t.offense_rank)+(conf?' / '+rank(t.conference_offense_rank):'')+'</td><td>'+fmt(t.adj_o)+'</td><td>'+rank(t.defense_rank)+(conf?' / '+rank(t.conference_defense_rank):'')+'</td><td>'+fmt(t.adj_d)+'</td><td>'+fmt(t.adj_em)+'</td><td>'+fmt(t.possessions_per_game)+'</td><td>'+fmt(t.player_offense)+' / '+fmt(t.player_defense)+'</td><td>'+t.games+'/'+t.verified_finals+'</td></tr>').join('')+'</tbody></table></div>';
const norm=s=>String(s||'').toLowerCase().replace(/conference/g,'').replace(/[^a-z0-9]/g,'').replace('atlanticcoast','acc').replace('southeastern','sec');
function host(anchor,title){let box=document.createElement('section');box.id='retro-efficiency-panel';box.className='panel';box.style.cssText='margin:1rem 0;padding:1rem;border-block:3px double currentColor';box.innerHTML='<h2>'+title+'</h2>'+nav+'<div data-efficiency-body>Loading verified box scores…</div>';anchor.prepend(box);return box.querySelector('[data-efficiency-body]');}
async function run(){
 const national=path==='ncaam-rankings.html',mode=q.get('poll');
 const root=document.querySelector('main');if(!root)return;
 let target=null;
 if(national&&['offense','defense'].includes(mode)){target=document.getElementById('rank-content');document.getElementById('rank-heading').textContent='RETRO '+(mode==='offense'?'Offense':'Defense');}
 else if(path==='ncaam-slate.html'){} 
 else if(path==='cbb-player.html'&&q.get('season')&&q.get('season')!=='2027')return;
 else {let wrap=root; if(root.id==='app'||root.id==='desk'){wrap=document.createElement('div');root.before(wrap);}target=host(wrap,'RETRO Offensive & Defensive Ratings');}
 let d;try{const r=await fetch('data/cbb-retro-efficiency-'+gender+'.json',{cache:'no-store'});if(!r.ok)throw Error();d=await r.json();if(d.season!=='2026-27'||d.gender!==gender)throw Error();}catch{if(target)target.textContent='Verified efficiency data unavailable.';return;}
 const lookup=new Map(d.teams.map(t=>[String(t.team_id),t]));
 const byId=id=>lookup.get(String(id))||lookup.get(d.espn_to_team[String(id)]);
 const coverage='<p class="note">Verified box scores: '+d.games+' of '+d.expected+' D-I finals in the '+esc(d.as_of||'current')+' RETRO snapshot. Three covered games required to rank. Lower AdjD is better. Player Impact is a box-score estimate, not isolated defensive ability. Poss/G is not overtime-adjusted.</p>';
 if(path==='ncaam-slate.html'){
  const mount=()=>{for(const el of document.querySelectorAll('details[data-home-id][data-away-id]')){if(el.previousElementSibling?.classList.contains('retro-efficiency-matchup'))continue;const a=byId(el.dataset.awayId),h=byId(el.dataset.homeId);if(!a||!h)continue;const b=document.createElement('div');b.className='retro-efficiency-matchup';b.style.cssText='font-size:.78rem;padding:.35rem .6rem;border-top:1px solid currentColor';b.textContent='Current RETRO · '+a.team+' O '+rank(a.offense_rank)+' / D '+rank(a.defense_rank)+' · '+h.team+' O '+rank(h.offense_rank)+' / D '+rank(h.defense_rank);el.before(b);}};
  mount();new MutationObserver(mount).observe(root,{childList:true,subtree:true});return;
 }
 if(!target)return;
 if(path.endsWith('-team.html')){const t=byId(q.get('team'));target.innerHTML=t?table([t],mode,true)+coverage:'Select a team to view efficiency.';return;}
 if(path.endsWith('-conference.html')){const conf=q.get('conference');target.innerHTML=conf?table(d.teams.filter(t=>norm(t.conference)===norm(conf)),'offense',true)+coverage:'Choose a conference to view the conference efficiency table.';return;}
 if(path==='cbb-player.html'||path==='cbb-impact.html'){
  let players=d.players.filter(p=>p.games>=3);if(path==='cbb-player.html')players=d.players.filter(p=>p.player_id===q.get('player'));
  const render=field=>{const sorted=[...players].sort((a,b)=>b[field]-a[field]).slice(0,50);body.innerHTML='<table><thead><tr><th>Player</th><th>Off. Impact/G (rank)</th><th>Def. Impact/G (rank)</th><th>Games</th></tr></thead><tbody>'+sorted.map(p=>'<tr><td><a href="cbb-player.html?gender='+gender+'&season=2027&player='+encodeURIComponent(p.player_id)+'">'+esc(p.name)+'</a></td><td>'+fmt(p.offensive_impact)+' ('+rank(p.offense_rank)+')</td><td>'+fmt(p.defensive_impact)+' ('+rank(p.defense_rank)+')</td><td>'+p.games+'</td></tr>').join('')+'</tbody></table>'+coverage;};
  target.innerHTML='<label>Sort <select><option value="offensive_impact">Offensive Impact</option><option value="defensive_impact">Defensive Impact</option></select></label><div></div>';const body=target.lastElementChild;target.querySelector('select').onchange=e=>render(e.target.value);render('offensive_impact');return;
 }
 if(national&&['offense','defense'].includes(mode)){document.getElementById('rank-intro').textContent=d.method;document.getElementById('rank-status').textContent=d.games+' verified box scores';target.innerHTML=table(d.teams,mode)+coverage;return;}
 if(national||path==='ncaam-elo.html'){target.innerHTML=coverage+'<p>Open the offensive and defensive national tables above.</p>';return;}
 target.innerHTML=table(d.teams,'offense')+coverage;
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();