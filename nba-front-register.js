(function(){
'use strict';
const idPattern=/^(?:espn-nba-)?\d{7,12}$/;
const codePattern=/^[A-Z]{3}$/;
const min=60*1000;
const stripId=x=>String(x||'').replace(/^espn-nba-/,'');
const score=x=>x!==null&&x!==''&&x!==undefined&&Number.isInteger(Number(x))&&Number(x)>=0;
const time=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const label=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric'});
const asDay=value=>{
 const date=new Date(value);if(!Number.isFinite(+date))return '';
 return Object.fromEntries(day.formatToParts(date).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
};
const dayKey=value=>{const d=asDay(value);return d?d.year+'-'+d.month+'-'+d.day:''};
function gameRow(g,teams,from,now,updated){
 if(!idPattern.test(String(g?.id)))return null;
 const date=Date.parse(g.date);if(!Number.isFinite(date))return null;
 const away=g.teams?.find(t=>t.home_away==='away');
 const home=g.teams?.find(t=>t.home_away==='home');
 if(!away||!home||away.code===home.code||!codePattern.test(away.code)||!codePattern.test(home.code)
   ||!Object.hasOwn(teams,away.code)||!Object.hasOwn(teams,home.code))return null;
 const scored=score(away.score)&&score(home.score);
 const state=g.state==='post'&&scored&&Number(away.score)!==Number(home.score)?'final':
   (g.state==='in'&&scored&&Number.isFinite(updated)&&now-updated<=30*min?'live':
    (g.state==='pre'&&date>now?'upcoming':'pending'));
 const rawStatus=String(g.status||'');
 const status=state==='final'?((rawStatus.match(/\b(?:\d+\s*)?OT\b/i)||[])[0]?.toUpperCase().replace(/\s+/g,'')||'Final'):
   (state==='live'?rawStatus||'Live':state==='upcoming'?time.format(date):'Score pending');
 const id=stripId(g.id);const key=dayKey(date);
 return {away:away.code,home:home.code,awayScore:['live','final'].includes(state)?Number(away.score):null,
  homeScore:['live','final'].includes(state)?Number(home.score):null,when:date,key,from,state,status,id,
  network:g.network||g.broadcast||g.tvNetwork||g.tv||''};
}
function slate(schedule,archive,teams,now=Date.now()){
 const today=dayKey(now),updated=Date.parse(schedule?.updated_at||'');
 const selected=new Map();
 const add=g=>{
  if(!g)return;const key=g.key+'|'+g.away+'|'+g.home,old=selected.get(key);
  const grade=x=>({pending:0,upcoming:1,live:2,final:3})[x.state]+(x.from==='box'&&x.state==='final'?1:0);
  if(!old||grade(g)>grade(old))selected.set(key,g);
 };
 const published=schedule?.games||[];
 for(const g of published)add(gameRow(g,teams,'schedule',now,updated));
 for(const g of archive?.games||[])if(g.state==='post')add(gameRow(g,teams,'box',now,updated));
 const matches=[...selected.values()];
 const byTip=(a,b)=>a.when-b.when || a.id.localeCompare(b.id);
 const category=g=>({live:0,upcoming:1,final:2,pending:3})[g.state];
 let games=matches.filter(g=>g.key===today).sort((a,b)=>category(a)-category(b)||byTip(a,b));
 if(games.length)return {kind:'today',today,day:today,games,updated,archiveLast:null};
 const next=matches.filter(g=>g.state==='upcoming').sort(byTip);
 if(next.length)return {kind:'next',today,day:next[0].key,games:next.filter(g=>g.key===next[0].key),updated,archiveLast:null};
 games=matches.filter(g=>g.state==='final'&&g.when<=now).sort((a,b)=>byTip(b,a));
 return {kind:games.length?'last':'unavailable',today,day:games[0]?.key||today,games:games.filter(g=>g.key===games[0]?.key),updated,archiveLast:games[0]?.when};
}
function latestForm(events,team){
 return (events||[]).filter(g=>(g.home===team||g.away===team)&&score(g.home_score)&&score(g.away_score)
   &&Number(g.home_score)!==Number(g.away_score)&&Number.isFinite(Date.parse(g.date)))
   .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||String(a.id).localeCompare(String(b.id))).slice(0,5)
   .map(g=>(Number(g.home_score)>Number(g.away_score)?g.home:g.away)===team?'W':'L').reverse();
}
function standings(records,meta,conf){
 return Object.keys(meta).filter(t=>meta[t][1]===conf&&(records[t]?.w+records[t]?.l)>0)
 .sort((a,b)=>{
  const x=records[a], y=records[b];
  return y.w/(y.w+y.l)-x.w/(x.w+x.l)||y.w-x.w||meta[a][0].localeCompare(meta[b][0]);
 });
}
function leader(rows,teams,key){
 return (rows||[]).filter(x=>x.stat===key&&Number.isFinite(x.value)&&x.player&&Object.hasOwn(teams,x.team))
  .sort((a,b)=>b.value-a.value||b.gp-a.gp||a.player.localeCompare(b.player))[0]||null;
}
if(typeof module!=='undefined'&&module.exports){module.exports={dayKey,slate,latestForm,standings,leader};return}
const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const compact=value=>Number(value).toLocaleString('en-US');
const stamp=n=>Number.isFinite(n)?label.format(n)+' at '+time.format(n):null;
function gameMarkup(g,meta){
 const t=(code,value,win)=>'<span class="nfr-game-team'+(win?' nfr-winner':'')+'"><img loading="lazy" alt="" width="23" height="23" src="assets/nba-logos/'+e(code)+'.png"><span class="nfr-team-name">'+e(meta[code][0])+'</span>'+(value!==null?'<b>'+e(value)+'</b>':'')+'</span>';
 const link=g.state==='final'&&g.from==='box'?'nba-game-center.html?date='+g.key+'&amp;game='+encodeURIComponent(g.id)+'#nba-selected-game':
  g.state==='live'?'nba-live-game.html?game='+encodeURIComponent(g.id):'nba-game-center.html?date='+g.key+'&amp;game='+encodeURIComponent(g.id);
 return '<a class="nfr-game" data-state="'+g.state+'" data-nba-phase="'+g.state+'" data-nba-date="'+new Date(g.when).toISOString()+
   '" data-nba-game="'+e(g.id)+'" data-nba-away="'+e(g.away)+'" data-nba-home="'+e(g.home)+'" href="'+link+'"><span class="nfr-game-status"><b>'+e(g.status)+'</b>'+(g.network?'<span>'+e(g.network)+'</span>':'')+'</span>'+
   t(g.away,g.awayScore,g.state==='final'&&g.awayScore>g.homeScore)+
   t(g.home,g.homeScore,g.state==='final'&&g.homeScore>g.awayScore)+
   '<span class="nfr-game-action">'+(g.state==='final'&&g.from==='box'?'Open box score':g.state==='live'?'Follow live':'Open game')+' <span aria-hidden="true">→</span></span></a>';
}
function slateMarkup(s,meta){
 const name=s.kind==='today'?'Today’s NBA games':s.kind==='next'?'Next confirmed games':s.kind==='last'?'Latest verified finals':'NBA schedule';
 const shown=s.games.slice(0,6);
 const labels=['live','upcoming','final','pending'].map(k=>({n:s.games.filter(g=>g.state===k).length,k})).filter(x=>x.n);
 const dateText=s.day?label.format(Date.parse(s.day+'T14:00:00Z')):'';
 const scheduleStamp=stamp(s.updated);
 return '<section class="nfr-panel nfr-slate" aria-labelledby="nfr-slate-title"><div class="nfr-head"><div><p class="nfr-kicker">Daily Ledger · '+e(dateText)+'</p><h3 id="nfr-slate-title">'+name+'</h3></div><a href="nba-game-center.html?date='+e(s.day)+'">Full date slate <span aria-hidden="true">→</span></a></div>'+
  (s.kind!=='today'?'<p class="nfr-note">No games for today could be confirmed from the published snapshot.</p>':'')+
  (labels.length?'<p class="nfr-counts">'+labels.map(x=>'<span data-state="'+x.k+'"><b>'+x.n+'</b> '+(x.k==='upcoming'?'scheduled':x.k==='final'?'final'+(x.n===1?'':'s'):x.k)+'</span>').join('')+'</p>':'')+
  (shown.length?'<div class="nfr-games">'+shown.map(g=>gameMarkup(g,meta)).join('')+'</div>':'<p class="nfr-note">Scores are not available in this snapshot. Try the dated Daily Ledger.</p>')+
  '<p class="nfr-note">'+(s.games.length>shown.length?'Showing '+shown.length+' of '+s.games.length+'. ':'')+
  (scheduleStamp?'Schedule snapshot: '+e(scheduleStamp)+'. ':'Schedule snapshot unavailable. ')+'The Daily Ledger checks live feeds independently.</p></section>';
}
function leadersMarkup(data,meta){
 const leaderLabels=[['ppg','Scoring','PTS/G'],['rpg','Rebounding','REB/G'],['apg','Playmaking','AST/G']];
 const cards=leaderLabels.map(([key,name,unit])=>{
  const x=leader(data.leaders?.rows,meta,key);if(!x)return '';
  const country=meta[x.team][0];
  return '<a class="nfr-lead-row" style="--club:'+e(meta[x.team][3])+'" href="nba-players.html?player='+encodeURIComponent(x.player)+'#nba-player-search" aria-label="'+e(x.player+', '+x.value.toFixed(1)+' '+unit+', '+name)+'"><span><small>'+name+'</small><strong>'+e(x.player)+'</strong><span>'+e(country)+' · '+e(x.gp)+' GP</span></span><b>'+x.value.toFixed(1)+'<small>'+unit+'</small></b></a>';
 }).join('');
 const games=data.leaders?.coverage?.completed_boxscores;
 return '<section class="nfr-panel"><div class="nfr-head"><div><p class="nfr-kicker">Captured player production</p><h3>Stat leaders</h3></div><a href="nba-players.html">Player desk <span aria-hidden="true">→</span></a></div>'+
  (cards||'<p class="nfr-note">Player statistics unavailable in this edition.</p>')+
  '<p class="nfr-note">'+(Number.isInteger(games)?compact(games)+' captured box scores. ':'')+'This sample is not the official full-season leaderboard.</p></section>';
}
function tablesMarkup(data,meta,records){
 const finals=data.current?.events||[];
 const conference=conf=>{
  const arr=standings(records,meta,conf).slice(0,3);
  return '<div class="nfr-conf"><a href="nba-conference.html?conference='+conf+'">'+conf+'ern Conference <span aria-hidden="true">→</span></a>'+
   (arr.length?'<ol>'+arr.map(t=>{
    const r=records[t];const form=latestForm(finals,t);
    return '<li style="--club:'+e(meta[t][3])+'"><a href="nba-team-desk.html?team='+t+'"><img loading="lazy" alt="" width="23" height="23" src="assets/nba-logos/'+t+'.png"><span>'+e(meta[t][0])+'</span></a><b>'+r.w+'–'+r.l+'</b>'+
    '<span class="nfr-form" aria-label="Last '+form.length+': '+form.join(', ')+'">'+form.map(v=>'<span data-result="'+v+'" aria-hidden="true">'+v+'</span>').join('')+'</span></li>';
   }).join('')+'</ol>':'<p class="nfr-note">No verified season records loaded.</p>')+'</div>';
 };
 return '<section class="nfr-panel"><div class="nfr-head"><div><p class="nfr-kicker">Published finals · Form</p><h3>Conference leaders</h3></div><a href="nba-standings.html">Standings <span aria-hidden="true">→</span></a></div>'+
  ['East','West'].map(conference).join('')+'<p class="nfr-note">Win percentage from the published results ledger. Last five games run left to right. No official tiebreakers applied here.</p></section>';
}
function render(data,meta,records){
 const s=slate(data.schedule,data.archive,meta);return '<section class="nba-front-register" id="nba-at-a-glance" aria-labelledby="nba-peek-title">'+
  '<div class="nfr-title"><div><p class="nfr-kicker">NBA · Season desk</p><h2 id="nba-peek-title">The league at a glance</h2></div><nav aria-label="NBA data desks"><a href="nba-game-center.html">Daily Ledger</a><a href="nba-standings.html">Standings</a><a href="nba-players.html">Player Leaders</a><a href="nba-rankings.html">RETRO Rankings</a><a href="nba-predictions.html">Forecasts</a></nav></div>'+
  slateMarkup(s,meta)+'<div class="nfr-split">'+tablesMarkup(data,meta,records)+leadersMarkup(data,meta)+'</div></section>';
}
window.NBAFrontRegister={render};
})();
