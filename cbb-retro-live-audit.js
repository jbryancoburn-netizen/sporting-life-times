/* Sporting Life & Times | Observed game context for RETRO Live.
 * Facts from the matched ESPN game summary, not extra win-probability weights.
 * NCAA 2026–27 rules (bonus/periods):
 * https://ncaaorg.s3.amazonaws.com/championships/sports/basketball/rules/common/2026-27PRXBB_MajorRulesDifferences.pdf
 */
(function(global,factory){
 const api=factory(()=>typeof module!=='undefined'&&module.exports?require('./cbb-retro-live.js'):global.SLTRetroLive);
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else global.SLTRetroLiveAudit=api;
})(typeof window!=='undefined'?window:globalThis,function(getModel){
 'use strict';
 const MAX_LIVE_AGE=90000, WINDOW=180, RULES_URL='https://ncaaorg.s3.amazonaws.com/championships/sports/basketball/rules/common/2026-27PRXBB_MajorRulesDifferences.pdf';
 const sides=['away','home'];
 const opposite=side=>side==='away'?'home':'away';
 const uid=x=>String(x??'').trim();
 const asInt=(x,max=500)=>{
  const v=x?.value??x?.displayValue??x;
  if(typeof v!=='number'&&(typeof v!=='string'||!/^\d+$/.test(v)))return null;
  const n=Number(v);
  return Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;
 };
 const clean=x=>String(x??'').trim().replace(/\s+/g,' ').slice(0,180);
 const clockSeconds=x=>{
  const m=/^(\d{1,2}):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(String(x??''));
  return m?Number(m[1])*60+Number(m[2])+Number(m[3]?'.'+m[3]:0):null;
 };
 const parseDate=x=>typeof x==='string'&&/Z$|[+-]\d\d:\d\d$/.test(x)?Date.parse(x):NaN;
 const finite=x=>Number.isFinite(x);
 const periodLength=(period,women)=>period>(women?4:2)?300:women?600:1200;
 function position(period,clock,women){
  if(!Number.isInteger(period)||period<1||period>20||clock===null)return null;
  const reg=women?4:2,len=women?600:1200,length=periodLength(period,women);
  return clock<=length?Math.min(period-1,reg)*len+Math.max(0,period-reg-1)*300+length-clock:null;
 }
 const periodLabel=(period,women)=>period>(women?4:2)?
  (period===(women?5:3)?'OT':(period-(women?4:2))+'OT'):(women?'Q':'H')+period;
 function boardPosition(status,women){
  const value=String(status??'');
  if(/halftime|half\s*time/i.test(value))return 1200;
  const clock=clockSeconds(value.match(/\b\d{1,2}:[0-5]\d(?:\.\d{1,3})?\b/)?.[0]);
  const ot=value.match(/\b(?:(\d+)\s*OT|OT\s*(\d+)|OT|OVERTIME)\b/i);
  const period=ot?(women?4:2)+Number(ot[1]||ot[2]||1):
   Number(value.match(/\b([1-4])(?:st|nd|rd|th)\b/i)?.[1]||value.match(/\b[HQ]([1-4])\b/i)?.[1]);
  return position(period,clock,women);
 }
 function kind(p){
  const t=String(p.type?.text??'').toLowerCase().replace(/[^a-z]/g,'');
  const detail=String(p.text??'');
  if(/turnover$/.test(t))return 'turnover';
  if(t==='steal')return 'steal';
  if(t==='defensiverebound'||t==='offensiverebound')return 'rebound';
  if(t.includes('foul')||/^foul on\b|\b(?:technical|flagrant|intentional) foul\b/i.test(detail))return 'foul';
  if(t==='endperiod')return 'end';
  if(/^(?:startgame|startperiod)$/.test(t)||/^start (?:game|(?:\d(?:st|nd|rd|th) )?(?:period|half|quarter))/i.test(detail))return 'start';
  return '';
 }
 function normalize(raw,women,teamIds){
  const byId=new Map(),bySequence=new Map();
  let broken=false;
  for(const p of raw.plays){
   const id=uid(p?.id),sequence=asInt(p?.sequenceNumber,Number.MAX_SAFE_INTEGER),
    period=asInt(p?.period?.number,20),clock=String(p?.clock?.displayValue??''),
    pos=position(period,clockSeconds(clock),women),away=asInt(p?.awayScore),home=asInt(p?.homeScore);
   if(!/^\d{1,30}$/.test(id)||sequence===null||pos===null||away===null||home===null){broken=true;continue;}
   const teamId=uid(p?.team?.id);
   const side=sides.find(which=>teamIds[which]===teamId)||null;
   const entry={id,sequence,period,clock,pos,away,home,side,kind:kind(p),type:uid(p?.type?.id),
    value:asInt(p?.scoreValue,3),scoring:p?.scoringPlay===true,eventType:uid(p?.type?.text),text:clean(p?.text),
    participant:p?.participants?.length===1?uid(p.participants[0]?.athlete?.id):'',
    wall:parseDate(p?.wallclock)};
   const old=byId.get(id),same=bySequence.get(sequence);
   if(old||same){
    if(!old||!same||JSON.stringify(old)!==JSON.stringify(entry))return null;
    continue; // exactly replayed packet, not two possessions or fouls
   }
   byId.set(id,entry);bySequence.set(sequence,entry);
  }
  // ESPN assigns new sequence numbers to older rows when it backfills.
  // Use the supplied play order; reverse only a clearly newest-first packet.
  const plays=[...byId.values()];
  if((plays.at(-1)?.pos??0)<(plays[0]?.pos??0))plays.reverse();
  return {plays,broken};
 }
 function scoringAction(before,after){
  const da=after.away-before.away,dh=after.home-before.home;
  if(da===0&&dh===0)return after.scoring?null:{side:null,points:0};
  if(!after.scoring||!after.side||!after.value)return null;
  if(after.side==='away'&&da===after.value&&dh===0)return {side:'away',points:da};
  if(after.side==='home'&&dh===after.value&&da===0)return {side:'home',points:dh};
  return null;
 }
 function boxTeam(raw,id){return raw.boxscore?.teams?.find(x=>uid(x.team?.id)===id);}
 function stat(group,key){
  const item=group?.statistics?.find(x=>uid(x.name).toLowerCase()===key.toLowerCase());
  return asInt(item?.displayValue??item?.value);
 }
 function playerFouls(raw,id,relevant){
  const group=raw.boxscore?.players?.find(g=>uid(g.team?.id)===id);
  const table=group?.statistics?.find(x=>x.labels?.includes('PF'));
  const index=table?.labels?.indexOf('PF');
  if(!Array.isArray(table?.athletes)||!(index>=0))return [];
  return table.athletes.flatMap(row=>{
   const count=asInt(row.stats?.[index],5),player=uid(row.athlete?.id),name=clean(row.athlete?.displayName);
   if(!player||!name||count===null||count<4||
      relevant.filter(p=>p.participant===player).length!==count)return [];
   return [{name,committed:count}];
  }).sort((a,b)=>b.committed-a.committed||a.name.localeCompare(b.name));
 }
 function bonus(against,women){
  return against>=(women?5:10)?'two-shots':!women&&against>=7?'one-and-one':'none';
 }
 function teamFouls(plays,teamIds,raw,women,period,complete){
  if(!complete)return null;
  // ESPN's header commonly sends zero fouls and incorrect DOUBLE labels.
  // Trust only typed personal foul events independently reconciled to box totals.
  // Technical/flagrant/admin fouls have different counting rules; withhold
  // the inferred bonus whenever the feed doesn't let us classify all reliably.
  const relevant=plays.filter(p=>p.kind==='foul');
  if(relevant.some(p=>!p.side||p.type!=='519'||!/^foul on\s+[^.]/i.test(p.text)))return null;
  if(!sides.every(s=>{
   const group=boxTeam(raw,teamIds[s]);
   // Women's boxes omit totalTechnicalFouls/flagrantFouls; an explicit
   // technicalFouls count plus complete personal-foul reconciliation is required.
   if(stat(group,'technicalFouls')!==0||(stat(group,'totalTechnicalFouls')??0)!==0||
      (stat(group,'flagrantFouls')??0)!==0)return false;
   return stat(group,'fouls')===relevant.filter(p=>p.side===s).length;
  }))return null;
  const reg=women?4:2,first=Math.min(period,reg);
  // Both editions carry the last regulation segment's counts into all OTs.
  const committed=Object.fromEntries(sides.map(s=>[s,relevant.filter(p=>p.period>=first&&p.side===s).length]));
  const scope=period>reg?(women?'Q4 + overtime':'H2 + overtime'):periodLabel(period,women);
  return {scope,rulesUrl:RULES_URL,...Object.fromEntries(sides.map(s=>[s,
   {committed:committed[s],bonus:bonus(committed[opposite(s)],women),
    players:playerFouls(raw,teamIds[s],relevant.filter(p=>p.side===s))}]))};
 }
 function recentFacts(plays,progress,broken){
  if(broken||!plays.length)return null;
  const end=plays.at(-1),target=Math.max(0,progress-WINDOW),index=plays.findLastIndex(p=>p.pos<=target);
  if(index<0||end.pos<=target||progress-end.pos>30)return null;
  const start=plays[index],slice=plays.slice(index+1);
  if(slice.some((p,i)=>scoringAction(i?slice[i-1]:start,p)===null))return null;
  const row=side=>({points:end[side]-start[side],turnovers:slice.filter(p=>p.side===side&&p.kind==='turnover').length});
  // Unknown-side turnovers make counter totals incomplete. Duplicate/invalid
  // packets already fail closed before this point or mark the feed incomplete.
  const away=row('away'),home=row('home');
  if(slice.some(p=>p.kind==='turnover'&&!p.side)){away.turnovers=null;home.turnovers=null;}
  return {durationSeconds:Math.floor(progress-target),away,home};
 }
 function scoringRun(plays,broken,start){
  if(broken||plays.length<2)return null;
  let side=null,points=0,anchored=start;
  for(let i=plays.length-1;i>0;i--){
   const d=scoringAction(plays[i-1],plays[i]);
   if(d===null)return null;
   if(!d.side)continue;
   if(side&&side!==d.side){anchored=true;break;}
   side=d.side;points+=d.points;
  }
  return side&&points&&anchored?{side,points}:null;
 }
 function trajectory(plays,complete){
  if(!complete)return null;
  if(plays.some((p,i)=>i&&scoringAction(plays[i-1],p)===null))return null;
  const last=plays.at(-1);
  return Object.fromEntries(sides.map(side=>{
   const other=opposite(side),margins=plays.map(p=>p[side]-p[other]);
   return [side,{margin:last[side]-last[other],bestLead:Math.max(0,...margins),
    worstDeficit:-Math.min(0,...margins)||0}];
  }));
 }
 function handles(plays,progress,now,raw,away,home,breakTime,women){
  const end=plays.at(-1);
  let latest=null;
  for(let i=plays.length-1;i>0&&plays[i].period===end.period;i--){
   const p=plays[i],delta=scoringAction(plays[i-1],p);
   if(delta===null)break;
   if(!p.side||(!delta.points&&!['turnover','foul','rebound','steal'].includes(p.kind)))continue;
   latest={kind:delta.points===1?'free throw':delta.points?'basket':p.kind,side:p.side,text:p.text,
    clock:p.clock,periodLabel:periodLabel(p.period,women),points:delta.points,playId:p.id};
   break;
  }
  // A displayed possession describes the outcome of a sourced turnover/rebound,
  // not a claim to know who has the ball seconds after the published event.
  let possession=null;
  const past=plays.at(-2);
  if(!breakTime&&past&&end.period===past.period&&end.side&&finite(end.wall)&&end.wall<=now+10000&&
     now-end.wall<=45000&&progress-end.pos<=1&&scoringAction(past,end)?.points===0){
   if(end.kind==='turnover')possession={side:opposite(end.side),reason:'Latest reported turnover'};
   if(end.kind==='steal'&&past.kind==='turnover'&&past.pos===end.pos&&past.side===opposite(end.side))
    possession={side:end.side,reason:'Latest reported steal and turnover'};
   if(end.type==='587')possession={side:end.side,reason:'Latest reported defensive rebound'};
   if(end.type==='586')possession={side:end.side,reason:'Latest reported offensive rebound'};
  }
  if(!breakTime&&progress-end.pos<=1&&typeof away.possession==='boolean'&&typeof home.possession==='boolean'&&away.possession!==home.possession){
   const side=away.possession===true?'away':home.possession===true?'home':null;
   if(side&&(!possession||possession.side===side))possession={side,reason:'Provider-reported possession'};
   else if(side)possession=null;
  }
  return {latest,possession};
 }
 function modelStatus(period,clock,women){
  const reg=women?4:2;
  const label=period>reg?(period-reg)+'OT':['','1st','2nd','3rd','4th'][period];
  return clock+' - '+label;
 }
 function modelPossession(before,p){
  // The published compact model uses turnover handoffs. Other context,
  // including rebounds and bonuses, must not sneak in as new model features.
  if(!before||p.period!==before.period||p.kind!=='turnover'||!p.side||
     scoringAction(before,p)?.points!==0)return null;
  return {possession:opposite(p.side),possessionReason:'Reported turnover transferred possession.'};
 }
 const forecastUnavailable=reason=>({state:'unavailable',reason});
 function explain(plays,g,women,{now,raw,clock,period,progress,ended,breakTime,broken,complete,focus='home'}){
  const model=getModel();
  if(!model?.attribution||!model?.estimate||!model?.percentages)return forecastUnavailable('The RETRO Live model isn’t loaded.');
  focus=focus==='away'?'away':'home';
  const priorKnown=finite(g.retroLivePrior)&&g.retroLivePrior>=0&&g.retroLivePrior<=1;
  const prior=priorKnown?g.retroLivePrior:null;
  const fmt=p=>{
   const value=model.percentages(p);
   return value?{away:Number(value.away),home:Number(value.home)}:null;
  };
  const end=plays.at(-1);
  const stateFor=(p,addition)=>({status:modelStatus(p.period,p.clock,women),away:p.away,home:p.home,...addition});
  const base=stateFor({...end,clock,period});
  const tracked=!(ended||breakTime)?model.playState(raw,g,women,now):null;
  const known=tracked?.playId===end.id&&tracked.action==='turnover'&&
   tracked.wall<=now+10000&&now-tracked.wall<=45000?modelPossession(plays.at(-2),end):null;
  // Accept a confirmed possession at a matched live scoreboard only; never
  // apply a later possession to a replay or to a newer event summary.
  const board=!(ended||breakTime)&&boardPosition(g.status,women)===progress&&
   asInt(g.away?.score)===end.away&&asInt(g.home?.score)===end.home&&
   (g.possession==='away'||g.possession==='home')?
   {possession:g.possession,possessionReason:'Matched live scoreboard reports possession.'}:null;
  const liveInput=known||board;
  const estimates={scoreClock:fmt(model.estimate({...base,prior,women})),
    live:fmt(model.estimate({...base,...liveInput,prior,women}))};
  if(!estimates.scoreClock||!estimates.live)return forecastUnavailable('RETRO Live cannot verify a score-and-clock model input.');
  const baseline={priorKnown,beforeTip:priorKnown?Math.round((focus==='home'?prior:1-prior)*1000)/10:null,
   scoreClock:estimates.scoreClock[focus],live:estimates.live[focus]};
  const timeline=[];
  let latest=null,previous=null,partial=!complete;
  if(!broken){
   // Only chart a consecutive verified path to the current score. A source
   // correction starts a new segment; no false connection across the gap.
   let from=0;
   for(let i=1;i<plays.length;i++)if(scoringAction(plays[i-1],plays[i])===null){from=i;partial=true;}
   for(let i=from;i<plays.length;i++){
    const p=plays[i],q=i>from?plays[i-1]:null;
    const d=q?scoringAction(q,p):null;
    const handoff=q?modelPossession(q,p):null;
    // A provider often logs the steal and several administrative rows at the
    // same stopped game clock. They do not take away the verified handoff.
    const canCarry=q&&previous?.possession&&q.period===p.period&&q.pos===p.pos&&d?.points===0&&
     (/^(?:substitution|.*timeout)$/i.test(p.eventType)||
      p.kind==='steal'&&p.side===previous.possession&&q.kind==='turnover'&&q.side===opposite(p.side));
    const observed=handoff||(canCarry?{possession:previous.possession,possessionReason:previous.possessionReason}:null);
    const snapshot=stateFor(p,observed);
    const action=!!d?.points||Boolean(handoff);
    // A duplicate substitution at a stopped clock isn't a new forecast.
    if(previous&&q.pos===p.pos&&p.period===q.period&&!action&&
       previous.possession===snapshot.possession&&p.away===q.away&&p.home===q.home)continue;
    const percentages=fmt(model.estimate({...snapshot,prior,women}));
    if(!percentages)continue;
    timeline.push({pos:p.pos,clock:p.clock,periodLabel:periodLabel(p.period,women),...percentages,
     playId:p.id,text:action?p.text:undefined,possessionKnown:Boolean(observed)});
    if(previous&&action){
     const change=model.attribution(previous,snapshot,{prior,women,focus});
     if(change)latest={clock:p.clock,periodLabel:periodLabel(p.period,women),text:p.text,side:p.side,playId:p.id,...change};
    }
    previous=snapshot;
   }
   // Verify the scoreboard estimate without inventing a historical play.
   const point=timeline.at(-1);
   if(point&&(point.pos!==progress||liveInput&&(point.home!==estimates.live.home||point.away!==estimates.live.away))){
    timeline.push({pos:progress,clock,periodLabel:periodLabel(period,women),...estimates.live,possessionKnown:Boolean(liveInput)});
   }
  }
  const reason=broken?'The current score is verified, but malformed play rows prevent a historical chart.':
   partial?'Only the consecutive reconciled scores are shown; earlier play history is incomplete or corrected.':'';
  return {state:'verified',reason,focus,modelId:model.modelId,baseline,latest,timeline,
   timelineComplete:!partial&&!broken,possessionKnown:Boolean(liveInput),possessionReason:liveInput?.possessionReason||null};
 }
 const unavailable=(reason,state='unavailable')=>({state,reason,explanation:forecastUnavailable(reason)});
 function audit(raw,g,women,{now=Date.now(),focus}={}){
  if(!['live','final'].includes(g?.phase))return unavailable('Game context is available after tipoff.');
  if(g.disputed)return unavailable('Game context is withheld while the result is under review.');
  if(!Array.isArray(raw?.plays)||!raw.plays.length)return unavailable('Play-by-play is not available for this game.');
  if(typeof women!=='boolean'||!finite(now))return unavailable('The game format is not verified.');
  const header=raw.header,match=header?.competitions?.[0],status=match?.status,source=match?.competitors,
   gameId=uid(g.id),teamIds={away:uid(g.away?.id),home:uid(g.home?.id)};
  if(!gameId||gameId!==uid(header?.id)||gameId!==uid(match?.id)||!Array.isArray(source)||
     source.length!==2||!teamIds.away||!teamIds.home||teamIds.away===teamIds.home)
   return unavailable('Play-by-play could not be matched to this game.');
  const [away,home]=sides.map(s=>source.find(t=>t.homeAway===s&&uid(t.team?.id)===teamIds[s]));
  const played=parseDate(match.date),fixture=parseDate(g.date);
  if(!away||!home||finite(fixture)&&finite(played)&&Math.abs(played-fixture)>12*3600000)
   return unavailable('Play-by-play could not be matched to this game.');
  const league=uid(header?.league?.id),reg=raw.format?.regulation,ot=raw.format?.overtime;
  if((league&&league!==(women?'54':'41'))||Number(reg?.periods)!==(women?4:2)||
     Number(reg?.clock)!==(women?600:1200)||Number(ot?.clock)!==300)
   return unavailable('The source has not verified this game’s period format.');
  const score={away:asInt(away.score),home:asInt(home.score)};
  const board={away:asInt(g.away.score),home:asInt(g.home.score)};
  if(score.away===null||score.home===null)return unavailable('The source score is unavailable.');
  const normalized=normalize(raw,women,teamIds);
  if(!normalized)return unavailable('The play-by-play contains conflicting copies of an event.');
  const {plays,broken}=normalized,end=plays.at(-1),first=plays[0];
  if(!end||end.away!==score.away||end.home!==score.home)
   return unavailable('Play-by-play is waiting to catch up to the source score.','stale');
  if(plays.some((p,i)=>i&&(p.period<plays[i-1].period||p.pos<plays[i-1].pos)))
   return unavailable('The source game clocks disagree.');
  const ended=g.phase==='final';
  if(ended?status?.type?.state!=='post'||status.type.completed!==true||
            board.away!==score.away||board.home!==score.home:
     status?.type?.state!=='in'||status.type.completed===true||
     (board.away!==null&&board.away>score.away)||(board.home!==null&&board.home>score.home))
   return unavailable('Play-by-play is waiting to catch up to the scoreboard.','stale');
  const stopped=/HALFTIME|END_PERIOD|INTERMISSION|SUSPEND|DELAY|CANCEL|POSTPON/i;
  const breakTime=stopped.test([status?.type?.name,status?.type?.detail,g.status].join(' '));
  const period=ended?end.period:asInt(status?.period,20);
  const clock=ended?end.clock:String(status?.displayClock??'');
  const progress=position(period,clockSeconds(clock),women);
  const boardProgress=boardPosition(g.status,women);
  if(progress===null||end.period!==period||progress<end.pos||
     !ended&&boardProgress!==null&&boardProgress>progress)
   return unavailable('Play-by-play and the game clock have not reconciled.','stale');
  const asOf=finite(end.wall)&&end.wall<=now+10000?end.wall:null;
  const snapshot={asOf,clock,periodLabel:periodLabel(period,women),score};
  if(!ended&&(asOf===null||now-asOf>MAX_LIVE_AGE||progress-end.pos>30))
   return {...snapshot,...unavailable('Play-by-play is delayed; live game context is paused.','stale')};
  const start=first.period===1&&first.pos===0&&first.away===0&&first.home===0;
  const seenPeriods=new Set(plays.map(p=>p.period));
  const fullPeriods=Array.from({length:period},(_,i)=>i+1).every(p=>seenPeriods.has(p));
  const complete=start&&fullPeriods&&!broken;
  const last=handles(plays,progress,now,raw,away,home,breakTime||ended,women);
  return {...snapshot,state:ended?'ended':'current',reason:'',...last,
   recent:recentFacts(plays,progress,broken),
   run:scoringRun(plays,broken,start),trajectory:trajectory(plays,complete),
   fouls:teamFouls(plays,teamIds,raw,women,period,complete),
   explanation:explain(plays,g,women,{now,raw,period,clock,progress,ended,breakTime,broken,complete,focus})};
 }
 return {audit};
});
