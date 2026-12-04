/* Regular-season RETRO forecast; never mutates actual standings. */
(function(){
'use strict';
const get=async p=>{const r=await fetch(p,{cache:'no-store'});if(!r.ok)throw Error(p+' HTTP '+r.status);return r.json()};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().replace(/conference/g,'').replace(/[^a-z0-9]/g,'').replace('atlanticcoast','acc').replace('southeastern','sec');
const day=s=>String(s||'').slice(0,10);
const pWin=(d,scale)=>1/(1+10**(-d*scale/400));
const n=x=>Number(x)||0;
const pct=(w,l)=>w+l?w/(w+l):0;
const rec=(w,l)=>w+'–'+l;
const N=25000;
function project(teams,games,seed=202627){
 const rows=teams.map(t=>({...t,w:n(t.conference_wins),l:n(t.conference_losses),ew:n(t.conference_wins),remaining:0,title:0,top:0,opp:0,rankSum:0,oneLoss:0}));
 const idx=new Map(rows.map((t,i)=>[String(t.team_id),i]));
 const pairs=games.map(g=>({...g,h:idx.get(g.home),a:idx.get(g.away)})).filter(g=>g.h!==undefined&&g.a!==undefined);
 for(const g of pairs){const h=rows[g.h],a=rows[g.a];h.remaining++;a.remaining++;h.ew+=g.p;a.ew+=1-g.p;h.opp+=a.elo;a.opp+=h.elo;if(g.p>=.5){h.w++;a.l++}else{a.w++;h.l++}}
 const base=rows.map(t=>n(t.conference_wins)),total=rows.map(t=>n(t.conference_wins)+n(t.conference_losses)+t.remaining);
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const wins=new Int16Array(rows.length),rates=new Float64Array(rows.length);
 const hist=rows.map((t,i)=>new Uint32Array(total[i]+1));
 for(let k=0;k<N;k++){wins.set(base);for(const g of pairs)wins[random()<g.p?g.h:g.a]++;
  let max=-1;for(let i=0;i<rows.length;i++){rates[i]=total[i]?wins[i]/total[i]:0;max=Math.max(max,rates[i]);hist[i][wins[i]]++}
  for(let i=0;i<rows.length;i++){if(rates[i]===max)rows[i].title++;let ahead=0,tied=0;for(let j=0;j<rows.length;j++){if(rates[j]>rates[i])ahead++;else if(rates[j]===rates[i])tied++}rows[i].rankSum+=ahead+(tied+1)/2;if(ahead<4)rows[i].top++;if(total[i]-wins[i]<=1)rows[i].oneLoss++}
 }
 // Find a feasible integer outcome closest to expected wins using convex min-cost flow.
 const source=0,gameStart=1,teamStart=gameStart+pairs.length,sink=teamStart+rows.length,V=sink+1;
 const graph=Array.from({length:V},()=>[]);
 function edge(u,v,cap,cost){const f={v,cap,cost,rev:graph[v].length};graph[u].push(f);graph[v].push({v:u,cap:0,cost:-cost,rev:graph[u].length-1});return f}
 for(let i=0;i<pairs.length;i++){const g=pairs[i];edge(source,gameStart+i,1,0);edge(gameStart+i,teamStart+g.h,1,0);edge(gameStart+i,teamStart+g.a,1,0)}
 const finish=rows.map((t,i)=>Array.from({length:t.remaining},(_,j)=>edge(teamStart+i,sink,1,2*(base[i]+j-t.ew)+1)));
 for(let flow=0;flow<pairs.length;flow++){
  const d=Array(V).fill(Infinity),prev=Array(V),queued=Array(V).fill(false),q=[source];d[source]=0;queued[source]=true;
  for(let qi=0;qi<q.length;qi++){const u=q[qi];queued[u]=false;graph[u].forEach((e,j)=>{if(e.cap&&d[u]+e.cost<d[e.v]-1e-9){d[e.v]=d[u]+e.cost;prev[e.v]=[u,j];if(!queued[e.v]){queued[e.v]=true;q.push(e.v)}}})}
  if(!prev[sink])throw Error('Unable to balance projected conference wins');
  for(let v=sink;v!==source;){const [u,j]=prev[v],e=graph[u][j];e.cap--;graph[v][e.rev].cap++;v=u}
 }
 const quantile=(h,q)=>{let cum=0;for(let i=0;i<h.length;i++){cum+=h[i];if(cum>=q*N)return i}return h.length-1};
 for(let i=0;i<rows.length;i++){const t=rows[i];t.projectedWins=base[i]+finish[i].filter(e=>!e.cap).length;t.projectedLosses=total[i]-t.projectedWins;t.low=quantile(hist[i],.10);t.high=quantile(hist[i],.90);t.total=total[i];t.avgPlace=t.rankSum/N}
 if(rows.reduce((s,t,i)=>s+t.projectedWins-base[i],0)!==pairs.length)throw Error('Projected wins do not reconcile with remaining games');
 return rows.sort((a,b)=>a.avgPlace-b.avgPlace||pct(b.ew,b.total-b.ew)-pct(a.ew,a.total-a.ew)||b.elo-a.elo);
}
const unplayed=status=>/cancel|postpon|forfeit|suspend/i.test(String(status||''));
async function buildForecast(requested,women,today,read){
 const prefix=women?'ncaaw':'ncaam';
 const model=await read('data/'+prefix+'-2026-27-retro-primary.json');
 if(model.model!=='retro-clean-slate'||model.season!=='2026-27')throw Error('RETRO snapshot not validated');
 const teams=model.rankings.filter(t=>norm(t.conference)===norm(requested));
 if(!teams.length)throw Error('Conference membership not found');
 const byId=new Map(teams.map(t=>[String(t.team_id),t]));
 const fixtures=new Map(),conflicts=new Set();
 const cutoff=day(model.as_of);
 const confirmedStart=!women&&norm(requested)==='americaeast'?'2027-01-02':null;
 const finalKeys=new Set((model.events||model.games||[]).filter(g=>g.status==='final'||(g.home_score!=null&&g.away_score!=null)).map(g=>[day(g.date),...[String(g.home_id),String(g.away_id)].sort()].join('|')));
 let missing=0,excluded=0;
 function add(g){
  if(!byId.has(g.home)||!byId.has(g.away)||g.home===g.away||!/^202[67]-\d\d-\d\d$/.test(g.date)||g.date<cutoff||(confirmedStart&&g.date<confirmedStart)||g.date<'2026-11-02'||g.date>'2027-03-14')return;
  const key=[g.date,...[g.home,g.away].sort()].join('|');
  if(g.final||g.cancelled||finalKeys.has(key)){finalKeys.add(key);fixtures.delete(key);return}
  if(g.nonconf||g.neutral||g.postseason||(!g.explicit&&g.date<'2026-12-01')){excluded++;return}
  if(g.date<today){excluded++;return}
  if(finalKeys.has(key)||conflicts.has(key))return;
  const prev=fixtures.get(key);
  if(prev&&prev.home!==g.home){fixtures.delete(key);conflicts.add(key);return}
  if(!prev||(!prev.verified&&g.verified))fixtures.set(key,g);
 }
 if(women){
  const master=await read('data/ncaaw-schedules-2026-27.json');
  for(const t of teams){const doc=master.teams?.[String(t.team_id)];if(!doc){missing++;continue}
   for(const g of doc.games||[])add({home:String(g.home_id),away:String(g.away_id),date:day(g.date),verified:g.site_verified===true,neutral:g.neutral===true||g.site==='neutral',explicit:g.conference_game===true||g.conferenceGame===true||g.conferenceCompetition===true,nonconf:g.conference_game===false||g.conferenceGame===false||g.conferenceCompetition===false,final:g.status==='final'||g.completed===true,cancelled:unplayed(g.status)||g.cancelled||g.canceled,postseason:/tournament|championship/i.test(g.season_type||g.event_type||'')});
  }
 }else{
  const cross=await read('data/ncaam-2026-27-espn-team-crosswalk.json');
  const ids=new Map(cross.teams.map(t=>[String(t.espn_id),String(t.id)])),rev=new Map(cross.teams.map(t=>[String(t.id),String(t.espn_id)]));
  const docs=await Promise.all(teams.map(t=>rev.has(String(t.team_id))?read('data/mbb-schedules-2026-27/'+rev.get(String(t.team_id))+'.json').catch(()=>null):null));
  docs.forEach(doc=>{if(!doc){missing++;return}for(const e of doc.events||[]){
   const c=e.competitions?.[0],pick=side=>ids.get(String(c?.competitors?.find(t=>t.homeAway===side)?.team?.id));
   add({home:pick('home'),away:pick('away'),date:day(e.date),verified:e.site_verified===true,neutral:e.neutralSite===true||c?.neutralSite===true,explicit:e.conferenceGame===true||c?.conferenceCompetition===true,nonconf:e.conferenceGame===false||c?.conferenceCompetition===false,final:e.status?.type?.completed===true||e.status?.type?.state==='post',cancelled:e.cancelled||e.canceled||unplayed(e.status?.type?.name),postseason:/tournament|championship/i.test(e.season_type||e.event_type||''),});
  }});
 }
 const edge=n(model.parameters?.home_edge),cal=women?await read('data/ncaaw-score-calibration.json').catch(()=>null):null;
 const scale=women&&cal?.release_checks?.passed?Number(cal.parameters.probability_scale):1;
 const games=[...fixtures.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(g=>({...g,p:pWin(byId.get(g.home).elo-byId.get(g.away).elo+(g.verified?edge:0),scale)}));
 if(!games.length)throw Error('No eligible remaining conference fixtures in the published schedule');
 const rows=project(teams,games);
 const provisional=games.filter(g=>!g.explicit).length;
 return {prefix,model,byId,games,rows,provisional,missing,conflicts,excluded};
}
if(typeof module==='object'&&module.exports){module.exports={buildForecast,norm,N};return;}
window.SLTConferenceProjection={project,pWin};
const requested=new URLSearchParams(location.search).get('conference');
if(!requested)return;
const women=document.body.dataset.gender==='women'||location.pathname.includes('ncaaw-')||new URLSearchParams(location.search).get('gender')==='women';
let running=false,lastHost=null,lastAt=0,lockRequest;
function lockedProjection(){
 return lockRequest ||= get('data/cbb-conference-forecast-lock-2026-27.json').catch(()=>null);
}
async function mount(){
 const anchor=document.querySelector('#app .conference-ledger-scroll');if(!anchor||running)return;
 let host=document.getElementById('retro-conference-forecast');
 if(host&&host===lastHost&&Date.now()-lastAt<60000)return;
 if(!host){host=document.createElement('section');host.id='retro-conference-forecast';host.className='panel victorian-unified-ledger';anchor.closest('section').after(host);host.innerHTML='<h2>RETRO Projected Conference Standings</h2><p>Calculating the remaining schedule…</p>'}
 running=true;
 try{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const {prefix,model,byId,games,rows,provisional,missing,conflicts,excluded}=await buildForecast(requested,women,today,get);
 const lockedFeed=await lockedProjection();
 const locked=lockedFeed?.season==='2026-27'?lockedFeed[women?'women':'men']?.[norm(requested)]:null;
 const lockRows=new Map((locked?.rows||[]).map(row=>[String(row.id),row]));
 const name=t=>'<a href="'+prefix+'-team.html?team='+encodeURIComponent(t.team_id)+'">'+esc(t.team)+'</a>';
 const crest=t=>(women?window.MBBLogos?.byESPN(t.team_id,'small',t.team):window.MBBLogos?.byNCAA(t.team_id,'small',t.team))||'';
 const percentage=value=>(100*value/N).toFixed(1)+'%';
 const odds=value=>'<div class="conference-forecast-odds"><strong>'+percentage(value)+'</strong>'+
  '<span class="conference-forecast-track" aria-hidden="true"><i style="width:'+percentage(value)+'"></i></span></div>';
 const headings=['Place','Team','Current','Locked W–L','Live W–L','80% live range','Live title chance','Live top four'];
 const table='<div class="conference-forecast-scroll" tabindex="0" role="region" aria-label="Projected standings table">'+
  '<table class="conference-forecast-table"><thead><tr>'+headings.map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map((t,i)=>{const baseline=lockRows.get(String(t.team_id));return '<tr><td><span class="conference-forecast-rank">'+(i+1)+'</span></td>'+
   '<th scope="row"><span class="conference-forecast-school">'+crest(t)+name(t)+'</span></th>'+
   '<td>'+rec(n(t.conference_wins),n(t.conference_losses))+'</td>'+
   '<td><span class="conference-forecast-record conference-forecast-locked">'+(baseline?rec(baseline.w,baseline.l):'—')+'</span>'+(baseline?'<small class="conference-forecast-lock-chance">'+(baseline.title*100).toFixed(1)+'% title</small>':'')+'</td>'+
   '<td><strong class="conference-forecast-record conference-forecast-live">'+rec(t.projectedWins,t.projectedLosses)+'</strong></td>'+
   '<td>'+rec(t.low,t.total-t.low)+' to '+rec(t.high,t.total-t.high)+'</td>'+
   '<td>'+odds(t.title)+'</td><td>'+odds(t.top)+'</td></tr>';}).join('')+'</tbody></table></div>';
 const detailTable=(headers,body)=>'<div class="conference-forecast-scroll" tabindex="0" role="region" aria-label="Forecast details table">'+
  '<table class="conference-forecast-table"><thead><tr>'+headers.map(label=>'<th scope="col">'+label+'</th>').join('')+
  '</tr></thead><tbody>'+body+'</tbody></table></div>';
 const more=detailTable(['Team','Expected wins','Avg. finish','0–1 loss chance','Favorite-pick record','Games left'],
  rows.map(t=>'<tr><th scope="row">'+name(t)+'</th><td>'+t.ew.toFixed(1)+'</td><td>'+t.avgPlace.toFixed(1)+
   '</td><td>'+percentage(t.oneLoss)+'</td><td>'+rec(t.w,t.l)+'</td><td>'+t.remaining+'</td></tr>').join(''));
 const predictions=detailTable(['Date','Away','Home','Predicted winner','Win chance','League status'],
  games.map(g=>'<tr><td>'+esc(g.date)+'</td><td>'+name(byId.get(g.away))+'</td><td>'+name(byId.get(g.home))+
   '</td><td>'+name(byId.get(g.p>=.5?g.home:g.away))+'</td><td>'+(100*Math.max(g.p,1-g.p)).toFixed(1)+
   '%</td><td>'+(g.explicit?'Source flagged':'Inferred')+'</td></tr>').join(''));
 const openDetails=[...host.querySelectorAll('details')].map(details=>details.open);
 const scrollPositions=[...host.querySelectorAll('.conference-forecast-scroll')].map(table=>table.scrollLeft);
 if(host.contains(document.activeElement)){lastHost=host;lastAt=Date.now();return;}
 host.innerHTML='<div class="panel-head"><div><div class="eyebrow">Regular season · RETRO '+esc(model.as_of)+
  '</div><h2>Projected Conference Standings</h2></div></div>'+
  '<div class="conference-forecast-summary"><div class="conference-forecast-leader">'+crest(rows[0])+
  '<div><span>Live projected leader</span><strong>'+name(rows[0])+'</strong></div></div>'+
  '<dl><div><dt>Projected record</dt><dd>'+rec(rows[0].projectedWins,rows[0].projectedLosses)+
  '</dd></div><div><dt>Title chance</dt><dd>'+percentage(rows[0].title)+
  '</dd></div><div><dt>League games left</dt><dd>'+games.length+'</dd></div></dl></div>'+table+
  '<p class="conference-forecast-note">'+(locked?'Locked '+esc(lockedFeed.locked_on)+' · '+locked.fixtures+' remaining fixtures at lock. '+(locked.missing_schools?'Some school schedules were unavailable at lock. ':''):'No dated lock is available for this conference. ')+
  'Rows follow live average finish across '+N.toLocaleString('en-US')+
  ' simulations. Title and top-four chances include ties.</p>'+
  '<details><summary>More team projections</summary>'+more+'</details>'+
  '<details><summary>Game-by-game conference predictions</summary>'+predictions+'</details>'+
  '<details><summary>Method and schedule coverage</summary><p class="conference-forecast-note">Projected records are balanced across the league with one winner and one loser per fixture. The range shows the middle 80% of simulated win totals. Favorite-pick records use the most likely winner in each game. Average finish splits tied positions. Official tiebreakers and historical probability recalibration are outside this model. '+
  provisional+' fixtures use inferred conference status. '+missing+' school files missing, '+conflicts.size+
  ' conflicting fixtures withheld, and '+excluded+' schedule entries excluded, including duplicate source entries. Unknown venues receive zero home-court adjustment. Incomplete calendars may understate final records.</p></details>';
 host.querySelectorAll('details').forEach((details,i)=>{details.open=Boolean(openDetails[i]);});
 host.querySelectorAll('.conference-forecast-scroll').forEach((table,i)=>{table.scrollLeft=scrollPositions[i]||0;});
 lastHost=host;lastAt=Date.now();
 }catch(e){host.innerHTML='<h2>RETRO Projected Conference Standings</h2><p class="note">Forecast unavailable: '+esc(e.message)+'</p>';lastHost=host;lastAt=Date.now()}
 finally{running=false}
}
setInterval(mount,2000);mount();
})();