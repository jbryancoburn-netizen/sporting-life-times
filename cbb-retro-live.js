/* Experimental in-game win probability. This never writes season ratings. */
(function(root){
 'use strict';
 function estimate({status,away,home,prior,possession,women}){
  if(!Number.isFinite(away)||!Number.isFinite(home)||away<0||home<0)return null;
  const text=String(status||'');
  const clock=text.match(/\b(\d{1,2}):(\d{2})(\.\d+)?\b/);
  const regulation=women?4:2, length=2400/regulation;
  const period=Number(text.match(/\b([1-4])(?:st|nd|rd|th)\b/i)?.[1]);
  const overtime=/\b(?:\d*OT|OVERTIME)\b/i.test(text);
  const clockSeconds=clock?Number(clock[1])*60+Number(clock[2])+Number(clock[3]||0):null;
  const halftime=/\bHALFTIME\b/i.test(text);
  if(!halftime&&(clockSeconds===null||Number(clock[2])>=60||
     (overtime?clockSeconds>300:!period||period>regulation||clockSeconds>length)))return null;
  const remaining=halftime?1200:overtime?clockSeconds:(regulation-period)*length+clockSeconds;
  const p=Number.isFinite(prior)?Math.min(.995,Math.max(.005,prior)):.5;
  const fraction=remaining/2400;
  const margin=home-away+(possession==='home'?.55:possession==='away'?-.55:0);
  const logOdds=Math.log(p/(1-p))*Math.sqrt(fraction)+margin/Math.max(.9,7*Math.sqrt(fraction));
  return Math.min(.99,Math.max(.01,1/(1+Math.exp(-logOdds))));
 }
 // Use the exact same one-decimal value on desktop, mobile and compact scorebugs.
 const percentages=p=>{
  if(!Number.isFinite(p)||p<0||p>1)return null;
  const home=Math.max(1,Math.min(999,Math.round(p*1000)));
  return {home:(home/10).toFixed(1),away:((1000-home)/10).toFixed(1)};
 };
 const modelId='slt-retro-score-clock-possession-v1';
 const sideFor=value=>value==='away'||value==='home'?value:null;
 // Quantize each counterfactual through the scorebug display rule. Deltas
 // therefore telescope in displayed tenths, not just at full precision.
 function displayedTenths(snapshot,prior,women,focus,possession){
  const p=estimate({...snapshot,prior,women,possession});
  const formatted=percentages(p);
  return formatted?Math.round(Number(formatted[focus])*10):null;
 }
 function attribution(before,after,{prior,women,focus='home'}={}){
  if(!before||!after||!sideFor(focus))return null;
  const beforePossession=sideFor(before.possession),afterPossession=sideFor(after.possession);
  const priorNeutral=displayedTenths(before,prior,women,focus,null);
  const currentClock=displayedTenths({...before,status:after.status},prior,women,focus,null);
  const currentNeutral=displayedTenths(after,prior,women,focus,null);
  const priorActual=displayedTenths(before,prior,women,focus,beforePossession);
  const currentActual=displayedTenths(after,prior,women,focus,afterPossession);
  if([priorNeutral,currentClock,currentNeutral,priorActual,currentActual].some(p=>p===null))return null;
  return {prior:priorActual/10,after:currentActual/10,score:(currentNeutral-currentClock)/10,
   clockChange:(currentClock-priorNeutral)/10,
   possession:beforePossession||afterPossession?((currentActual-currentNeutral)-(priorActual-priorNeutral))/10:null,
   total:(currentActual-priorActual)/10,
   possessionKnown:Boolean(afterPossession),
   possessionReason:afterPossession?(after.possessionReason||'Confirmed possession'):
    beforePossession?'Previous verified possession adjustment expired; current possession is unknown.':null};
 }
 const clockSeconds=value=>{
  const m=String(value||'').match(/^(\d{1,2}):(\d{2})(\.\d+)?$/);
  return m&&+m[2]<60?+m[1]*60 + +m[2] + +(m[3]||0):null;
 };
 const clockProgress=(period,clock,women)=>{
  const regulation=women?4:2,minutes=women?600:1200;
  const length=period>regulation?300:minutes;
  return Number.isInteger(period)&&period>=1&&clock!==null&&clock<=length?
   (period>regulation?2400+(period-regulation-1)*300:(period-1)*minutes)+length-clock:null;
 };
 const boardProgress=(status,women)=>{
  const text=String(status||'');
  const clock=clockSeconds(text.match(/\b\d{1,2}:\d{2}(?:\.\d+)?\b/)?.[0]);
  const overtime=text.match(/\b(?:(\d*)OT|OVERTIME)\b/i);
  const period=overtime?(women?4:2)+Number(overtime[1]||1):Number(text.match(/\b([1-4])(?:st|nd|rd|th)\b/i)?.[1]);
  return clockProgress(period,clock,women);
 };
 const score=raw=>{
  const value=raw?.value??raw?.displayValue??raw;
  return (typeof value==='number'||typeof value==='string'&&/^\d{1,3}$/.test(value))&&
   Number.isSafeInteger(Number(value))&&Number(value)>=0&&Number(value)<=500?Number(value):null;
 };
 const nonlive=/halftime|half\s*time|intermission|suspend|delay|cancel|postpon|\bfinal\b/i;
 const eventLifetime=45000;
 const timeoutLifetime=75000;
 const timeoutTypes=new Map([['578','regulartimeout'],['579','shorttimeout'],['580','officialtvtimeout']]);
 const typeKey=play=>String(play?.type?.text??'').replace(/[^a-z]/gi,'').toLowerCase();
 function verifiedTimeout(plays,clock,awayScore,homeScore,awayId,homeId,now){
  if(!Number.isFinite(clock)||clock<=0)return null;
  for(let i=plays.length-1;i>=0;i--){
   const play=plays[i];
   if(clockSeconds(play.clock?.displayValue)!==clock||score(play.awayScore)!==awayScore||
      score(play.homeScore)!==homeScore||play.scoringPlay===true)return null;
   const kind=typeKey(play),type=String(play.type?.id||''),label=String(play.text||'').trim();
   if(timeoutTypes.get(type)===kind){
    const wall=Date.parse(play.wallclock||'');
    const charged=String(play.team?.id||'');
    if((Number.isFinite(wall)&&(wall>now+10000||now-wall>timeoutLifetime))||
       !/^(?:.+ )?timeout[.!]?$/i.test(label)||
       (type!=='580'&&charged!==awayId&&charged!==homeId))return null;
    if(!plays[i-1]||score(plays[i-1].awayScore)!==awayScore||score(plays[i-1].homeScore)!==homeScore)return null;
    return {playId:String(play.id),wall:Number.isFinite(wall)?wall:null,kind:type==='580'?'media':'team'};
   }
   // A verified lineup change at the same stopped clock is still the same
   // timeout. Buckets, fouls, misses, turnovers and advancing time end it.
   if(kind!=='substitution'||!/^.+ subbing (?:in|out) for .+$/i.test(label))return null;
  }
  return null;
 }

 // A summary is only a candidate for the identical live game. Its header and
 // ending play must agree on scores; a stale or revised feed has no possession claim.
 function playState(raw,g,women,now=Date.now()){
  const header=raw?.header,match=header?.competitions?.[0],status=match?.status;
  const id=String(g.id||'');
  if(g.phase!=='live'||nonlive.test(g.status)||!/^\d{1,12}$/.test(id)||
     String(header?.id||'')!==id||String(match?.id||'')!==id||
     status?.type?.state!=='in'||status.type.completed===true||
     nonlive.test([status.type.name,status.type.shortDetail,status.type.detail].join(' '))||
     /^STATUS_(?:HALFTIME|END_PERIOD)$/i.test(status.type.name||''))return null;
  const sides=match.competitors;
  if(!Array.isArray(sides)||sides.length!==2)return null;
  const away=sides.find(x=>x.homeAway==='away'),home=sides.find(x=>x.homeAway==='home');
  const aId=String(g.away?.id||''),hId=String(g.home?.id||'');
  if(!aId||!hId||aId===hId||String(away?.team?.id||'')!==aId||String(home?.team?.id||'')!==hId)return null;
  const a=score(away.score),h=score(home.score),period=Number(status.period),clock=clockSeconds(status.displayClock);
  const progress=clockProgress(period,clock,women);
  if(a===null||h===null||progress===null||!Array.isArray(raw.plays))return null;
  const sourceDate=Date.parse(match.date||'');
  const fixtureDate=Date.parse(g.date||'');
  if(Number.isFinite(sourceDate)&&Number.isFinite(fixtureDate)&&Math.abs(sourceDate-fixtureDate)>12*3600000)return null;
  const current=raw.plays.filter(p=>Number(p.period?.number)===period&&
    /^\d{1,30}$/.test(String(p.id||''))&&Number.isSafeInteger(Number(p.sequenceNumber))&&
    String(p.sequenceNumber||'')!==''&&clockSeconds(p.clock?.displayValue)!==null);
  // ESPN can backfill earlier plays with newly allocated sequence IDs. The
  // feed array describes court chronology, while sequence IDs identify rows.
  // Preserve the provider order at the same clock; reject a broken clock path.
  if(current.some((p,i)=>i>0&&clockSeconds(p.clock?.displayValue)>clockSeconds(current[i-1].clock?.displayValue)))return null;
  const last=current.at(-1),previous=current.slice(0,-1).reverse().find(p=>String(p.id)!==String(last?.id));
  const lastClock=clockSeconds(last?.clock?.displayValue);
  if(!last||score(last.awayScore)!==a||score(last.homeScore)!==h||
     lastClock<clock||current.some(p=>(Number(p.sequenceNumber)===Number(last.sequenceNumber)||String(p.id)===String(last.id))&&
      (String(p.id)!==String(last.id)||p.text!==last.text||score(p.awayScore)!==a||score(p.homeScore)!==h)))return null;
  const wall=Date.parse(last.wallclock||'');
  const team=String(last.team?.id||''),known=team===aId||team===hId;
  const unchanged=previous&&score(previous.awayScore)===a&&score(previous.homeScore)===h;
  const fromAway=score(previous?.awayScore),fromHome=score(previous?.homeScore),value=Number(last.scoreValue);
  const basket=known&&last.scoringPlay===true&&[1,2,3].includes(value)&&
   (previous?(team===aId&&fromAway!==null&&a-fromAway===value&&h===fromHome||
              team===hId&&fromHome!==null&&h-fromHome===value&&a===fromAway):false);
  const turnover=known&&unchanged&&last.scoringPlay!==true&&
    /\bturnover\b/i.test([last.type?.text,last.shortDescription].join(' '));
  // An old action can describe the latest verified score but not today's possession.
  const fresh=lastClock-clock<=5&&Number.isFinite(wall)&&wall<=now+10000&&now-wall<=eventLifetime;
  const regulation=women?4:2;
  const label=period>regulation?(period-regulation)+'OT':['','1st','2nd','3rd','4th'][period];
  return {gameId:id,day:g.day,awayId:aId,homeId:hId,away:a,home:h,status:status.displayClock+' - '+label,
   progress,sequence:Number(last.sequenceNumber),wall,playId:String(last.id),
   observedAt:now,recentPredecessors:current.slice(-13,-1).map(play=>String(play.id)),
   timeout:verifiedTimeout(current,clock,a,h,aId,hId,now),
   action:fresh?(turnover?'turnover':basket?'basket':null):null,
   possession:fresh&&turnover?(team===aId?'home':'away'):null,
   text:fresh&&(turnover||basket)?String(last.text||last.shortDescription||'').trim().slice(0,180):''};
 }
 // Monotonic within a single event and edition. Repeated source packets cannot
 // retrigger an action and the board is never rewound to an earlier score/clock.
 function acceptPlay(old,next,now=Date.now()){
  if(!next)return old||null;
  if(old&&(old.gameId!==next.gameId||old.day!==next.day||old.awayId!==next.awayId||old.homeId!==next.homeId||
     next.away<old.away||next.home<old.home||next.progress<old.progress))return old;
  const follows=Array.isArray(next.recentPredecessors)&&next.recentPredecessors.includes(old?.playId);
  const sameState=old&&next.progress===old.progress&&next.away===old.away&&next.home===old.home;
  if(sameState&&(next.playId===old.playId||
     !follows&&(!Number.isFinite(next.wall)||Number.isFinite(old.wall)&&next.wall<=old.wall)))return old;
  // A timestamp is often absent on timeout rows. On a fresh, ordered feed,
  // observing a new explicit timeout after an earlier snapshot bounds its age.
  // Opening an already stopped feed without such evidence doesn't start a timer.
  if(Array.isArray(next.recentPredecessors)){
   const freshPrior=old&&Number.isFinite(old.observedAt)&&now>=old.observedAt&&now-old.observedAt<=20000;
   const provedAfter=old&&next.playId!==old.playId&&(follows||next.progress>old.progress);
   let timeout=next.timeout;
   if(timeout&&!Number.isFinite(timeout.wall)){
    if(old?.timeout?.playId===timeout.playId&&Number.isFinite(old.timeout.wall))timeout={...timeout,wall:old.timeout.wall};
    else if(freshPrior&&provedAfter&&old.timeout?.playId!==timeout.playId)timeout={...timeout,wall:old.observedAt};
   }
   return timeout===next.timeout?next:{...next,timeout};
  }
  return next;
 }
 function withPlayState(g,s,women,now=Date.now()){
  if(g.phase!=='live'||nonlive.test(g.status)||!s||String(g.id)!==s.gameId||g.day!==s.day||
     String(g.away?.id)!==s.awayId||String(g.home?.id)!==s.homeId)return g;
  const ba=score(g.away.score),bh=score(g.home.score);
  const progress=boardProgress(g.status,women);
  if((ba!==null&&ba>s.away)||(bh!==null&&bh>s.home)||(progress!==null&&progress>s.progress))return g;
  const current=Boolean(s.action&&now-s.wall<=eventLifetime&&s.wall<=now+10000);
  const same=ba===s.away&&bh===s.home&&progress===s.progress;
  const liveTimeout=Boolean(s.timeout&&Number.isFinite(s.timeout.wall)&&now-s.timeout.wall<=timeoutLifetime&&s.timeout.wall<=now+10000);
  if(same&&!current&&!liveTimeout)return g;
  return {...g,status:s.status,away:{...g.away,score:s.away},home:{...g.home,score:s.home},liveTimeout,
   possession:current&&s.possession?s.possession:same?g.possession:null,
   retroLivePlay:current?{kind:s.action,text:s.text}:null};
 }
 function timeline(plays,g,women){
  const regulation=women?4:2;
  let previous=Number.isFinite(g.retroLivePrior)?g.retroLivePrior:.5;
  const changes=[];
  for(const play of plays){
   const period=Number(play.period);
   if(!Number.isInteger(period)||period<1||!play.clock||play.awayScore==null||play.homeScore==null)continue;
   const text=String(play.text||'');
   const teamId=String(play.teamId||'');
   const turnover=/\bturnover\b/i.test(text);
   const possession=turnover&&teamId===String(g.home.id)?'away':
     turnover&&teamId===String(g.away.id)?'home':null;
   const label=period>regulation?(period-regulation)+'OT':['','1st','2nd','3rd','4th'][period];
   const probability=estimate({status:play.clock+' '+label,away:Number(play.awayScore),home:Number(play.homeScore),
     prior:g.retroLivePrior,possession,women});
   if(probability===null)continue;
   changes.push({clock:play.clock,period:label,text,probability,change:probability-previous});
   previous=probability;
  }
  const major=new Set([...changes].sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)).slice(0,5));
  return changes.filter((p,i)=>i===0||i===changes.length-1||major.has(p));
 }
 root.SLTRetroLive={estimate,timeline,percentages,playState,acceptPlay,withPlayState,attribution,modelId};
 if(typeof module!=='undefined'&&module.exports)module.exports=root.SLTRetroLive;
})(typeof window==='undefined'?globalThis:window);
