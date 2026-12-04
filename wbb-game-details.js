/* Expanded women-only game box scores. Verifies selected school before rendering. */
(()=>{'use strict';
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const team=new URLSearchParams(location.search).get('team')||new URLSearchParams(location.search).get('id');
if(!/^\d+$/.test(team||''))return;
async function retrieve(eventId,holder){
 const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/summary?event='+encodeURIComponent(eventId),{signal:AbortSignal.timeout(14000)});
 if(!response.ok)throw Error('Game box score unavailable');
 const data=await response.json();
 const competitors=data.header?.competitions?.[0]?.competitors||[];
 if(!competitors.some(c=>String(c.team?.id)===String(team)))throw Error('Game identity does not match selected school');
 let html='';
 const game=data.header?.competitions?.[0];
 const venue=game?.venue||{};
 if(venue.fullName||venue.address?.city||game?.attendance){
  html+='<section class="wbb-stat-block"><p>'+
    [venue.fullName,[venue.address?.city,venue.address?.state].filter(Boolean).join(', '),game.attendance?'Attendance: '+Number(game.attendance).toLocaleString('en-US'):''].filter(Boolean).map(safe).join(' · ')+'</p></section>';
 }
 window.SLTTeamDeskBox.render(holder,data,'women',eventId,team,html);
 holder.dataset.loaded='true';
}
const requestedGame=new URLSearchParams(location.search).get('game');
if(/^\d+$/.test(requestedGame||'')){
 const open=()=>{
  const button=document.querySelector('.wbb-stat-toggle[data-event="'+requestedGame+'"]');
  if(!button)return false;
  if(button.getAttribute('aria-expanded')!=='true')button.click();
  return true;
 };
 const observer=new MutationObserver(()=>{if(open())observer.disconnect();});
 observer.observe(document.body,{subtree:true,childList:true});
 setTimeout(()=>observer.disconnect(),15000);
 queueMicrotask(()=>{if(open())observer.disconnect();});
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('.wbb-stat-toggle');
 if(!button)return;
 const id=button.dataset.event;
 if(!/^\d+$/.test(id||''))return;
 const row=button.closest('tr'),detail=document.getElementById('wbb-detail-'+id);
 if(!row||!detail||row.dataset.gameId!==id)return;
 const opening=button.getAttribute('aria-expanded')!=='true';
 button.setAttribute('aria-expanded',String(opening));
 button.textContent=opening?'Close Stats ▴':'Game Stats ▾';
 detail.hidden=!opening;
 if(!opening)return;
 const holder=detail.querySelector('.wbb-game-stats');
 if(!holder||holder.dataset.loaded||holder.dataset.pending)return;
 holder.dataset.pending='true';
 holder.textContent='Retrieving published women’s box score…';
 try{await retrieve(id,holder)}catch(error){holder.textContent=error.message+'. This game’s verified result remains in the schedule.'}
 finally{delete holder.dataset.pending}
});
})();