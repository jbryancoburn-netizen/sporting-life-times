/* Political Life and Times: attributed House guest appearances, not a news-mention feed. */
(function(){
'use strict';
const scopes={local:'Local',state:'Statewide',national:'National'};
const formats={tv:'TV / video',radio:'Radio',podcast:'Podcast',audio:'Audio'};
const DISTRICT=/^[A-Z]{2}-\d{2}$/;
const dateKey=(now,zone='America/New_York')=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const displayed=(date,short=false)=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:short?'short':'long',day:'numeric',year:short?undefined:'numeric'}).format(new Date(date+'T12:00:00Z'));
const safeURL=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
function groups(rows,now=new Date()){
 const archive=[],coming=[];
 for(const record of rows){
  if(record.status==='aired'&&record.date<=dateKey(now))archive.push(record);
  if(record.status==='scheduled'&&(record.start ? Date.parse(record.start)>+now : record.date>=dateKey(now,record.timezone||'America/New_York')))coming.push(record);
 }
 archive.sort((a,b)=>b.date.localeCompare(a.date)||a.program.localeCompare(b.program));
 coming.sort((a,b)=>a.date.localeCompare(b.date)||
  (a.start&&b.start?Date.parse(a.start)-Date.parse(b.start):Number(Boolean(b.start))-Number(Boolean(a.start)))||a.name.localeCompare(b.name));
 return {archive,coming};
}
const localTime=row=>row.start?new Intl.DateTimeFormat('en-US',{timeZone:row.timezone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(row.start)):'Time not announced';
const recordingID=hash=>/^#onair-([a-f0-9]{20})$/.exec(hash||'')?.[1]||'';
const recordingPosition=seconds=>Number.isSafeInteger(seconds)&&seconds>=0&&seconds<86400
 ?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'';
if(typeof module!=='undefined'&&module.exports)module.exports={groups,safeURL,localTime,recordingID,recordingPosition};
if(typeof document==='undefined')return;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const add=(parent,...items)=>{for(const item of items)if(item)parent.append(item);return parent;};
const link=(text,url,cls)=>{const safe=safeURL(url);if(!safe)return null;const n=el('a',text,cls);n.href=safe;n.rel='noopener noreferrer';return n;};
const districtHref=id=>'politics-house-district.html?district='+encodeURIComponent(id)+'#district-on-air';
function app(host,data){
 const mode=host.dataset.houseMedia;
 const id=(new URLSearchParams(location.search).get('district')||'').toUpperCase();
 const district=mode==='district'?data.districts?.[id]:null;
 const label=host.querySelector('[data-media-subtitle]'), status=host.querySelector('[data-media-status]');
 if(mode==='district'&&(!DISTRICT.test(id)||!district)){
  label.textContent='No representation record for this district.';return;
 }
 const roster=district?.member;
 label.textContent=mode==='district'?(roster?roster.name+' · '+id: id+' · Vacant in the House Clerk’s latest roster'):
  'Interviews, guest segments and announced broadcasts across all 435 House districts.';
 if(roster?.bioguide){
  add(label,document.createTextNode(' · '),link('House Clerk', 'https://clerk.house.gov/Members/'+roster.bioguide));
 }
 if(mode==='district'&&!roster)add(label,document.createTextNode(' · '),link('House Clerk vacancy list','https://clerk.house.gov/Members#Vacancies'));
 const baseRows=(Array.isArray(data.appearances)?data.appearances:[]).filter(r=>
  DISTRICT.test(r.district)&&safeURL(r.url)&&r.program&&r.name&&r.outlet&&formats[r.format]&&scopes[r.scope]&&
  (mode!=='district'||r.district===id));
 const tally=host.querySelector('[data-media-tallies]'), controls=host.querySelector('[data-media-controls]');
 const upcoming=host.querySelector('[data-media-upcoming]'),archive=host.querySelector('[data-media-archive]');
 const medium=host.querySelector('[data-media-format]'),reach=host.querySelector('[data-media-scope]');
 const search=host.querySelector('[data-media-search]'),more=host.querySelector('[data-media-more]');
 let limit=mode==='district'?8:12;
 function card(r,scheduled){
  const item=el('li',null,'onair-card onair-'+r.scope);
  if(/^[a-f0-9]{20}$/.test(r.id||''))item.id='onair-'+r.id;
  const date=el('time',(scheduled?'':r.date_basis==='published'?'Posted ':'')+displayed(r.date), 'onair-date');
  date.dateTime=r.start||r.date;
  const meta=add(el('div',null,'onair-badges'),el('span',scopes[r.scope],'onair-scope'),el('span',formats[r.format]),el('span',r.outlet));
  const title=el('h4',r.program);
  const links=el('div',null,'onair-links');
  if(mode!=='district'||!roster||r.member_id!==roster.bioguide){
   const member=el('p',null,'onair-byline');const a=el('a',r.name+' · '+r.district);a.href=districtHref(r.district);
   add(member,a,(mode==='district'?el('span','Past officeholder'):null));add(item,member);
  }
  add(item,meta,title,date,scheduled?el('span',' · '+localTime(r)+(r.time_basis==='program'?' (program start)':'') ,'onair-time'):null);
  if(r.source_headline&&r.source_headline!==r.program)add(item,el('p',r.source_headline,'onair-original-headline'));
  const position=!scheduled&&recordingPosition(r.segment_at_seconds);
  if(position)add(item,el('p','Bill scope discussion starts at '+position+'.','onair-original-headline'));
  if(scheduled){
   add(links,link('Booking announcement ↗',r.url),link('Where to watch or listen ↗',r.watch_url));
  }else{
   add(links,link(r.format==='tv'?'Watch / source ↗':'Listen / source ↗',r.url),r.watch_url!==r.url?link('Play recording ↗',r.watch_url):null,link('Transcript ↗',r.transcript_url));
  }
  add(item,links);return item;
 }
 function empty(list,text){list.append(el('li',text,'onair-empty'));}
 function draw(){
  const query=String(search?.value||'').toLowerCase().trim();
  const filtered=baseRows.filter(r=>(!medium.value||medium.value===r.format)&&(!reach.value||reach.value===r.scope)&&
   (!query||[r.name,r.district,r.program,r.outlet,r.source_headline||''].join(' ').toLowerCase().includes(query)));
  const {archive:all,coming:next}=groups(baseRows);
  const {archive:past,coming:future}=groups(filtered);
  tally.replaceChildren();
  for(const [key,name] of Object.entries(scopes)){
   const count=all.filter(r=>r.scope===key).length;
   const stat=add(el('div',null,'onair-stat onair-'+key),el('strong',String(count)),el('span',name+(count===1?' recording':' recordings')));
   const line=add(el('div',null,'onair-track'),el('span'));line.firstChild.style.width=(all.length?count/all.length*100:0)+'%';line.setAttribute('aria-hidden','true');
   add(stat,line);add(tally,stat);
  }
  status.textContent=all.length+' indexed '+(all.length===1?'appearance':'appearances')+' · '+next.length+' announced upcoming'+
   (mode==='district'?'':' · '+new Set(all.map(r=>r.district)).size+' of 435 districts with recordings indexed');
  archive.replaceChildren();upcoming.replaceChildren();
  for(const row of future)upcoming.append(card(row,true));
  if(!future.length)empty(upcoming,next.length?'No announced bookings match these filters.':roster||mode!=='district'?
   'No public booking verified yet. A program’s regular airtime is not a confirmed guest appearance.':
   'There is no seated representative in the latest House Clerk roster.');
  for(const row of past.slice(0,limit))archive.append(card(row,false));
  if(!past.length)empty(archive,all.length?'No recordings match these filters.':'No verified appearances have been indexed here yet. That does not mean there were none.');
  more.hidden=past.length<=limit;
 }
 const audit=host.querySelector('[data-media-audit]');
 const auditText=el('p','Only named guests, interviews and attributable segments are indexed. Mentions, campaign ads and floor footage are not guest appearances. A posting date is labeled when the airtime is unavailable.');
 add(audit,auditText);
 if(mode==='district'&&roster?.bioguide){
  const dossier=el('a','Open this member’s full dossier ↗');
  dossier.href='politics-members.html?member='+encodeURIComponent(roster.bioguide);
  add(audit,add(el('p'),dossier));
 }
 const coverage=Object.entries(data.collector_health||{}).filter(([key])=>key!=='clerk');
 if(coverage.length){
  const healthy=coverage.filter(([,state])=>state==='checked').length;
  add(audit,el('p',healthy+' of '+coverage.length+' automated source endpoints were reached on the latest run. This is not a census of local stations.'));
 }
 if(data.roster_verified)add(audit,el('p','House Clerk roster checked '+displayed(data.roster_verified)+'.'));
 if(data.booking_checked||data.automated_booking_checked){
  const last=[data.booking_checked,data.automated_booking_checked].filter(Boolean).sort().at(-1);
  add(audit,el('p','Selected booking sources checked '+displayed(last)+'. Not every outlet publishes its guest plans.'));
 }
 const sourceList=el('ul');
 for(const s of data.sources||[]){
  if(s.district&&s.district!==id)continue;
  add(sourceList,add(el('li'),link(s.name,s.url)));
 }
 add(audit,sourceList);
 controls.addEventListener('input',()=>{limit=mode==='district'?8:12;draw();});
 function jumpToRecording(){
  const key=recordingID(location.hash);
  if(!key)return;
  const index=groups(baseRows).archive.findIndex(r=>r.id===key);
  if(index<0)return;
  if(!document.getElementById('onair-'+key)){
   if(search)search.value='';
   medium.value='';reach.value='';
   limit=Math.max(limit,index+1);draw();
  }
  requestAnimationFrame(()=>document.getElementById('onair-'+key)?.scrollIntoView({block:'start'}));
 }
 more.addEventListener('click',()=>{limit+=12;draw();});draw();
 window.addEventListener('hashchange',jumpToRecording);jumpToRecording();
}
const host=document.querySelector('[data-house-media]');
if(host)fetch('data/politics-house-media.json',{cache:'no-cache'}).then(r=>{
 if(!r.ok)throw new Error('desk data unavailable');return r.json();
}).then(data=>{
 if(data.schema!==1)throw new Error('unrecognized media edition');app(host,data);
}).catch(()=>{host.querySelector('[data-media-status]').textContent='The media index could not be loaded. This does not mean there are no appearances.';});
})();
