/* Newspaper projections are distinct from the published Elo engine. */
(function(root){
'use strict';
const permutations=a=>a.length?a.flatMap((v,i)=>permutations(a.filter((_,j)=>i!==j)).map(p=>[v,...p])):[[]];
const regions=['East','West','South','Midwest'];
const pairs=[[1,16],[8,9],[5,12],[4,13],[6,11],[3,14],[7,10],[2,15]];
const sites=[
 {city:'Pittsburgh',arena:'PPG Paints Arena',days:'March 18 & 20',fri:false},
 {city:'Omaha',arena:'CHI Health Center Omaha',days:'March 18 & 20',fri:false},
 {city:'Fort Worth',arena:'Dickies Arena',days:'March 18 & 20',fri:false},
 {city:'Spokane',arena:'Spokane Veterans Memorial Arena',days:'March 18 & 20',fri:false},
 {city:'Charlotte',arena:'Spectrum Center',days:'March 19 & 21',fri:true},
 {city:'Minneapolis',arena:'Target Center',days:'March 19 & 21',fri:true},
 {city:'Louisville',arena:'KFC Yum! Center',days:'March 19 & 21',fri:true},
 {city:'Sacramento',arena:'Golden 1 Center',days:'March 19 & 21',fri:true}
];
const regionSites={East:'New York · Madison Square Garden',West:'Los Angeles · Crypto.com Arena',South:'San Antonio · Frost Bank Center',Midwest:'Kansas City · T-Mobile Center'};
const id=g=>[g.home_id||g.home,g.away_id||g.away];
const neutralGame=g=>g.site==='neutral'||g.neutral===true||g.neutral_site===true;
function verifiedFinal(g){
 if(!g)return false;
 const [home,away]=id(g);
 const score=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isInteger(Number(v))&&Number(v)>=0;
 const phase=String(g.phase||g.state||g.status?.type?.state||'').toLowerCase();
 return !!home&&!!away&&home!==away&&score(g.home_score)&&score(g.away_score)&&Number(g.home_score)!==Number(g.away_score)&&!['pre','in','live','scheduled'].includes(phase);
}
// Use the same certified finals as the primary 1500-start RETRO rankings.
// Never replay duplicate games or infer a result from a scheduled fixture.
function verifiedGames(retro,ledger){
 const canonical=retro?.season==='2026-27'&&retro.model==='retro-clean-slate'&&Number.isInteger(retro.games_played)&&Array.isArray(retro.events)&&retro.events.length===retro.games_played;
 const rows=canonical?retro.events:(ledger?.season==='2026-27'&&Array.isArray(ledger.games)?ledger.games:[]);
 const seen=new Set();
 return rows.filter(g=>{
  if(!verifiedFinal(g))return false;
  const [home,away]=id(g);
  const key=[String(g.date||''),home,away].join('|');
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 });
}
function resume(teams,games,net={}){
 const lookup=new Map(teams.map(t=>[t.team_id,t]));
 return teams.map(t=>{
 let wab=0,sos=0,w=0,l=0,road=0;const quadrants=Array.from({length:4},()=>[0,0]);let netGames=0;
 const played=games.filter(g=>verifiedFinal(g)&&id(g).includes(t.team_id));
 for(const g of played){const [h,a]=id(g),home=h===t.team_id,opp=lookup.get(home?a:h);if(!opp)continue;
 const won=Number(home?g.home_score:g.away_score)>Number(home?g.away_score:g.home_score);
 won?w++:l++;if(won&&!home&&!neutralGame(g))road++;
 const advantage=neutralGame(g)?0:(home?65:-65);
 wab+=(won?1:0)-1/(1+10**((opp.elo-1650-advantage)/400));sos+=opp.elo;
 const rank=net[opp.team_id];if(rank){netGames++;const cuts=g.site==='neutral'?[50,100,200]:(home?[30,75,160]:[75,135,240]);const q=cuts.findIndex(c=>rank<=c);quadrants[q<0?3:q][won?0:1]++;}
 }
 const n=w+l;return {...t,resume:{w,l,road,wab,n,sos:n?sos/n:null,quadrants,netGames},selectionScore:n?1500+60*wab+0.15*(t.elo-1500):t.elo};
 });
}
const postseasonBans={"New Haven":"https://necsports.com/news/2026/7/24/MBB_WBB_Schedule_Reveal_2627.aspx","Mercyhurst":"https://necsports.com/news/2026/7/24/MBB_WBB_Schedule_Reveal_2627.aspx","West Georgia":"https://uwgathletics.com/story.aspx?file_date=8%2F6%2F2025&filename=athletics-uwg-to-fully-join-ncaa-division-i-by-fall-2027-under-accelerated-plan","West Ga.":"https://uwgathletics.com/news/2026/6/24/general-university-cc1-1-of-west-georgia-advances-to-year-three-of-ncaa-division-i-reclassification-process.aspx","Alabama A&M":"https://aamusports.com/news/2026/5/5/general-alabama-am-university-receives-ncaa-apr-penalties.aspx","Detroit Mercy":"https://detroittitans.com/news/2026/5/4/a-statement-on-mens-basketball-apr-report.aspx"};
function field(teams,games=[],{women=false}={}){
 const womenReclassifying = new Set(["2441","2385","2698"]);
 const banSource=t=>women?(womenReclassifying.has(String(t.team_id))?
  (String(t.team_id)==="2698"?postseasonBans["West Georgia"]:postseasonBans["New Haven"]):null):postseasonBans[t.team];
 const banned=t=>Boolean(banSource(t));
 const excluded=teams.filter(banned).map(t=>({...t,source:banSource(t)}));
 const ranked=resume(teams,games).filter(t=>!banned(t)).sort((a,b)=>b.selectionScore-a.selectionScore||a.team.localeCompare(b.team));
 const confs=[...new Set(ranked.map(t=>t.conference).filter(Boolean))];
 if(confs.length!==32)throw Error('The field needs 32 verified conference groups.');
 const auto=confs.map(c=>ranked.find(t=>t.conference===c)).sort((a,b)=>b.selectionScore-a.selectionScore);
 const autoIds=new Set(auto.map(t=>t.team_id));
 const atLargePool=ranked.filter(t=>!autoIds.has(t.team_id)&&(!women||(t.wins+t.losses>0&&t.wins>=t.losses)));
 const at=atLargePool.slice(0,44);
 if(at.length!==44)throw Error('The field needs 44 eligible projected at-large teams.');
 const selected=[...auto,...at].sort((a,b)=>b.selectionScore-a.selectionScore).map((t,i)=>({...t,trueSeed:i+1,bid:autoIds.has(t.team_id)?'Projected AQ':'At-large'}));
 const selectedMap=new Map(selected.map(t=>[t.team_id,t]));
 const opening=[];const openingIds=new Set();
 const meetings=new Map(),pairKey=(a,b)=>[String(a),String(b)].sort().join('|');
 for(const g of games)if(verifiedFinal(g)){const [a,b]=id(g),key=pairKey(a,b);meetings.set(key,(meetings.get(key)||0)+1)}
 const count=(a,b)=>meetings.get(pairKey(a.team_id,b.team_id))||0;
 const violations=[];
 function pairOpening(list,bid){
  const pool=list.map(t=>selectedMap.get(t.team_id)).sort((a,b)=>a.trueSeed-b.trueSeed);
  function solve(remaining){if(!remaining.length)return {cost:0,pairs:[]};const a=remaining[0];let best=null;
   for(let i=1;i<remaining.length;i++){const b=remaining[i],rest=solve(remaining.filter((_,j)=>j!==0&&j!==i));
    const cost=rest.cost+(a.conference===b.conference?100000:0)+(count(a,b)?1000:0)+i-1;
    if(!best||cost<best.cost)best={cost,pairs:[[a,b],...rest.pairs]};}return best;
  }
  for(const [a,b] of solve(pool).pairs){openingIds.add(a.team_id);openingIds.add(b.team_id);opening.push({teams:[a,b],trueSeed:a.trueSeed,bid,opening:true});if(a.conference===b.conference||count(a,b))violations.push('Opening Round rematch: '+a.team+' / '+b.team);}
 }
 pairOpening(auto.slice(-12),'AQ');pairOpening(at.slice(-12),'At-large');
 // The six AQ pairs feed two 15 and four 16 slots; at-large pairs stay on their compressed seed lines.
 const aq=opening.filter(o=>o.bid==='AQ').sort((a,b)=>a.trueSeed-b.trueSeed);
 const rest=[...selected.filter(t=>!openingIds.has(t.team_id)).map(t=>({teams:[t],trueSeed:t.trueSeed,bid:t.bid})),...opening.filter(o=>o.bid!=='AQ')].sort((a,b)=>a.trueSeed-b.trueSeed);
 const slots=[...rest,...aq];
 const bracket=Object.fromEntries(regions.map(r=>[r,{}]));
 const order=pairs.flat(),round=(a,b)=>{let x=order.indexOf(a),y=order.indexOf(b),k=1;while((x>>k)!==(y>>k))k++;return k};
 const byu=s=>s.teams.some(t=>/Brigham Young|^BYU$/.test(t.team));
 const confCount=new Map();for(const t of selected)confCount.set(t.conference,(confCount.get(t.conference)||0)+1);
 const topCount=new Map();for(const t of selected.slice(0,16))topCount.set(t.conference,(topCount.get(t.conference)||0)+1);
 const early=(a,b,r)=>{let cost=0;
  for(const t of a.teams)for(const u of b.teams){
   const m=count(t,u);
   if(t.conference===u.conference){
    const projected=Math.max(m,Math.min(3,m+1),2); const min=women?3:projected>=3?4:3;
    if(r<min)cost+=(confCount.get(t.conference)>=9?100000:1000000);
    cost+=r===1?20000:r===2?300:r===3?30:0;
   }else if(r===1&&m)cost+=10000;
  }return cost;
 };
 const womenPods=[[1,16,8,9],[5,12,4,13],[6,11,3,14],[7,10,2,15]];
 const womenPod=seed=>womenPods.findIndex(pod=>pod.includes(seed));
 function addCost(slot,line,r,grid){
  let cost=0;
  if(women&&slot.opening&&grid[r].some((prior,i)=>prior.opening&&womenPod(i+1)===womenPod(line)))cost+=1000000000;
  if(!women&&byu(slot)&&['East','Midwest'].includes(regions[r]))cost+=10000000;
  for(let j=1;j<line;j++){const prev=grid[r][j-1];if(!prev)continue;
   if(line<=4&&prev.teams.some(t=>slot.teams.some(u=>t.conference===u.conference)))cost+=slot.teams.some(t=>topCount.get(t.conference)>4)?100000:100000000;
   cost+=early(slot,prev,round(line,j));
  }
  return cost;
 }
 // Beam search across entire seed lines, preserving true seed order and avoiding greedy regional traps.
 let beam=[{grid:[[],[],[],[]],cost:0}];
 for(let line=1;line<=16;line++){
  const group=slots.slice((line-1)*4,line*4),next=[];
  for(const state of beam)for(const perm of (women&&line<=4?[line%2?group:group.slice().reverse()]:line===1?[group]:permutations(group))){
   let cost=state.cost;
   const grid=state.grid.map((row,r)=>{cost+=addCost(perm[r],line,r,state.grid);return [...row,perm[r]]});
   if(line===4){const sums=grid.map(row=>row.reduce((n,s)=>n+s.trueSeed,0));cost+=Math.max(0,Math.max(...sums)-Math.min(...sums)-6)*1000;}
   const preferred=line%2?perm:perm.slice().reverse();cost+=preferred.reduce((n,s,i)=>n+Math.abs(group.indexOf(s)-i),0)*(line===2?1:.01); if(line===2&&perm[0]===group[0])cost+=100;
   next.push({grid,cost});
  }
  next.sort((a,b)=>a.cost-b.cost);beam=next.slice(0,128);
 }
 const grid=beam[0].grid;
 // Try one-line swaps only if they improve the complete bracket; preserve AQ opening slots and top four lines.
 const original=new Map(slots.map((s,i)=>[s,Math.floor(i/4)+1]));
 function scoreGrid(){let total=0;for(let r=0;r<4;r++)for(let i=0;i<16;i++)total+=addCost(grid[r][i],i+1,r,grid);return total}
 let cost=scoreGrid();for(let pass=0;pass<3;pass++){let changed=false;
  for(let i=4;i<14;i++)for(let r=0;r<4;r++)for(let q=0;q<4;q++){const a=grid[r][i],b=grid[q][i+1];if(a.opening||b.opening||Math.abs(original.get(a)-(i+2))>1||Math.abs(original.get(b)-(i+1))>1)continue;
   grid[r][i]=b;grid[q][i+1]=a;const c=scoreGrid();if(c<cost){cost=c;changed=true}else{grid[r][i]=a;grid[q][i+1]=b}
  }
  if(women)for(let i=4;i<16;i++)for(let r=0;r<4;r++)for(let q=r+1;q<4;q++){
   const a=grid[r][i],b=grid[q][i];
   grid[r][i]=b;grid[q][i]=a;const c=scoreGrid();
   if(c<cost){cost=c;changed=true;}else{grid[r][i]=a;grid[q][i]=b;}
  }
  if(!changed)break;
 }
 for(let r=0;r<4;r++)for(let i=0;i<16;i++)bracket[regions[r]][i+1]={...grid[r][i],seed:i+1};
 for(let r=0;r<4;r++)for(let i=0;i<16;i++)for(let j=0;j<i;j++)for(const a of grid[r][i].teams)for(const b of grid[r][j].teams){
  const m=count(a,b),rd=round(i+1,j+1);
  if(a.conference===b.conference&&((!women&&i<4&&j<4)||rd<(women?3:Math.max(m,Math.min(3,m+1),2)>=3?4:3)))violations.push(regions[r]+': '+a.team+' / '+b.team+' — conference separation review (round '+rd+').');
  else if(a.conference!==b.conference&&m&&rd===1)violations.push(regions[r]+': '+a.team+' / '+b.team+' — nonconference rematch.');
 }
 const sums=grid.map(row=>row.slice(0,4).reduce((n,s)=>n+s.trueSeed,0));if(Math.max(...sums)-Math.min(...sums)>6)violations.push('Top-four seed balance exceeds six true-seed points.');
 if(!women){
 const usage=new Map(sites.map(s=>[s.city,0]));
 const pods=[];for(const region of regions)for(const seeds of [[1,16,8,9],[4,13,5,12],[3,14,6,11],[2,15,7,10]])pods.push({region,seeds,slots:seeds.map(s=>bracket[region][s])});
 pods.sort((a,b)=>Number(b.slots.some(s=>s.opening))-Number(a.slots.some(s=>s.opening))||a.slots[0].trueSeed-b.slots[0].trueSeed);
 const preferences={East:['Pittsburgh','Charlotte','Louisville','Minneapolis','Omaha','Fort Worth','Spokane','Sacramento'],West:['Spokane','Sacramento','Omaha','Fort Worth','Minneapolis','Louisville','Charlotte','Pittsburgh'],South:['Fort Worth','Charlotte','Louisville','Omaha','Pittsburgh','Minneapolis','Sacramento','Spokane'],Midwest:['Minneapolis','Omaha','Louisville','Pittsburgh','Fort Worth','Charlotte','Spokane','Sacramento']};
 const options=pod=>{
  const names=pod.slots.flatMap(slot=>slot.teams.map(t=>t.team));
  const noSunday=names.some(n=>/Brigham Young|^BYU$/.test(n));
  return preferences[pod.region].map(city=>sites.find(s=>s.city===city)).filter(site=>
   (!noSunday||!site.fri)&&!(site.city==='Omaha'&&names.includes('Creighton'))&&!(site.city==='Louisville'&&names.includes('Louisville')));
 };
 // Assign restrictive pods first; backtrack when a preferred venue would strand another pod.
 const work=pods.map((pod,index)=>({pod,index,options:options(pod)})).sort((a,b)=>a.options.length-b.options.length||a.index-b.index);
 const assignments=new Map();
 const assign=i=>{
  if(i===work.length)return true;
  const item=work[i];
  for(const venue of item.options){
   if(usage.get(venue.city)>=2)continue;
   usage.set(venue.city,usage.get(venue.city)+1);
   assignments.set(item.index,venue);
   if(assign(i+1))return true;
   assignments.delete(item.index);
   usage.set(venue.city,usage.get(venue.city)-1);
  }
  return false;
 };
 if(!assign(0))violations.push('Site assignment impossible under the currently modeled pod restrictions.');
 pods.forEach((pod,i)=>{const site=assignments.get(i);if(site)pod.slots.forEach(slot=>slot.site=site);});
 opening.forEach((o,i)=>{const target=Object.values(bracket).flatMap(r=>Object.values(r)).find(s=>s.teams[0].team_id===o.teams[0].team_id);Object.assign(o,{seed:target.seed,region:regions.find(r=>Object.values(bracket[r]).includes(target)),site:target.site,openingSite:i%2?'Wichita':'Dayton',openingDate:target.site?.fri?'March 17':'March 16'});});
 }else{
  for(const region of regions){
   const slots=bracket[region];
   for(const pod of womenPods){
    const hostSeed=Math.min(...pod),host=slots[hostSeed].teams[0];
    const hostLabel=host.team+' · projected campus host';
    for(const seed of pod){
     const slot=slots[seed];
     slot.site={city:hostLabel,hostId:String(host.team_id)};
     if(slot.opening)Object.assign(opening.find(o=>o.teams===slot.teams),{seed,region,site:slot.site});
    }
   }
  }
 }
 // Audit every generated field, including lower-seed assignments, before publication.
 const flat=regions.flatMap(r=>Object.values(bracket[r]));
 const placed=flat.flatMap(s=>s.teams);
 const actualOpening=flat.filter(s=>s.opening);
 const expectedAQ=auto.slice(-12).map(t=>t.team_id),expectedAL=at.slice(-12).map(t=>t.team_id);
 const sameSet=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(v=>b.includes(v));
 const check=(label,pass)=>({label,pass:!!pass});
 const audit=[
  check('Known postseason-ineligible teams excluded',placed.every(t=>!banned(t))),
  check('76 unique teams in 64 bracket slots',placed.length===76&&flat.length===64&&sameSet(placed.map(t=>t.team_id),selected.map(t=>t.team_id))),
  check('32 automatic qualifiers and 44 at-large teams',auto.length===32&&at.length===44&&new Set(auto.map(t=>t.conference)).size===32),
  check('Four slots on each of the 16 seed lines',Array.from({length:16},(_,i)=>flat.filter(s=>s.seed===i+1).length===4).every(Boolean)),
  check('12 Opening Round games, two teams per game, no bid-type crossover',actualOpening.length===12&&actualOpening.every(s=>s.teams.length===2&&s.teams.every(t=>t.bid===(s.bid==='AQ'?'Projected AQ':'At-large')))&&flat.filter(s=>!s.opening).every(s=>s.teams.length===1)),
  check('Exactly the 12 lowest AQs and 12 lowest at-large teams in Opening Round',sameSet(actualOpening.filter(s=>s.bid==='AQ').flatMap(s=>s.teams.map(t=>t.team_id)),expectedAQ)&&sameSet(actualOpening.filter(s=>s.bid==='At-large').flatMap(s=>s.teams.map(t=>t.team_id)),expectedAL)),
  check('Two AQ games on seed 15; four AQ games on seed 16',actualOpening.filter(s=>s.bid==='AQ'&&s.seed===15).length===2&&actualOpening.filter(s=>s.bid==='AQ'&&s.seed===16).length===4),
  check('AQ pairings follow true seeds 65–76 in adjacent pairs',actualOpening.filter(s=>s.bid==='AQ').every(s=>{const a=s.teams.map(t=>t.trueSeed).sort((a,b)=>a-b);return a[0]>=65&&a[0]%2===1&&a[1]===a[0]+1})),
  check('All placements within one line of initial bracket slot',regions.every((r,j)=>Object.values(bracket[r]).every(s=>Math.abs(s.seed-original.get(grid[j][s.seed-1]))<=1))),
  ...(!women?[check('Opening Round site/date capacity and next-round turnaround',opening.every(o=>o.site&&o.openingDate===(o.site.fri?'March 17':'March 16'))&&['Dayton','Wichita'].every(city=>['March 16','March 17'].every(d=>opening.filter(o=>o.openingSite===city&&o.openingDate===d).length===3)))]:[]),
  check('Top-four regional true-seed totals differ by no more than six',Math.max(...sums)-Math.min(...sums)<=6),
  ...(women?[
   check('Women’s top-four seed lines follow true-seed order',regions.every((region,i)=>
    [i+1,8-i,9+i,16-i].every((seed,j)=>bracket[region][j+1].trueSeed===seed))),
   check('Women’s Opening Round feeds 12 separate projected campus sites',
    new Set(opening.map(game=>game.site?.hostId)).size===12),
   check('Women’s projected at-large teams are at least .500 in current Division I results',
    at.every(team=>team.wins+team.losses>0&&team.wins>=team.losses))
  ]:[]),
  check('No detected conference separation or known rematch conflicts',violations.length===0)
 ];
 for(const a of audit)if(!a.pass)violations.push('Audit: '+a.label);
 return {selected,auto,at,bubble:(women?atLargePool:ranked).filter(t=>!selectedMap.has(t.team_id)).slice(0,8),bracket,opening,violations,audit,excluded,mode:games.length?'Experimental résumé forecast':'Preseason Elo field',regions,pairs,regionSites};
}
const api={resume,field,verifiedGames,regions,pairs,sites,regionSites};if(typeof module!=='undefined')module.exports=api;root.MBBEngine=api;
})(typeof window!=='undefined'?window:globalThis);
