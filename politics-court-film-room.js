(function(root){
'use strict';

const COURT='www.supremecourt.gov';
const BOOK='https://www.supremecourt.gov/visiting/activities/pdf/AboutTheCourtBooklet_February2026.pdf#page=7';
const RECORD_HOSTS=new Set([COURT,'supremecourt.gov','www.govinfo.gov','www.loc.gov','tile.loc.gov','www.ca1.uscourts.gov','uscourts.gov','uscode.house.gov']);
const SEATS=[
 ['barrett','Barrett',23,'2–3'],['gorsuch','Gorsuch',27,'13–21'],['sotomayor','Sotomayor',7,'3–10'],
 ['thomas','Thomas',5,'14–16'],['roberts','Roberts',13,'9–13'],['alito','Alito',33,'13–19'],
 ['kagan','Kagan',9,'5–8'],['kavanaugh','Kavanaugh',24,'21–24'],['jackson','Jackson',11,'5–14']
];
const SECTIONS=[
 ['Petitioners’ argument',3,'petitioners'],['Respondents’ argument',69,'respondents'],['Petitioners’ rebuttal',109,'rebuttal']
];
const DATES=[
 ['2025-04-18','lower','District-court injunction'],
 ['2025-06-23','stay','First Supreme Court stay'],
 ['2025-07-03','stay','Stay clarification'],
 ['2026-02-25','lower','District-court final judgment'],
 ['2026-09-18','lower','First Circuit opinion'],
 ['2026-09-29','stay','Second stay and grant of review'],
 ['2026-12-09','argument','Merits argument']
];
const types={lower:'Lower court',stay:'Emergency order',argument:'Merits hearing',decision:'Merits decision'};
function clean(raw,hosts=RECORD_HOSTS){
 try{
  const u=new URL(typeof raw==='object'&&raw?raw.url:raw);
  return u.protocol==='https:'&&!u.username&&!u.password&&hosts.has(u.hostname)?u.href:null;
 }catch(_){return null}
}
function sameTranscript(raw,transcript){
 const url=clean(raw);
 return url&&url.split('#')[0]===transcript&&/#page=[1-9]\d*$/.test(url)?url:null;
}
function officialRecord(c,key){
 const urls=c.links?.[key];
 return (Array.isArray(urls)?urls:[urls]).map(u=>clean(u,new Set([COURT,'supremecourt.gov']))).find(Boolean)||null;
}
function elem(tag,text,cls){
 const n=document.createElement(tag);
 if(text)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}
function link(text,url,cls){
 const a=elem('a',text,cls);a.href=url;
 if(url.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer'}
 return a;
}
function control(text,cls){
 const b=elem('button',text,cls);b.type='button';return b;
}
function shortDate(date){
 return new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
}
function section(label,title){
 const node=elem('section','','court-film-block');
 node.append(elem('p',label,'court-film-kicker'),elem('h3',title));return node;
}
function timeline(c,guide){
 const panel=section('03 · Case journey','Two stays. One merits case.');panel.classList.add('court-film-trail');
 const list=elem('ol','','court-film-steps');
 function node(kind,title,date){
  const item=elem('li','','court-film-step');item.dataset.stage=kind;
  const head=elem('div','','court-film-stage');
  head.append(elem('span',types[kind],'court-film-kicker'));
  if(date&&/^\d{4}-\d\d-\d\d$/.test(date)){
    const t=elem('time',shortDate(date));t.dateTime=date;head.append(t);
  }
  item.append(head,elem('h4',title));return item;
 }
 for(const [date,kind,title] of DATES){
  const step=guide?.timeline?.find(x=>x.date===date);
  const links=(step?.links||[]).map(x=>({title:x.title,url:clean(x.url)})).filter(x=>x.url);
  if(!links.length)continue;
  const item=node(kind,title,date), sources=elem('div','','court-film-sources');
  for(const row of links)sources.append(link(row.title,row.url));
  item.append(sources);list.append(item);
 }
 const opinion=officialRecord(c,'opinion');
 const final=node('decision',opinion?'Merits opinion available':'Merits decision not yet indexed',c.opinion_date);
 if(opinion)final.append(link('Read the Court’s opinion',opinion));
 else{final.dataset.stage='pending';final.append(elem('p','The stays are listed separately. Neither is a decision on the merits.'))}
 list.append(final);
 panel.append(list);return panel;
}
function mount(target,{c,guide,refs:source,cues,writings}={}){
 if(!target||c?.id!=='26-426'||source?.docketId!=='26-426'||!Array.isArray(source.justices)||!Array.isArray(source.cases))return false;
 const transcript=officialRecord(c,'transcript'),audioURL=officialRecord(c,'audio_mp3'),audioPage=officialRecord(c,'audio');
 if(!transcript||!audioURL||source.transcriptUrl!==transcript)return false;
 const speakers=new Map(source.justices.map(j=>[j.id,j]));
 const earlier=new Map(source.cases.map(j=>[j.id,j]));
 const audioVerified=cues?.docketId===c.id&&cues?.audioUrl===audioURL&&Number.isFinite(cues.durationSeconds)&&cues.durationSeconds>0;
 const cueFor=id=>{
   const cue=audioVerified&&cues.transcriptUrl===transcript?cues.secondsByAnchor?.[id]:null;
   return Number.isFinite(cue)&&cue>=0&&cue<cues.durationSeconds?cue:null;
 };
 const title=elem('h2','Courtroom Film Room');title.id='court-film-heading';
 target.replaceChildren();
 target.classList.add('court-film-room');
 target.setAttribute('aria-labelledby',title.id);
 const header=elem('header','','court-film-head');
 header.append(elem('p','Oral argument · No. '+c.id,'court-film-kicker'),title,
  elem('p','Listen to the Court’s recording, follow the official transcript, or start with a justice’s question.'));
 target.append(header);
 const bench=section('02 · The bench','Follow a justice');bench.classList.add('court-film-bench');
 const seatGrid=elem('div','','court-film-seats');
 seatGrid.setAttribute('role','group');seatGrid.setAttribute('aria-label','Justices, left to right as viewed from the gallery');
 const benchNote=elem('p','Gallery view. Select a justice to open their transcript passage and cited opinions.','court-film-muted');
 const attribution=link('The Court’s seating diagram',BOOK);
 benchNote.append(' ',attribution);
 const replay=section('01 · On the record','Argument replay');replay.classList.add('court-film-replay');
 const panes=elem('div','','court-film-studio');
 const listening=elem('div','','court-film-panel court-film-recording');
 listening.append(elem('h4','Official audio'));
 const player=elem('audio');player.src=audioURL;player.preload='none';player.controls=true;
 player.setAttribute('aria-label','Official Supreme Court audio recording for case 26-426');
 listening.append(player);
 if(audioPage)listening.append(link('Open the audio on SupremeCourt.gov',audioPage));
 const audioNote=elem('p','','court-film-muted');
 audioNote.textContent=audioVerified?'Matched audio cues start near the linked exchange. The Court does not supply these timecodes; the PDF links open the exact pages.':'You can listen while reading. The transcript links jump to exact pages; they do not seek the audio.';
 listening.append(audioNote);
 const chapterBar=elem('div','','court-film-chapters');
 chapterBar.setAttribute('role','group');chapterBar.setAttribute('aria-label','Argument chapters in the transcript');
 listening.append(chapterBar);
 const reading=elem('div','','court-film-panel court-film-reading');
 reading.append(elem('h4','Official transcript'));
 const selection=elem('div','','court-film-selection');
 selection.setAttribute('aria-live','polite');
 const preview=control('Show official PDF here','court-film-action');
 preview.setAttribute('aria-expanded','false');
 const iframe=elem('iframe');iframe.title='Official Supreme Court transcript preview';iframe.hidden=true;iframe.loading='lazy';
 const extra=elem('div','','court-film-extra');
 reading.append(selection,extra,preview,iframe);
 panes.append(listening,reading);replay.append(panes);
 const seatButtons=new Map(),chapterButtons=[];
 let activeUrl=transcript+'#page=4';
 function jump(url,label,detail,id=null){
  activeUrl=url;
  selection.replaceChildren(elem('strong',label),elem('p',detail,'court-film-muted'),link('Open transcript passage',url,'court-film-action'));
  extra.replaceChildren();
  const cue=cueFor(id);
  if(cue!==null){
    const seconds=Math.round(cue);
    const stamp=new Date(seconds*1000).toISOString().slice(seconds>=3600?11:14,19);
    const play=control('Play near '+stamp,'court-film-action court-film-cue');
    play.addEventListener('click',()=>{
      function seek(){player.currentTime=cue}
      if(player.readyState>0)seek();else player.addEventListener('loadedmetadata',seek,{once:true});
      player.play().catch(()=>{});
    });extra.append(play);
  }
  if(!iframe.hidden)iframe.src=activeUrl;
 }
 preview.addEventListener('click',()=>{
   iframe.hidden=!iframe.hidden;
   if(!iframe.hidden)iframe.src=activeUrl;
   preview.setAttribute('aria-expanded',String(!iframe.hidden));
   preview.textContent=iframe.hidden?'Show official PDF here':'Hide PDF preview';
 });
 for(const [label,page,key] of SECTIONS){
   const b=control(label,'court-film-chapter');b.setAttribute('aria-pressed','false');
   b.addEventListener('click',()=>{
     chapterButtons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
     seatButtons.forEach(x=>x.setAttribute('aria-pressed','false'));
     jump(transcript+'#page='+(page+1),label,'Transcript p. '+page,key);
   });
   chapterButtons.push(b);chapterBar.append(b);
 }
 for(const [id,label,page,lines] of SEATS){
  const speaker=speakers.get(id);
  if(!speaker)continue;
  const b=control('','court-film-seat');
  b.dataset.justice=id;b.setAttribute('aria-label',speaker.name);b.setAttribute('aria-pressed','false');
  b.append(elem('span',label.slice(0,1),'court-film-seat-mark'),elem('span',label,'court-film-seat-name'));
  b.addEventListener('click',()=>{
   seatButtons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
   chapterButtons.forEach(x=>x.setAttribute('aria-pressed','false'));
   const callout=id==='sotomayor'?' · Nourse exchange':'';
   jump(transcript+'#page='+(page+1),speaker.name,
     'Transcript p. '+page+', lines '+lines+callout,id==='sotomayor'?'sotomayor-nourse-7':id);
   const list=elem('ul','','court-film-reference-list');
   for(const row of speaker.references||[]){
    const exchange=sameTranscript(row.transcriptUrl,transcript);if(!exchange)continue;
    const cited=earlier.get(row.caseId),entry=elem('li');
    entry.append(link((cited?.title||'Cited case')+' · '+row.transcriptLines,exchange));
    const opinion=clean(row.pinpointOfficialUrl)||clean(cited?.opinionUrl);
    if(opinion)entry.append(' · ',link(row.pinpointOfficialUrl?'Original opinion passage':'Full opinion',opinion));
    if(cueFor(id+'-'+row.caseId+'-'+row.transcriptPrintedPage)!==null&&!(id==='sotomayor'&&row.caseId==='nourse')){
      const hear=control('Play cited exchange','court-film-turn-cue');
      hear.addEventListener('click',()=>{
        const cue=cueFor(id+'-'+row.caseId+'-'+row.transcriptPrintedPage);
        const seek=()=>{player.currentTime=cue;};
        if(player.readyState>0)seek();else player.addEventListener('loadedmetadata',seek,{once:true});
        player.play().catch(()=>{});
      });
      entry.append(' ',hear);
    }
    list.append(entry);
   }
   if(id==='thomas')for(const row of speaker.questionLinks||[]){
    const sourceLink=clean(row.url);if(!sourceLink)continue;
    const entry=elem('li');entry.append(link(row.title,sourceLink));list.append(entry);
   }
   extra.append(elem('p',list.childElementCount?(id==='thomas'?'Further questions and statute':'Indexed references in argument'):'No earlier opinions are indexed for this justice.','court-film-muted'));
   if(list.childElementCount)extra.append(list);
   extra.append(link('View justice dossier','politics-justices.html?justice='+encodeURIComponent(id)));
   const released=officialRecord(c,'opinion');
   const decision=elem('p','','court-film-decision');
   const entry=(writings?.cases||[]).find(x=>String(x.docketId)===c.id&&x.classification==='merits');
   const roles=(entry?.opinions||[]).flatMap(o=>o.author===id?['Authored: '+String(o.role||'opinion').replaceAll('_',' ')]:o.joined?.includes(id)?['Joined: '+String(o.role||'opinion').replaceAll('_',' ')]:[]);
   decision.append(elem('strong','Merits decision'), ' '+(roles.length?roles.join(' · '):released?'Individual writing and joinder not indexed here.':'No merits opinion indexed; questions are not votes.'));
   if(released)decision.append(' ',link('Full official opinion',released));
   extra.append(decision);
   selection.scrollIntoView({block:'nearest'});
  });
  seatButtons.set(id,b);seatGrid.append(b);
 }
 seatGrid.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||!e.target.matches('button'))return;
  const buttons=[...seatButtons.values()];
  const i=buttons.indexOf(e.target);if(i<0)return;
  const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length;
  e.preventDefault();buttons[next].focus();
 });
 const boundary=elem('p','Questions and citations at oral argument are not votes. For authorship and votes, use a published decision.','court-film-muted');
 bench.append(seatGrid,benchNote,boundary);
 jump(activeUrl,'Petitioners’ argument','Transcript p. 3','petitioners');
 chapterButtons[0].setAttribute('aria-pressed','true');
 target.append(replay,bench,timeline(c,guide));
 return true;
}
root.SLTCourtFilmRoom={mount};
})(window);
