/* Shared first- and second-round Bracket Watch layout. */
(() => {
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));


function seedBoard(f,name,label){
 const regions=[...f.regions].sort((a,b)=>f.bracket[a][1].teams[0].trueSeed-f.bracket[b][1].teams[0].trueSeed);
 const cell=slot=>'<td><div class="seed-board-slot'+(slot.teams.length>1?' seed-board-slot--opening':'')+'">'+
  slot.teams.map(t=>'<div class="seed-board-team">'+name(t)+'<small>Overall #'+esc(t.trueSeed)+'</small></div>')
   .join('<span class="seed-board-divider">Opening Round</span>')+'</div></td>';
 return '<section class="seed-board" id="seed-lines" aria-labelledby="seed-board-title">'+
  '<div class="seed-board-heading"><div><p class="seed-section-kicker">Four regions · 16 lines</p>'+
  '<h3 id="seed-board-title">Seed Lines · Regional S-Curve</h3>'+
  '<p class="muted">The four columns follow the No. 1 seeds in true-seed order. Actual placements reflect conference, rematch and geographic constraints.</p></div>'+
  '<span class="seed-board-legend"><span aria-hidden="true"></span> Opening Round slot</span></div>'+
  '<p class="seed-board-scroll-hint" id="seed-board-scroll-hint">Scroll the grid to see all four regions.</p>'+
  '<div class="seed-board-scroll" role="region" aria-labelledby="seed-board-title" aria-describedby="seed-board-scroll-hint" tabindex="0">'+
  '<table class="seed-board-table"><thead><tr><th scope="col" class="seed-board-line">Seed</th>'+
  regions.map(r=>'<th scope="col"><span>'+esc(label(r))+'</span><small>No. 1 seed · overall #'+esc(f.bracket[r][1].teams[0].trueSeed)+'</small></th>').join('')+
  '</tr></thead><tbody>'+Array.from({length:16},(_,i)=>'<tr><th scope="row" class="seed-board-line"><span>#'+(i+1)+'</span></th>'+
  regions.map(r=>cell(f.bracket[r][i+1])).join('')+'</tr>').join('')+'</tbody></table></div></section>';
}

function seedList(f,name,label){
 const selected=[...f.selected].sort((a,b)=>a.trueSeed-b.trueSeed);
 const placements=new Map();
 let duplicate=false;
 for(const region of f.regions)for(const slot of Object.values(f.bracket[region]))for(const t of slot.teams){
  const id=String(t.team_id);if(placements.has(id))duplicate=true;
  placements.set(id,{region,seed:slot.seed,opening:slot.opening});
 }
 const valid=selected.length===76&&placements.size===76&&!duplicate&&new Set(selected.map(t=>String(t.team_id))).size===76&&selected.every((t,i)=>t.trueSeed===i+1&&placements.has(String(t.team_id)));
 const adjustments=Array.isArray(f.aqSeedAdjustments)?f.aqSeedAdjustments:[];
 const aqNote=adjustments.length?'<details class="seed-aq-note"><summary>Opening Round true-seed adjustments</summary>'+
  '<p class="muted">The six automatic-qualifier games pair adjacent overall seeds from 65–76. These adjustments are part of the projected bracket, not changes to the RETRO ratings.</p>'+
  '<ul>'+adjustments.map(row=>'<li>'+esc(row.team)+' · #'+esc(row.from)+' → #'+esc(row.to)+' · '+esc(row.reason)+'</li>').join('')+'</ul></details>':'';
 const section='<section class="panel s-curve-panel" id="s-curve" aria-labelledby="s-curve-title"><header class="seed-section-heading">'+
  '<p class="seed-section-kicker">Projected field · 76 teams</p><h2 id="s-curve-title">Tournament Seed List · S-Curve</h2>'+
  '<p class="muted">Projected overall seed order, not RETRO rank. Regional placement reflects bracket adjustments; opening-round teams are listed individually.</p></header>';
 if(!valid)return section+'<p role="status">Seed list unavailable: projected field failed identity or placement validation.</p></section>';
 return section+aqNote+seedBoard(f,name,label)+'<section aria-labelledby="seed-order-title" class="seed-order">'+
  '<h3 id="seed-order-title">Overall Seed List · 1–76</h3><div class="seed-order-columns" aria-hidden="true">'+
  '<span>Overall</span><span>Team</span><span>RETRO</span><span>Bracket</span><span>Bid</span></div>'+
  '<ol class="seed-order-list" role="list">'+selected.map(t=>{
  const p=placements.get(String(t.team_id));
  const record=(t.overall_wins??t.wins)!=null&&(t.overall_losses??t.losses)!=null?(t.overall_wins??t.wins)+'–'+(t.overall_losses??t.losses):'—';
  return '<li class="seed-order-row"><strong class="seed-order-rank"><span class="seed-sr-only">Overall seed </span>#'+esc(t.trueSeed)+'</strong>'+
   '<div class="seed-order-team">'+name(t)+'<small>'+esc(t.conference)+' · '+esc(record)+'</small></div>'+
   '<div class="seed-order-retro"><strong><span class="seed-sr-only">RETRO rating </span>'+esc(Number.isFinite(t.elo)?Math.round(t.elo):'—')+'</strong><small>Rank '+esc(t.rank??'—')+'</small></div>'+
   '<div class="seed-order-placement"><strong>Seed '+esc(p.seed)+'</strong><small>'+esc(label(p.region))+'</small></div>'+
   '<div class="seed-order-bid"><span>'+esc(t.bid)+'</span>'+(p.opening?'<small>Opening Round</small>':'')+'</div></li>';
 }).join('')+'</ol></section></section>';
}

