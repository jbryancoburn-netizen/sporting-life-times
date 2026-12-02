/* RETRO matchup charts for the native Daily Ledger Gamefile. */
(function(global,factory){
 const api=factory();
 global.SLTRetroMatchup=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 const rank=v=>Number.isInteger(v)&&v>0?'#'+v:'';
 const safeId=v=>/^[0-9]{1,16}$/.test(String(v??''))?String(v):'';
 const sides=['away','home'];

 function indexPlayers(snapshot){
  const ids=new Set((snapshot?.teams||[]).map(t=>String(t.team_id)));
  const groups=new Map();
  for(const p of Array.isArray(snapshot?.players)?snapshot.players:[]){
   const key=String(p.team_id);
   if(!ids.has(key)||!safeId(p.player_id)||typeof p.name!=='string'||!p.name.trim()||!Number.isInteger(p.games)||p.games<3)continue;
   if(!groups.has(key))groups.set(key,new Map());
   groups.get(key).set(String(p.player_id),p);
  }
  const rows=(list,metric)=>list.filter(p=>finite(p[metric]))
   .sort((a,b)=>b[metric]-a[metric]||b.games-a.games||a.name.localeCompare(b.name))
   .slice(0,3).map(p=>({id:String(p.player_id),name:p.name,games:p.games,value:p[metric]}));
  return new Map([...groups].map(([id,players])=>{
   const list=[...players.values()];
   return [id,{offense:rows(list,'offensive_impact'),defense:rows(list,'defensive_impact')}];
  }));
 }

 function pairedBars(label,values,teamNames,options={}){
  if(!values.some(finite))return '';
  const top=options.max??Math.max(1,...values.filter(finite));
  const format=options.format??(n=>n.toFixed(1));
  return '<div class="slt-retro-metric"><div class="slt-retro-metric-head"><strong>'+esc(label)+'</strong>'+
   (options.note?'<small>'+esc(options.note)+'</small>':'')+'</div>'+
   values.map((value,i)=>{
    const real=finite(value),text=real?format(value):'—',r=rank(options.ranks?.[i]);
    const width=real?Math.round(1000*Math.max(0,Math.min(1,value/top)))/10:0;
    return '<div class="slt-retro-bar-row slt-retro-'+sides[i]+'"><span class="slt-retro-side" title="'+esc(teamNames[i])+'">'+sides[i]+'</span>'+
     '<span class="slt-retro-track" aria-hidden="true">'+(real?'<i style="--slt-retro-width:'+width+'%"></i>':'')+'</span>'+
     '<span class="slt-retro-result" aria-label="'+esc(teamNames[i]+': '+(real?text+(r?' · national rank '+r:''):'not available'))+'"><b>'+text+'</b>'+
     (r?'<small>'+r+'</small>':'')+'</span></div>';
   }).join('')+'</div>';
 }

 function playerPanel(team,side,metric,women){
  const players=(team.players?.[metric]||[]).filter(p=>finite(p.value));
  if(!players.length)return '<p class="slt-retro-note">No qualified '+metric+' leaders available.</p>';
  return '<ol class="slt-retro-player-list">'+players.map(p=>{
   const id=safeId(p.id),label=esc(p.name);
   return '<li><span>'+(id?'<a href="cbb-player.html?gender='+(women?'women':'men')+'&amp;season=2027&amp;player='+id+'">'+label+'</a>':label)+
    '<small>'+esc(p.games)+' covered games</small></span><strong>'+p.value.toFixed(2)+'</strong></li>';
  }).join('')+'</ol>';
 }

 function render(matchup,observed,women){
  if(!matchup)return '';
  const teams=sides.map(k=>matchup[k]||{}),names=teams.map((t,i)=>t.name||sides[i]);
  const metrics=[
   ['Overall RETRO Elo','elo','eloRank','',Math.ceil(Math.max(1500,...teams.map(t=>t.elo).filter(finite))/100)*100],
   ['Adjusted offense','adjO','offRank','Points scored per 100 possessions',150],
   ['Adjusted defense','adjD','defRank','Points allowed per 100 possessions · lower is better',150],
   ['Pace','pace',null,'Estimated possessions per game',100]
  ].map(([label,key,rk,note,minScale])=>pairedBars(label,teams.map(t=>t[key]),names,{
   ranks:rk?teams.map(t=>t[rk]):null,note,max:Math.max(minScale,...teams.map(t=>t[key]).filter(finite))
  })).join('');
  const actual=(observed?.rows||[]).map(({label,values,percentage})=>pairedBars(label,values,names,{
   max:percentage?100:undefined,format:percentage?n=>n.toFixed(1)+'%':n=>String(n)
  })).join('');
  const hasPlayers=teams.some(t=>['offense','defense'].some(k=>t.players?.[k]?.length));
  const dates=[matchup.eloDate?'Overall RETRO through '+matchup.eloDate:'',matchup.efficiencyDate?'Efficiency and player data through '+matchup.efficiencyDate:''].filter(Boolean).join(' · ');
  return '<div class="slt-retro-matchup">'+
   '<header class="slt-retro-intro"><small>RETRO MATCHUP</small><h4>How the teams compare</h4>'+
   '<p>Season ratings are the latest published snapshot, not a forecast frozen before tipoff.</p>'+
   (dates?'<p>'+esc(dates)+'</p>':'')+'</header>'+
   '<div class="slt-retro-legend">'+teams.map((t,i)=>'<div class="slt-retro-'+sides[i]+'"><span>'+sides[i]+'</span><strong>'+esc(names[i])+'</strong>'+
    (t.record?'<small>Record '+esc(t.record)+'</small>':'')+(Number.isInteger(t.games)?'<small>'+t.games+' efficiency games</small>':'')+'</div>').join('')+'</div>'+
   '<section class="slt-retro-block"><h5>RETRO team ratings</h5>'+
    (metrics?'<p class="slt-retro-note">Bars start at zero. Both teams use the same scale within each metric. National ranks appear beside available values.</p><div class="slt-retro-metrics">'+metrics+'</div>':
     '<p class="slt-retro-note">No verified season ratings are available for this matchup.</p>')+'</section>'+
   (actual?'<section class="slt-retro-block"><h5>'+esc(observed.title)+'</h5><p class="slt-retro-note">'+esc(observed.source)+
     ' · Both teams share a zero-based scale within each metric.</p><div class="slt-retro-metrics">'+actual+'</div></section>':'')+
   '<section class="slt-retro-block"><h5>RETRO player leaders</h5><p class="slt-retro-note">Season offensive and defensive Game Impact per game from verified box scores. Minimum three covered games; these are not game predictions.</p>'+
    (hasPlayers?'<div class="slt-retro-player-grid">'+teams.map((t,i)=>'<section class="slt-retro-player-card slt-retro-'+sides[i]+'"><h6>'+esc(names[i])+'</h6>'+
      '<div class="slt-retro-player-title">Offensive Impact / game</div>'+playerPanel(t,sides[i],'offense',women)+
      '<div class="slt-retro-player-title">Defensive Impact / game</div>'+playerPanel(t,sides[i],'defense',women)+'</section>').join('')+'</div>':
      '<p class="slt-retro-note">No qualified player leaders are available yet.</p>')+'</section></div>';
 }
 return {indexPlayers,pairedBars,render};
});
