/* Show the same dated reader forecast on the NBA homepage and legacy mini-ledgers. */
(()=>{'use strict';
let edition=null,pending=false;
function apply(){
 const cards=document.querySelectorAll('[data-nba-game][data-nba-date]');
 for(const card of cards){
  const source=card.dataset;
  const host=card.querySelector('summary')||card;
  let strip=host.querySelector('.nba-retro-schedule-forecast');
  const row=(source.nbaPhase==='pre'||source.nbaPhase==='upcoming')&&edition?.match({
   id:source.nbaGame,date:source.nbaDate,away:source.nbaAway,home:source.nbaHome,state:'pre'});
  if(!row){strip?.remove();continue;}
  const spread=Math.abs(row.spread_points),favorite=row.home_margin>=0?row.home:row.away;
  const value=spread===0?'Even':favorite+' −'+spread.toFixed(1);
  const line='RETRO · '+value+' · '+row.away_score+'–'+row.home_score;
  if(!strip){strip=document.createElement('span');strip.className='nba-retro-schedule-forecast';host.append(strip);}
  if(strip.textContent!==line)strip.textContent=line;
 }
}
function queue(){
 if(pending)return;pending=true;
 queueMicrotask(()=>{pending=false;apply();});
}
async function refresh(){
 try{edition=await window.NBAPublishedPredictions.load();}
 catch(error){edition=null;console.warn('NBA RETRO forecast:',error.message);}
 apply();
}
const target=document.getElementById('app');
if(target)new MutationObserver(queue).observe(target,{childList:true,subtree:true});
refresh();
setInterval(()=>{if(!document.hidden)refresh()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
