/* Shared first- and second-round Bracket Watch layout. */
(() => {
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));


function seedBoard(f,name,label){
 const regions=[...f.regions].sort((a,b)=>f.bracket[a][1].teams[0].trueSeed-f.bracket[b][1].teams[0].trueSeed);
 const cell=(slot)=>'<td style="padding:.4rem;vertical-align:middle"><div style="border:1px solid var(--line,#8886);border-radius:1.2rem;padding:.5rem;min-width:9rem">'+slot.teams.map(t=>'<div style="display:flex;flex-direction:column;align-items:center;gap:.25rem"><small>Overall #'+esc(t.trueSeed)+'</small>'+name(t)+'</div>').join('<div style="text-align:center;font-size:.7rem">OR · Opening Round</div>')+'</div></td>';
 return '<section id="seed-lines" style="margin-bottom:1.5rem"><h3>Seed Lines · Regional S-Curve</h3><p class="muted">Actual projected bracket placements. Columns follow the overall No. 1 seeds in rank order. Conference, rematch and geographic constraints may alter ideal snake placement.</p><div style="overflow-x:auto"><table style="width:100%;border-collapse:separate;border-spacing:.15rem;text-align:center"><thead><tr><th scope="col">Seed</th>'+regions.map(r=>'<th scope="col">'+esc(label(r))+'</th>').join('')+'</tr></thead><tbody>'+Array.from({length:16},(_,i)=>'<tr><th scope="row">#'+(i+1)+'</th>'+regions.map(r=>cell(f.bracket[r][i+1])).join('')+'</tr>').join('')+'</tbody></table></div></section>';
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
 const section='<section class="panel" id="s-curve"><h2>Tournament Seed List · S-Curve</h2><p class="muted">Projected overall seed order, not RETRO rank. Regional placement reflects bracket adjustments; opening-round teams are listed individually.</p>';
 if(!valid)return section+'<p role="status">Seed list unavailable: projected field failed identity or placement validation.</p></section>';
 return section+seedBoard(f,name,label)+'<h3>Overall Seed List · 1–76</h3><div style="display:grid;gap:.35rem">'+selected.map(t=>{
  const p=placements.get(String(t.team_id));
  const record=(t.overall_wins??t.wins)!=null&&(t.overall_losses??t.losses)!=null?(t.overall_wins??t.wins)+'–'+(t.overall_losses??t.losses):'—';
  return '<article style="display:flex;align-items:center;flex-wrap:wrap;gap:.5rem 1rem;border:1px solid currentColor;border-radius:1.25rem;padding:.45rem .75rem"><strong style="min-width:2.2rem;font-variant-numeric:tabular-nums">#'+esc(t.trueSeed)+'</strong><div style="flex:1 1 13rem;min-width:0">'+name(t)+'<small style="display:block">'+esc(t.conference)+' · '+esc(record)+'</small></div><span>RETRO '+esc(Number.isFinite(t.elo)?Math.round(t.elo):'—')+' · Rank '+esc(t.rank??'—')+'</span><span><strong>#'+esc(p.seed)+'</strong> · '+esc(label(p.region))+'</span><small>'+esc(t.bid)+(p.opening?' · Opening Round':'')+'</small></article>';
 }).join('')+'</div></section>';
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
  return '<div class="bracket-pod"><div class="bracket-pod-feed">'+match(pairs[2*i],game)+match(pairs[2*i+1],game+1)+'</div><div class="round-slot"><strong>Second round</strong><span>Winner of game '+game+' vs. winner of game '+(game+1)+'</span></div></div>';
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
