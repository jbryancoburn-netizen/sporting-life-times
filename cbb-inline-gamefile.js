/* Sporting Life & Times | Native expandable college basketball Gamefile.
 * No iframe, duplicate web page, or invented play/box statistics.
 * Shared by the men's and women's Daily Ledger scorecards. */
(function(global,factory){
 const api=factory(global);
 global.SLTInlineGamefile=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis,function(global){
 'use strict';
 const cache=new Map(), selectedTabs=new Map(), modelFocuses=new Map(), movementSearches=new Map(), movementRequests=new Map(), inFlight=new Map();
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const validURL=v=>/^https:\/\/[^\s"'<>]+$/i.test(String(v||''))?String(v):'';
 const num=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
 const name=t=>String(t?.name||t?.full||'School');
 const periodTitle=(i,women)=>women?(i<=4?'Q'+i:'OT '+(i-4)):(i<=2?'H'+i:'OT '+(i-2));
 const gKey=(g,women)=>(women?'w':'m')+'-'+g.day+'-'+g.id;
 const missing=message=>'<p class="slt-gf-missing">'+esc(message)+'</p>';
 const asScore=t=>num(t?.score);
 function checkedBox(g,feed,women,section){
   if(g.kind!=='regular'||g.phase!=='final'||num(g.away?.score)===null||num(g.home?.score)===null)return null;
   const data=feed?.[section]?.games||{};
   const values=Object.values(data).filter(b=>
     String(b?.espn_id||'')===String(g.id)&&b.gender===(women?'women':'men')&&b.day===g.day&&
     validURL(b.source_url)&&num(b.away?.pts??b.away?.score)===num(g.away.score)&&
     num(b.home?.pts??b.home?.score)===num(g.home.score));
   return values.length===1?values[0]:null;
 }
 function checkedSummary(raw,g){
   if(!raw||typeof raw!=='object')return null;
   const competitors=raw?.header?.competitions?.[0]?.competitors||[];
   if(competitors.length!==2)return null;
   const away=competitors.find(x=>x.homeAway==='away'),home=competitors.find(x=>x.homeAway==='home');
   if(String(away?.team?.id||'')!==String(g.away?.id)||String(home?.team?.id||'')!==String(g.home?.id))return null;
   // A final-source conflict must not silently publish another provider's box score.
   if(g.phase==='final'){
     const a=asScore(g.away),h=asScore(g.home);
     const p=num(away.score?.value??away.score?.displayValue??away.score);
     const q=num(home.score?.value??home.score?.displayValue??home.score);
     if(a!==null&&h!==null&&p!==null&&q!==null&&(a!==p||h!==q))return null;
   }
   return raw;
 }
 async function getSummary(g,women,force){
   if(g.kind==='exhibition'||!/^\d{1,12}$/.test(String(g.id||'')))return null;
   const key=gKey(g,women),old=cache.get(key);
   const age=old?Date.now()-old.at:Infinity;
   const ttl=g.phase==='live'?25000:g.phase==='final'?900000:180000;
   if(!force&&old&&age<ttl)return old.raw;
   if(inFlight.has(key))return inFlight.get(key);
   const url='https://site.api.espn.com/apis/site/v2/sports/basketball/'+
     (women?'womens':'mens')+'-college-basketball/summary?event='+encodeURIComponent(g.id);
   const task=(async()=>{
     const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
     try{
       const res=await fetch(url,{cache:'no-store',signal:ctl.signal});
       if(!res.ok)throw Error('Provider status '+res.status);
       const raw=checkedSummary(await res.json(),g);
       cache.set(key,{at:Date.now(),raw});
       return raw;
     }catch{ return old?.raw||null; }
     finally{clearTimeout(timer);}
   })();
   inFlight.set(key,task);
   try{return await task}finally{inFlight.delete(key)}
 }
 // ESPN period cells, ESPN current score, and provider-reported box score
 // must describe one snapshot. Never mix these cells with our slower ledger feed.
 function periodScoreSnapshot(g,raw){
   const competitors=raw?.header?.competitions?.[0]?.competitors||[];
   const away=competitors.find(x=>x.homeAway==='away'),home=competitors.find(x=>x.homeAway==='home');
   if(String(away?.team?.id||'')!==String(g.away?.id)||
      String(home?.team?.id||'')!==String(g.home?.id))return null;
   const as=away?.linescores,hs=home?.linescores;
   if(!Array.isArray(as)||!Array.isArray(hs)||!as.length||as.length!==hs.length)return null;
   const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=500;
   const parse=xs=>xs.map(x=>num(x?.displayValue??x?.value));
   const awayPeriods=parse(as),homePeriods=parse(hs);
   if(!awayPeriods.every(valid)||!homePeriods.every(valid))return null;
   const awayTotal=awayPeriods.reduce((v,n)=>v+n,0),homeTotal=homePeriods.reduce((v,n)=>v+n,0);
   if(!valid(awayTotal)||!valid(homeTotal))return null;
   const sourceTotal=x=>num(x.score?.value??x.score?.displayValue??x.score);
   const reportedAway=sourceTotal(away),reportedHome=sourceTotal(home);
   if((reportedAway!==null&&reportedAway!==awayTotal)||
      (reportedHome!==null&&reportedHome!==homeTotal))return null;
   const boardAway=asScore(g.away),boardHome=asScore(g.home);
   if(g.phase==='final'&&((boardAway!==null&&boardAway!==awayTotal)||
      (boardHome!==null&&boardHome!==homeTotal)))return null;
   const behind=g.phase==='live'&&
     ((boardAway!==null&&awayTotal<boardAway)||(boardHome!==null&&homeTotal<boardHome));
   return {awayPeriods,homePeriods,awayTotal,homeTotal,behind};
 }
 function lineScore(g,raw,women){
   const s=periodScoreSnapshot(g,raw);
   if(!s)return missing('Period-by-period scoring is withheld: the source has not provided a consistent set of period scores and totals.');
   if(s.behind)return missing('Period scoring is older than the current live scoreboard and will return once the sources reconcile.');
   const headers=Array.from({length:s.awayPeriods.length},(_,i)=>'<th scope="col">'+
     esc(periodTitle(i+1,women))+'</th>').join('');
   const row=(t,items,total)=>'<tr><th scope="row">'+esc(name(t))+'</th>'+
     items.map(v=>'<td>'+v+'</td>').join('')+'<td><b>'+total+'</b></td></tr>';
   const note=g.phase==='live'&&(asScore(g.away)!==s.awayTotal||asScore(g.home)!==s.homeTotal)?
     '<p class="slt-gf-source">Live period totals are newer than the separately refreshed newspaper scoreboard. The open scorebug is being synchronized.</p>':'';
   return note+'<div class="slt-gf-scroll"><table class="slt-gf-table"><caption>Period scoring · consistent game snapshot</caption>'+
     '<thead><tr><th scope="col">SCHOOL</th>'+headers+'<th scope="col">TOTAL</th></tr></thead><tbody>'+
     row(g.away,s.awayPeriods,s.awayTotal)+row(g.home,s.homePeriods,s.homeTotal)+'</tbody></table></div>';
 }
 const ncaaTeamKeys=[
   ['fgm','Field goals made'],['fga','Field goals attempted'],['tpm','3-pointers made'],
   ['tpa','3-pointers attempted'],['ftm','Free throws made'],['fta','Free throws attempted'],
   ['oreb','Offensive rebounds'],['dreb','Defensive rebounds'],['reb','Total rebounds'],
   ['ast','Assists'],['stl','Steals'],['blk','Blocks'],['tov','Turnovers'],['pf','Personal fouls']
 ];
 function ncaaTeamStats(box,g){
   if(!box)return '';
   const rows=ncaaTeamKeys.filter(([k])=>num(box.away?.[k])!==null||num(box.home?.[k])!==null);
   if(!rows.length)return '';
   return '<p class="slt-gf-source">NCAA-origin verified team totals'+
     (validURL(box.source_url)?' · <a href="'+esc(box.source_url)+'" target="_blank" rel="noopener noreferrer">Source ↗</a>':'')+
     '</p><div class="slt-gf-stat-head"><b>'+esc(name(g.away))+'</b><b>'+esc(name(g.home))+'</b></div>'+
     rows.map(([k,title])=>'<div class="slt-gf-stat-row"><b>'+esc(box.away?.[k]??'—')+
       '</b><span>'+esc(title)+'</span><b>'+esc(box.home?.[k]??'—')+'</b></div>').join('');
 }
 function livePreview(raw,g){
   const status=raw?.header?.competitions?.[0]?.status?.type;
   if(g.phase!=='live'||!checkedSummary(raw,g)||status?.state==='pre'||status?.completed===true)return '';
   if(periodScoreSnapshot(g,raw)?.behind)return '';
   const teams=[g.away,g.home];
   const byTeam=(groups,team)=>(groups||[]).find(x=>String(x.team?.id)===String(team.id));
   const metrics=[['REB','totalrebounds'],['FG%','fieldgoalpct'],['3PT%','threepointfieldgoalpct']].flatMap(([label,key])=>{
     const values=teams.map(team=>{
       const stat=byTeam(raw.boxscore?.teams,team)?.statistics?.find(x=>String(x.name).toLowerCase()===key);
       return num(String(stat?.displayValue??stat?.value??'').replace(/%$/,''));
     });
     return values.some(v=>v!==null)?[{label,values}]:[];
   });
   const leaders=teams.map(team=>{
     const section=byTeam(raw.boxscore?.players,team)?.statistics?.find(x=>x.labels?.includes('PTS'));
     if(!section)return null;
     const index=section.labels.indexOf('PTS');
     const athletes=(section.athletes||[]).filter(p=>p.athlete?.displayName&&num(p.stats?.[index])>0);
     const leader=athletes.reduce((best,p)=>!best||num(p.stats[index])>num(best.stats[index])?p:best,null);
     return leader?{name:leader.athlete.displayName,points:leader.stats[index]}:null;
   });
   if(!metrics.length&&!leaders.some(Boolean))return '';
   const scorerRow=leaders.some(Boolean)?'<tr><th scope="row">Leading scorer</th>'+leaders.map(leader=>{
     if(!leader)return '<td>—</td>';
     return '<td><span class="slt-gf-live-player">'+esc(leader.name)+'</span>'+
       '<strong class="slt-gf-live-points">'+esc(leader.points)+' PTS</strong></td>';
   }).join('')+'</tr>':'';
   const statRows=metrics.map(({label,values})=>'<tr><th scope="row">'+label+'</th>'+values.map(value=>
     '<td>'+ (value===null?'—':esc(value)+(label.endsWith('%')?'%':''))+'</td>').join('')+'</tr>').join('');
   return '<table class="slt-gf-live-brief" aria-label="Live game statistics"><thead><tr>'+
     '<th scope="col">Live stats</th>'+teams.map(team=>'<th scope="col">'+esc(name(team))+'</th>').join('')+
     '</tr></thead><tbody>'+scorerRow+statRows+'</tbody></table>';
 }
 function espnTeamStats(raw,g){
   const groups=raw?.boxscore?.teams||[],away=groups.find(x=>String(x.team?.id)===String(g.away.id)),
     home=groups.find(x=>String(x.team?.id)===String(g.home.id));
   if(!away||!home)return '';
   const stats=x=>new Map((x.statistics||[]).map(s=>[String(s.name||s.abbreviation||s.label||'').toLowerCase(),
     {label:s.label||s.displayName||s.name||'Stat',val:s.displayValue??s.value??'—'}]));
   const a=stats(away),h=stats(home),keys=[...new Set([...a.keys(),...h.keys()])].filter(Boolean);
   if(!keys.length)return '';
   return '<p class="slt-gf-source">Live feed · team statistics</p>'+
    '<div class="slt-gf-stat-head"><b>'+esc(name(g.away))+'</b><b>'+esc(name(g.home))+'</b></div>'+
    keys.map(key=>'<div class="slt-gf-stat-row"><b>'+esc(a.get(key)?.val??'—')+
      '</b><span>'+esc(a.get(key)?.label||h.get(key)?.label||key)+'</span><b>'+esc(h.get(key)?.val??'—')+'</b></div>').join('');
 }
 function playerLink(athlete,raw,g,women){
   const href=global.SLTCBBPlayer?.href(athlete,raw?.header?.season?.year,women?'women':'men',g.id,g.day);
   const label=esc(athlete?.displayName||'Unnamed player');
   return href?'<a href="'+esc(href)+'">'+label+'</a>':label;
 }
 function ncaaPlayers(box,g,raw,women){
   if(!box)return '';
   const defs=[['min','MIN'],['pts','PTS'],['fgm','FGM'],['fga','FGA'],['tpm','3PM'],
     ['tpa','3PA'],['ftm','FTM'],['fta','FTA'],['oreb','OREB'],['dreb','DREB'],
     ['reb','REB'],['ast','AST'],['stl','STL'],['blk','BLK'],['tov','TO'],['pf','PF']];
   const nameKey=value=>String(value||'').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
   const supplementary={min:'MIN',reb:'REB',oreb:'OREB',dreb:'DREB',pf:'PF'};
   return '<p class="slt-gf-source">NCAA-origin verified individual totals · available minutes, rebounds and fouls may be supplemented from the matching game box score'+
     (validURL(box.source_url)?' · <a href="'+esc(box.source_url)+'" target="_blank" rel="noopener noreferrer">Source ↗</a>':'')+'</p>'+
     ['away','home'].map(side=>{
       const players=box?.[side]?.players||[];
       const group=raw?.boxscore?.players?.find(t=>String(t.team?.id)===String(g[side].id));
       const section=group?.statistics?.find(item=>item.labels?.includes('PTS'));
       const rows=new Map(), names=new Map();
       for(const row of section?.athletes||[]){
         if(row.didNotPlay||!row.athlete?.displayName||!Array.isArray(row.stats))continue;
         const key=nameKey(row.athlete.displayName);
         rows.set(key,rows.has(key)?null:row);
       }
       for(const player of players){
         const key=nameKey(player.name);
         names.set(key,(names.get(key)||0)+1);
       }
       const lookup=player=>{
         const key=nameKey(player.name);
         return names.get(key)===1?rows.get(key):null;
       };
       const cell=(player,row,key)=>{
         if(player[key]!=null&&player[key]!==''&&player[key]!=='—')return player[key];
         const value=row?.stats[section.labels.indexOf(supplementary[key])];
         return /^\d+(?::[0-5]\d)?$/.test(String(value??''))?value:'—';
       };
       if(!players.length)return missing(name(g[side])+' player box score is not available.');
       return '<div class="slt-gf-scroll slt-gf-scroll--players"><table class="slt-gf-table slt-gf-table--players"><caption>'+
         esc(name(g[side]))+' · player box score</caption><thead><tr><th scope="col">PLAYER</th>'+
         defs.map(([,label])=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+
         players.map(p=>{
           const match=lookup(p);
           const player=match?playerLink(match.athlete,raw,g,women):esc(p.name||'Unnamed player');
           return '<tr><th scope="row">'+player+'</th>'+
             defs.map(([key,label])=>'<td data-label="'+esc(label)+'">'+esc(cell(p,match,key))+'</td>').join('')+'</tr>';
         }).join('')+
         '</tbody></table></div>';
     }).join('');
 }
 function completePlayerBox(raw,g){
   return ['away','home'].every(side=>{
     const groups=(raw?.boxscore?.players||[]).filter(t=>String(t.team?.id)===String(g[side].id));
     const sections=(groups[0]?.statistics||[]).filter(item=>item.labels?.includes('PTS'));
     if(groups.length!==1||sections.length!==1)return false;
     const {labels,athletes}=sections[0];
     const columns=['MIN','PTS','REB','OREB','DREB','PF'].map(label=>labels.indexOf(label));
     if(columns.includes(-1))return false;
     const played=(athletes||[]).filter(row=>!row.didNotPlay);
     return played.length>0&&played.every(row=>row.athlete?.displayName&&columns.every((index,i)=>
       (i===0?/^\d+(?::[0-5]\d)?$/:/^\d+$/).test(String(row.stats?.[index]??''))))&&
       played.reduce((total,row)=>total+Number(row.stats[columns[1]]),0)===Number(asScore(g[side]))&&asScore(g[side])!=null;
   });
 }
 function espnPlayers(raw,g,women,complete=false){
   const groups=raw?.boxscore?.players||[];
   return groups.map(group=>{
     const teamId=String(group.team?.id||'');
     const team=teamId===String(g.away.id)?g.away:teamId===String(g.home.id)?g.home:null;
     if(!team)return '';
     const sections=group.statistics||[];
     return sections.map(section=>{
       const labels=section.labels||section.names||[],players=(section.athletes||[]).filter(p=>!p.didNotPlay&&p.athlete?.displayName&&Array.isArray(p.stats)&&(!complete||section.labels?.includes('PTS')));
       if(!players.length)return '';
       return '<div class="slt-gf-scroll slt-gf-scroll--players"><table class="slt-gf-table slt-gf-table--players"><caption>'+
         esc(name(team))+' · '+esc(section.name||'player statistics')+(complete?' · final box score':' · reported box score')+'</caption>'+
         '<thead><tr><th scope="col">PLAYER</th>'+labels.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+
         '</tr></thead><tbody>'+players.map(p=>'<tr><th scope="row">'+playerLink(p.athlete,raw,g,women)+'</th>'+
         labels.map((label,i)=>'<td data-label="'+esc(label)+'">'+esc(p.stats[i]??'—')+'</td>').join('')+
         '</tr>').join('')+'</tbody></table></div>';
     }).join('');
   }).join('');
 }
 // Attribute player names from this game's reported rosters, not from guesses.
 // A play can name two different players (and teams), so matching only play.teamId
 // would misidentify some assists, fouls and turnovers.
 function playAttributor(raw,g){
   const teams=new Map([[String(g.away?.id),name(g.away)],[String(g.home?.id),name(g.home)]]);
   const roster=new Map();
   const add=(athlete,school)=>{
     if(!athlete||!school)return;
     for(const value of [athlete.displayName,athlete.fullName]){
       const player=String(value||'').trim();
       if(player.length<5||!player.includes(' '))continue;
       const key=player.toLocaleLowerCase();
       // A duplicate name across schools must never be assigned to the wrong team.
       if(roster.has(key)&&roster.get(key)!==school)roster.set(key,null);
       else if(!roster.has(key))roster.set(key,school);
     }
   };
   for(const group of raw?.boxscore?.players||[]){
     const school=teams.get(String(group.team?.id));
     if(!school)continue;
     for(const section of group.statistics||[])
       for(const row of section.athletes||[])add(row.athlete,school);
   }
   for(const group of raw?.rosters||[]){
     const school=teams.get(String(group.team?.id));
     if(!school)continue;
     for(const row of group.roster||group.athletes||[])add(row.athlete||row,school);
   }
   const keys=[...roster.entries()].filter(([,school])=>school).map(([player])=>player)
     .sort((a,b)=>b.length-a.length);
   const quote=s=>s.replace(/[\^$.*+?()[\]{}|]/g,'\\$&');
   const regex=keys.length?new RegExp('(^|[^\\p{L}\\p{N}])('+keys.map(quote).join('|')+')(?=$|[^\\p{L}\\p{N}])','giu'):null;
   return p=>{
     const original=String(p.text||'');
     let labeled=regex?original.replace(regex,(match,before,player)=>
       before+player+' ('+roster.get(player.toLocaleLowerCase())+')'):original;
     // On an incomplete live box score, source teamId can still identify
     // the primary actor of an explicitly named play. Never infer a team
     // for a timeout, an unnamed event, or an opponent's secondary player.
     const school=teams.get(String(p.teamId));
     if(!school)return labeled;
     const leading=original.match(/^Foul on ([\p{L}\p{M}'’-]+(?:\s+[\p{L}\p{M}'’-]+){1,4})(?=\.|$)/u)||
       original.match(/^([\p{L}\p{M}.'’-]+(?:\s+[\p{L}\p{M}.'’-]+){1,4}?)(?=\s+(?:Steal|bad pass turnover|lost ball turnover|makes|misses|subbing in|subbing out|Offensive Rebound|Defensive Rebound|Turnover)\b)/iu);
     if(leading&&labeled.includes(leading[1])&&!labeled.includes(leading[1]+' ('))
       labeled=labeled.replace(leading[1],leading[1]+' ('+school+')');
     return labeled;
   };
 }
 function playLog(raw,g){
   const plays=global.SLTCourt?.parsePlays?.(raw)||[];
   if(!plays.length)return missing('No source-reported play-by-play is available for this game.');
   const attribute=playAttributor(raw,g);
   return '<p class="slt-gf-source">'+plays.length+' source-reported events · newest first · live play log</p>'+
     '<ol class="slt-gf-plays">'+plays.slice().reverse().map(p=>'<li><span class="slt-gf-play-clock">'+
       esc(p.period?'P'+p.period:'—')+' · '+esc(p.clock||'—')+'</span><span>'+
       esc(attribute(p))+'</span><b>'+esc(p.awayScore===null?'':p.awayScore)+
       (p.awayScore!==null&&p.homeScore!==null?'–':'')+esc(p.homeScore===null?'':p.homeScore)+
       '</b></li>').join('')+'</ol>';
 }
 function courtGame(g,women){
   const side=t=>({team:{id:String(t.id),displayName:t.full||t.name,schoolLabel:t.name,
     color:''},score:t.score,homeAway:t===g.away?'away':'home'});
   return {id:g.id,away:side(g.away),home:side(g.home),gender:women?'women':'men',phase:g.phase,
     disputed:false,headline:g.status||'',venue:g.venue||''};
 }
 function flow(raw,g,women){
   const snapshot=periodScoreSnapshot(g,raw);
   if(g.phase==='live'&&(!snapshot||snapshot.behind))
     return missing('Scoring progression is withheld while the live score sources reconcile.');
   const plays=global.SLTCourt?.parsePlays?.(raw)||[];
   const graph=global.SLTCourt?.gameFlow?.(plays,courtGame(g,women),playAttributor(raw,g))||'';
   return graph||missing('A scoring graph will appear when the source provides a consistent sequence of play-by-play scores.');
 }
 // Athletics feeds can use off-brand hues. These two exact ESPN identities
 // have explicitly verified university primary colors:
 // https://trademarks.wsu.edu/university-marks/
 // https://www.weber.edu/brand/colors.html
 const verifiedChartPrimary=Object.freeze({'265':'#981e32','2692':'#492365'});
 function chartSchoolColors(g,raw){
   const hex=v=>{
     const h=typeof v==='string'&&/^#?[a-f\d]{6}$/i.test(v)?v.replace(/^#/,'').toLowerCase():'';
     return h?'#'+h:null;
   };
   const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
   const lum=c=>rgb(c).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
     .reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
   const visible=c=>c&&(lum('#f6f9fc')+.05)/(lum(c)+.05)>=3;
   const dist=(a,b)=>Math.hypot(...rgb(a).map((x,i)=>x-rgb(b)[i]));
   const sides=['away','home'];
   const competitors=raw?.header?.competitions?.[0]?.competitors;
   const candidates=sides.map(side=>{
     const id=String(g[side]?.id??'');
     const colors=g.retroMatchup?.[side]?.colors;
     const source=Array.isArray(competitors)?competitors.find(
       x=>x.homeAway===side&&String(x.team?.id??'')===id)?.team:null;
     return [verifiedChartPrimary[id],colors?.primary,g[side]?.color,source?.color,
       colors?.secondary,g[side]?.alternateColor,source?.alternateColor].map(hex).filter(Boolean);
   });
   const neutral='#4b5563';
   const choice=candidates.map(set=>set.find(visible)||set[0]||neutral);
   if(dist(...choice)<70){
     for(const i of [1,0]){
       const other=1-i, alternate=candidates[i].find(c=>visible(c)&&dist(c,choice[other])>=70);
       if(alternate){choice[i]=alternate;break;}
     }
   }
   return Object.fromEntries(sides.map((side,i)=>[side,{color:choice[i],outline:!visible(choice[i])}]));
 }
 function retroModelExplanation(explanation,g,raw){
   if(!explanation)return '';
   if(explanation.state!=='verified')
     return explanation.reason?'<p class="slt-gf-source" data-retro-model-breakdown="unavailable">'+esc(explanation.reason)+'</p>':'';
   const {baseline={},latest,timeline=[],focus}=explanation;
   if(!['away','home'].includes(focus))return '';
   const focusName=name(g[focus]),opponent=focus==='away'?'home':'away';
   const probability=n=>Number.isFinite(n)&&n>=0&&n<=100?n.toFixed(1)+'%':'—';
   const delta=n=>Number.isFinite(n)?(Math.abs(n)<.05?'0.0':(n>0?'+':'−')+Math.abs(n).toFixed(1))+' pp':'Unknown';
   const tile=(label,value,detail='')=>'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+
     (detail?'<small>'+esc(detail)+'</small>':'')+'</div>';
   const home=name(g.home), away=name(g.away);
   const teams=chartSchoolColors(g,raw);
   const key=(side,label)=>'<span class="slt-gf-odds-key slt-gf-odds-key-'+side+'">'+
     '<i aria-hidden="true"'+(teams[side].outline?' class="slt-gf-odds-light"':'')+'></i>'+esc(label)+'</span>';
   const points=Array.isArray(timeline)?timeline.filter(p=>Number.isFinite(p?.pos)&&p.pos>=0&&
     Number.isFinite(p.home)&&p.home>=0&&p.home<=100&&Number.isFinite(p.away)&&p.away>=0&&p.away<=100):[];
   const first=points[0], last=points.at(-1), span=last&&first?last.pos-first.pos:0;
   const curve=side=>points.map((point,i)=>{
     const x=(32+376*(point.pos-first.pos)/span).toFixed(2),y=(114-.99*point[side]).toFixed(2);
     return i?'H'+x+'V'+y:'M'+x+' '+y;
   }).join(' ');
   const line=side=>(teams[side].outline?'<path class="slt-gf-odds-underlay slt-gf-odds-underlay-'+side+'" d="'+curve(side)+'"/>':'')+
     '<path class="slt-gf-odds-'+side+'" d="'+curve(side)+'"/>';
   const chart=points.length>1&&span>0?'<figure class="slt-gf-odds-chart" style="--slt-odds-away:'+teams.away.color+
     ';--slt-odds-home:'+teams.home.color+'"><figcaption><strong>Win probability by play</strong>'+
     key('away',away)+key('home',home)+'</figcaption>'+
     '<svg viewBox="0 0 420 138" role="img" aria-label="'+esc('Win probability from '+
       [first.periodLabel,first.clock].filter(Boolean).join(' ')+' to '+[last.periodLabel,last.clock].filter(Boolean).join(' ')+
       '. '+away+' '+probability(last.away)+' and '+home+' '+probability(last.home)+' at the last plotted play.')+'">'+
       '<path class="slt-gf-odds-grid" d="M32 15H408 M32 64.5H408 M32 114H408"/>'+
       '<text x="1" y="18">100%</text><text x="7" y="67.5">50%</text><text x="13" y="117">0%</text>'+
       line('away')+line('home')+
       '<text x="32" y="131">'+esc([first.periodLabel,first.clock].filter(Boolean).join(' · '))+'</text>'+
       '<text x="408" y="131" text-anchor="end">'+esc([last.periodLabel,last.clock].filter(Boolean).join(' · '))+'</text></svg>'+
     '<p class="slt-gf-source">Game clock. Past plays only include possession when verified.'+
       (explanation.timelineComplete===false?' Partial play history.':'')+'</p></figure>':'';
   const active=g.phase==='live';
   const score=latest?.score, clock=latest?.clockChange, poss=latest?.possession;
   const lastShift=latest&&Number.isFinite(latest.prior)&&Number.isFinite(latest.after)&&Number.isFinite(latest.total)?
     '<div class="slt-gf-odds-last"><strong>Why the odds moved</strong><p>'+
       esc([latest.periodLabel,latest.clock].filter(Boolean).join(' · '))+
       (latest.text?' · '+esc(latest.text):'')+'</p><p><b>'+esc(probability(latest.prior))+' → '+esc(probability(latest.after))+
       '</b> for '+esc(focusName)+' <span>('+esc(delta(latest.total))+')</span></p>'+
       '<div class="slt-gf-odds-tiles slt-gf-odds-factors">'+
       tile('Score change',delta(score))+tile('Clock change',delta(clock))+tile('Possession',delta(poss),latest.possessionReason||'')+'</div></div>':'';
   return '<div class="slt-gf-odds-model" data-retro-model-breakdown="verified"><h5>How RETRO sees this game</h5>'+
     '<div class="slt-gf-odds-focus" role="group" aria-label="Team perspective">'+['away','home'].map(side=>
       '<button type="button" class="slt-gf-odds-side" data-retro-model-focus="'+side+'" aria-pressed="'+
       String(side===focus)+'">'+esc(name(g[side]))+'</button>').join('')+'</div>'+
     '<p class="slt-gf-source">Win chance for '+esc(focusName)+' vs. '+esc(name(g[opponent]))+'.</p>'+
     '<div class="slt-gf-odds-tiles">'+tile('Pregame RETRO',probability(baseline.beforeTip),
       baseline.priorKnown===false?'No saved prior':'Saved before tipoff')+
       tile('Score + clock',probability(baseline.scoreClock),'Without possession')+
       tile(active?'RETRO Live':'Last model estimate',probability(baseline.live),
         explanation.possessionKnown?'Verified possession included':'Possession unconfirmed')+'</div>'+
     lastShift+chart+(explanation.reason?'<p class="slt-gf-source">'+esc(explanation.reason)+'</p>':'')+'<p class="slt-gf-source">pp = percentage points. Runs and fouls are shown below as context, not extra weights.</p></div>';
 }
 function retroGameAudit(raw,g,women,key){
   const audit=global.SLTRetroLiveAudit?.audit;
   if(!audit||g.kind!=='regular'||!g.retroLiveEnabled||!['live','final'].includes(g.phase))return '';
   const state=audit(raw,g,women,{now:Date.now(),focus:modelFocuses.get(key)||'home'});
   const heading='<h4>RETRO Live · Game audit</h4>';
   const wrap=content=>'<section class="slt-gf-retro-audit" aria-label="Verified game context" data-retro-game-audit="'+esc(state.state)+'">'+heading+content+'</section>';
   if(!['current','ended'].includes(state.state))
     return wrap(missing(state.reason||'Verified play-by-play context is unavailable.'));
   const teamFor=side=>side==='away'?name(g.away):name(g.home);
   const context=[];
   if(state.run?.points>=2)context.push(teamFor(state.run.side)+' scored '+state.run.points+' unanswered points.');
   if(state.possession)context.push('Last verified possession: '+teamFor(state.possession.side)+'.');
   if(state.latest?.text)context.push(state.latest.text);
   const asOf=[state.periodLabel,state.clock].filter(Boolean).join(' · ');
   const gameMinute=Math.round((state.recent?.durationSeconds||0)/6)/10;
   const fmt=n=>Number.isFinite(n)?esc(n):'—';
   const signed=n=>Number.isFinite(n)?(n>0?'+':'')+n:'—';
   const bonus={none:'No bonus','one-and-one':'One-and-one','two-shots':'Two-shot bonus'};
   const rows=['away','home'].map(side=>{
     const recent=state.recent?.[side], path=state.trajectory?.[side], fouls=state.fouls?.[side];
     const pills=[];
     if(recent&&gameMinute>0)pills.push(fmt(recent.points)+' pts · '+fmt(recent.turnovers)+' TO in last '+fmt(gameMinute)+' game min');
     if(path)pills.push('Lead path: '+esc(signed(path.margin))+' now · led by '+fmt(path.bestLead)+' · trailed by '+fmt(path.worstDeficit));
     if(fouls&&Number.isInteger(fouls.committed)){
       const team=fmt(fouls.committed)+' team foul'+(fouls.committed===1?'':'s');
       pills.push(team+(state.fouls.scope?' · '+esc(state.fouls.scope):'')+(bonus[fouls.bonus]?' · Shooting: '+bonus[fouls.bonus]:''));
       if(Array.isArray(fouls.players))for(const player of fouls.players){
         if(player.name&&Number.isInteger(player.committed)&&player.committed>=4)
           pills.push(esc(player.name)+' · '+fmt(player.committed)+' fouls');
       }
     }
     return pills.length?'<div class="slt-gf-audit-team"><strong>'+esc(teamFor(side))+'</strong>'+
       pills.map(txt=>'<span>'+txt+'</span>').join('')+'</div>':'';
   }).join('');
   return wrap((asOf?'<p class="slt-gf-source">'+(state.state==='ended'?'Final':'Reported through')+' '+esc(asOf)+'</p>':'')+
    retroModelExplanation(state.explanation,g,raw)+
    (context.length?'<ul class="slt-gf-audit-plays">'+context.map(txt=>'<li>'+esc(txt)+'</li>').join('')+'</ul>':'')+
    rows+(state.explanation?.state==='verified'?'':'<p class="slt-gf-source">The audit describes what was reported. RETRO Live still weights score, time left and confirmed possession; runs and fouls aren’t added as separate weights.</p>'));
 }
 function retroTimeline(plays,g,women){
   if(!g.retroLiveEnabled)return '';
   const swings=global.SLTRetroLive?.timeline(plays,g,women)||[];
   if(swings.length<2)return '';
   return '<h4>RETRO Live · key swings</h4><p>Experimental win probability for '+esc(name(g.home))+
     (Number.isFinite(g.retroLivePrior)?'.':'. Starts at 50% when a pregame forecast is unavailable.')+
     '</p><table><thead><tr><th scope="col">Game clock</th><th scope="col">Play</th><th scope="col">Win chance</th><th scope="col">Change</th></tr></thead><tbody>'+
     swings.map(p=>{const delta=Math.round(p.change*1000)/10;return '<tr><td>'+esc(p.period+' · '+p.clock)+'</td><td>'+
       esc(p.text)+'</td><td>'+(p.probability*100).toFixed(1)+'%</td><td>'+(delta>0?'+':'')+delta.toFixed(1)+' pp</td></tr>';}).join('')+
     '</tbody></table>';
 }
 function matchupObserved(g,raw,box){
   if(!['live','final'].includes(g.phase))return null;
   const ratio=(m,a)=>{
     const made=num(m),attempts=num(a);
     return made!==null&&attempts>0&&made>=0&&made<=attempts?100*made/attempts:null;
   };
   let a=box?.away,h=box?.home,source='NCAA-origin verified team totals';
   let defs=[
    ['Field goal %',t=>ratio(t.fgm,t.fga),true],['3-point %',t=>ratio(t.tpm,t.tpa),true],
    ['Free throw %',t=>ratio(t.ftm,t.fta),true],['Rebounds',t=>num(t.reb)],['Assists',t=>num(t.ast)],
    ['Turnovers',t=>num(t.tov)],['Steals',t=>num(t.stl)],['Blocks',t=>num(t.blk)]
   ];
   const collect=()=>a&&h?defs.flatMap(([label,get,percentage])=>{
     const values=[get(a),get(h)];
     const valid=values.every(v=>v!==null&&Number.isFinite(v)&&v>=0&&(!percentage||v<=100));
     return valid?[{label,values,percentage}]:[];
   }):[];
   let rows=collect();
   if(!rows.length&&checkedSummary(raw,g)){
     const groups=raw.boxscore?.teams||[];
     const lookup=side=>{
       const group=groups.find(x=>String(x.team?.id)===String(side.id));
       return group?new Map((group.statistics||[]).map(s=>[String(s.name??'').toLowerCase(),
        num(String(s.displayValue??s.value??'').replace(/%$/,''))])):null;
     };
     a=lookup(g.away);h=lookup(g.home);source='Matched ESPN team box score';
     defs=[
      ['Field goal %','fieldgoalpct',true],['3-point %','threepointfieldgoalpct',true],
      ['Free throw %','freethrowpct',true],['Rebounds','totalrebounds'],['Assists','assists'],
      ['Turnovers','turnovers'],['Steals','steals'],['Blocks','blocks']
     ].map(([label,key,percentage])=>[label,t=>t.get(key)??null,percentage]);
     rows=collect();
   }
   return rows.length?{title:g.phase==='live'?'Live game comparison':'Final game comparison',source:g.phase==='live'?source+' · totals may change':source,rows}:null;
 }
 function tabs(key,showPlays,showFallback,showMatchup,showMovement){

   const definitions=[...(showMatchup?[['retro','RETRO matchup']]:[]),...(showMovement?[['movement','RETRO movement']]:[]),['summary','Game summary'],['team','Team statistics'],['players','Player box score'],
     ...(showPlays?[['plays','Every play']]:showFallback?[['plays','Key stats']]:[])];
   return '<nav class="slt-gf-tabs" role="tablist" aria-label="Game details">'+
     definitions.map(([slug,label])=>'<button type="button" role="tab" data-inline-tab="'+slug+
       '" id="'+key+'-tab-'+slug+'" aria-controls="'+key+'-panel-'+slug+'">'+label+'</button>').join('')+'</nav>';
 }
 const openMarginScales=new Set();
 function switchTab(node,tab){
   const choice=node.querySelector('[data-inline-tab="'+tab+'"]')?tab:(node.querySelector('[data-inline-tab="retro"]')?'retro':'summary');
   node.querySelectorAll('[data-inline-tab]').forEach(b=>{
     const is=b.dataset.inlineTab===choice;b.setAttribute('aria-selected',String(is));b.tabIndex=is?0:-1;
   });
   node.querySelectorAll('[data-inline-panel]').forEach(p=>{p.hidden=p.dataset.inlinePanel!==choice;});
   if(choice==='movement'){
     const host=node.querySelector('[data-retro-movement-body]');
     const request=movementRequests.get(node.dataset.gfileKey);
     const token=request?[request.day,request.team].join('|'):'matchup';
     if(host&&host.dataset.ready!==token){
       // Lazy: full exact season replay is only needed when the reader asks for it.
       host.dataset.ready=token;
       const report=node._gfile?.options?.getMovement?.(request);
       host.innerHTML=global.SLTRetroMovement?.render(report,request)||missing('RETRO movement is unavailable.');
       if(!request){
         const key=node.dataset.gfileKey;
         global.SLTRetroMovement?.bindScale?.(host,report,openMarginScales.has(key),open=>{
           if(open)openMarginScales.add(key);else openMarginScales.delete(key);
           if(openMarginScales.size>40)openMarginScales.delete(openMarginScales.values().next().value);
         });
       }
       const saved=!request&&movementSearches.get(node.dataset.gfileKey),input=host.querySelector('[data-retro-team-search]');
       if(saved&&input){input.value=saved;filterMovementTeams(input);}
     }
   }
 }
 function renderHTML(g,raw,feed,women,key,showMovement=false){
   const teamBox=checkedBox(g,feed,women,'ncaa_team_boxscores');
   const playerBox=checkedBox(g,feed,women,'ncaa_player_boxscores');
   const matchup=global.SLTRetroMatchup?.render(g.retroMatchup,matchupObserved(g,raw,teamBox),women)||'';
   const team=ncaaTeamStats(teamBox,g)||espnTeamStats(raw,g)||
     missing('Verified team totals are not available. No statistics have been estimated.');
   const audit=retroGameAudit(raw,g,women,key);
   const complete=g.phase==='final'&&completePlayerBox(raw,g);
   const players=(complete?espnPlayers(raw,g,women,true):ncaaPlayers(playerBox,g,raw,women))||espnPlayers(raw,g,women)||
     missing('Player box scores have not been published for this matchup.');
   const impact=g.kind==='regular'&&g.phase==='final'&&global.SLTCBBImpact?.gameMarkup(raw,{
     id:g.id,phase:g.phase,
     away:{team:{id:g.away.id,displayName:name(g.away)},score:asScore(g.away)},
     home:{team:{id:g.home.id,displayName:name(g.home)},score:asScore(g.home)}
   },women?'women':'men')||'';
   const periods=lineScore(g,raw,women);
   const reportedPlays=global.SLTCourt?.parsePlays?.(raw)||[];
   const hasPlays=reportedPlays.length>0;
   const fallback=[];
   // Prefer verified team and player data; period scores are useful when
   // neither event-level scoring nor box totals have been reported.
   const teamAvailable=!team.includes('slt-gf-missing');
   const playerAvailable=!players.includes('slt-gf-missing');
   const periodAvailable=!periods.includes('slt-gf-missing');
   if(teamAvailable)fallback.push('<h4>Key team statistics</h4>'+team);
   if(playerAvailable)fallback.push('<h4>Player statistics</h4>'+players);
   if(!teamAvailable&&!playerAvailable&&periodAvailable)
     fallback.push('<h4>Scoring by period</h4>'+periods);
   const hasFallback=fallback.length>0;
   const provenance=raw?'Live game summary matched to both schools and game ID':
     'No matching live game summary from the provider';
   const keyPanel=(tab,html)=>'<section role="tabpanel" id="'+key+'-panel-'+tab+
     '" aria-labelledby="'+key+'-tab-'+tab+'" data-inline-panel="'+tab+'">'+html+'</section>';
   return '<div class="slt-gf-head"><div><small>THE SPORTING LIFE & TIMES / GAMEFILE</small>'+
     '<h3>'+esc(name(g.away))+' at '+esc(name(g.home))+'</h3>'+
     '<p>'+esc(g.status||g.phase.toUpperCase())+(g.venue?' · '+esc(g.venue):'')+
     (g.broadcast?' · '+esc(g.broadcast):'')+'</p></div>'+
     '<button type="button" class="slt-gf-refresh" data-inline-refresh>↻ Refresh details</button></div>'+
     tabs(key,hasPlays,hasFallback,!!matchup,showMovement)+(matchup?keyPanel('retro',matchup):'')+
     (showMovement?keyPanel('movement','<div data-retro-movement-body></div>'):'')+
     keyPanel('summary',audit+'<h4>Period-by-period scoring</h4>'+periods+
       '<h4>Color Game Flow and scoring segments</h4>'+
       (hasPlays?flow(raw,g,women)+(audit.includes('data-retro-model-breakdown="verified"')?'':retroTimeline(reportedPlays,g,women)):missing('Interactive scoring segments are unavailable: the source did not supply play-by-play events for this game. Period scoring above remains available when reported.')))+
     keyPanel('team','<h4>Complete available team statistics</h4>'+team)+
     keyPanel('players','<h4>Player-by-player box score</h4>'+players+impact)+
     (hasPlays?keyPanel('plays','<h4>Play-by-play · all reported events</h4>'+playLog(raw,g)):
       hasFallback?keyPanel('plays','<h4>Key statistics · play log unavailable</h4>'+fallback.join('')):'')+
     '<p class="slt-gf-provenance">'+esc(provenance)+
     '. NCAA-origin totals are shown instead of secondary boxes when their event ID, day and final scores agree. Missing data is never invented.</p>';
 }
 function filterMovementTeams(input){
   const host=input.closest('.slt-retro-team-search');if(!host)return;
   const term=input.value.trim().toLowerCase();
   let visible=0;
   host.querySelectorAll('[data-retro-team-row]').forEach(row=>{
     row.hidden=term?!row.dataset.retroTeamRow.includes(term):!row.hasAttribute('data-retro-top');
     if(!row.hidden)visible++;
   });
   host.querySelector('[data-retro-team-empty]').hidden=!term||visible>0;
   host.querySelector('[data-retro-team-default]').hidden=!!term||visible>0;
   host.querySelector('[data-retro-team-table]').hidden=visible===0;
 }
 async function mount(node,g,options={}){
   if(!node||!g)return;
   const women=!!options.women,key=gKey(g,women);
   node.dataset.gfileKey=key;
   if(options.movementRequest){movementRequests.set(key,options.movementRequest);selectedTabs.set(key,'movement');}
   if(!node.dataset.listeners){
     node.dataset.listeners='true';
     node.addEventListener('click',e=>{
       const b=e.target.closest('[data-inline-tab],[data-inline-refresh],[data-retro-movement-reset],[data-retro-model-focus]');
       if(!b||!node.contains(b))return;
       const side=b.dataset.retroModelFocus,shown=node._gfileAudit;
       if((side==='home'||side==='away')&&shown&&shown.key===node.dataset.gfileKey){
         const root=b.closest('[data-retro-game-audit]');
         if(root){
           modelFocuses.delete(shown.key);
           modelFocuses.set(shown.key,side);
           if(modelFocuses.size>40)modelFocuses.delete(modelFocuses.keys().next().value);
           root.outerHTML=retroGameAudit(shown.raw,shown.g,shown.women,shown.key);
           node.querySelector('[data-retro-model-focus="'+side+'"]')?.focus({preventScroll:true});
         }
         return;
       }
       if(b.hasAttribute('data-retro-movement-reset')){
         movementRequests.delete(node.dataset.gfileKey);switchTab(node,'movement');
         node.querySelector('[data-inline-tab="movement"]')?.focus();return;
       }
       const tab=b.dataset.inlineTab;
       if(tab){selectedTabs.set(node.dataset.gfileKey,tab);switchTab(node,tab);}
       if(b.hasAttribute('data-inline-refresh')&&node._gfile)mount(node,node._gfile.g,{...node._gfile.options,movementRequest:null,force:true,background:false});
     });
     node.addEventListener('input',e=>{
       const input=e.target.closest('[data-retro-team-search]');
       if(!input)return;
       if(input.value.trim())movementSearches.set(node.dataset.gfileKey,input.value);
       else movementSearches.delete(node.dataset.gfileKey);
       filterMovementTeams(input);
     });
     node.addEventListener('keydown',e=>{
       const b=e.target.closest('[data-inline-tab]');if(!b||!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
       const buttons=[...node.querySelectorAll('[data-inline-tab]')],idx=buttons.indexOf(b);
       const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:
         (idx+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
       e.preventDefault();buttons[next].focus();buttons[next].click();
     });
   }
   node._gfile={g,options};
   const prevStamp=node.dataset.snapshot;
   const stamp=[g.id,g.phase,g.away.score,g.home.score,women,g.status,g.possession,options.sourceRevision??'',JSON.stringify(g.retroMatchup??null),options.movementVersion??0,options.force?'forced':''].join('|');
   if(prevStamp===stamp&&!options.force&&node.querySelector('[data-inline-panel]')){
     if(options.movementRequest)switchTab(node,'movement');return;
   }
   if(options.background&&node.dataset.requestedSnapshot===stamp&&node.dataset.loadingSnapshot===stamp)return;
   node.dataset.requestedSnapshot=stamp;
   node.dataset.loadingSnapshot=stamp;
   const populated=!!node.querySelector('[data-inline-panel]');
   // Do not collapse an open Gamefile into a loading line during score polling.
   if(!populated)node.innerHTML='<p class="slt-gf-loading" role="status">Retrieving attributed game details…</p>';
   const raw=await getSummary(g,women,options.force);
   if(!node.isConnected||node.dataset.gfileKey!==key||node.dataset.requestedSnapshot!==stamp)return;
   const scores=g.phase==='live'?periodScoreSnapshot(g,raw):null;
   if(scores&&!scores.behind)node._gfile?.options?.onLiveScore?.({away:scores.awayTotal,home:scores.homeTotal,id:g.id,day:g.day});
   delete node.dataset.loadingSnapshot;
   const render=renderHTML(g,raw,options.feed,women,key,typeof options.getMovement==='function');
   if(options.background&&populated&&raw==null)return;
   if(options.background&&populated&&node.contains(document.activeElement)&&
      document.activeElement.matches('input,textarea,select,[contenteditable="true"]'))return;
   if(options.background&&populated&&node._gfileHTML===render){node.dataset.snapshot=stamp;return;}
   const update=()=>{
    const focus=document.activeElement&&node.contains(document.activeElement)?
      document.activeElement.dataset?.retroModelFocus:null;
    node._gfileAudit={raw,g,women,key};
    node.innerHTML=render;
    node._gfileHTML=render;
    node.dataset.snapshot=stamp;
    switchTab(node,selectedTabs.get(key));
    if(focus==='home'||focus==='away')node.querySelector('[data-retro-model-focus="'+focus+'"]')?.focus({preventScroll:true});
   };
   if(options.background&&populated&&options.updateInView)options.updateInView(update);else update();
 }
 return {mount,livePreview,getSummary,checkedSummary,checkedBox,periodScoreSnapshot,playLog,renderHTML};
});
