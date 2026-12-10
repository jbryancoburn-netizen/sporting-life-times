(() => {
  "use strict";
  const by = id => document.getElementById(id);
  const com = by("house-composition");
  if (!com) return;
  const officialRoster = "https://clerk.house.gov/Members";
  const vacancy = "https://clerk.house.gov/Members/ViewVacancies";
  const dict = {D:"Democratic",R:"Republican",I:"Independent",L:"Libertarian",vacant:"Vacant"};
  const date = s => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s || "") ? new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(s+"T12:00:00Z")) : "undated";
  const simple = s => String(s||"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase();
  const compact = s => simple(s).replace(/[^a-z0-9]/g,"");
  const personLink = id => "politics-members.html?member="+encodeURIComponent(id);
  const districtLink = id => "politics-house-district.html?district="+encodeURIComponent(id);
  const stateLink = state => "politics-house-state.html?state="+encodeURIComponent(state);
  const elem = (tag, text = "", cls = "") => {
    const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n;
  };
  const link = (url, title, cls="") => { const a=elem("a",title,cls); a.href=url; return a; };
  const badge = (code) => elem("span",dict[code]||code,"hd-badge hd-party-"+compact(code));
  const statesOnly = d => [...new Set(Object.values(d.house_offices).filter(o=>o.role==="Representative").map(o=>o.state))].sort((a,b)=>d.states[a].localeCompare(d.states[b]));
  const validID = id => /^[A-Z][0-9]{6}$/.test(id || "");
  const validSeat = id => /^[A-Z]{2}-[0-9]{2}$/.test(id || "");

  function renderStats(d, people) {
    const totals = {};
    for (const seat of people) totals[seat.party] = (totals[seat.party]||0) + 1;
    const order = ["R","D","I", ...Object.keys(totals).filter(p=>!["R","D","I","vacant"].includes(p)), "vacant"];
    const bins = order.filter(k=>totals[k]);
    const title=elem("p",d.congress+"th Congress · Session "+d.session,"hd-kicker");
    const h=elem("h2",people.length+" voting seats");
    const graph=elem("div","","hd-seat-bar");
    graph.setAttribute("aria-hidden","true");
    const stats=elem("ul","","hd-seat-tallies");
    for (const p of bins) {
      const segment=elem("span","","hd-party-"+compact(p)); segment.style.flexGrow=String(totals[p]); graph.append(segment);
      const item=elem("li"), swatch=elem("span","","hd-swatch hd-party-"+compact(p));
      swatch.setAttribute("aria-hidden","true");
      item.append(swatch,elem("span",dict[p]||p),elem("strong",String(totals[p])));
      stats.append(item);
    }
    const source=elem("p","","hd-vintage");
    source.append(link(officialRoster,"House Clerk roster"),document.createTextNode(" · "+date(d.roster_dates.house)));
    com.replaceChildren(title,h,graph,stats,source);
    com.removeAttribute("aria-busy");
  }

  function rowCard(seat) {
    const li=elem("li","","hd-seat");
    const identity=elem("div","","hd-seat-identity");
    identity.append(link(districtLink(seat.seat),seat.seat,"hd-seat-code"),elem("span",seat.stateName,"hd-seat-state"));
    const person=elem("div","","hd-seat-person");
    person.append(seat.member ? link(personLink(seat.member.id),seat.member.name) : elem("span","Vacant seat"),badge(seat.party));
    const actions=elem("div","","hd-seat-links");
    const district=link(districtLink(seat.seat),"District"); district.setAttribute("aria-label","Open district "+seat.seat); actions.append(district);
    if (seat.member) { const member=link(personLink(seat.member.id),"Member file");member.setAttribute("aria-label","Open member file for "+seat.member.name);actions.append(member); }
    else actions.append(link(vacancy,"Official vacancy list"));
    li.append(identity,person,actions);
    return li;
  }

  function renderDelegations(d) {
    const rows=Object.values(d.house_offices).filter(o=>o.role!=="Representative").sort((a,b)=>d.states[a.state].localeCompare(d.states[b.state]));
    const out = by("house-delegates");
    out.replaceChildren(...rows.map(o=>{
      const member = d.members[o.member];
      const li=elem("li"); li.append(elem("span",d.states[o.state]+" · "+o.role));
      li.append(member && validID(member.id) ? link(personLink(member.id),member.name) : link(vacancy,"Vacant seat"));
      return li;
    }));
  }

  function drawMap(d, states, select) {
    const list = by("state-list");
    list.replaceChildren(...states.map(code=>{
      const i=elem("li"); i.append(link(stateLink(code),d.states[code])); return i;
    }));
    const map=by("state-tiles");
    const svgNS="http://www.w3.org/2000/svg";
    const s = tag=>document.createElementNS(svgNS,tag);
    fetch("data/politics-house-state-shapes.json?v=20261210").then(response=>{
      if(!response.ok)throw Error("Geographic file unavailable");
      return response.json();
    }).then(datum=>{
      if(datum.width!==820 || datum.height!==510 || Object.keys(datum.paths).length!==states.length ||
          states.some(code=>!datum.paths[code] || !/^[MZL0-9.,\-]+$/i.test(datum.paths[code]))) throw Error("State outline coverage");
      const svg=s("svg"); svg.setAttribute("viewBox","0 0 "+datum.width+" "+datum.height); svg.setAttribute("aria-labelledby","hd-map-svg-title");
      const title=s("title"); title.id="hd-map-svg-title"; title.textContent="Map and clickable links for all 50 U.S. states";
      svg.append(title);
      for (const code of states) {
        const node=s("a"); node.setAttribute("href",stateLink(code)); node.dataset.code=code;
        node.setAttribute("aria-label","Open "+d.states[code]+" district page");
        if(select.value===code)node.classList.add("is-selected");
        const p=s("path");p.setAttribute("d",datum.paths[code]);
        const t=s("title");t.textContent=d.states[code]; node.append(t,p); svg.append(node);
      }
      map.replaceChildren(svg);
      select.addEventListener("change",()=>svg.querySelectorAll("a").forEach(a=>a.classList.toggle("is-selected",a.dataset.code===select.value)));
    }).catch(()=>map.replaceChildren(elem("p","Geographic shapes could not be loaded. Open the complete alphabetical state directory below.")));
  }

  async function getRoster() {
    const response=await fetch("data/politics-member-records.json?v=20261210-house-desk",{cache:"no-cache"});
    if(!response.ok)throw Error("Roster file unavailable");
    const d=await response.json();
    if(d.schema!==1 || !d.house_offices || !d.members || !d.states || !d.roster_dates)throw Error("Roster format");
    return d;
  }
  getRoster().then(d=>{
    const states=statesOnly(d);
    const districts=Object.values(d.house_offices).filter(o=>o.role==="Representative").map(o=>{
      const member = o.member ? d.members[o.member] : null;
      if(!validSeat(o.seat) || !d.states[o.state] || (o.member && (!member || member.seat!==o.seat || !validID(member.id))))throw Error("Ambiguous seat identity");
      return {...o, member, party:member?.party || "vacant", stateName:d.states[o.state]};
    }).sort((a,b)=>a.stateName.localeCompare(b.stateName)||a.seat.localeCompare(b.seat));
    if(states.length!==50 || districts.length!==435 || new Set(districts.map(o=>o.seat)).size!==435) throw Error("Incomplete state district coverage");
    const form=by("house-filters");
    const input=by("house-query"), state=by("house-state"), party=by("house-status"), more=by("house-more");
    const stateMapLink=by("house-state-map-link"), results=by("house-results");
    const params=new URLSearchParams(location.search);
    states.forEach(code=>{const opt=elem("option",d.states[code]);opt.value=code;state.append(opt);});
    state.value=states.includes(params.get("state")) ? params.get("state") : "";
    party.value=[...party.options].some(x=>x.value===params.get("status")) ? params.get("status") : "";
    input.value=params.get("q")||"";
    const pageSize=24;
    let limit=pageSize;
    function paint() {
      const raw = input.value.trim(), q = simple(raw);
      const needle = compact(raw);
      const exactState = states.includes(raw.toUpperCase()) ? raw.toUpperCase() : "";
      const rows=districts.filter(seat=>{
        if(state.value && seat.state!==state.value || party.value && seat.party!==party.value)return false;
        if(!q)return true;
        if (exactState) return seat.state === exactState;
        if (needle===compact(seat.seat) || needle===compact(seat.member?.id))return true;
        const source=simple([seat.stateName,seat.seat,seat.member?.name,seat.member?.sort,dict[seat.party],seat.seat.endsWith("-00")?"at-large at large":""].join(" "));
        return q.split(/\s+/).every(token=>source.includes(token));
      });
      const context=rows.length===1 ? "district" : "districts";
      by("house-results-status").textContent=rows.length ? `${rows.length} ${context} · showing ${Math.min(rows.length,limit)}` : "No districts match those filters.";
      const next=rows.slice(0,limit).map(rowCard);
      results.replaceChildren(...next);
      more.hidden=rows.length<=limit;
      if(state.value){stateMapLink.href=stateLink(state.value);stateMapLink.textContent=d.states[state.value]+" district map";stateMapLink.hidden=false;}
      else {stateMapLink.removeAttribute("href");stateMapLink.hidden=true;}
    }
    function update() {
      limit=pageSize;
      const current=new URLSearchParams();
      if(input.value.trim())current.set("q",input.value.trim());
      if(state.value)current.set("state",state.value);
      if(party.value)current.set("status",party.value);
      history.replaceState(null,"",location.pathname+(current.size?"?"+current:"")+location.hash);
      paint();
    }
    input.addEventListener("input",update);
    state.addEventListener("change",update);
    party.addEventListener("change",update);
    form.addEventListener("submit",e=>{e.preventDefault();update();});
    more.addEventListener("click",()=>{const next=limit;limit+=pageSize;paint();results.children[next]?.querySelector("a")?.focus();});
    renderStats(d,districts);
    renderDelegations(d);
    paint();
    drawMap(d,states,state);
  }).catch(()=>{
    const problem=elem("p","The official roster could not be loaded. ");
    problem.append(link(officialRoster,"Open the original House roster"));
    com.replaceChildren(problem);com.removeAttribute("aria-busy");
    by("house-results-status").textContent="The current directory is unavailable.";
    by("house-delegates").replaceChildren(elem("li","The current roster is unavailable."));
    by("state-tiles").replaceChildren(elem("p","State links could not be loaded."));
  });
})();