function render(f,name,label=region=>region+' region'){
function slotHTML(slot){return '<div class="slot"><span class="seed" aria-label="Seed '+esc(slot.seed)+'">'+esc(slot.seed)+'</span><div class="bracket-team-options">'+slot.teams.map(name).join('<span class="bracket-option-label">or</span>')+'</div></div>';}
function bracketRegion(f,region,index){
 const key=region.toLowerCase(),pairs=f.pairs;
 const match=([high,low],number)=>{
  const first=f.bracket[region][high],second=f.bracket[region][low];
  const site=[first.site?.city||'Site pending',first.site?.days].filter(Boolean).map(esc).join(' · ');
  return '<div class="match"><div class="bracket-match-note"><strong>Game '+number+'</strong><span>'+site+'</span></div>'+slotHTML(first)+slotHTML(second)+'</div>';
 };
 const pods=Array.from({length:pairs.length/2},(_,i)=>{
  const game=2*i+1;
  return '<div class="bracket-pod"><div class="bracket-pod-feed">'+match(pairs[2*i],game)+match(pairs[2*i+1],game+1)+
   '</div><div class="round-slot"><strong>Second round</strong><span>Winner of game '+game+' vs. winner of game '+(game+1)+'</span></div></div>';
 }).join('');
 return '<section class="region" id="region-'+esc(key)+'" role="tabpanel" aria-labelledby="region-tab-'+esc(key)+'" data-bracket-panel="'+esc(region)+'" '+(index===0?'':'hidden')+'><div class="region-head"><h2>'+esc(label(region))+'</h2><small>'+esc(f.regionSites?.[region] || 'Site pending')+' · Regional site</small></div><div class="bracket-pods">'+pods+'</div></section>';
}

return {regional:'<div class="bracket-region-tabs" role="tablist" aria-label="Projected region">'+f.regions.map((r,i)=>'<button type="button" role="tab" aria-selected="'+(i===0?'true':'false')+'" data-bracket-tab="'+esc(r)+'" id="region-tab-'+esc(r.toLowerCase())+'" aria-controls="region-'+esc(r.toLowerCase())+'">'+esc(f.regionSites?.[r] ? r : label(r))+'</button>').join('')+'</div>'+
 '<div class="bracket-grid bracket-grid--selectable">'+f.regions.map((r,i)=>bracketRegion(f,r,i)).join('')+'</div>',slotHTML,seedList:seedList(f,name,label)};
}
function bind(root){
 const regionTabs=[...root.querySelectorAll('[data-bracket-tab]')];
 const activateRegion=tab=>{
  const region=tab.dataset.bracketTab;
  regionTabs.forEach(x=>{const selected=x===tab;x.setAttribute('aria-selected',String(selected));x.tabIndex=selected?0:-1;});
  root.querySelectorAll('[data-bracket-panel]').forEach(panel=>{panel.hidden=panel.dataset.bracketPanel!==region;});
 };
 regionTabs.forEach((tab,index)=>{
  tab.tabIndex=index===0?0:-1;
  tab.addEventListener('click',()=>activateRegion(tab));
  tab.addEventListener('keydown',event=>{
   if(!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
   event.preventDefault();
   const step=event.key==='ArrowRight'?1:-1;
   const next=event.key==='Home'?0:event.key==='End'?regionTabs.length-1:(index+step+regionTabs.length)%regionTabs.length;
   activateRegion(regionTabs[next]);
   regionTabs[next].focus();
  });
 });
}
window.SLTBracketWatch={render,bind};
})();
