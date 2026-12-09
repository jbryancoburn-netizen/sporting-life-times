/* Exact RETRO replays for a single result and the slate day. Never change official ratings. */
(function(global,factory){
 const api=factory();
 global.SLTRetroMovement=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const id=v=>String(v??'');
 const clean=v=>id(v).replace(/^espn:/,'');
 const caches=new WeakMap(),scaleContexts=new WeakMap(),scaleJobs=new WeakMap();
 const compare=(a,b)=>a.date.localeCompare(b.date)||id(a.id).localeCompare(id(b.id));
 function snapshot(roster,events,engine,options,places){
  const out=engine.calculate(events,options);
  if(out.games!==events.length)return null;
  const list=roster.map(t=>({id:id(t.team_id),name:t.team,elo:Number((out.ratings[id(t.team_id)]??options.baseline).toFixed(places))}));
  list.sort((a,b)=>b.elo-a.elo||a.name.localeCompare(b.name));
  list.forEach((t,i)=>{t.rank=i&&t.elo===list[i-1].elo?list[i-1].rank:i+1;});
  return new Map(list.map(t=>[t.id,t]));
 }
 function graph(events,roots){
  const edges=new Map(),paths=new Map(),queue=[...new Set(roots)];
  const add=(a,b)=>{if(!edges.has(a))edges.set(a,new Set());edges.get(a).add(b);};
  for(const f of events){const h=id(f.home_id),a=id(f.away_id);add(h,a);add(a,h);}
  for(const r of queue)paths.set(r,[r]);
  for(let i=0;i<queue.length;i++)for(const t of edges.get(queue[i])||[]){
   if(paths.has(t))continue;
   paths.set(t,[t,...paths.get(queue[i])]);queue.push(t);
  }
  return paths;
 }
 function difference(before,after,key){
  const a=before.get(key),b=after.get(key);
  return {elo:Number((b.elo-a.elo).toFixed(3)),rank:a.rank-b.rank,from:a.rank,to:b.rank};
 }
 function scaleBands(pregame,cap){
  const cuts=new Set([1,21,cap,cap+1]);
  if(Number.isInteger(pregame)&&pregame>0){
   cuts.add(Math.min(pregame,cap));
   cuts.add(Math.min(pregame+1,cap+1));
  }else [6,11,16].forEach(x=>cuts.add(x));
  const bounds=[...cuts].filter(n=>n>=1&&n<=cap+1).sort((a,b)=>a-b);
  return bounds.slice(0,-1).map((min,i)=>{
   const max=bounds[i+1]-1;
   return {min,max,label:min===cap?cap+'+':min===max?String(min):min+'–'+max,
    pregame:Number.isInteger(pregame)&&pregame>=min&&(min===cap||pregame<=max)};
  });
 }
 function forecastEvent(match,side,margin){
  const low=Math.max(1,70-Math.floor(margin/2)),high=low+margin;
  return {...match,away_score:side==='away'?high:low,home_score:side==='home'?high:low};
 }
 function computeScale(payload,engine,progress){
  const {events,match,options,places,pregame,referenceSide,base,teams}=payload;
  const cap=engine?.maximumImpactMargin;
  if(!Number.isSafeInteger(cap)||cap<21||cap>199||typeof engine?.calculate!=='function')throw new Error('Margin curve unavailable.');
  const template=scaleBands(pregame,cap);
  const order=[...events,{...match}].sort(compare);
  const i=order.findIndex(e=>e.id===match.id);
  if(i<0)throw new Error('Hypothetical matchup was not found.');
  order[i]=forecastEvent(match,'away',1);
  const replay=engine.prepareMarginReplay?.(order,i,options,[teams.away.id,teams.home.id]);
  const empty=()=>({min:Infinity,max:-Infinity});
  let done=0;
  const sides=['away','home'].map(side=>{
   const bands=template.map(b=>({...b,away:empty(),home:empty()}));
   for(const band of bands)for(let m=band.min;m<=band.max;m++){
    order[i]=forecastEvent(match,side,m);
    const result=replay?replay(side==='home',m):engine.calculate(order,options);
    if(result.games!==order.length)throw new Error('Incomplete margin replay.');
    for(const key of ['away','home']){
     const value=result.ratings[teams[key].id];
     if(!Number.isFinite(value))throw new Error('Missing team rating.');
     const rounded=Number((Number(value.toFixed(places))-base[key]).toFixed(3));
     const b=band[key]; b.min=Math.min(b.min,rounded);b.max=Math.max(b.max,rounded);
    }
    if(++done%15===0)progress?.(done,2*cap);
   }
   return {winner:side,bands};
  });
  return {cap,pregame,referenceSide,teams,sides};
 }
 function measureScale(report,onProgress){
  const ctx=scaleContexts.get(report);
  if(!ctx)return Promise.reject(new Error('Margin replay unavailable.'));
  if(scaleJobs.has(report))return scaleJobs.get(report);
  const request=new Promise((resolve,reject)=>{
   let worker,timeout;
   const finish=(err,value)=>{if(timeout)clearTimeout(timeout);worker?.terminate();if(err)reject(err);else resolve(value);};
   try{
    worker=new Worker('cbb-retro-margin-worker.js?v=margin-scale-20261209');
    timeout=setTimeout(()=>finish(new Error('Margin replay timed out.')),85000);
    worker.onmessage=e=>{
     if(e.data?.kind==='progress'){onProgress?.(e.data.done,e.data.total);return;}
     if(e.data?.kind==='done')finish(null,e.data.value);
     else finish(new Error(e.data?.message||'Margin replay unavailable.'));
    };
    worker.onerror=()=>finish(new Error('Margin replay unavailable.'));
    worker.postMessage(ctx);
   }catch(err){finish(err);}
  });
  scaleJobs.set(report,request);
  request.catch(()=>{scaleJobs.delete(report);});
  return request;
 }
 function analyse(g,published,events,provisionalIds,engine,women){
  if(!['upcoming','live','final'].includes(g.phase)||g.kind==='exhibition'||/cancel|postpon|suspend/i.test(g.status||'')||
     published?.model!=='retro-clean-slate'||published.starting_elo!==1500||!Array.isArray(events)||
     !Array.isArray(published.rankings)||typeof engine?.calculate!=='function')return null;
  const options={baseline:1500,homeEdge:Number(published.parameters?.home_edge),passes:Number(published.parameters?.passes)};
  if(!Number.isFinite(options.homeEdge)||!Number.isInteger(options.passes)||options.passes<1||options.passes>300)return null;
  const roster=published.rankings, names=new Map(roster.map(t=>[id(t.team_id),t.team]));
  const home=id(g.home?.canonical),away=id(g.away?.canonical);
  const eligible=home!==away&&names.has(home)&&names.has(away);
  const places=women?2:3;
  let cache=caches.get(events);
  if(!cache){cache=new Map();caches.set(events,cache);}
  let day=cache.get(g.day);
  if(!day){
   const all=events.filter(e=>e.date<=g.day).sort(compare);
   const finals=all.filter(e=>e.date===g.day);
   const prior=all.length===finals.length?[]:all.filter(e=>e.date<g.day);
   const before=snapshot(roster,prior,engine,options,places);
   const current=finals.length?snapshot(roster,all,engine,options,places):before;
   if(!before||!current)return null;
   day={all,finals,before,current,games:new Map()};cache.set(g.day,day);
  }
  const token=g.retroDailyOnly?'daily-only':[id(g.id),g.phase,g.day,home,away,g.neutral,g.site_verified,g.projectedHomeMargin,g.movementForecast,g.movementForecastVenue,g.marginScaleReference].join('|');
  if(day.games.has(token))return day.games.get(token);
  const {all,finals,before,current}=day;
  const matches=eligible?finals.filter(x=>[x.home_id,x.away_id].map(id).sort().join('|')===[home,away].sort().join('|')):[];
  const matchesId=matches.filter(x=>clean(x.id)===clean(g.id)||clean(x.id)===clean(g.espnId));
  const actual=matchesId.length===1?matchesId[0]:matches.length===1?matches[0]:null;
  const paths=eligible?graph(actual?all.filter(x=>x!==actual):all,[away,home]):new Map();
  const playing=new Map();
  for(const f of finals){
   for(const side of ['home','away']){
    const other=side==='home'?'away':'home';
    const t=id(f[side+'_id']),op=id(f[other+'_id']);
    const a=f[side+'_score'],b=f[other+'_score'];
    if(!playing.has(t))playing.set(t,[]);
    playing.get(t).push((a>b?'beat ':'lost to ')+(names.get(op)||op)+' '+a+'–'+b);
   }
  }
  const dayPaths=graph(all,[...playing.keys()]);
  const pending=new Set((provisionalIds||[]).map(id));
  const provisional=actual?pending.has(id(actual.id)):false;
  const projected=Number.isFinite(g.projectedHomeMargin);
  const margin=Math.min(199,Math.max(1,projected?Math.round(Math.abs(g.projectedHomeMargin)):10));
  const neutral=g.movementForecastVenue?g.movementForecastVenue!=='verified-home':g.neutral===true||g.site_verified!==true;
  const match={id:'hypothetical:'+id(g.id),date:g.day,home_id:home,away_id:away,neutral};
  let scenarios=[],context='',gameBase=current;
  if(actual){
   const without=snapshot(roster,all.filter(x=>x!==actual),engine,options,places);
   if(!without)return null;
   gameBase=without;
   scenarios=[{label:'This result',after:current}];
   context=(provisional?'Reported final · provisional':'Published result')+' · '+(names.get(id(actual.away_id))||'Away')+' '+actual.away_score+'–'+actual.home_score+' '+(names.get(id(actual.home_id))||'Home')+
    '. Comparison removes this one result and keeps the other games on the slate.';
  }else if(eligible&&g.phase!=='final'){
   scenarios=['away','home'].map(side=>({
    label:(names.get(side==='away'?away:home)||'Team')+' wins by '+margin,
    after:snapshot(roster,[...all,forecastEvent(match,side,margin)].sort(compare),engine,options,places)
   })).filter(s=>s.after);
   context=(projected?(g.movementForecast==='frozen-pregame'?'Uses the same frozen pregame RETRO margin as the Daily Ledger, rounded to a whole point.':
    'Uses the published RETRO margin rounded to a whole point.'):'No projected margin available; both outcomes use a 10-point illustration.')+
    ' Both scenarios hold every other result fixed. They are not win probabilities.';
  }else context=g.retroDailyOnly?'Latest published rating day, which can differ from the date of this game.':eligible?'This final hasn’t entered the RETRO replay yet.':'This matchup is not eligible for a Division I RETRO rating change.';
  const pathText=p=>p?.length>1?p.map(k=>names.get(k)||k).join(' → '):'';
  const rows=roster.map(t=>{
   const key=id(t.team_id),direct=key===home||key===away,played=playing.get(key)||[];
   const daily=difference(before,current,key);
   const match=scenarios.map(s=>difference(gameBase,s.after,key));
   const contextFor=(changes,path)=>{
    const o=pathText(path);
    if(changes.some(x=>x.elo!==0))return o?'Opponent network: '+o+'.':'Opponent ratings recalculated in the season replay.';
    if(changes.some(x=>x.rank!==0))return 'Elo unchanged; other teams moved around this school.';
    return 'No measured move.';
   };
   return {key,name:t.team,direct,daily,match,dayReason:played.length?'Played today: '+played.join('; ')+'.':contextFor([daily],dayPaths.get(key)),
    matchReason:!scenarios.length?'':direct?'Played in this matchup. The result, margin and venue feed directly into RETRO.':contextFor(match,paths.get(key))};
  });
  rows.sort((a,b)=>Math.max(...b.match.map(x=>Math.abs(x.elo)),Math.abs(b.daily.elo))-
    Math.max(...a.match.map(x=>Math.abs(x.elo)),Math.abs(a.daily.elo))||a.name.localeCompare(b.name));
  const report={day:g.day,context,rows,scenarios:scenarios.map(s=>s.label),finals:finals.length,provisional:finals.some(f=>pending.has(id(f.id)))};
  if(eligible&&scenarios.length&&Number.isSafeInteger(engine.maximumImpactMargin)){
   scaleContexts.set(report,{events:actual?all.filter(x=>x!==actual):all,
    match:actual?{...match,id:actual.id,neutral:actual.neutral===true||actual.site==='neutral'}:match,
    teams:{away:{id:away,name:names.get(away)},home:{id:home,name:names.get(home)}},
    base:{away:gameBase.get(away).elo,home:gameBase.get(home).elo},options,places,
    pregame:Number.isFinite(g.marginScaleReference)?Math.max(1,Math.round(Math.abs(g.marginScaleReference))):
     projected&&g.movementForecast==='frozen-pregame'?margin:null,
    referenceSide:((v)=>v>0?'home':v<0?'away':null)(g.marginScaleReference??
     (projected&&g.movementForecast==='frozen-pregame'?g.projectedHomeMargin:null))});
  }
  day.games.set(token,report);return report;
 }

 const points=n=>n===0?'0.00':Math.abs(n)<.01?(n>0?'+<0.01':'−<0.01'):(n>0?'+':'−')+Math.abs(n).toFixed(2);
 function renderScale(model){
  const range=pair=>pair.min===pair.max?points(pair.min):points(pair.min)+' to '+points(pair.max);
  const favorite=model.teams[model.referenceSide]?.name;
  const note=(model.pregame?(favorite?'Frozen pregame: '+favorite+' by '+model.pregame+'. ':'Pregame reference: '+model.pregame+' points. '):'')+
   'Each range checks every whole-point margin in the band. Other results are held fixed. The margin weight maxes out at '+model.cap+' points, not the Elo rating.';
  return '<p class="slt-retro-note">'+esc(note)+'</p>'+model.sides.map(side=>{
   const name=model.teams[side.winner].name;
   return '<div class="slt-retro-scale-grid"><table><caption>'+esc(name)+' wins · Elo change</caption><thead><tr><th scope="col">Margin</th><th scope="col">'+
    esc(model.teams.away.name)+'</th><th scope="col">'+esc(model.teams.home.name)+'</th></tr></thead><tbody>'+
    side.bands.map(b=>{
     const pregame=b.pregame&&side.winner===model.referenceSide;
     return '<tr'+(pregame?' data-retro-pregame-band':'')+'><th scope="row">'+esc(b.label)+(pregame?'<small>Pregame</small>':'')+
      '</th><td>'+esc(range(b.away))+'</td><td>'+esc(range(b.home))+'</td></tr>';
    }).join('')+'</tbody></table></div>';
  }).join('');
 }
 function bindScale(host,report,expanded,onOpen){
  const detail=host.querySelector('[data-retro-margin-scale]');
  if(!detail||!report)return;
  const content=detail.querySelector('[data-retro-margin-results]');
  const run=()=>{
   onOpen?.(detail.open);
   if(!detail.open||detail.dataset.busy||detail.dataset.complete)return;
   detail.dataset.busy='true';content.textContent='Calculating the full margin range…';
   measureScale(report,(done,total)=>{
     if(detail.isConnected&&detail.open)content.textContent='Calculating margin outcomes: '+done+' of '+total+'…';
   }).then(out=>{
     if(!detail.isConnected)return;
     detail.dataset.complete='true';content.innerHTML=renderScale(out);
   }).catch(()=>{if(detail.isConnected)content.textContent='Could not calculate the full range. Close and reopen to retry.';})
    .finally(()=>{delete detail.dataset.busy;});
  };
  detail.addEventListener('toggle',run);
  if(expanded){detail.open=true;run();}
 }
 function cell(c){return '<strong>'+esc(points(c.elo))+' Elo</strong><small>'+ (c.rank?('#'+c.from+' → #'+c.to):('Rank #'+c.to+' unchanged'))+'</small>';}
 function topAffected(rows,limit=5){
  const magnitude=t=>Math.max(0,...t.match.map(x=>Math.abs(x.elo)));
  const rankMove=t=>Math.max(0,...t.match.map(x=>Math.abs(x.rank)));
  return rows.filter(t=>!t.direct&&(magnitude(t)>0||rankMove(t)>0)).sort((a,b)=>
   magnitude(b)-magnitude(a)||rankMove(b)-rankMove(a)||a.name.localeCompare(b.name)).slice(0,limit);
 }
 function render(r,request){
  if(!r)return '<p class="slt-retro-note">RETRO movement replay is unavailable for this game.</p>';
  const focus=request?r.rows.find(t=>t.key===request.team):null;
  if(request&&focus){
   const daily=focus.daily;
   const shown=typeof request.displayedElo==='number'&&Number.isFinite(request.displayedElo)?
    points(request.displayedElo):points(daily.elo);
   return '<div class="slt-retro-matchup"><header class="slt-retro-intro"><small>RETRO NOW · DAILY CHANGE</small>'+
    '<h4 data-retro-focused-heading tabindex="-1">'+esc(focus.name)+': why RETRO changed</h4>'+
    '<p>Rating day: '+esc(r.day)+(r.provisional?' · includes provisional finals':'')+'</p></header>'+
    '<section class="slt-retro-block slt-retro-move-summary"><section><h5>Elo change</h5><strong>'+esc(shown)+' points</strong></section>'+
    '<section><h5>National rank</h5><strong>'+(daily.rank?'#'+daily.from+' → #'+daily.to:'Stayed #'+daily.to)+'</strong></section></section>'+
    '<section class="slt-retro-block"><h5>Why it moved</h5><p>'+esc(focus.dayReason)+'</p><p class="slt-retro-note">'+r.finals+
    ' completed results entered the replay that day. This is the total daily change, not the effect of only the game you opened.</p>'+
    '<button type="button" class="slt-gf-refresh" data-retro-movement-reset>Back to matchup effects and team search</button></section></div>';
  }
  const direct=r.rows.filter(t=>t.direct);
  const shortlist=topAffected(r.rows),topIds=new Set(shortlist.map(t=>t.key));
  const rows=[...shortlist,...r.rows.filter(t=>!topIds.has(t.key))];
  const summary=r.scenarios.length?'<div class="slt-retro-move-summary">'+direct.map(t=>
   '<section><h5>'+esc(t.name)+'</h5>'+t.match.map((c,i)=>'<p><span>'+esc(r.scenarios[i])+'</span>'+cell(c)+'</p>').join('')+'</section>').join('')+'</div>':'';
  const margin=scaleContexts.has(r)?'<details class="slt-retro-block slt-retro-margin-scale" data-retro-margin-scale><summary>Elo changes by winning margin</summary>'+
   '<div data-retro-margin-results aria-live="polite"></div></details>':'';
  return '<div class="slt-retro-matchup"><header class="slt-retro-intro"><small>RETRO MOVEMENT</small><h4>What changed and why</h4><p>'+esc(r.context)+'</p></header>'+summary+margin+
   '<section class="slt-retro-block"><h5>Movement on '+esc(r.day)+'</h5><p class="slt-retro-note">Start of day versus '+r.finals+' completed result'+(r.finals===1?'':'s')+
   ' in the replay'+(r.provisional?' (including provisional finals)':'')+'. RETRO reruns past games when a result is added, so a team can gain or lose Elo through its opponents without playing. Rank can also move with no Elo change.</p>'+
   '<p class="slt-retro-note">Opponent paths show a connection, not a breakdown of each opponent’s share. The day column includes all modeled results for the date, not just this game.</p>'+
   '<section class="slt-retro-team-search"><h6>Other teams most affected</h6><label>Search all teams <input type="search" data-retro-team-search placeholder="e.g. Villanova"></label>'+
   '<p class="slt-retro-note" data-retro-team-default'+(shortlist.length?' hidden':'')+'>'+
   (r.scenarios.length?'No other teams moved in the game replay.':'Game impact is not available. Search to see day changes.')+'</p>'+
   '<p data-retro-team-empty hidden>No matching team.</p><div class="slt-retro-table-scroll" data-retro-team-table'+(shortlist.length?'':' hidden')+' tabindex="0" aria-label="Scrollable team changes"><table class="slt-retro-movement-table"><thead><tr><th scope="col">Team</th>'+
   r.scenarios.map(s=>'<th scope="col">'+esc(s)+'</th>').join('')+'<th scope="col">Day change</th><th scope="col">Why it moved</th></tr></thead><tbody>'+
   rows.map(t=>'<tr data-retro-team-row="'+esc(t.name.toLowerCase())+'"'+(topIds.has(t.key)?' data-retro-top':' hidden')+'><th scope="row">'+esc(t.name)+'</th>'+t.match.map(c=>'<td>'+cell(c)+'</td>').join('')+
    '<td>'+cell(t.daily)+'</td><td>'+ (t.matchReason?'<span><b>Game:</b> '+esc(t.matchReason)+'</span>':'')+'<span><b>Day:</b> '+esc(t.dayReason)+'</span></td></tr>').join('')+
   '</tbody></table></div></section></section></div>';
 }
 return {analyse,render,topAffected,scaleBands,computeScale,renderScale,bindScale};
});
