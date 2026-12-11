/* POLITICAL LIFE & TIMES / DISTRICT SERVICE DESK.
 * District-specific reported news and survey observations, then accountable
 * official result and the seated member's voting record. Never imply a winner
 * from a date, market, poll, historical margin, or an unverified call.
 */
(function(){"use strict";
const $=id=>document.getElementById(id);
const E=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined&&txt!==null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
const fmt=n=>Number(n).toLocaleString("en-US");
const dt=x=>{const t=new Date(x);return Number.isFinite(t.getTime())?t:null};
const format=x=>{const v=dt(x);return v?v.toLocaleDateString("en-US",{timeZone:"America/New_York",year:"numeric",month:"short",day:"numeric"}):"date unavailable"};
const good=u=>typeof u==="string"&&u.startsWith("https://");
const A=(label,url)=>{const a=E("a",label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a};
function localClock(){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
 const get=k=>parts.find(p=>p.type===k)?.value||"00";
 return {day:get("year")+"-"+get("month")+"-"+get("day"),hour:Number(get("hour"))};
}
const isoLocal=()=>localClock().day;
const electionClosed=()=>{const t=localClock();return t.day>"2026-11-03"||(t.day==="2026-11-03"&&t.hour>=21)};
const newsScopes={local:"Local",state:"Statewide",national:"National",official:"Official release",unclassified:"Reach not classified"};
const matchLabels={named_2026_district:"District named in headline",state_at_large_seat:"At-large seat named in headline",
 verified_current_house_member:"Current House member named in headline",
 verified_2026_ballot_candidate:"State-listed candidate named in headline",official_house_release:"Official House release",editor_verified_house_member:"Member’s district connection verified",verified_district_geography:"Regional connection verified"};
const checkClock=x=>{const v=dt(x);return v?v.toLocaleString("en-US",{timeZone:"America/New_York",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}):"not recorded"};
function news(d,host,phase){
 const maxDays=35*24*60*60*1000;
 const articles=Array.isArray(d?.articles)?d.articles.filter(x=>x&&good(x.url)&&x.title&&x.source&&dt(x.published_at)&&
  Date.now()-Number(dt(x.published_at))<=maxDays&&Number(dt(x.published_at))-Date.now()<=2*3600000):[];
 articles.sort((a,b)=>new Date(b.published_at)-new Date(a.published_at));
 host.replaceChildren();
 host.classList.toggle("desk-has-no-news",articles.length===0);
 const serviceHost=$("district-service-desk");
 if(serviceHost)serviceHost.classList.toggle("district-news-empty",articles.length===0);
 const intro=E("div",null,"desk-intro");
 intro.append(E("span",phase==="campaign"?"DISTRICT DESK / CAMPAIGN EDITION":"DISTRICT DESK / CONTINUING COVERAGE","desk-kicker"),
  E("h3","What's happening in the district"),
  E("p","Original headlines and source links. National coverage appears here only when the district connection can be verified."));
 const toAir=E("a","TV, radio and podcasts ↓","desk-local-guide-link");
 toAir.href="#district-on-air";intro.append(toAir);host.append(intro);
 const reachOf=row=>Object.hasOwn(newsScopes,row.scope)?row.scope:"unclassified";
 const controls=E("div",null,"desk-wire-controls");
 const reach=E("select");reach.setAttribute("aria-label","Filter publisher reach");
 const headOption=E("option","All coverage");headOption.value="";reach.append(headOption);
 for(const [scope,label] of Object.entries(newsScopes)){
  const count=articles.filter(x=>reachOf(x)===scope).length;
  const option=E("option",label+" ("+count+")");option.value=scope;reach.append(option);
 }
 const reachLabel=E("label","Publisher reach");reachLabel.append(reach);
 const search=E("input");search.type="search";search.placeholder="Headline or outlet";
 search.setAttribute("aria-label","Search this district's headlines");
 const query=E("label","Search");query.append(search);
 controls.append(reachLabel,query);
 const found=E("p",null,"desk-attribution");found.setAttribute("role","status");
 const shelf=E("div",null,"desk-wire-stories");
 const more=E("button","Show more headlines ↓","desk-wire-more");more.type="button";
 host.append(controls,found,shelf,more);
 const source=d?.publisher_sources_checked_at;
 const checked=d?.news_checked_at;
 const recentError=Boolean(d?.last_attempt_error);
 const stale=checked&&Date.now()-Number(dt(checked))>30*3600000;
 const footer=E("details",null,"desk-wire-sources");
 footer.append(E("summary","Source coverage and update times"),
  E("p","District search last succeeded: "+checkClock(checked)+". Direct publisher feeds last reached: "+checkClock(source)+
  (source&&d.publisher_feeds_checked?" ("+d.publisher_feeds_checked+" eligible feeds)":"")+"."));
 if(d?.news_attempted_at&&recentError)footer.append(E("p","The latest district-search attempt, "+checkClock(d.news_attempted_at)+", failed. Previously sourced links remain available."));
 footer.append(E("p","Direct publisher links are preferred. Some attributed headlines use a Google News link to the publisher. The desk retains recent results and does not infer coverage from the publisher’s location alone."));
 const available=Object.entries(d?.publisher_feed_health||{}).filter(([,x])=>x.state===d?.district_id?.slice(0,2)&&x.name);
 if(available.length){
  footer.append(E("p","Direct state and local feeds monitored for this seat:"));
  const list=E("ul");
  for(const [url,feed] of available){
   if(!good(url))continue;
   const li=E("li");li.append(A(feed.name+" · RSS feed ↗",url));list.append(li);
  }footer.append(list);
 }
 if(d?.district_id==="IA-01")footer.append(A("Iowa Public Radio · Iowa politics ↗","https://www.iowapublicradio.org/iowa-politics"));
 if(recentError||stale||d?.feed_unavailable)host.append(E("p",d?.feed_unavailable?
  "The latest district news file could not be loaded. This is not evidence that nothing happened.":
  "The last district search may be stale. Displaying the most recent links on file.","desk-wire-stale"));
 host.append(footer);
 let cap=8;
 function render(){
  const term=search.value.toLowerCase().trim();
  const visible=articles.filter(x=>(!reach.value||reachOf(x)===reach.value)&&(!term||[x.title,x.source].join(" ").toLowerCase().includes(term)));
  found.textContent=visible.length+" recent "+(visible.length===1?"headline":"headlines");
  shelf.replaceChildren();
  if(!visible.length){
   shelf.append(E("p",articles.length?"No headlines match these filters.":d?.feed_unavailable?
    "District-specific articles are unavailable while the news file reconnects.":
    "No verified headlines were found in the recent sources checked. This does not mean there was no district news.","desk-empty"));
   more.hidden=true;return;
  }
  for(const [i,row] of visible.slice(0,cap).entries()){
   const story=E("article",null,i===0?"desk-lead-story":"desk-news-row");
   const reachKey=reachOf(row);
   const meta=E("div",null,"desk-wire-meta");
   meta.append(E("span",newsScopes[reachKey],"desk-wire-scope desk-wire-"+reachKey),E("span",row.source+" · "+format(row.published_at)));
   const external=A(row.title,row.url);
   const match=(matchLabels[row.match_reason]||"District community source")+(row.geography?" · "+row.geography:"");
   const direct=row.source_kind==="publisher"||(row.source_kind!=="discovery"&&!row.url.includes("news.google.com/"));
   story.append(meta,external,E("small",match+" · "+(direct?"Publisher link":"Publisher via Google News"),"desk-match-reason"));
   shelf.append(story);
  }
  more.hidden=visible.length<=cap;
 }
 controls.addEventListener("input",()=>{cap=8;render()});
 more.addEventListener("click",()=>{cap+=8;render()});
 controls.hidden=!articles.length;
 render();
}
function polls(d,atlas,host,phase){
 host.replaceChildren();
 const header=E("div",null,"desk-intro");
 header.append(E("span","THE SURVEY FILE / NOT AN ELECTION FORECAST","desk-kicker"),
 E("h3",phase==="campaign"?"What the district polls say":"The 2026 campaign polls, archived"),
 E("p","Each entry is one publicly reported survey. Field dates, sample and sponsor matter. Polls are not actual votes; an update timestamp is not the date interviews occurred."));
 host.append(header);
 let rows=d?.polls||[];
 if(!rows.length){
  const r=atlas?.district_specific_2026_polls||[];
  rows=r.filter(x=>x.question_type==="named_house").map(x=>({
   id:x.id,pollster:x.pollster,start:x.start_date,end:x.end_date,
   n:x.sample_size,population:x.population,sponsor:x.sponsor||"Not reported",
   tier:x.source_tier||"Source not verified",url:x.source_url,results:x.candidates?.map(c=>({name:c.name,party:c.party,pct:c.pct}))||[]
  }));
 }
 rows=[...rows].filter(x=>x&&x.pollster&&good(x.url)&&dt(x.end)).sort((a,b)=>new Date(b.end)-new Date(a.end));
 if(!rows.length){host.append(E("p","No independently documented, district-specific poll is available in this data ledger. This is not evidence that no poll exists.","desk-empty"));return}
 for(const p of rows.slice(0,10)){
  const el=E("article",null,"desk-poll");
  const top=E("div",null,"desk-poll-head");
  top.append(E("h4",p.pollster),E("span",format(p.start)+" – "+format(p.end),"desk-poll-dates"));
  el.append(top);
  const method=E("p","n="+(Number.isFinite(p.n)?fmt(p.n):"not provided")+" · "+(p.population||"Population not reported")+" · Sponsor: "+(p.sponsor||"not verified"),"desk-poll-method");
  el.append(method);
  const bars=E("div",null,"desk-poll-bars");
  for(const entry of (p.results||[])){
   if(typeof entry.pct!=="number"||entry.pct<0||entry.pct>100)continue;
   const row=E("div",null,"desk-poll-choice");
   row.append(E("span",entry.name,"desk-poll-name"));
   const track=E("span",null,"desk-poll-track");
   const fill=E("span",null,"desk-poll-fill");
   fill.style.width=entry.pct+"%";
   fill.classList.add((entry.party==="D"||entry.party==="DEM")?"party-d":(entry.party==="R"||entry.party==="REP")?"party-r":"party-i");
   track.append(fill);row.append(track,E("strong",entry.pct.toFixed(0)+"%"));bars.append(row);
  }
  el.append(bars,E("p",p.tier||"Original survey report not independently verified","desk-poll-caution"));
  el.append(A("Read survey source and methodology ↗",p.url));host.append(el);
 }
 const foot=E("p","Last source check: "+(d?.polls_checked_at?format(d.polls_checked_at):"not recorded")+". The original source is the authority for new releases; records here change only with sourced evidence.","desk-attribution");
 foot.append(A("Compare newly published IA-01 polls ↗","https://www.270towin.com/2026-house-polls/iowa/district-1"));
 host.append(foot);
}
function record(d,host){
 host.replaceChildren();
 const e=d?.election||{},rep=d?.representation||{};
 const today=isoLocal();
 const after=electionClosed();
 const top=E("div",null,"desk-intro");
 top.append(E("span","OFFICIAL RECORD / VERIFY, DON'T INFER","desk-kicker"),
 E("h3",after?"Election results and the representative":"Who's representing the district now?"));
 host.append(top);
 const summary=E("div",null,"desk-result-status");
 if(e.certified&&e.winner&&e.certified_at){
  summary.append(E("strong","CERTIFIED 2026 HOUSE RESULT"),E("p",e.winner+" · certified "+format(e.certified_at)));
  if(e.totals&&typeof e.totals==="object"){
   for(const [k,v] of Object.entries(e.totals)){
    if(!Number.isFinite(v))continue;summary.append(E("p",k+": "+fmt(v)));
   }
  }
 }else{
  summary.append(E("strong",after?"2026 OFFICIAL RETURN NOT YET VERIFIED":"ELECTION / NOVEMBER 3, 2026"),
   E("p",after?"This desk is in post-election mode. No winner is displayed until an independently verified official return is recorded.":"The campaign and current representative are shown separately. Voting history and polls cannot determine who wins."));
 }
 if(good(e.official_source))summary.append(A("Iowa Secretary of State · official returns ↗",e.official_source));
 host.append(summary);
 const current=rep.current_119th;
 if(!current){host.append(E("p","An official representative record has not been linked to this district.","desk-empty"));return}
 const serving=(today>="2027-01-03"&&e.certified&&rep.new_120th?.bioguide)?
 rep.new_120th:current;
 const old=serving===current;
 const who=E("section",null,"desk-member");
 who.append(E("span",old?"119TH CONGRESS / 2025–2026 RECORD":"120TH CONGRESS / 2027–2028 RECORD","desk-kicker"),
  E("h4",serving.name),E("p",(serving.party||"")+" · "+(old&&today>="2027-01-03"?"Former representative; successor has not been verified for this record":"Member matched to recorded congressional identity")));
 if(good(serving.profile))who.append(A("Official House Clerk member profile ↗",serving.profile));
 if(good(serving.bills))who.append(A("Congress.gov · sponsored legislation and actions ↗",serving.bills));
 if(good(serving.rollcalls))who.append(A("U.S. House Clerk · roll-call vote records ↗",serving.rollcalls));
 const votes=old?rep.votes||[]:rep.new_120th?.votes||[];
 who.append(E("h5","Recorded House floor positions"));
 if(votes.length){
  const list=E("div",null,"desk-vote-list");
  for(const v of votes.slice(0,15)){
   if(!v.title||!good(v.url))continue;
   const item=E("article",null,"desk-vote");
   item.append(E("strong",v.position||"Position not parsed","desk-vote-choice"),A(v.title,v.url),
    E("span",format(v.when)+(v.reference?" · "+v.reference:""),"desk-vote-date"));list.append(item);
  }who.append(list);
 }else{
  who.append(E("p","No authenticated individual vote entries have been imported yet. Follow the House Clerk for original roll calls; no voting position is guessed.","desk-empty"));
 }
 const votesCheck=rep.votes_checked_at;
 if(votesCheck)who.append(E("p","Member-feed checked "+format(votesCheck)+". Positions are from the published roll-call record, not campaign statements.","desk-attribution"));
 host.append(who);
}
async function init(){
 const id=(new URLSearchParams(location.search).get("district")||"").toUpperCase();
 if(!/^[A-Z]{2}-\d{2}$/.test(id)||!$("district-service-desk"))return;
 const root=$("district-service-desk"),note=$("desk-edition-status");
 try{
  const [r1,r2]=await Promise.all(["data/politics-district-desk.json","politics-house-atlas.json"].map(async x=>{
   const r=await fetch(x,{cache:"no-cache"});if(!r.ok)throw Error("Not available: "+x);return r.json();
  }));
  const d=r1.districts?.[id],district=r2.districts?.find(x=>x.id===id);
  if(!district)throw Error("District not in congressional ledger");
  // Nationwide publisher-linked news lives in its own ledger so it never
  // overwrites IA-01's surveyed polls or verified congressional roll calls.
  const fresh=await fetch("data/politics-district-news.json",{cache:"no-cache"})
    .then(x=>x.ok?x.json():null).catch(()=>null);
  const latest=fresh?.districts?.[id];
  const combined=[...(d?.articles||[]),...(latest?.articles||[])];
  const seen=new Set(),unique=[];
  for(const story of combined.sort((a,b)=>new Date(b.published_at)-new Date(a.published_at))){
    const key=String(story.title||"").toLowerCase().replace(/[^a-z0-9]/g,"");
    if(key&&!seen.has(key)){seen.add(key);unique.push(story);}
  }
  const newsEntry={...(d||{}),district_id:id,articles:unique.slice(0,20),
    news_checked_at:latest?.news_checked_at||d?.news_checked_at||d?.news_updated_at,
    news_attempted_at:latest?.news_attempted_at,last_attempt_error:latest?.last_attempt_error,
    publisher_sources_checked_at:latest?.publisher_sources_checked_at,publisher_feeds_checked:latest?.publisher_feeds_checked,publisher_feed_health:fresh?.publisher_feed_health,
    feed_unavailable:fresh===null};
  // Optional regional profiles reuse this snapshot and don't reload the
 // nationwide wire. The stored value also covers the delayed-profile case.
 const districtFeed={seat:id,articles:latest?.articles||[],checked:latest?.publisher_sources_checked_at};
 window.PoliticsDistrictNewsSnapshot=districtFeed;
 window.dispatchEvent(new CustomEvent("politics:district-news", {detail:districtFeed}));
 const state=(d?.election?.certified&&d.election.winner)?"certified":electionClosed()?"after":"campaign";
  document.body.dataset.districtEdition=state;
  if(note)note.textContent=state==="campaign"?"ELECTION 2026 / CAMPAIGN & SOURCED EVIDENCE":
   state==="certified"?"CERTIFIED ELECTION / REPRESENTATION & ACCOUNTABILITY":
   "POST-ELECTION / OFFICIAL RESULTS CHECK IN PROGRESS";
  news(newsEntry,$("desk-local-news"),state);
  polls(d,district,$("desk-local-polls"),state);
  record(d,$("desk-local-record"));
  // The graphic modules are drawn from the same source ledger as the text,
  // not another copy with invented polling averages or county swings.
  if(window.PoliticsDistrictGraphics){
    window.PoliticsDistrictGraphics.pollVisual(d,$("desk-local-polls"));
    window.PoliticsDistrictGraphics.representative(d,$("desk-local-record"),state);
  }
  // After election, congressional record becomes the leading tab. The
  // three sections remain accessible without losing campaign archives.
  const selectors=[...root.querySelectorAll("[data-desk-view]")];
  const panels={news:$("desk-local-news"),polls:$("desk-local-polls"),record:$("desk-local-record")};
  function choose(which){
   for(const button of selectors){const active=button.dataset.deskView===which;
    button.setAttribute("aria-pressed",active?"true":"false");button.classList.toggle("is-current",active);}
   for(const [name,panel] of Object.entries(panels))if(panel)panel.hidden=name!==which;
  }
  for(const button of selectors)button.addEventListener("click",()=>choose(button.dataset.deskView));
  choose(location.hash==="#desk-local-record"?"record":location.hash==="#desk-local-polls"?"polls":"news");
  // Once Iowa polls close, the district and governing record supersede the
  // campaign landing page. Make the campaign material explicitly archival.
  const archive=$("desk-campaign-archive-toggle");
  if(archive&&state!=="campaign"){
   archive.hidden=false;archive.setAttribute("aria-expanded","false");
   archive.addEventListener("click",()=>{
    const open=document.body.classList.toggle("show-district-campaign-archive");
    archive.setAttribute("aria-expanded",open?"true":"false");
    archive.textContent=open?"Hide 2026 campaign materials ↑":"View archived 2026 campaign materials ↓";
   });
  }
 }catch(error){if(note)note.textContent="DISTRICT SOURCE DESK UNAVAILABLE · THE VERIFIED LOCAL FIELD GUIDE REMAINS BELOW";console.warn("District wire:",error);}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();