(() => {
  "use strict";
  const params = new URLSearchParams(location.search);
  const surface = document.querySelector("#congress-member-archive,[data-member-record-embed]");
  if (!surface) return;
  const version = "20261210";
  const incomingView = params.get("congress") === "120";
  const dossierVersion = "20261210-dossiers";
  const lookup = (d,id) => d.dossiers?.profiles?.[id];
  const memberKey = value => /^[A-Z][0-9]{6}$/i.test(value) ? value.toUpperCase() : value.toLowerCase();
  const partyName = {D:"Democratic", R:"Republican", I:"Independent", L:"Libertarian"};
  const esc = (s="") => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const clean = (s="") => String(s).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase();
  const memberUrl = (m,upcoming=false) => `politics-members.html?member=${encodeURIComponent(m)}${upcoming?"&congress=120":""}`;
  const memberIndex = (chamber="",state="",sort="",upcoming=false) => {
    const p = new URLSearchParams();
    if (chamber) p.set("chamber",chamber);
    if (state) p.set("state",state);
    if (sort) p.set("sort",sort);
    if (upcoming) p.set("congress","120");
    return "politics-members.html" + (p.size ? "?" + p : "");
  };
  const clerk = "https://clerk.house.gov/Members";
  const senate = "https://www.senate.gov/senators/";
  const date = s => /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(s+"T12:00:00Z")) : "not dated";
  const a = (href,label,cls="") => `<a class="${esc(cls)}" href="${esc(href)}">${esc(label)}</a>`;
  const hostIs = (value, valid) => {
    try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && valid(u.hostname); }
    catch { return false; }
  };
  const congress = (id, facet, term) => {
    const keys = {};
    if (facet) keys.sponsorship = facet;
    if (term) keys.congress = String(term);
    const query = Object.keys(keys).length ? `?q=${encodeURIComponent(JSON.stringify(keys))}` : "";
    return `https://www.congress.gov/member/${encodeURIComponent(id)}${query}`;
  };
  const place = (m,d) => `${d.states[m.state] || m.state}${m.role === "Senator" ? " · "+m.class : " · "+m.seat}`;
  const officials = m => m.chamber === "house" ? `https://clerk.house.gov/members/${m.id}` :
      hostIs(m.website, host => host.endsWith(".senate.gov")) ? m.website : senate;
  const validPerson = m => Boolean(m && /^[A-Z][0-9]{6}$|^elect-(?:h|s)-[0-9]+$|^elect-d-[a-z]{2}$/.test(m.id || ""));
  const realId = m => m && /^[A-Z][0-9]{6}$/.test(m.bioguide || m.id || "") ? (m.bioguide || m.id) : "";
  const officialOtherElections = "https://www.fec.gov/introduction-campaign-finance/election-results-and-voting-information/";
  const fmtChamber = c => c === "house" ? "House" : "Senate";
  const party = m => partyName[m.party] || m.party;
  const details = (m,upcoming=false) => a(memberUrl(m.id,upcoming),m.name,"member-person");
  const chip = (value, variant="") => `<span class="member-chip ${esc(variant)}">${esc(value)}</span>`;
  const govInfo = "https://www.govinfo.gov/app/collection/CREC";
  const noMember = `<p>There is no current member file at this address. Check the roster or open the official chamber directories.</p><div class="member-actions">${a(memberIndex(),"Browse members","member-button")}${a(clerk,"House Clerk")}${a(senate,"U.S. Senate")}</div>`;
  const header = (k,h,p) => `<header class="member-hero"><p class="member-kicker">${esc(k)}</p><h1>${esc(h)}</h1><p>${p}</p></header>`;

  const labels = {
    sitting:"Currently serving", vacant:"Vacant", continuing:"Continuing term", returning:"Returning winner",
    elect:"Member-elect", projected:"Race called", runoff:"Runoff pending", unresolved:"Result unresolved",
  };
  const electionLabels = {
    "ap-certified":"Certified, as reported by AP", "certified":"Certified official return", "called":"Race called; certification not verified here",
    runoff:"Runoff pending; no winner", unresolved:"No verified winner",
  };
  const rosterLabel = m => m.status==="elect" && m.chamber==="senate" ? "Senator-elect" : labels[m.status] || labels.sitting;
  const renderLinks = (d,chamber,state,sort) => `<nav class="member-editions" aria-label="Congressional rosters">
    <a href="${esc(memberIndex(chamber,state,sort,false))}" ${!incomingView?'aria-current="page"':""}><span>Serving now</span><strong>119th Congress</strong></a>
    <a href="${esc(memberIndex(chamber,state,sort,true))}" ${incomingView?'aria-current="page"':""}><span>Election and continuing seats</span><strong>Incoming 120th</strong></a>
    </nav>`;
  const rowElection = (d,m) => d.dossiers?.elections?.[m.election_key];
  const integer = n => Number.isInteger(n) ? n.toLocaleString("en-US") : "—";
  const percent = n => Number.isFinite(n) ? n.toLocaleString("en-US",{maximumFractionDigits:2})+"%" : "—";
  const voteHistoryHref=(id,chamber) => `politics-vote-history.html?member=${encodeURIComponent(id)}&chamber=${encodeURIComponent(chamber)}`;
  const promisesHref=m => `politics-campaign-promises.html?member=${encodeURIComponent(m.id)}${incomingView?"&congress=120":""}`;
  const promisesSection=m => `<section class="member-section" id="member-promises"><p class="member-kicker">Public commitments</p><h2>Campaign promises and follow-through</h2><p>Open the public source file to compare documented commitments with specific actions. Unaudited or untestable items are not graded.</p><div class="member-actions">${a(promisesHref(m),"Open commitments and follow-through","member-button")}</div></section>`;
  function contact(d,m) {
    const current = incomingView ? d.dossiers?.current?.[lookup(d,m.id)?.current_seat] : m;
    if (!current?.id) return incomingView ? '<div class="member-office-contact"><p>A congressional office contact is not listed until this person is on a serving roster.</p></div>' : "";
    const phone = /^\+1[0-9]{10}$/.test(current.phone || "") ? current.phone : "";
    const form = portraitValid(current.contact_form) ? current.contact_form : officials(current);
    const email = /^[\w.+-]+@[\w.\-]+\.gov$/i.test(current.office_email || "") ? current.office_email : "";
    return `<div class="member-office-contact"><p class="member-kicker">${incomingView?"Serving office · 119th Congress":"Public congressional office"}</p><div class="member-actions">
      ${phone ? a(`tel:${phone}`,`Call (${phone.slice(2,5)}) ${phone.slice(5,8)}-${phone.slice(8)}`,"member-button"):""}
      ${email ? a(`mailto:${email}`,"Email office","member-button") + a(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`,"Compose in Gmail") :
        a(form,current.chamber==="senate" && current.contact_form?"Official email/contact form":"Official office contact","member-button")}
    </div></div>`;
  }
  const districtHref = m => `politics-house-district.html?district=${encodeURIComponent(m.seat)}`;
  const portraitValid = value => hostIs(value, h=>Boolean(h));
  function portrait(d,m,large=false) {
    const p=lookup(d,m.id)?.portrait;
    const initials = String(m.name || "").trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("");
    return `<figure class="member-portrait ${large?"member-portrait-large":""}"${large?"":' aria-hidden="true"'}><span class="member-monogram" aria-hidden="true">${esc(initials)}</span>${p && portraitValid(p.url) ? `<img ${large?'fetchpriority="high"':'loading="lazy"'} decoding="async" src="${esc(p.url)}" ${portraitValid(p.fallback) ? `data-fallback="${esc(p.fallback)}"` : ""} alt="${large?esc("Public portrait of "+m.name):""}">` : ""}${large? `<figcaption>${p && portraitValid(p.source)?a(p.source,p.credit || "Portrait source"):"Verified portrait not yet available"}</figcaption>`:""}</figure>`;
  }
  document.addEventListener("error", e=>{
    const img=e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest(".member-portrait")) return;
    if (img.dataset.fallback && portraitValid(img.dataset.fallback)) {
      img.src=img.dataset.fallback;
      img.removeAttribute("data-fallback");
      return;
    }
    const caption=img.parentElement?.querySelector("figcaption");
    if(caption)caption.textContent="Verified portrait not available";
    img.remove();
  }, true);
  const scopeLinks = (d,m,sort="") => {
    const profile = lookup(d,m.id);
    const other = profile && (incomingView?profile.current_seat:profile.incoming_seat);
    return `<nav class="member-actions member-profile-editions" aria-label="Compare this member across Congresses">
      ${a(memberIndex(m.chamber,m.state,sort,incomingView),incomingView?"Back to incoming roster":"Back to current roster")}
      ${other ? a(memberUrl(m.id,!incomingView),incomingView?"View current term":"View incoming term","member-button") : ""}
      ${m.chamber==="house" && m.role==="Representative" ? a(districtHref(m),"District page") : ""}
      </nav>`;
  };
  function electionSection(d,m) {
    const e=rowElection(d,m), prior=lookup(d,m.id)?.prior_election;
    const own=e?.candidates.find(c=>c.candidate_id===m.election_2026_candidate);
    const candidates=(e?.candidates || []).slice().sort((a,b)=> Number(b.winner)-Number(a.winner)||(b.votes ?? -1)-(a.votes ?? -1));
    return `<section class="member-section" id="member-elections" aria-labelledby="member-elections-title">
        <p class="member-kicker">Election record</p><h2 id="member-elections-title">${e?"2026 election results":"Election documents"}</h2>
        ${e ? `<div class="member-election-status"><strong>${esc(electionLabels[e.status] || e.status)}</strong><span>${date(e.date)} · ${esc(e.stage)}${e.runoff_date ? ` · Runoff: ${date(e.runoff_date)}` : ""}</span></div>
         ${own ? `<div class="member-metrics"><div><span>Votes for this member</span><strong>${integer(own.votes)}</strong></div><div><span>Share of reported votes</span><strong>${percent(own.share)}</strong></div><div><span>Outcome</span><strong>${own.winner?"Winner":e.status==="runoff"?"Runoff pending":"Not the winner"}</strong></div></div>` : `<p>No verified 2026 candidate entry for this member. The table is the ${m.chamber==="house"?"district’s":"Senate seat’s"} result, not this member’s own.</p>`}
         <table class="member-election-table"><caption>Reported candidates and votes</caption><thead><tr><th scope="col">Candidate</th><th scope="col">Votes</th><th scope="col">Share</th></tr></thead>
          <tbody>${candidates.map(c=>`<tr${c.winner?' data-result-winner="true"':""}><th scope="row">${esc(c.name)} ${c.party && c.party!=="?" ? `<span>${esc(c.party)}</span>` : ""}${c.winner?" <small>Winner</small>":""}</th><td>${integer(c.votes)}</td><td>${percent(c.share)}</td></tr>`).join("")}</tbody></table>
         <div class="member-actions">${portraitValid(e.source)?a(e.source,e.source_name,"member-button"):""}${portraitValid(e.official)?a(e.official,e.official_name||"State election office"):""} ${portraitValid(e.runoff_notice)?a(e.runoff_notice,"Official runoff notice"):""}</div>
         <p class="member-fineprint">${e.status==="ap-certified"?"AP flags this result as certified. Follow the source for the reported totals.":e.status==="called"?"A reported race call is not a state certification or a sworn seat.":e.status==="runoff"?"November returns selected runoff contenders; they did not elect this member.":""} ${e.vote_note ? esc(e.vote_note) : ""} ${m.chamber==="house" && m.role==="Representative" ? "Current and incoming districts can have different boundaries." : ""}</p>`:`<p>${m.chamber==="senate" && m.status==="continuing"?"This Senate seat was not on the 2026 ballot. The existing term carries into the incoming Congress.":"No verified 2026 election return is attached to this record."}</p>`}
         ${prior ? `<details class="member-prior-election"><summary>${prior.year} election ${Number.isFinite(prior.votes)?"result":"archive for this seat"}</summary><p>${Number.isFinite(prior.votes)?`${esc(prior.name)} · ${integer(prior.votes)} votes · ${percent(prior.share)}${prior.prior_boundaries?" · prior district boundaries":""}.`:"Use the official return to check the election for this seat; this link alone does not establish this member was on the ballot."}</p><p>${portraitValid(prior.source)?a(prior.source,prior.source_name):""} ${portraitValid(prior.official)?a(prior.official,"Official election statistics"):""}</p></details>`:""}
         <p>${a(officialOtherElections,"Federal Election Commission election archives")}</p>
      </section>`;
  }
  function serviceSection(d,m) {
    const profile=lookup(d,m.id), service=profile?.service, id=realId(m);
    const serviceState = d.dossiers?.current?.[profile?.current_seat];
    const period=service?.periods || [];
    const years = Number.isFinite(service?.days) ? (service.days/365.2425).toFixed(1) : "";
    const localInfo = m.chamber==="house" && m.role==="Representative" ? a(districtHref(m),"Open district news, elections and media","member-button") : m.chamber==="senate" ? a(memberIndex("house",m.state),"Explore House districts in this state") : "";
    return `<section class="member-section" id="member-service" aria-labelledby="member-service-title">
      <p class="member-kicker">Biography and public service</p><h2 id="member-service-title">Congressional service</h2>
      ${period.length ? `<div class="member-metrics"><div><span>First federal service began</span><strong>${date(period[0].start)}</strong></div><div><span>${service.limited?"Indexed service":"Total time served"}</span><strong>${years} yrs</strong></div>${serviceState?.term_sworn?`<div><span>Current House oath</span><strong>${date(serviceState.term_sworn)}</strong></div>`:""}</div>
      <ol class="member-service-list">${period.map(t=>`<li><strong>${esc(fmtChamber(t.chamber))} · ${esc(t.chamber==="senate"?`${t.state}, class ${t.seat}`:`${t.state}-${String(t.seat).padStart(2,"0")}`)}</strong><span>${date(t.start)} to ${t.end>d.dossiers.generated?"present":date(t.end)}</span></li>`).join("")}</ol>
      <p class="member-fineprint">Completed service through ${date(d.dossiers.generated)}. Service ranges indexed by ${a(d.dossiers.sources.service,"United States Congress Legislators")}; official biography linked below.</p>`
      : `<p>No prior federal service is indexed for this person. A new term does not count as active service until the chamber recognizes the member.</p>`}
      <div class="member-actions">${id ? a(`https://bioguide.congress.gov/search/bio/${id}`,"Official Biographical Directory") : ""}${portraitValid(profile?.portrait?.licenseUrl)?a(profile.portrait.licenseUrl,`Portrait license: ${profile.portrait.license||"use terms"}`):""}${portraitValid(m.elect_source)?a(m.elect_source,"Official senators-elect directory"):""}${localInfo}</div></section>`;
  }
  function profileHero(d,m) {
    const source = incomingView? "Incoming 120th Congress" : "119th Congress · serving now";
    const state = d.dossiers?.current?.[lookup(d,m.id)?.current_seat];
    const e=rowElection(d,m);
    return `<header class="member-hero member-dossier-hero">
      ${portrait(d,m,true)}
      <div><p class="member-kicker">${esc(fmtChamber(m.chamber))} / ${source}</p>
      <h1>${esc(m.name)}</h1>
      <div class="member-profile-badges">${chip( rosterLabel(m), m.status==="projected"?"member-vacant":"member-office-status")} ${chip(place(m,d))} ${m.role!=="Representative"&&m.role!=="Senator"?chip(m.role):""} ${chip(party(m),"member-party-"+String(m.party).toLowerCase())}</div>
      ${incomingView ? `<p>${state ? `Currently serving in the ${esc(fmtChamber(state.chamber))} (${esc(place(state,d))}). `: ""}${m.status==="continuing"?"The existing term continues into the 120th Congress.":"The election result shown is for the incoming term, not proof of a new oath of office."}${e?.status==="called"?" State certification is not verified here.":""}</p>` : ""}
      </div></header>`;
  }
  function namedMeasure(value) {
    const codes={hr:"H.R.",s:"S.",hjres:"H.J.Res.",sjres:"S.J.Res.",hconres:"H.Con.Res.",sconres:"S.Con.Res.",hres:"H.Res.",sres:"S.Res."};
    const m=String(value||"").match(/^\d+-(hr|s|hjres|sjres|hconres|sconres|hres|sres)-(\d+)$/);
    return m ? codes[m[1]]+" "+m[2]:String(value||"");
  }
  async function highlightLegislation(d,id) {
    const panel=surface.querySelector("#member-enacted-summary");
    if(!panel || !/^[A-Z][0-9]{6}$/.test(id)) return;
    try {
      const res=await Promise.all([
        get(`data/politics-legislation/${d.congress}/index.json`),
        get(`data/politics-legislation/${d.congress}/member-${id[0]}.json`),
      ]);
      const participation=res[1][id]||{};
      const validLaw=(law)=>/^\d+-\d+$/.test(law);
      const laws=Object.entries(res[0].laws||{}).filter(([law,item])=>validLaw(law) && item[3] && [1,2].includes(participation[item[0]]));
      const primary=laws.filter(([,item])=>participation[item[0]]===1);
      const separate=Object.values(participation).reduce((out,code)=>{
        if(code===1) out[0]++; else if(code===2) out[1]++;
        return out;
      },[0,0]);
      const display=[...laws].sort(([,a],[,b])=>participation[a[0]]-participation[b[0]] || String(b[2]).localeCompare(a[2])).slice(0,5);
      panel.innerHTML=`<div class="member-metrics member-measure-metrics">
        <a href="politics-legislation.html?member=${id}"><span>Sponsored measures</span><strong>${integer(separate[0])}</strong></a>
        <a href="politics-legislation.html?member=${id}"><span>Cosponsored measures</span><strong>${integer(separate[1])}</strong></a>
        <a href="politics-legislation.html?member=${id}&amp;view=laws"><span>Sponsored laws published</span><strong>${integer(primary.length)}</strong></a>
        <a href="politics-legislation.html?member=${id}&amp;view=laws"><span>Cosponsored laws published</span><strong>${integer(laws.length-primary.length)}</strong></a></div>
        <h3>Measures published as law</h3>
        <p class="member-fineprint">First the laws this member sponsored, then those they cosponsored, newest first within each. Sponsorship is not a floor vote or a measure of impact.</p>
        ${display.length?`<ul class="member-enacted-list">${display.map(([law,[measure,title,day]])=>`<li>
          <p class="member-kicker">${esc(namedMeasure(measure))} · ${participation[measure]===1?"Sponsor":"Cosponsor"} · ${date(day)}</p>
          <h4>${a(`politics-legislation.html?law=${encodeURIComponent(law)}`,title || "Law "+law)}</h4>
          <p class="member-actions">${a(`politics-legislation.html?bill=${encodeURIComponent(measure)}`,"Bill text and actions")} ${a(`politics-legislation.html?law=${encodeURIComponent(law)}`,"Full enacted text")}</p>
        </li>`).join("")}</ul>`:"<p>No published enacted laws tied to this member’s sponsorship or cosponsorship in this Congress are indexed here.</p>"}`;
    } catch {
      panel.textContent="The bill index could not be reached. The complete document links below still work.";
    }
  }

  function incomingProfile(d,m) {
    markChamber(m.chamber);
    const profile=lookup(d,m.id), id=realId(m), current=d.dossiers.current[profile?.current_seat];
    const votesChamber=current?.chamber || m.chamber;
    const priorChambers = [...new Set((profile?.service?.periods||[]).map(t=>t.chamber))];
    const votesWanted=priorChambers.length ? [...new Set([votesChamber,...priorChambers])].filter(c=>priorChambers.includes(c)) : [];
    document.title=`${m.name} · Incoming 120th Congress | Political Life & Times`;
    surface.innerHTML=profileHero(d,m)+scopeLinks(d,m)+contact(d,m)
      +`<nav class="member-jump member-actions" aria-label="Member file navigation">${a("#member-service","Service")}${a("#member-elections","Election")}${a("#member-votes","Voting record")}${a("#member-promises","Campaign promises")}${a("#member-sources","Original sources")}</nav>`
      +serviceSection(d,m)+electionSection(d,m)
      +`${id && priorChambers.length ? `<section class="member-section" id="member-legislation"><h2>Prior congressional legislation</h2><div class="member-actions">${a(`politics-legislation.html?member=${id}`,"Official bill and law files","member-button")} ${a(`politics-legislation.html?member=${id}&view=major`,"Measures that advanced")}</div><div id="member-enacted-summary" aria-live="polite">Loading published laws…</div></section>` : ""}
        <section class="member-section" id="member-votes"><h2>${votesWanted.length?"Prior recorded votes":"Voting record"}</h2>
        <p>${m.status==="continuing"?"This member’s prior votes are available below.":"No votes are attributed to the incoming Congress before it is seated and the member serves."}</p>
        <div class="member-actions">${id && votesWanted.length ? votesWanted.map(c=>a(voteHistoryHref(id,c),`Open full ${fmtChamber(c)} roll calls`,"member-button")).join(""):"<p>No prior federal votes are indexed for this person.</p>"}</div>
        </section>
        ${promisesSection(m)}
        <section class="member-section" id="member-sources"><h2>Original sources</h2><div class="member-source-grid">
         ${id?a(congress(id),"Congress.gov official file","member-source")+a(congress(id,"sponsored"),"Career legislation","member-source"):""}
         ${portraitValid(rowElection(d,m)?.source)?a(rowElection(d,m).source,rowElection(d,m).source_name,"member-source"):""}
         ${a("https://www.house.gov/representatives/find-your-representative","Official current House district lookup","member-source")}
         ${a("https://www.senate.gov/senators/","Official current Senate roster","member-source")}</div>
        </section>`;
    if(id) highlightLegislation(d,id);
  }

  function embedding(d) {
    const kind = surface.dataset.memberRecordEmbed;
    if (kind === "district") {
      const key = String(params.get("district")||"").toUpperCase();
      const office = d.house_offices[key];
      if (!office) { surface.remove(); return; }
      const m = d.members[office.member];
      const locals = Object.values(d.members).filter(v => v.state === office.state && v.chamber === "senate");
      surface.innerHTML = `<p class="member-kicker">The congressional record · ${esc(key)}</p>
        <h2>Currently serving</h2><p class="member-embed-copy">${validPerson(m) ? `${details(m)} <span>· ${esc(party(m))} · ${esc(m.role)}</span>` : `House seat vacant · ${a("https://clerk.house.gov/Members/ViewVacancies","House Clerk vacancy list")}`}</p>
        <div class="member-actions">${validPerson(m) ? a(memberUrl(m.id),"Open member file","member-button")+" "+a(`politics-legislation.html?member=${m.id}`,"Bills & resolutions") : ""}
        ${locals.length ? a(memberIndex("senate",office.state),`Senators from ${d.states[office.state]}`) : a(memberIndex("senate"),"Browse senators")}
        </div><small>House Clerk roster dated ${date(d.roster_dates.house)}. Current service is separate from the election results.</small>`;
      return;
    }
    const state = String(params.get("state")||"").toUpperCase();
    const members = Object.values(d.members).filter(m => validPerson(m) && m.chamber === "senate" && m.state === state);
    if (!d.states[state]) { surface.remove(); return; }
    surface.innerHTML = `<p class="member-kicker">The congressional record</p><h2>${esc(d.states[state])} in the Senate</h2>
      <div class="member-actions">${members.map(m=> a(memberUrl(m.id),`${m.name} · ${m.class}`,"member-button")).join("")}
      ${a(memberIndex("house",state),"House member files")}</div><small>Senate roster checked ${date(d.roster_dates.senate)}.</small>`;
  }

  const compareName = (a,b) => String(a.sort || a.name).localeCompare(String(b.sort || b.name),"en",{sensitivity:"base"})
    || a.name.localeCompare(b.name,"en",{sensitivity:"base"});
  const seatNumber = m => {
    const number = /^([A-Z]{2})-(\d+)$/.exec(m.seat || "");
    return number ? Number(number[2]) : Infinity;
  };
  function compareDistrict(d,a,b) {
    return (d.states[a.state] || a.state).localeCompare(d.states[b.state] || b.state,"en")
      || (Number(b.chamber==="house")-Number(a.chamber==="house"))
      || (seatNumber(a)-seatNumber(b)) || compareName(a,b);
  }

  function markChamber(chamber) {
    if(surface.dataset.memberRecordEmbed)return;
    const nav=document.querySelector(".pol-mast nav");
    if(!nav)return;
    nav.querySelectorAll('a[aria-current="page"]').forEach(a=>a.removeAttribute("aria-current"));
    const href=chamber==="senate" ? 'politics-members.html?chamber=senate' : chamber==="house" ? 'politics-house.html' : "";
    if(href)nav.querySelector('a[href="'+href+'"]')?.setAttribute("aria-current","page");
  }
  function index(d) {
    const people = incomingView ? Object.values(d.dossiers?.incoming || {}).filter(validPerson) : Object.values(d.members).filter(validPerson);
    const houses = people.filter(p=>p.chamber==="house");
    const senators = people.filter(p=>p.chamber==="senate");
    const deputies = houses.filter(p=>p.role!=="Representative");
    const vacancies = Object.values(d.house_offices).filter(o=>!o.member);
    const unresolved = incomingView ? Object.values(d.dossiers?.incoming || {}).filter(m=>!m.id) : [];
    const chamber = ["house","senate"].includes(params.get("chamber")) ? params.get("chamber") : "";
    const state = Object.hasOwn(d.states,params.get("state")) ? params.get("state") : "";
    markChamber(chamber);
    const requestedSort = params.get("sort");
    const chosenSort = chamber === "senate" ? "last-name" :
      ["last-name","district"].includes(requestedSort) ? requestedSort :
      chamber === "house" && state ? "district" : "last-name";
    surface.dataset.congressView = incomingView ? "120" : "119";
    surface.innerHTML = header("Political Life & Times / Congressional dossier desk", incomingView ? "Incoming 120th Congress" : "Congressional Member Files",
      incomingView ? "Follow reported winners and continuing senators before the new Congress convenes. Election calls and certified returns are labeled separately from the official sitting rosters."
        : "Public portraits, federal service, election results, floor votes and full documents for representatives and senators.") +
      renderLinks(d,chamber,state,chosenSort) +
      (!d.dossiers && incomingView ? '<p class="member-unavailable" role="status">The incoming results file was unavailable. The official sitting roster is still available under 119th Congress.</p>' : "") +
      `<div class="member-totals" aria-label="Roster counts">
        <button type="button" data-roster-metric="representative" aria-pressed="false"><strong>${houses.length-deputies.length}</strong><span>${incomingView?"House winners named":"House voting members"}</span></button>
        <button type="button" data-roster-metric="senator" aria-pressed="false"><strong>${senators.length}</strong><span>${incomingView?"Senate seats identified":"Senators"}</span></button>
        <button type="button" data-roster-metric="delegate" aria-pressed="false"><strong>${deputies.length}</strong><span>Delegates / resident commissioner</span></button>
        <button type="button" data-roster-metric="unresolved" aria-pressed="false"><strong>${incomingView?unresolved.length:vacancies.length}</strong><span>${incomingView?"Unresolved incoming seats":"Vacant House seats"}</span></button>
      </div>
      <section class="member-section" aria-labelledby="member-roster-title">
        <h2 id="member-roster-title">Find a member or seat</h2>
        <div class="member-filters">
          <label>Member name, state or district <input type="search" id="member-search" placeholder="Glenn Grothman, Wisconsin or WI-06" autocomplete="off"></label>
          <label>Chamber <select id="member-chamber"><option value="">Both chambers</option><option value="house" ${chamber==="house"?"selected":""}>House</option><option value="senate" ${chamber==="senate"?"selected":""}>Senate</option></select></label>
          <label>State or territory <select id="member-state"><option value="">All places</option>${Object.entries(d.states).sort((a,b)=>a[1].localeCompare(b[1])).map(([code,name])=>`<option value="${esc(code)}" ${state===code?"selected":""}>${esc(name)}</option>`).join("")}</select></label>
          <label>Sort by <select id="member-sort"><option value="last-name" ${chosenSort==="last-name"?"selected":""}>Last name (A–Z)</option><option value="district" ${chosenSort==="district"?"selected":""} ${chamber==="senate"?"disabled":""}>District number</option></select></label>
        </div>
        <p id="member-results-status" role="status"></p>
        <ul class="member-grid" id="member-results"></ul>
        <button type="button" class="member-button" id="member-more">Show more members</button>
      </section>
      <section class="member-section member-notes" aria-labelledby="member-coverage-title">
        <h2 id="member-coverage-title">Roster sources</h2>
        <p>${a(clerk,"Office of the House Clerk")} · ${date(d.roster_dates.house)} · ${a("https://clerk.house.gov/xml/lists/MemberData.xml","Official House dataset")}</p>
        <p>${a(senate,"U.S. Senate roster")} · ${date(d.roster_dates.senate)} · ${a("https://www.senate.gov/general/contact_information/senators_cfm.xml","Official Senate dataset")}</p>
        <p>${incomingView ? `${a("https://apps.npr.org/2026-election-results/","Associated Press returns via NPR")} · ${a("https://employment.senate.gov/2026-senators-elect-resume-collection/","U.S. Senate senators-elect directory")} · ${a(officialOtherElections,"Official election archives")}` : "Serving members and vacancies are independent of who won the next election."}</p>
      </section>`;
    const search = document.querySelector("#member-search");
    const chambers = document.querySelector("#member-chamber");
    const states = document.querySelector("#member-state");
    const sort = document.querySelector("#member-sort");
    const results = document.querySelector("#member-results");
    const status = document.querySelector("#member-results-status");
    const more = document.querySelector("#member-more");
    
    const all = [...people, ...(incomingView ? unresolved : vacancies.map(o=>({...o,name:"Vacant House seat",chamber:"house",status:"vacant",sort:"zz"+o.seat})))];

    const byName = [...all].sort(compareName);
    const byDistrict = [...all].sort((a,b)=>compareDistrict(d,a,b));
    let limit=48, metric="";
    const metricMatch=m=>!metric || (metric==="unresolved" ? !m.id :
      metric==="senator" ? m.chamber==="senate" :
      metric==="representative" ? m.role==="Representative" && m.id :
        m.chamber==="house" && m.role!=="Representative" && m.id);
    function show() {
      const words = clean(search.value).trim().split(/\s+/).filter(Boolean);
      const set = (sort.value === "district" ? byDistrict : byName).filter(m => (!chambers.value || m.chamber===chambers.value) && (!states.value || m.state===states.value) && metricMatch(m)
        && words.every(w=> clean([m.name,m.id,place(m,d),m.role].join(" ")).includes(w)));
      status.textContent = `${set.length} matching ${set.length===1?"file":"files"} · showing ${Math.min(limit,set.length)}`;
      results.innerHTML = set.slice(0,limit).map(m=>{
        const e=rowElection(d,m), p=lookup(d,m.id);
        const statusText=rosterLabel(m);
        const missing = m.status==="vacant" ? a("https://clerk.house.gov/Members/ViewVacancies",m.name,"member-person") :
          m.chamber==="house" && m.role==="Representative" ? a(districtHref(m),m.name,"member-person") : esc(m.name);
        return `<li class="member-card" data-member-status="${esc(m.status||"sitting")}">
          ${validPerson(m)?portrait(d,m):'<div class="member-empty-art" aria-hidden="true">—</div>'}
          <div><p>${validPerson(m)?details(m,incomingView):missing}</p>
            <span class="member-location">${esc(place(m,d))}</span>
            <div>${validPerson(m)?chip(party(m),"member-party-"+String(m.party).toLowerCase()):""} ${chip(statusText,!validPerson(m)||m.status==="projected"?"member-vacant":"member-office-status")}</div>
            ${incomingView && e ? `<small>${esc(electionLabels[e.status]||e.status)}${e.runoff_date?" · "+date(e.runoff_date):""}</small>` : ""}
            ${!incomingView && p?.service?.periods?.[0] ? `<small>First served in ${esc(p.service.periods[0].start.slice(0,4))}</small>` : ""}
          </div></li>`;
      }).join("");
      more.hidden = limit >= set.length;
    }
    function change() {
      limit=48;
      markChamber(chambers.value);
      sort.querySelector('option[value="district"]').disabled = chambers.value === "senate";
      if (chambers.value === "senate") sort.value = "last-name";
      const target = memberIndex(chambers.value,states.value,sort.value,incomingView);
      surface.querySelector(".member-editions").outerHTML=renderLinks(d,chambers.value,states.value,sort.value);
      if (typeof history.replaceState === "function") history.replaceState(null,"",target);
      show();
    }
    search.addEventListener("input",()=>{limit=48;show();});
    chambers.addEventListener("change",change);
    states.addEventListener("change",change);
    sort.addEventListener("change",change);
    more.addEventListener("click",()=>{const start=limit;limit+=48;show();results.children[start]?.querySelector("a")?.focus();});
    const metrics=surface.querySelectorAll("[data-roster-metric]");
    for(const button of metrics) button.addEventListener("click",()=>{
      metric=metric===button.dataset.rosterMetric?"":button.dataset.rosterMetric;
      metrics.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.rosterMetric===metric)));
      chambers.value=metric==="senator"?"senate":metric?"house":"";
      states.value="";
      search.value="";
      change();
      if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        document.querySelector("#member-roster-title").scrollIntoView({block:"start",behavior:"smooth"});
      }
    });
    show();
  }

  function profile(d,m) {
    markChamber(m.chamber);
    const chamberName = fmtChamber(m.chamber);
    const rollArchive = m.chamber === "house" ? "https://clerk.house.gov/evslegacy/" + d.vote_year + "/index.asp" :
        `https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_${d.congress}_${d.session}.htm`;
    const allRolls = d.votes[m.chamber] || [];
    const column = d.voter_ids[m.chamber].indexOf(m.id);
    const castFor = v => d.vote_codes[v.cast[column]];
    const recorded = allRolls.filter(v=>castFor(v));
    const section = (id,title,content) => `<section class="member-section" id="${id}"><h2>${esc(title)}</h2>${content}</section>`;
    const houseAtlas = m.chamber==="house" && m.role==="Representative" ? a(`politics-house-district.html?district=${m.seat}`,"District profile") : "";
    const onAir = m.chamber==="house" && m.role==="Representative" ? a(`politics-house-district.html?district=${m.seat}#district-on-air`,"Original media appearances") : "";
    document.title = `${m.name} · Member File | Political Life & Times`;
    surface.innerHTML = profileHero(d,m)+scopeLinks(d,m)+contact(d,m) +
      `<nav class="member-jump member-actions" aria-label="Member file navigation">
        ${a("#member-service","Service")}${a("#member-elections","Election")}${a("#member-legislation","Bills & resolutions")}${a("#member-votes","Recorded votes")}${a("#member-committees","Committees")}${a("#member-promises","Campaign promises")}${a("#member-sources","Official sources")}
      </nav>` + serviceSection(d,m) + electionSection(d,m) +
      section("member-legislation","Bills & resolutions",`
        <div class="member-record-lead">
          <div><h3>${d.congress}th Congress bill and resolution files</h3><p>Read full text versions and follow the official action history, reports and enacted laws by bill number.</p></div>
          <div class="member-actions">${a(`politics-legislation.html?member=${m.id}`,"Open bill and resolution files","member-button")}
          ${a(`politics-legislation.html?member=${m.id}&view=major`,"Measures that advanced")}</div>
        </div>
        <div id="member-enacted-summary" aria-live="polite">Loading published laws…</div>
        <div class="member-source-grid">
          ${a(congress(m.id,"sponsored",d.congress),"Sponsored · current Congress","member-source")}
          ${a(congress(m.id,"cosponsored",d.congress),"Cosponsored · current Congress","member-source")}
          ${a(congress(m.id,"sponsored"),"Sponsored · career","member-source")}
          ${a(congress(m.id,"cosponsored"),"Cosponsored · career","member-source")}
          ${a(congress(m.id,"memberRemarksFacet"),"Floor remarks · Congressional Record","member-source")}
          ${a(govInfo,"Complete Congressional Record · GovInfo","member-source")}
        </div>`) +
      section("member-votes","Recorded votes",`
        <div class="member-actions">${a(voteHistoryHref(m.id,m.chamber),"Open full member voting record","member-button")}</div>
        <div id="member-vote-fallback"><p>${recorded.length ? `${recorded.length} exact member entries in this ${allRolls.length}-roll ${chamberName} window` : `No exact member entries in this ${allRolls.length}-roll ${chamberName} window`}.
          ${allRolls.length ? `${date(allRolls.at(-1).day)} to ${date(allRolls[0].day)}. Only published roll calls are shown; voice votes are not individual records.` : ""}
        </p>
        ${recorded.length ? '<label class="member-vote-search">Find a recorded vote <input type="search" id="member-vote-search" placeholder="Bill number, question or result"></label><ul class="member-vote-list" id="member-vote-list"></ul><p role="status" id="member-vote-status"></p>' : ""}
        <div class="member-actions">${a(rollArchive,`Full ${chamberName} roll-call archive`,"member-button")}
        ${m.chamber==="house" ? a(congress(m.id,"houseRollCallVoteFacet"),"Member’s Congress.gov House vote index") : ""}</div></div>`) +
      section("member-committees","Committee assignments",`
        ${m.committees?.length ? `<ul class="member-committee-list">${m.committees.map(c=>`<li>${m.chamber === "house" ? a(`https://clerk.house.gov/committees/${c.code}`,c.name) : esc(c.name)} ${c.role ? chip(c.role) : ""}</li>`).join("")}</ul>` : "<p>No committees are listed for this member in the roster snapshot.</p>"}
        <p>${a(m.chamber==="house" ? "https://clerk.house.gov/Committees" : "https://www.senate.gov/general/committee_assignments/assignments.htm",`Official ${chamberName} committee and subcommittee records`)}</p>`) +
      promisesSection(m) +
      section("member-sources","Original sources",`
        <div class="member-source-grid">${a(congress(m.id),"Congress.gov member file","member-source")}${a(`https://bioguide.congress.gov/search/bio/${m.id}`,"Biographical Directory of Congress","member-source")}
          ${a(officials(m),m.chamber==="house" ? "Office of the House Clerk member file" : "Official Senate office","member-source")}${houseAtlas}${onAir}</div>
        <p>Roster date: ${date(d.roster_dates[m.chamber])}. Member records are matched by Bioguide ID. The original source is linked for each roll call.</p>
        <div class="member-actions">${a(memberIndex(m.chamber,m.state),`Browse ${chamberName} files from ${d.states[m.state]||m.state}`)} ${a(memberIndex(),"Browse all members")}</div>`);
    highlightLegislation(d,m.id);
    if (!recorded.length) return;
    const vinput = document.querySelector("#member-vote-search");
    const vlist = document.querySelector("#member-vote-list");
    const vstatus = document.querySelector("#member-vote-status");
    function filterVote() {
      const q = clean(vinput.value.trim());
      const rows = recorded.filter(v=>clean([v.issue,v.question,v.title,v.result,castFor(v),v.number].join(" ")).includes(q));
      const visible = rows.slice(0,8);
      vlist.innerHTML = visible.map(v=>{
        const cast = castFor(v);
        const tone = /^(yea|aye)$/i.test(cast)?"yes":/^(nay|no)$/i.test(cast)?"no":"other";
        const source = hostIs(v.url,h=>["clerk.house.gov","www.senate.gov"].includes(h)) ? a(v.url,`Full official roll call #${v.number}`) : "";
        return `<li><div class="member-vote-head"><span class="member-kicker">${date(v.day)} · Roll #${v.number}</span>${chip(cast,"member-vote-"+tone)}</div>
          <h3>${esc(v.title || v.question)}</h3><p>${v.issue?esc(v.issue)+" · ":""}${v.title?esc(v.question):""} ${v.result?"· "+esc(v.result):""}</p>
          <div class="member-actions">${source}${/^\d+-[a-z]+-\d+$/.test(v.bill||"")?a(`politics-legislation.html?bill=${v.bill}`,"Open bill file"):""}</div></li>`;
      }).join("");
      vstatus.textContent = rows.length ? `${visible.length} shown of ${rows.length} matching recent ${rows.length===1?"vote":"votes"}. Use the full voting record for the complete indexed archive.` : "No recorded votes match that search.";
    }
    vinput.addEventListener("input",filterVote);
    filterVote();
  }

  const get = path => fetch(path,{cache:"no-cache"}).then(r=>{
    if (!r.ok) throw new Error("Member record file unavailable");
    return r.json();
  });
  Promise.all([
    get(`data/politics-member-records.json?v=${version}`),
    surface.dataset.memberRecordEmbed ? Promise.resolve(null) :
      get(`data/politics-congress-dossiers.json?v=${dossierVersion}`).then(d=>d.schema===1 && d.current && d.incoming && d.profiles && d.sources?d:null).catch(()=>null),
  ]).then(([d,dossiers])=>{
    if (d.schema!==1 || !d.members || !d.states || !d.house_offices || !d.roster_dates || !d.votes || !d.voter_ids || !d.vote_codes) throw new Error("Member roster format changed");
    if (surface.dataset.memberRecordEmbed) { embedding(d); return; }
    d.dossiers=dossiers;
    if(dossiers) {
      d.members=Object.fromEntries(Object.values(dossiers.current).filter(m=>m.id).map(m=>[m.id,{...d.members[m.id],...m}]));
      d.roster_dates=dossiers.roster_dates;
      d.house_offices=Object.fromEntries(Object.values(dossiers.current).filter(m=>m.chamber==="house").map(m=>[m.seat,{...m,member:m.id}]));
    }
    const requested=params.get("member");
    if(!requested) { index(d); return; }
    const key = memberKey(String(requested));
    const resolved=dossiers?.aliases?.[key]||key, p=lookup(d,resolved);
    const found=incomingView ? dossiers?.incoming?.[p?.incoming_seat] : d.members[resolved];
    if (validPerson(found)) {
      if(incomingView) incomingProfile(d,found);
      else profile(d,found);
    } else if(!incomingView && p?.incoming_seat) {
      surface.innerHTML=header("Political Life & Times / Congressional dossiers","This member is not on the sitting roster","An incoming election file is available for this person.")+
        `<p>${a(memberUrl(resolved,true),"Open the incoming member dossier","member-button")}</p>`;
    } else surface.innerHTML=header("Political Life & Times / Congressional dossiers","Member file not found","The identifier is not on the selected roster.")+noMember;
  }).catch(()=>{
    surface.innerHTML = `<p>Member records could not be loaded. Use the original ${a(clerk,"House Clerk")} and ${a(senate,"U.S. Senate")} rosters or try again.</p>`;
  }).finally(()=>{
    surface.removeAttribute("aria-busy");
  });
})();
