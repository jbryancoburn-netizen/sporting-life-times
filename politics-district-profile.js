/* House district profile: optional regional layer on the existing district route.
 * No inferred counts, stories, links, vote totals, or place names. */
(() => {
  "use strict";
  const query = new URLSearchParams(location.search);
  const seat = (query.get("district") || "").trim().toUpperCase();
  const root = document.querySelector("#district-regional-edition");
  if (!root || !/^[A-Z]{2}-\d{2}$/.test(seat)) return;
  const nav = document.querySelector(".dpe-jumps");
  const scopes = { local:"Local", state:"Statewide", national:"National" };
  const number = (n, max = 0) => Number(n).toLocaleString("en-US", {maximumFractionDigits: max});
  const date = (s) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(s || "")) return "";
    const d = new Date(s + "T12:00:00Z");
    return Number.isNaN(d.valueOf()) ? "" : d.toLocaleDateString("en-US", {dateStyle:"medium",timeZone:"UTC"});
  };
  const safe = (u) => {
    if (typeof u !== "string") return "";
    try { const parsed = new URL(u); return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : ""; }
    catch { return ""; }
  };
  const E = (tag, text = "", className = "") => {
    const node = document.createElement(tag);
    if (text !== "") node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const A = (label, href, className = "") => {
    const a = E("a", label, className);
    a.href = href;
    return a;
  };
  const addJump = (title, id) => nav?.insertBefore(A(title, "#" + id, "region-jump"), nav.querySelector(".dpe-jump-more"));
  const section = (id, kicker, title, description) => {
    const box = E("section", "", "region-section");
    box.id = id;
    box.setAttribute("aria-labelledby", id + "-title");
    const header = E("header", "", "region-section-head");
    const heading = E("h2", title); heading.id = id + "-title";
    header.append(E("p", kicker, "region-label"), heading, E("p", description, "region-deck"));
    box.append(header);
    return box;
  };
  const source = (d, id) => {
    const item = d.sources?.[id];
    return item?.label && safe(item.href) ? A(item.label, safe(item.href)) : null;
  };
  const form = (value, unit = "number", digits = undefined) => {
    if (unit === "usd") return "$" + number(value, digits ?? 0);
    if (unit === "percent") return number(value, digits ?? 1) + "%";
    if (unit === "minutes") return number(value, digits ?? 1) + " min";
    if (unit === "pp") return number(value, digits ?? 1) + " pp";
    return number(value, digits ?? 0);
  };
  const validPhoto = (photo) => photo?.alt && photo?.caption && photo?.credit && photo?.license && safe(photo.source)
    && typeof photo.src === "string" && (/^assets\/politics\/districts\/[A-Za-z0-9/_.-]+$/.test(photo.src) || safe(photo.src));
  function figure(photo, hero) {
    const fig = E("figure", "", hero ? "region-hero-photo" : "region-photo");
    const a = A("", safe(photo.source));
    const img = E("img");
    img.alt = photo.alt;
    img.decoding = "async";
    if (hero) img.fetchPriority = "high";
    else img.loading = "lazy";
    if (Number.isInteger(photo.width) && photo.width > 0) img.width = photo.width;
    if (Number.isInteger(photo.height) && photo.height > 0) img.height = photo.height;
    if (/^\d{1,3}% \d{1,3}%$/.test(photo.focalPoint || "")) img.style.objectPosition = photo.focalPoint;
    const credit = E("small");
    credit.append(A(photo.credit, safe(photo.source)), document.createTextNode(" · "));
    credit.append(safe(photo.licenseUrl) ? A(photo.license, safe(photo.licenseUrl)) : document.createTextNode(photo.license));
    if (photo.formatNote) credit.append(document.createTextNode(" · " + photo.formatNote));
    const caption = E("figcaption"); caption.append(E("strong", photo.caption), credit);
    img.addEventListener("error", () => { a.hidden = true; caption.append(E("small", "Photo unavailable; open the original from the credit link.")); });
    img.src = photo.src;
    a.append(img); fig.append(a, caption);
    return fig;
  }
  function useHero(d) {
    const mast = document.querySelector(".dpe-hero");
    if (!mast) return;
    const copy = E("div", "", "region-hero-copy");
    const targets = [".dpe-kicker", "h1", ".dpe-deck", ".dpe-hero-links"];
    for (const selector of targets) {
      const item = mast.querySelector(selector);
      if (item) copy.append(item);
    }
    if (d.kicker) copy.querySelector(".dpe-kicker").textContent = "The House Desk  /  " + seat + "  /  " + d.kicker;
    if (d.description) copy.querySelector(".dpe-deck").textContent = d.description;
    const edition = E("div", "", "region-hero-grid");
    edition.append(copy);
    if (validPhoto(d.hero)) edition.append(figure(d.hero, true));
    mast.append(edition);
    if (edition.children.length > 1) mast.classList.add("region-has-photo");
  }
  function sources(d, host, id, note) {
    const ref = source(d, id);
    if (!ref && !note) return;
    const line = E("p", "", "region-source");
    if (ref) line.append(ref);
    if (ref && note) line.append(document.createTextNode(" · "));
    if (note) line.append(document.createTextNode(note));
    host.append(line);
  }
  function metrics(d) {
    const rows = (Array.isArray(d.metrics) ? d.metrics : []).filter(m =>
      m.label && Number.isFinite(m.value) && m.note && source(d,m.source));
    if (!rows.length) return;
    const grid = E("dl", "", "region-metric-grid");
    grid.setAttribute("aria-label", "District at a glance");
    for (const m of rows) {
      const card = E("div", "", "region-metric"); const count = E("dd");
      if (m.target === "region-data" && root.querySelector("#region-data")) count.append(A(form(m.value,m.unit,m.digits),"#region-data"));
      else count.append(E("strong", form(m.value,m.unit,m.digits)));
      card.append(E("dt", m.label), count);
      if (Number.isFinite(m.moe)) count.append(E("span", " ±" + form(m.moe,m.moeUnit || m.unit,m.digits), "region-moe"));
      const foot = E("dd", "", "region-metric-foot");
      foot.append(E("span", m.note), source(d,m.source)); card.append(foot); grid.append(card);
    }
    root.prepend(grid);
  }
  function comparison(d, group) {
    const cards = Array.isArray(group.rows) ? group.rows.filter(row => row.label && row.denominator && Number.isFinite(row.district) && Number.isFinite(row.state) && row.district >= 0 && row.state >= 0) : [];
    if (!cards.length || !group.title || !source(d,group.source)) return null;
    const fig = E("figure", "", "region-comparison");
    const cap = E("figcaption");
    cap.append(E("h3",group.title));
    if (group.note) cap.append(E("p",group.note));
    const key = E("p", "", "region-chart-key");
    key.append(E("span",seat), E("span",d.state || " statewide"));
    fig.append(cap,key);
    for (const m of cards) {
      const chart = E("div", "", "region-bar-chart");
      const domain = Math.max(1, m.district, m.state, Number(m.maximum)||0);
      chart.append(E("h4",m.label));
      for (const [series, value, moe, c] of [[seat,m.district,m.districtMoe,"district"],[d.state||"Statewide",m.state,m.stateMoe,"state"]]) {
        const row = E("div", "", "region-series region-series-" + c);
        const readout = E("span","", "region-series-readout");
        const name = E("span",series,"region-sr-only");
        const valueText = E("strong",form(value,m.unit,m.digits));
        readout.append(name,valueText);
        if (Number.isFinite(moe)) readout.append(E("small"," ±" + form(moe,m.unit === "percent" ? "pp" : m.unit,m.digits)));
        const track = E("span","", "region-bar-track");
        track.setAttribute("aria-hidden","true");
        const bar = E("i"); bar.style.width = (value / domain * 100).toFixed(2) + "%";
        track.append(bar); row.append(track,readout); chart.append(row);
      }
      const denominator = E("p",m.denominator,"region-universe");
      const ref = source(d,m.source);
      if (ref) denominator.append(document.createTextNode(" · "),ref);
      chart.append(denominator);
      fig.append(chart);
    }
    sources(d,fig,group.source,group.sourceNote);
    return fig;
  }
  function election(d, result) {
    if (!result?.title || !result.denominator || !Number.isSafeInteger(result.total) || result.total <= 0
        || !Array.isArray(result.rows) || !source(d,result.source) || !date(result.date)) return null;
    const rows = result.rows.filter(x => x.name && Number.isSafeInteger(x.votes) && x.votes >= 0);
    if (!rows.length || rows.reduce((n,x)=>n+x.votes,0) !== result.total) return null;
    const fig = E("figure","","region-comparison region-election");
    const cap = E("figcaption"); cap.append(E("h3",result.title),E("p",date(result.date) + " · " + number(result.total) + " " + result.denominator));
    fig.append(cap);
    for (const r of rows) {
      const percent = r.votes/result.total*100;
      const row = E("div","","region-vote");
      const inline = E("div","","region-vote-label");
      inline.append(E("span",r.name + (r.party ? " (" + r.party + ")" : "")),E("strong",number(r.votes) + " · " + form(percent,"percent",2)));
      row.append(inline);
      const track = E("span","","region-bar-track");
      track.setAttribute("aria-hidden","true");
      const bar = E("i"); bar.style.width = percent.toFixed(2) + "%";
      if (/^(R|D|L|I)$/.test(r.party)) bar.dataset.party = r.party;
      track.append(bar);row.append(track);fig.append(row);
    }
    sources(d,fig,result.source,result.note);
    sources(d,fig,result.statusSource);
    const byCounty = (Array.isArray(result.countyVotes) ? result.countyVotes : []).filter(c => c.name
      && c.votes?.length === rows.length && c.votes.every(n=>Number.isSafeInteger(n) && n>=0));
    if (byCounty.length && rows.every((r,i)=>r.votes === byCounty.reduce((n,c)=>n+c.votes[i],0))) {
      const drawer = E("details","","region-county-votes");
      drawer.append(E("summary","Explore county and county-portion results"));
      const key = E("p","Bar color identifies the leading candidate. Length is the lead as a percentage of all candidate votes in that county or district portion. Exact votes include write-ins.","region-source");
      drawer.append(key);
      const list = E("ul");
      for (const c of byCounty) {
        const ordered = c.votes.map((v,i)=>({v,i})).sort((a,b)=>b.v-a.v);
        const total = ordered.reduce((n,r)=>n+r.v,0);
        const margin = total ? (ordered[0].v-(ordered[1]?.v || 0))/total*100 : 0;
        const item = E("li");
        item.append(E("strong",c.name),E("span",number(total)+" votes · "+form(margin,"pp")+" lead", "region-county-note"));
        const track = E("span","","region-bar-track");
        track.setAttribute("aria-hidden","true");
        const bar = E("i");bar.style.width=margin.toFixed(2)+"%";
        if (margin && /^(R|D|L|I)$/.test(rows[ordered[0].i].party)) bar.dataset.party=rows[ordered[0].i].party;
        track.append(bar);
        const totals = rows.map((r,i)=>r.name+" "+number(c.votes[i]));
        item.append(track,E("span",totals.join(" · "),"region-county-note"));list.append(item);
      }
      drawer.append(list);fig.append(drawer);
    }
    return fig;
  }
  function data(d) {
    const graphs = Array.isArray(d.comparisons) ? d.comparisons.map(g=>comparison(d,g)).filter(Boolean) : [];
    const returns = election(d,d.election);
    if (!graphs.length && !returns) return;
    const box = section("region-data","The data desk","The district in numbers",d.dataDeck || "See how the district compares, then open the original tables.");
    const grid = E("div","","region-data-grid");
    grid.append(...graphs);
    if (returns) grid.append(returns);
    box.append(grid);
    if (d.dataNote) {
      const note=E("p",d.dataNote,"region-source");
      const ref=source(d,d.boundarySource);
      if(ref) note.append(document.createTextNode(" "),ref);
      box.append(note);
    }
    root.append(box);
    addJump("District data",box.id);
  }
  function reporting(d) {
    const stories = (Array.isArray(d.news) ? d.news : []).filter(x =>
      Object.hasOwn(scopes,x.scope) && x.source && x.title && x.place && date(x.date) && safe(x.href));
    if (!stories.length) return;
    const unique = new Map();
    for (const story of stories.sort((a,b)=>b.date.localeCompare(a.date))) {
      if (!unique.has(safe(story.href))) unique.set(safe(story.href),story);
    }
    const box = section("region-reporting","The regional wire","What’s happening here",
      "Original reporting from local, statewide and national outlets. Every story has a link back to its publisher.");
    const frame = box.querySelector("header");
    if (date(d.newsChecked)) frame.append(E("p","Publisher links checked " + date(d.newsChecked) + ". Publication dates appear on each story.","region-source"));
    const filters = E("div","","region-news-filter"); filters.setAttribute("role","group");filters.setAttribute("aria-label","Filter regional reporting by publisher reach");
    const stream = E("div","","region-news-grid"); stream.id = "region-news-results";
    const status = E("p","","region-sr-only");status.setAttribute("role","status");
    const options = Object.entries({all:"All reporting",...scopes}); const buttons = [];
    function card(s) {
      const row = E("li");
      const meta = E("p",s.source + " · ","region-story-meta");
      const stamp = E("time",date(s.date));stamp.dateTime=s.date; meta.append(stamp);
      if (s.access) meta.append(document.createTextNode(" · " + s.access));
      const headline = E("h4");headline.append(A(s.title,safe(s.href)));
      const context = E("p","","region-story-place");
      context.append(E("strong",s.place));
      if (s.topic || s.context) context.append(document.createTextNode(" · " + [s.topic,s.context].filter(Boolean).join(" · ")));
      row.append(meta,headline,context);
      if (s.record?.label && safe(s.record.href)) row.append(A(s.record.label,safe(s.record.href),"region-story-record"));
      return row;
    }
    function render(active) {
      for (const b of buttons) b.setAttribute("aria-pressed",String(b.dataset.scope===active));
      stream.replaceChildren();
      let total = 0;
      for (const [scope, label] of Object.entries(scopes)) {
        if (active !== "all" && scope !== active) continue;
        const entries = [...unique.values()].filter(s=>s.scope===scope);
        total += entries.length;
        const stack = E("section","","region-news-stack");stack.dataset.scope=scope;
        const heading = E("h3",d.scopeLabels?.[scope] || label);stack.append(heading);
        if (entries.length) {
          const list = E("ul");
          const visible = active === "all" ? entries.slice(0,2) : entries;
          list.append(...visible.map(card));stack.append(list);
          if (entries.length > visible.length) {
            const expand = E("button","See all " + entries.length + " " + label.toLowerCase() + " stories","region-more-stories");
            expand.type = "button";
            expand.addEventListener("click",()=>{render(scope);buttons.find(b=>b.dataset.scope===scope)?.focus();});
            stack.append(expand);
          }
        } else stack.append(E("p","No directly relevant articles have been verified for this scope yet.","region-empty"));
        stream.append(stack);
      }
      stream.classList.toggle("is-filtered",active!=="all");
      status.textContent = number(total) + (total === 1 ? " story" : " stories") + " in " + (active === "all" ? "all coverage scopes." : scopes[active].toLowerCase() + " reporting.");
    }
    for (const [scope, label] of options) {
      const button = E("button",label);button.type="button";button.dataset.scope=scope;
      button.setAttribute("aria-controls",stream.id);button.addEventListener("click",()=>render(scope));
      filters.append(button);buttons.push(button);
    }
    const links = E("div","","region-news-links");
    links.append(A("Continuing coverage, polls & votes ↓","#district-service-desk"),A("Member TV, radio & podcasts ↓","#district-on-air"));
    const updates = E("section","","region-rolling");updates.hidden = true;
    updates.setAttribute("aria-label","Rolling district publisher feed");
    const accepted = new Set(["verified_district_geography","named_2026_district","verified_current_house_member","editor_verified_house_member"]);
    const titles = new Set([...unique.values()].map(s=>s.title.toLowerCase().replace(/[^a-z0-9]/g,"")));
    function fromFeed(feed) {
      if (feed?.seat !== seat || !Array.isArray(feed.articles)) return;
      const rows=[];
      for(const item of feed.articles) {
        const url=safe(item?.url);
        if(!url || unique.has(url) || !item.source || !item.title || !accepted.has(item.match_reason)
          || !Object.hasOwn(scopes,item.scope) || (item.source_kind && item.source_kind !== "publisher")
          || new URL(url).hostname === "news.google.com") continue;
        const stamp=new Date(item.published_at);
        if(!Number.isFinite(stamp.valueOf()) || Date.now()-stamp.valueOf()>35*86400000 || stamp.valueOf()-Date.now()>7200000) continue;
        const normalized=item.title.toLowerCase().replace(/[^a-z0-9]/g,"");
        if(titles.has(normalized)||rows.some(r=>r.href===url || r.normalized===normalized)) continue;
        const parts=new Intl.DateTimeFormat("en",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(stamp);
        const part=key=>parts.find(p=>p.type===key)?.value;
        const ymd=part("year")+"-"+part("month")+"-"+part("day");
        rows.push({title:item.title,source:item.source,href:url,date:ymd,scope:item.scope,
          place:item.geography || (item.match_reason==="verified_district_geography" ? seat+" region" : seat+" delegation"),topic:scopes[item.scope],normalized,stamp});
      }
      if(!rows.length)return;
      const heading=E("h3","New from the publisher feeds");
      const dateFormat=new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"});
      const checked=new Date(feed.checked || "");
      const line=E("p",Number.isFinite(checked.valueOf()) ? "Direct publisher feeds checked "+dateFormat.format(checked)+" Eastern." : "Original publisher links matched to this district.","region-source");
      const list=E("ul");list.append(...rows.sort((a,b)=>b.stamp-a.stamp).slice(0,6).map(card));
      updates.replaceChildren(heading,line,list);
      updates.hidden=false;
    }
    window.addEventListener("politics:district-news",event=>fromFeed(event.detail));
    fromFeed(window.PoliticsDistrictNewsSnapshot);
    box.append(filters,status,stream,updates,links);render("all");
    root.append(box);addJump("District news",box.id);
  }
  function gallery(d) {
    const images = (Array.isArray(d.places) ? d.places : []).filter(validPhoto);
    if (!images.length) return;
    const box = section("region-places","The visual atlas","Around the district","Photographs of actual communities in the district, with image credits and originals.");
    const grid = E("div","","region-place-grid");
    grid.append(...images.map(img=>figure(img,false)));box.append(grid);
    sources(d,box,d.placesSource,d.placesNote);
    box.append(A("Explore the official boundary and communities ↓","#district-overview","region-to-map"));
    root.append(box);addJump("Places & photos",box.id);
  }
  fetch("data/politics-district-profiles.json", {cache:"no-cache"})
    .then(r => r.ok ? r.json() : null)
    .then(index => {
      if (index?.schema !== 1 || !Array.isArray(index.districts) || !index.districts.includes(seat)) return null;
      return fetch("data/politics-district-profiles/" + seat.toLowerCase() + ".json",{cache:"no-cache"})
        .then(r=>r.ok?r.json():null);
    })
    .then(d => {
      if (d?.schema !== 1 || d.id !== seat) return;
      document.body.dataset.regionalEdition = "true";
      useHero(d);
      reporting(d);
      data(d);
      metrics(d);
      gallery(d);
      root.hidden = !root.children.length;
      if (/^#region-(reporting|data|places)$/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }).catch(error=>console.warn("Regional district edition:",error));
})();

