/* DIII-only conference and matchup calculations. No same-league inference. */
(function(root){
'use strict';
const validScore=g=>g.status==='final'&&g.elo_eligible===true&&!g.home_away_unresolved&&!g.exhibition&&Number.isInteger(g.home_score)&&Number.isInteger(g.away_score)&&g.home_score>=0&&g.away_score>=0&&g.home_score!==g.away_score;
function probability(a,h,g,edge){
 if(!a?.d3_confirmed||!h?.d3_confirmed||a.id===h.id||!a.games_rated||!h.games_rated||!Number.isFinite(a.elo)||!Number.isFinite(h.elo)||g.home_away_unresolved||g.exhibition||typeof g.neutral!=='boolean'||(!g.neutral&&!Number.isFinite(edge)))return null;
 return 1/(1+10**((a.elo-h.elo-(g.neutral?0:edge))/400));
}
function board(teams,games,name,edge,today){
 const rows=new Map(teams.filter(t=>t.d3_confirmed&&t.conference===name).map(t=>[t.id,{...t,cw:0,cl:0,pw:0,pl:0,remaining:0,unknown:0}]));
 const seen=new Set();let finals=0,unclassified=0,projected=0,unresolved=0;
 for(const g of games){
  const a=rows.get(g.away),h=rows.get(g.home);
  if(!a||!h||a===h||g.exhibition||g.tournament||['cancelled','canceled','postponed'].includes(g.status))continue;
  const key=g.date+'|'+[g.away,g.home].sort().join('|');if(seen.has(key))continue;seen.add(key);
  if(g.conference_game!==true){if(g.conference_game!==false)unclassified++;continue;}
  if(validScore(g)){const win=g.home_score>g.away_score;h[win?'cw':'cl']++;a[win?'cl':'cw']++;finals++;continue;}
  if(!['scheduled','upcoming'].includes(g.status)||g.date<today){unresolved++;continue;}
  a.remaining++;h.remaining++;const p=probability(a,h,g,edge);
  if(p===null){a.unknown++;h.unknown++;continue;}
  h.pw+=p;h.pl+=1-p;a.pw+=1-p;a.pl+=p;projected++;
 }
 const pct=(w,l)=>w+l?w/(w+l):-1;
 const actual=[...rows.values()].sort((a,b)=>pct(b.cw,b.cl)-pct(a.cw,a.cl)||pct(b.w,b.l)-pct(a.w,a.l)||(b.elo||0)-(a.elo||0)||a.name.localeCompare(b.name));
 const projection=actual.slice().sort((a,b)=>pct(b.cw+b.pw,b.cl+b.pl)-pct(a.cw+a.pw,a.cl+a.pl)||(b.elo||0)-(a.elo||0)||a.name.localeCompare(b.name));
 return {actual,projection,finals,unclassified,projected,unresolved};
}
root.SLTD3Desk={validScore,probability,board};
})(typeof window==='undefined'?globalThis:window);
