/* Adapt the verified team calendars to the shared Daily Ledger renderer. */
(function(root){
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

 async function loadEfficiency(gender){
  try{
   const response=await fetch('data/cbb-retro-efficiency-'+gender+'.json');
   if(!response.ok)return new Map();
   const data=await response.json();
   if(data.gender!==gender||data.season!=='2026-27'||!Array.isArray(data.teams))return new Map();
   return new Map(data.teams.map(row=>[String(row.team_id),{
    offenseRank:row.offense_rank,defenseRank:row.defense_rank,
    adjO:row.adj_o,adjD:row.adj_d,asOf:data.as_of
   }]));
  }catch{return new Map();}
 }

 const fixtureKey=(day,a,b)=>day+'|'+[String(a),String(b)].sort().join('-');

 async function loadConferenceGames(gender){
  const confirmed=new Set();
  try{
   const response=await fetch('data/cbb-conference-game-tags-'+gender+'-2027.json',{signal:AbortSignal.timeout(6000)});
   if(!response.ok)return confirmed;
   const data=await response.json();
   if(data.gender!==gender||data.season!=='2026-27')return confirmed;
   for(const [day,pairs] of Object.entries(data.days||{})){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Array.isArray(pairs))continue;
    for(const pair of pairs)if(typeof pair==='string'&&/^\d+-\d+$/.test(pair))confirmed.add(day+'|'+pair);
   }
  }catch{/* Missing evidence must not remove the schedule or guess league status. */}
  return confirmed;
 }

 function conferenceBadge({league,opponentLeague,day,teamId,opponentId,index,explicit,exhibition,canceled,neutral,tournament}){
  if(!league||league!==opponentLeague||/^independents?$/i.test(league)||
    exhibition||canceled||neutral||tournament||explicit===false)return '';
  if(explicit!==true&&!index?.has(fixtureKey(day,teamId,opponentId)))return '';
  const label=esc(league.replace(/\s+conference$/i,''))+' conference game';
  return '<span class="team-game-conference-tag" title="'+label+'" aria-label="'+label+'">Conference game</span>';
 }

 function team({name,id,espnId,crest,rating,efficiency,gender}){
  const conference=rating?.conference;
  const mark=root.SLTConferenceMarks?.lookup(conference);
  const prefix=gender==='women'?'ncaaw':'ncaam';
  const record=[rating?.overall_wins??rating?.wins,rating?.overall_losses??rating?.losses];
  return {
   name,crest,efficiency,
   conferenceMark:mark?{...mark,href:prefix+'-conference.html?conference='+encodeURIComponent(conference)}:null,
   color:root.MBBLogos?.colorForESPN?.(espnId)?.primary,
   teamHref:id?prefix+'-team.html?team='+encodeURIComponent(id):'',
   record:record.every(Number.isInteger)?record.join('–'):null,
   retroSnapshot:rating&&Number.isFinite(rating.elo)?rating:null
  };
 }

 function render({school,opponent,schoolIsHome,schoolScore,opponentScore,phase,status,gender,neutral}){
  const ours={...school,score:schoolScore},theirs={...opponent,score:opponentScore};
  const [away,home]=schoolIsHome?[theirs,ours]:[ours,theirs];
  const detail=root.SLTBasketballScorebug?.render({
   away,home,phase,status,gender,
   ariaLabel:away.name+(neutral?' vs. ':' at ')+home.name+' scoreboard',
   suppressMonogram:true,suppressPress:true,showThreeRetroRanks:true,
   compactFinal:true,leanLedger:true
  })||'';
  if(!detail)return '';
  const hasScore=[schoolScore,opponentScore].every(v=>v!=null&&/^\d+$/.test(String(v)));
  const final=phase==='final'&&hasScore;
  const result=final?(Number(schoolScore)>Number(opponentScore)?'win':Number(schoolScore)<Number(opponentScore)?'loss':'tie'):'';
  const label=phase==='live'?'Live':final?'Final':'Matchup';
  const score=hasScore?', '+away.name+' '+away.score+', '+home.name+' '+home.score:'';
  const color=x=>/^#[0-9a-f]{6}$/i.test(x.color||'')?x.color:'#405b75';
  const line=x=>{
   const crest=String(x.crest||'').replace(/<\/?a\b[^>]*>/gi,'');
   const art=crest.match(/\bdata-watermark-art=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&')||'';
   const ghost=/^(?:assets\/|https:\/\/)[^\s<>"']+$/i.test(art)&&!art.includes('cbb-embossed-crests')
    ?'<img class="team-game-ghost" data-logo-watermark src="'+esc(art)+'" alt="" loading="lazy" decoding="async" aria-hidden="true" onload="window.SLTBasketballScorebug?.cleanWatermark(this)">':'';
   const retro=x.retroSnapshot;
   const value=retro&&Number.isFinite(retro.elo)?Number(retro.elo).toFixed(1):'';
   const rank=Number.isInteger(retro?.rank)&&retro.rank>0?'#'+retro.rank+' ':'';
   return '<span class="team-game-side" style="--game-side-color:'+color(x)+'">'+ghost+
    '<span class="team-game-crest" aria-hidden="true" inert>'+crest+'</span>'+
    '<span class="team-game-id"><strong class="team-game-opponent">'+esc(x.name)+'</strong>'+
    (value?'<small class="team-game-retro">RETRO '+esc(rank+value)+'</small>':'')+'</span>'+
    (hasScore?'<b class="team-game-points">'+esc(x.score)+'</b>':'')+
   '</span>';
  };
  const gameLabel=away.name+(neutral?' vs. ':' at ')+home.name;
  const verdict=result==='win'?', '+school.name+' win':result==='loss'?', '+school.name+' loss':'';
  const resultAttr=verdict?' data-team-game-result="'+result+'"':'';
  return '<details class="team-game-expand"'+(hasScore?' data-has-score':'')+resultAttr+' style="--summary-school:'+color(opponent)+'">'+
   '<summary class="team-game-summary" aria-label="'+esc(gameLabel+score+verdict+'. Show RETRO and matchup details')+'">'+
    '<span class="team-game-sidepair">'+line(away)+line(home)+'</span>'+
    (verdict?'':'<span class="team-game-score">'+esc(label)+'</span>')+
    '<span class="team-game-arrow" aria-hidden="true">›</span>'+
   '</summary><div class="team-game-detail">'+detail+'</div></details>';
 }

 root.SLTCBBTeamScorebug={team,render,loadEfficiency,loadConferenceGames,conferenceBadge};
})(window);
