/* Prior results for DII/DIII rematches. Eligibility and data stay division/edition specific. */
(function(root,make){
 const api=make();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SLTCBBLowerSeries=api;
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const dash='–',pair=(a,b)=>a&&b&&String(a)!==String(b)?JSON.stringify([String(a),String(b)].sort()):'';
 const validDay=d=>typeof d==='string'&&/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d);
 const score=n=>Number.isSafeInteger(n)&&n>=0&&n<=500;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labelDate=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
 function build(games,division){
  const byPair=new Map();
  for(const g of games||[]){
   const key=pair(g?.away,g?.home);
   const checked=division===2?g?.verified===true:division===3&&g?.elo_eligible===true;
   if(!key||!g?.id||!validDay(g.date)||!checked||g.status!=='final'||g.schedule_only||g.exhibition||
      g.home_away_unresolved||g.score_conflict||g.conflict_sources?.length||
      !score(g.away_score)||!score(g.home_score)||g.home_score===g.away_score)continue;
   const awayWon=g.away_score>g.home_score;
   const result={id:String(g.id),date:g.date,winner:awayWon?g.away:g.home,loser:awayWon?g.home:g.away,
    won:Math.max(g.away_score,g.home_score),lost:Math.min(g.away_score,g.home_score)};
   if(!byPair.has(key))byPair.set(key,new Map());
   const dates=byPair.get(key);
   if(!dates.has(g.date))dates.set(g.date,result);
   else {
    const earlier=dates.get(g.date);
    if(earlier&&(earlier.id!==result.id||earlier.winner!==result.winner||earlier.won!==result.won||earlier.lost!==result.lost)){
     dates.set(g.date,null);
    }
   }
  }
  return new Map([...byPair].map(([key,dates])=>[key,[...dates].sort(([a],[b])=>b.localeCompare(a))]));
 }
 function previous(game,index){
  if(!validDay(game?.date)||game.exhibition||!index)return null;
  const key=pair(game.away,game.home);
  return index.get(key)?.find(([day,item])=>day<game.date&&item?.id!==String(game.id))?.[1]??null;
 }
 function render(result,teamName,href){
  if(!result||typeof teamName!=='function'||!/^d[23]-[a-z-]+\.html\?[^\s"'<>]+$/.test(href||''))return '';
  const date=labelDate.format(new Date(result.date+'T12:00:00Z'));
  const total=teamName(result.winner)+' '+result.won+dash+result.lost+' '+teamName(result.loser);
  return '<a class="cbb-archive-series" href="'+esc(href)+'" aria-label="'+
    esc('Season series, previous confirmed result '+date+': '+total+'. Open previous game details.')+'">'+
   '<strong>Season series</strong><span aria-hidden="true">·</span>'+
   '<span class="cbb-archive-series-score">'+esc(total)+'</span>'+
   '<span class="cbb-archive-series-date">'+esc(date)+'</span></a>';
 }
 return Object.freeze({build,previous,render});
});
