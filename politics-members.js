(() => {
  "use strict";
  const params = new URLSearchParams(location.search);
  const surface = document.querySelector("#congress-member-archive,[data-member-record-embed]");
  if (!surface) return;
  const version = "20261210";
  const partyName = {D:"Democratic", R:"Republican", I:"Independent", L:"Libertarian"};
  const esc = (s="") => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const clean = (s="") => String(s).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase();
  const memberUrl = m => `politics-members.html?member=${encodeURIComponent(m)}`;
  const memberIndex = (chamber="",state="",sort="") => {
    const p = new URLSearchParams();
    if (chamber) p.set("chamber",chamber);
    if (state) p.set("state",state);
    if (sort) p.set("sort",sort);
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
  const validPerson = m => m && /^[A-Z][0-9]{6}$/.test(m.id);
  const fmtChamber = c => c === "house" ? "House" : "Senate";
  const party = m => partyName[m.party] || m.party;
  const details = m => a(memberUrl(m.id),m.name,"member-person");
  const chip = (value, variant="") => `<span class="member-chip ${esc(variant)}">${esc(value)}</span>`;
  const govInfo = "https://www.govinfo.gov/app/collection/CREC";
  const noMember = `<p>There is no current member file at this address. Check the roster or open the official chamber directories.</p><div class="member-actions">${a(memberIndex(),"Browse members","member-button")}${a(clerk,"House Clerk")}${a(senate,"U.S. Senate")}</div>`;
  const header = (k,h,p) => `<header class="member-hero"><p class="member-kicker">${esc(k)}</p><h1>${esc(h)}</h1><p>${p}</p></header>`;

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
    const people = Object.values(d.members).filter(validPerson);
    const houses = people.filter(p=>p.chamber==="house");
    const senators = people.filter(p=>p.chamber==="senate");
    const deputies = houses.filter(p=>p.role!=="Representative");
    const vacancies = Object.values(d.house_offices).filter(o=>!o.member);
    const chamber = ["house","senate"].includes(params.get("chamber")) ? params.get("chamber") : "";
    const state = Object.hasOwn(d.states,params.get("state")) ? params.get("state") : "";
    markChamber(chamber);
    const requestedSort = params.get("sort");
    const chosenSort = chamber === "senate" ? "last-name" :
      ["last-name","district"].includes(requestedSort) ? requestedSort :
      chamber === "house" && state ? "district" : "last-name";
    surface.innerHTML = header("Political Life & Times / Public records", "Congressional Member Files",
      "Start with a person. See the bills they sponsored, how they voted on a recorded question, and what they said in the Congressional Record, with links to the original documents.") +
      `<div class="member-totals" aria-label="Roster counts">
        <div><strong>${houses.length-deputies.length}</strong><span>House voting members</span></div>
        <div><strong>${senators.length}</strong><span>Senators</span></div>
        <div><strong>${deputies.length}</strong><span>Delegates / resident commissioner</span></div>
        <div><strong>${vacancies.length}</strong><span>Vacant House seats</span></div>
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
        <p>Serving members and vacant seats are listed independently of election winners. Open a member for exact 119th Congress legislation, the recent official recorded-vote window, and the complete authority indexes.</p>
      </section>`;
    const search = document.querySelector("#member-search");
    const chambers = document.querySelector("#member-chamber");
    const states = document.querySelector("#member-state");
    const sort = document.querySelector("#member-sort");
    const results = document.querySelector("#member-results");
    const status = document.querySelector("#member-results-status");
    const more = document.querySelector("#member-more");
    const all = [...people, ...vacancies.map(o=>({...o,name:"Vacant House seat",chamber:"house",sort:"zz"+o.seat}))];
    const byName = [...all].sort(compareName);
    const byDistrict = [...all].sort((a,b)=>compareDistrict(d,a,b));
    let limit=48;
    function show() {
      const words = clean(search.value).trim().split(/\s+/).filter(Boolean);
      const set = (sort.value === "district" ? byDistrict : byName).filter(m => (!chambers.value || m.chamber===chambers.value) && (!states.value || m.state===states.value)
        && words.every(w=> clean([m.name,m.id,place(m,d),m.role].join(" ")).includes(w)));
      status.textContent = `${set.length} matching ${set.length===1?"file":"files"} · showing ${Math.min(limit,set.length)}`;
      results.innerHTML = set.slice(0,limit).map(m=>`<li><p>${validPerson(m)?details(m):a("https://clerk.house.gov/Members/ViewVacancies",m.name,"member-person")}</p>
        <span class="member-location">${esc(place(m,d))}</span>
        <div>${chip(m.role)} ${validPerson(m)?chip(party(m),"member-party-"+String(m.party).toLowerCase()):chip("Vacant","member-vacant")}</div></li>`).join("");
      more.hidden = limit >= set.length;
    }
    function change() {
      limit=48;
      markChamber(chambers.value);
      sort.querySelector('option[value="district"]').disabled = chambers.value === "senate";
      if (chambers.value === "senate") sort.value = "last-name";
      const target = memberIndex(chambers.value,states.value,sort.value);
      if (typeof history.replaceState === "function") history.replaceState(null,"",target);
      show();
    }
    search.addEventListener("input",()=>{limit=48;show();});
    chambers.addEventListener("change",change);
    states.addEventListener("change",change);
    sort.addEventListener("change",change);
    more.addEventListener("click",()=>{const start=limit;limit+=48;show();results.children[start]?.querySelector("a")?.focus();});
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
    surface.innerHTML = header(`${chamberName} / Member file / ${m.id}`,m.name,
       chip(m.role)+" "+chip(place(m,d))+" "+chip(party(m),"member-party-"+String(m.party).toLowerCase())) +
      `<nav class="member-jump member-actions" aria-label="Member file navigation">
        ${a("#member-legislation","Bills & resolutions")}${a("#member-votes","Recorded votes")}${a("#member-committees","Committees")}${a("#member-sources","Official sources")}
      </nav>` +
      section("member-legislation","Bills & resolutions",`
        <div class="member-record-lead">
          <div><h3>${d.congress}th Congress bill and resolution files</h3><p>Read full text versions and follow the official action history, reports and enacted laws by bill number.</p></div>
          ${a(`politics-legislation.html?member=${m.id}`,"Open bill and resolution files","member-button")}
        </div>
        <div class="member-source-grid">
          ${a(congress(m.id,"sponsored",d.congress),"Sponsored · current Congress","member-source")}
          ${a(congress(m.id,"cosponsored",d.congress),"Cosponsored · current Congress","member-source")}
          ${a(congress(m.id,"sponsored"),"Sponsored · career","member-source")}
          ${a(congress(m.id,"cosponsored"),"Cosponsored · career","member-source")}
          ${a(congress(m.id,"memberRemarksFacet"),"Floor remarks · Congressional Record","member-source")}
          ${a(govInfo,"Complete Congressional Record · GovInfo","member-source")}
        </div>`) +
      section("member-votes","Recorded votes",`
        <p>${recorded.length ? `${recorded.length} exact member entries in this ${allRolls.length}-roll ${chamberName} window` : `No exact member entries in this ${allRolls.length}-roll ${chamberName} window`}.
          ${allRolls.length ? `${date(allRolls.at(-1).day)} to ${date(allRolls[0].day)}. Only published roll calls are shown; voice votes are not individual records.` : ""}
        </p>
        ${recorded.length ? '<label class="member-vote-search">Find a recorded vote <input type="search" id="member-vote-search" placeholder="Bill number, question or result"></label><ul class="member-vote-list" id="member-vote-list"></ul><p role="status" id="member-vote-status"></p>' : ""}
        <div class="member-actions">${a(rollArchive,`Full ${chamberName} roll-call archive`,"member-button")}
        ${m.chamber==="house" ? a(congress(m.id,"houseRollCallVoteFacet"),"Member’s Congress.gov House vote index") : ""}</div>`) +
      section("member-committees","Committee assignments",`
        ${m.committees.length ? `<ul class="member-committee-list">${m.committees.map(c=>`<li>${m.chamber === "house" ? a(`https://clerk.house.gov/committees/${c.code}`,c.name) : esc(c.name)} ${c.role ? chip(c.role) : ""}</li>`).join("")}</ul>` : "<p>No committees are listed for this member in the roster snapshot.</p>"}
        <p>${a(m.chamber==="house" ? "https://clerk.house.gov/Committees" : "https://www.senate.gov/general/committee_assignments/assignments.htm",`Official ${chamberName} committee and subcommittee records`)}</p>`) +
      section("member-sources","Original sources",`
        <div class="member-source-grid">${a(congress(m.id),"Congress.gov member file","member-source")}${a(`https://bioguide.congress.gov/search/bio/${m.id}`,"Biographical Directory of Congress","member-source")}
          ${a(officials(m),m.chamber==="house" ? "Office of the House Clerk member file" : "Official Senate office","member-source")}${houseAtlas}${onAir}</div>
        <p>Roster date: ${date(d.roster_dates[m.chamber])}. Member records are matched by Bioguide ID. The original source is linked for each roll call.</p>
        <div class="member-actions">${a(memberIndex(m.chamber,m.state),`Browse ${chamberName} files from ${d.states[m.state]||m.state}`)} ${a(memberIndex(),"Browse all members")}</div>`);
    if (!recorded.length) return;
    const vinput = document.querySelector("#member-vote-search");
    const vlist = document.querySelector("#member-vote-list");
    const vstatus = document.querySelector("#member-vote-status");
    function filterVote() {
      const q = clean(vinput.value.trim());
      const rows = recorded.filter(v=>clean([v.issue,v.question,v.title,v.result,castFor(v),v.number].join(" ")).includes(q));
      vlist.innerHTML = rows.map(v=>{
        const cast = castFor(v);
        const tone = /^(yea|aye)$/i.test(cast)?"yes":/^(nay|no)$/i.test(cast)?"no":"other";
        const source = hostIs(v.url,h=>["clerk.house.gov","www.senate.gov"].includes(h)) ? a(v.url,`Full official roll call #${v.number}`) : "";
        return `<li><div class="member-vote-head"><span class="member-kicker">${date(v.day)} · Roll #${v.number}</span>${chip(cast,"member-vote-"+tone)}</div>
          <h3>${esc(v.title || v.question)}</h3><p>${v.issue?esc(v.issue)+" · ":""}${v.title?esc(v.question):""} ${v.result?"· "+esc(v.result):""}</p>
          <div class="member-actions">${source}${/^\d+-[a-z]+-\d+$/.test(v.bill||"")?a(`politics-legislation.html?bill=${v.bill}`,"Open bill file"):""}</div></li>`;
      }).join("");
      vstatus.textContent = rows.length ? `${rows.length} published member ${rows.length===1?"entry":"entries"} shown.` : "No recorded votes match that search.";
    }
    vinput.addEventListener("input",filterVote);
    filterVote();
  }

  fetch(`data/politics-member-records.json?v=${version}`,{cache:"no-cache"}).then(r=>{
    if (!r.ok) throw new Error("Member roster unavailable");
    return r.json();
  }).then(d=>{
    if (d.schema!==1 || !d.members || !d.states || !d.house_offices || !d.roster_dates || !d.votes || !d.voter_ids || !d.vote_codes) throw new Error("Member roster format changed");
    if (surface.dataset.memberRecordEmbed) embedding(d);
    else if (!params.get("member")) index(d);
    else {
      const key=String(params.get("member")).toUpperCase();
      const found = /^[A-Z][0-9]{6}$/.test(key) && d.members[key];
      if (validPerson(found)) profile(d,found);
      else surface.innerHTML=header("Political Life & Times / Public records","Member file not found","The requested identifier is not on the current roster.")+noMember;
    }
  }).catch(()=>{
    surface.innerHTML = `<p>Member records could not be loaded. Use the original ${a(clerk,"House Clerk")} and ${a(senate,"U.S. Senate")} rosters or try again.</p>`;
  }).finally(()=>{
    surface.removeAttribute("aria-busy");
  });
})();
