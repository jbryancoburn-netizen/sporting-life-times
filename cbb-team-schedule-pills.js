/* Adapt the verified team calendars to the shared Daily Ledger renderer. */
(function(root){
 'use strict';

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
  return root.SLTBasketballScorebug?.render({
   away,home,phase,status,gender,
   ariaLabel:away.name+(neutral?' vs. ':' at ')+home.name+' scoreboard',
   suppressMonogram:true,suppressPress:true,showThreeRetroRanks:true,
   compactFinal:true,leanLedger:true
  })||'';
 }

 root.SLTCBBTeamScorebug={team,render,loadEfficiency};
})(window);
