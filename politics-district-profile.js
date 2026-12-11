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
    if (d.kicker) copy.querySelector(".dpe-kicker").textContent = "The House Desk  /  " + seat + (d.newsroom ? "" : "  /  " + d.kicker);
    if (d.description) copy.querySelector(".dpe-deck").textContent = d.description;
    const title=copy.querySelector("h1");
    if (d.newsroom && d.headline && title) {
      const fit=()=>{if(title.textContent!==d.headline)title.textContent=d.headline;};
      new MutationObserver(fit).observe(title,{childList:true,subtree:true,characterData:true});
      fit();
    }
    const edition = E("div", "", "region-hero-grid");
    edition.append(copy);
    if (!d.newsroom && validPhoto(d.hero)) edition.append(figure(d.hero, true));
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
      if (!d.newsroom && m.target === "region-data" && root.querySelector("#region-data")) count.append(A(form(m.value,m.unit,m.digits),"#region-data"));
      else count.append(E("strong", form(m.value,m.unit,m.digits)));
      card.append(E("dt", m.label), count);
      if (Number.isFinite(m.moe)) count.append(E("span", " ±" + form(m.moe,m.moeUnit || m.unit,m.digits), "region-moe"));
      const foot = E("dd", "", "region-metric-foot");
      foot.append(E("span", m.note), source(d,m.source)); card.append(foot); grid.append(card);
    }
    const chart=document.getElementById("region-data");
    if(d.newsroom && chart) chart.querySelector("header").after(grid);
    else root.prepend(grid);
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
    const returns = d.newsroom ? null : election(d,d.election);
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
    if(!d.newsroom)addJump("District data",box.id);
  }
  function reporting(d) {
    const curated = (Array.isArray(d.news) ? d.news : []).filter(x =>
      Object.hasOwn(scopes,x.scope) && x.source && x.title && x.place && date(x.date) && safe(x.href));
    if (!curated.length && !d.newsroom) return;
    const newsroom = Boolean(d.newsroom);
    const primary = newsroom ? "local" : "all";
    let active = primary, expanded = false, feedRows = [], feedChecked = "";
    const keys = new Set(["verified_district_geography","named_2026_district","verified_current_house_member","editor_verified_house_member"]);
    const normalize = text => (text || "").toLowerCase().replace(/^the\s+/,"").replace(/[^a-z0-9]/g,"");
    const paperNames = new Set((d.publishers || []).filter(p=>p.kind==="Newspaper").map(p=>normalize(p.name)));
    const now = Date.now();
    const box = section("region-reporting",d.newsroomLabel || (newsroom ? "Northeast Indiana newsroom" : "The regional wire"),newsroom ? "District news" : "What’s happening here",
      d.newsroomDeck || (newsroom ? "Local reporting first, with Indiana and national coverage when it connects to this district." : "Original reporting from local, statewide and national outlets. Every story links back to its publisher."));
    if (d.boundary?.label && safe(d.boundary.href)) {
      const note=E("p","","region-source");
      note.append(A(d.boundary.label,safe(d.boundary.href)));
      box.querySelector("header").append(note);
    }
    const header = box.querySelector("header");
    const filters = E("div","","region-news-filter");
    filters.setAttribute("role","group");filters.setAttribute("aria-label","Filter district headlines by coverage");
    const stream = E("div","","region-news-grid");stream.id="region-news-results";
    const status = E("p","","region-sr-only");status.setAttribute("role","status");
    const buttons = new Map();
    const options = newsroom
      ? {local:"Local",state:d.stateLabel || "Indiana",national:"National",all:"All"}
      : {all:"All reporting",...scopes};
    let lead;
    if (newsroom) {
      lead=E("div","","region-news-lead");lead.hidden=true;
      if (d.publishers?.length) header.append(A("Local papers & newsrooms ↓","#region-publishers","region-source-jump"));
    }
    const updates=E("p","","region-source region-news-check");
    function card(s, feature=false) {
      const row=E(feature?"article":"li");
      const meta=E("p",s.source+" · ","region-story-meta");
      const stamp=E("time",date(s.date));stamp.dateTime=s.date;meta.append(stamp);
      if (s.access) meta.append(document.createTextNode(" · "+s.access));
      const headline=E(feature?"h3":"h4");headline.append(A(s.title,safe(s.href)));
      const context=E("p","","region-story-place");
      context.append(E("strong",s.place));
      if (s.topic || s.context) context.append(document.createTextNode(" · "+[s.topic,s.context].filter(Boolean).join(" · ")));
      row.append(meta,headline,context);
      const reference=safe(s.record?.href) || (/^#(?:region|congressional-record)-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.record?.href || "") ? s.record.href : "");
      if (s.record?.label && reference) row.append(A(s.record.label,reference,"region-story-record"));
      return row;
    }
    function select(scope,full=false) {
      active=scope;expanded=full;render();
    }
    function uniqueStories() {
      const urls=new Set(), titles=new Set(), rows=[];
      for (const story of [...curated,...feedRows]) {
        const url=new URL(story.href);url.search=Array.from(url.searchParams.keys()).length
          && [...url.searchParams.keys()].every(k=>k.startsWith("utm_"))?"":url.search;
        url.hash="";
        const link=url.href.replace(/\/$/,""), title=normalize(story.title);
        if (urls.has(link)||titles.has(title)) continue;
        urls.add(link);titles.add(title);rows.push(story);
      }
      return rows.sort((a,b)=>b.date.localeCompare(a.date));
    }
    function render() {
      for (const [scope,b] of buttons) b.setAttribute("aria-pressed",String(scope===active));
      const rows=uniqueStories();
      const feature=newsroom && (active==="all" || active==="local")
        ? rows.find(s=>s.scope==="local" && normalize(s.source)===normalize(d.leadPublisher) && date(s.date)
            && now-Date.parse(s.date+"T12:00:00Z")<14*86400000)
          || rows.find(s=>s.scope==="local" && (s.kind==="newspaper" || paperNames.has(normalize(s.source))) && date(s.date)
            && now-Date.parse(s.date+"T12:00:00Z")<14*86400000)
        : null;
      if (lead) {
        lead.replaceChildren();
        if (feature) lead.append(E("p","From the local papers","region-label"),card(feature,true));
        lead.hidden=!feature;
      }
      stream.replaceChildren();
      let total=0;
      for (const [scope,label] of Object.entries(scopes)) {
        if (active!=="all" && scope!==active) continue;
        const all=rows.filter(s=>s.scope===scope);
        const entries=all.filter(s=>s!==feature);
        total+=all.length;
        const stack=E("section","","region-news-stack");stack.dataset.scope=scope;
        const title=E("h3", newsroom && active==="local" ? (d.localLabel || "Around northeast Indiana") : (d.scopeLabels?.[scope] || label));stack.append(title);
        if (entries.length) {
          const list=E("ul");
          const visible=expanded ? entries : active==="all" ? entries.slice(0,3) : entries.slice(0,8);
          list.append(...visible.map(s=>card(s)));stack.append(list);
          if (entries.length>visible.length) {
            const button=E("button",newsroom ? "More "+label.toLowerCase()+" headlines" : "See all "+all.length+" "+label.toLowerCase()+" stories","region-more-stories");
            button.type="button";
            button.addEventListener("click",()=>{
              select(scope,true);stream.querySelector("h4 a")?.focus();
            });
            stack.append(button);
          }
        } else if (!all.length) stack.append(E("p","No directly relevant articles have been verified in this coverage category yet.","region-empty"));
        if (entries.length || !all.length) stream.append(stack);
      }
      stream.classList.toggle("is-filtered",active!=="all");
      status.textContent=number(total)+(total===1?" story":" stories")+" in "+(active==="all"?"all scopes.":scopes[active].toLowerCase()+" reporting.");
      const stamp=new Date(feedChecked);
      const formatter=new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"});
      const notes=[];
      if (Number.isFinite(stamp.valueOf())) notes.push("Publisher feeds last checked "+formatter.format(stamp)+" ET");
      if (date(d.newsChecked)) notes.push("Selected links verified "+date(d.newsChecked));
      updates.textContent=notes.join(" · ");
      updates.hidden=!notes.length;
    }
    for (const [scope,label] of Object.entries(options)) {
      const button=E("button",label);button.type="button";button.dataset.scope=scope;
      button.setAttribute("aria-controls",stream.id);button.addEventListener("click",()=>select(scope));
      filters.append(button);buttons.set(scope,button);
    }
    function fromFeed(feed) {
      if (feed?.seat!==seat || !Array.isArray(feed.articles)) return;
      feedChecked=feed.checked || "";
      feedRows=[];
      for(const item of feed.articles) {
        const url=safe(item?.url);
        if(!url || !item.source || !item.title || !keys.has(item.match_reason) || !Object.hasOwn(scopes,item.scope)
          || (item.source_kind && item.source_kind!=="publisher") || new URL(url).hostname==="news.google.com") continue;
        const stamp=new Date(item.published_at);
        if(!Number.isFinite(stamp.valueOf()) || Date.now()-stamp.valueOf()>35*86400000 || stamp.valueOf()-Date.now()>7200000) continue;
        const parts=new Intl.DateTimeFormat("en",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(stamp);
        const part=key=>parts.find(p=>p.type===key)?.value;
        const ymd=part("year")+"-"+part("month")+"-"+part("day");
        feedRows.push({title:item.title,source:item.source,href:url,date:ymd,scope:item.scope,
          place:item.geography || (item.match_reason==="verified_district_geography" ? seat+" region" : seat+" delegation"),
          topic:item.topic && item.topic!=="REGIONAL REPORTING" ? item.topic : "",kind:item.medium,published_at:item.published_at});
      }
      render();
    }
    const links=E("div","","region-news-links");
    if(Array.isArray(d.issues) && d.issues.length) links.append(A("Local issue files ↓","#region-issue-files"));
    links.append(A("TV, radio & podcasts ↓","#district-on-air"),A("Published polls & voting records ↓","#district-service-desk"));
    box.append(filters);
    if (lead) box.append(lead);
    box.append(status,stream,updates,links);
    if (!d.curatedOnly) window.addEventListener("politics:district-news",event=>fromFeed(event.detail));
    if (!d.curatedOnly && window.PoliticsDistrictNewsSnapshot) fromFeed(window.PoliticsDistrictNewsSnapshot);
    else render();
    root.append(box);if(!newsroom)addJump("District news",box.id);
  }
  function publishers(d) {
    const outlets=(Array.isArray(d.publishers) ? d.publishers : []).filter(p=>p.name && p.area && p.kind && safe(p.href));
    if (!outlets.length) return;
    const box=section("region-publishers","Read the local press","Local papers & newsrooms",
      "Go directly to the outlets covering the district. Publishers set their own access and subscription rules.");
    const drawer=E("details","","region-outlet-directory");
    const list=E("ul","","region-outlet-list");
    for(const o of outlets) {
      const li=E("li");
      li.append(A(o.name,safe(o.href)),E("span",o.area+" · "+o.kind));
      list.append(li);
    }
    const primary=E("div","","region-outlet-featured");
    for(const o of outlets.slice(0,5)) primary.append(A(o.name,safe(o.href)));
    // The full directory follows the lead strip in DOM and connects each link
    // to both its home coverage and medium.
    drawer.append(E("summary","See all "+number(outlets.length)+" district outlets"),list);
    box.append(primary,drawer);
    root.append(box);
  }
  const fixedDeskTypes = ["campus","decisions"];
  const storyAnchor = href => typeof href === "string" && /^#onair-[a-f0-9]{20}$/.test(href) ? href : "";
  const linkKey = href => {
    if (!href || href.startsWith("#")) return href;
    const u=new URL(href);
    for(const key of [...u.searchParams.keys()]) if(key.startsWith("utm_")) u.searchParams.delete(key);
    return u.href.replace(/\/$/,"");
  };
  const simpleLinks = (rows, used = new Set()) => {
    const ul=E("ul","","region-desk-source-links");
    for(const row of Array.isArray(rows)?rows:[]) {
      const href=safe(row?.href);
      if(!href || !row.label || used.has(linkKey(href)))continue;
      used.add(linkKey(href));
      const li=E("li");li.append(A(row.label,href));ul.append(li);
    }
    return ul.children.length?ul:null;
  };
  const rowDate = iso => {
    const t=E("time",date(iso));t.dateTime=iso;return t;
  };
  function campusDesk(d) {
    const rows=Array.isArray(d.rows)?d.rows.filter(r=>r.campus&&r.title&&r.source&&date(r.date)&&safe(r.href)).sort((a,b)=>b.date.localeCompare(a.date)):[];
    const outlets=Array.isArray(d.outlets)?d.outlets.filter(o=>o?.name&&o.city&&safe(o.href)):[];
    if(!rows.length && !outlets.length)return null;
    const box=section("region-campus","Higher education","Campus desk","District campus reporting, institutional announcements and original records. Source types are labeled.");
    box.classList.add("region-extra-desk","region-campus-desk");
    const seen=new Set();
    const list=E("ul","","region-desk-grid");
    const rendered=[];
    for(const r of rows) {
      const href=safe(r.href);
      if(seen.has(linkKey(href)))continue;
      seen.add(linkKey(href));
      const item=E("li","","region-desk-item");
      item.dataset.track=String(r.track || "");
      const meta=E("p","","region-desk-meta");
      meta.append(E("strong",r.campus),document.createTextNode((r.city?" · "+r.city:"")+" · "),rowDate(r.date));
      const name=E("h3");name.append(A(r.title,href));item.append(meta,name);
      const origin=E("p",r.source,"region-desk-origin");
      if (r.track) {
        const kind=E("span",r.track,"region-campus-kind");
        kind.dataset.kind=r.track==="Student reporting"?"student":r.track==="Official record"?"official":"campus";
        origin.append(kind);
      }
      item.append(origin);
      if(r.context)item.append(E("p",r.context,"region-desk-context"));
      if(r.status){
        const past=date(r.eventDate) && Date.parse(r.eventDate+"T23:59:59-05:00")<Date.now();
        item.append(E("p",past ? "Past scheduled date · "+date(r.eventDate) : r.status,"region-desk-status"));
      }
      const related=simpleLinks(r.related,new Set([linkKey(href)]));
      if(related)item.append(E("p","Original records","region-desk-provenance"),related);
      rendered.push(item);
    }
    const recentCount=8;
    if(rendered.length>0){
      list.append(...rendered.slice(0,recentCount));box.append(list);
      if(rendered.length>recentCount){
        const past=E("details","","region-desk-drawer");
        const archive=E("ul","","region-desk-grid");archive.append(...rendered.slice(recentCount));
        past.append(E("summary","More campus coverage"),archive);box.append(past);
      }
    }
    if(outlets.length){
      const directory=E("details","","region-desk-drawer");
      const list=E("ul","","region-outlet-list");
      for(const o of outlets){
        const item=E("li");
        item.append(A(o.name,safe(o.href)),E("span",o.city+(o.type?" · "+o.type:"")));
        const student=safe(o.studentHref);
        if(student&&student!==safe(o.href))item.append(A(o.studentLabel || "Student newsroom",student));
        list.append(item);
      }
      directory.append(E("summary","Campus source directory"),list);box.append(directory);
    }
    if(date(d.checked))box.append(E("p","Sources checked "+date(d.checked)+".","region-source"));
    return box;
  }
  function decisionsDesk(d) {
    const rows=(Array.isArray(d.rows)?d.rows:[]).filter(r=>r.title && r.body && date(r.date) && r.source
      && (safe(r.href)||safe(r.agendaHref)||safe(r.decisionHref)));
    if(!rows.length)return null;
    const box=section("region-decisions","Official local records","What’s being decided","City, county and school-board records. Scheduled agenda items are not votes; results appear only with a verified record.");
    box.classList.add("region-extra-desk","region-decision-desk");
    const parts=new Intl.DateTimeFormat("en",{timeZone:"America/Indiana/Indianapolis",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k)?.value;
    const today=part("year")+"-"+part("month")+"-"+part("day");
    // A date-only record outside the pilot can be marked past only after
    // the date has elapsed in all fifty states; don't invent local tip times.
    const nationalPast=iso=>Date.now()>Date.parse(iso+"T23:59:59-10:00");
    const classify=r=>{
      if (r.state==="cancelled"||r.state==="postponed")return "changed";
      if((r.state==="decided"||r.state==="discussion")&&safe(r.decisionHref||r.href)&&r.date<=today)return "recorded";
      if(d.nationwide ? nationalPast(r.date) : r.date<today)return "unverified";
      return "scheduled";
    };
    const used=new Map();
    const headerLabels={scheduled:"Upcoming meetings",recorded:"Verified decisions & proceedings",unverified:"Past agendas awaiting a verified outcome",changed:"Cancellations & postponements"};
    for(const group of Object.keys(headerLabels)){
      const entries=rows.filter(r=>classify(r)===group).sort((a,b)=>group==="scheduled"?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
      if(!entries.length)continue;
      const lane=E("div","","region-decision-lane");
      const heading=E("h3",headerLabels[group]);lane.append(heading);
      const list=E("ul","","region-desk-grid");
      for(const r of entries){
        const item=E("li","","region-desk-item");
        const label=group==="unverified" ? "Outcome not verified" : group==="recorded" ? (r.status || "Official record") : group==="changed" ? (r.status || (r.state==="cancelled"?"Canceled":"Postponed")) : (r.status || "Scheduled");
        const tag=E("p",label,"region-desk-status");tag.dataset.stage=group;
        const meta=E("p","","region-desk-meta");
        meta.append(E("strong",r.body),document.createTextNode(" · "),rowDate(r.date));
        if(r.time) {
          const zone=typeof r.timeZone==="string" && /^(ET|CT|MT|PT|AKT|HT|[ECMP][SD]T|AK[SD]T|HST)$/.test(r.timeZone) ? r.timeZone : "";
          if(!d.nationwide || zone || /\b(ET|CT|MT|PT|[ECMP][SD]T|AK[SD]T|HST)\b/.test(r.time)) {
            const clock=zone && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? (()=>{const [h,m]=r.time.split(":");return ((+h)%12||12)+":"+m+(+h<12?" a.m. ":" p.m. ")+zone;})() : r.time+(zone&&!r.time.includes(zone)?" "+zone:"");
            meta.append(document.createTextNode(" · "+clock));
          }
        }
        item.append(tag,E("h4",r.title),meta);
        const place=r.jurisdiction || r.place;
        if(place || r.context)item.append(E("p",[place,r.context].filter(Boolean).join(" · "),"region-desk-context"));
        const source=E("p",r.source,"region-desk-origin");item.append(source);
        const links = [];
        if (safe(r.agendaHref)) links.push({href:r.agendaHref,label:r.agendaLabel || "Agenda / public notice"});
        if (group==="recorded" && safe(r.decisionHref||r.href)) links.push({href:r.decisionHref||r.href,label:r.decisionLabel || "Official record of action"});
        if (group!=="recorded" && safe(r.href) && safe(r.href)!==safe(r.agendaHref)) links.push({href:r.href,label:r.recordLabel || "Meeting record"});
        const ul=E("ul","","region-desk-source-links");
        for(const l of links) {
          const href=safe(l.href),key=linkKey(href);
          if(ul.querySelector('[data-source-key]') && [...ul.querySelectorAll('[data-source-key]')].some(a=>a.dataset.sourceKey===key))continue;
          const li=E("li");
          if(used.has(key))li.append(A(l.label+" (shared above)","#"+used.get(key)));
          else {
            const a=A(l.label,href);a.dataset.sourceKey=key;
            a.id=box.id+"-source-"+(used.size+1);used.set(key,a.id);li.append(a);
          }
          ul.append(li);
        }
        if(ul.children.length)item.append(ul);
        list.append(item);
      }
      const cap=group==="scheduled"?4:3;
      const remaining=[...list.children].slice(cap);
      lane.append(list);
      if(remaining.length) {
        const more=E("details","","region-desk-drawer");
        const extra=E("ul","","region-desk-grid");
        extra.append(...remaining);
        more.append(E("summary",group==="scheduled"?"More upcoming meetings":"More "+(group==="recorded"?"verified records":group==="changed"?"cancellations & postponements":"past agendas")),extra);
        lane.append(more);
      }
      box.append(lane);
    }
    if(date(d.checked))box.append(E("p","Sources checked "+date(d.checked)+". Initial coverage, not a list of all district meetings. An unavailable outcome does not establish a cancellation.","region-source"));
    return box;
  }
  function scrollRegionalAnchor() {
    const anchor=location.hash.slice(1);
    if(!/^[a-z0-9-]+$/.test(anchor))return;
    const target=document.getElementById(anchor);
    if(!target)return;
    const timeline=target.closest(".region-story-timeline");
    const deskDrawer=target.closest(".region-desk-drawer");
    if(timeline)timeline.open=true;
    if(deskDrawer)deskDrawer.open=true;
    if(timeline || /^(region-(reporting|publishers|data|places|issue-files|campus|decisions|story-timelines|district-source-audit)(-(directory-)?source-\d+)?)$/.test(anchor)
       || target.classList.contains("region-issue-file")) requestAnimationFrame(()=>target.scrollIntoView({block:"start"}));
  }
  function addLocalDeskJumps() {
    const mast=document.querySelector("#region-reporting .region-section-head"), timeline=document.querySelector(".region-story-timeline");
    if(!mast)return;
    const items=[["Campus desk","region-campus"],["What’s being decided","region-decisions"],["Follow the story",timeline?.id]];
    const links=E("nav","","region-local-jumps");
    links.setAttribute("aria-label","District reporting desks");
    for(const [label,id] of items) if(id&&document.getElementById(id)) links.append(A(label,"#"+id));
    mast.querySelector(".region-local-jumps")?.remove();
    if(links.children.length)mast.append(links);
  }
  async function localDesks(d) {
    const types=fixedDeskTypes.filter(k=>Array.isArray(d.desks)&&d.desks.includes(k));
    if(!types.length)return;
    const profiles=await Promise.all(types.map(async k=>{
      try{
        const r=await fetch("data/politics-district-desks/"+seat.toLowerCase()+"-"+k+".json",{cache:"no-cache"});
        const payload=r.ok?await r.json():null;
        return payload?.schema===1 && payload.district===seat ? (k==="campus"?campusDesk(payload):decisionsDesk(payload)):null;
      } catch{return null;}
    }));
    const axes=profiles.filter(Boolean);
    if(!axes.length)return;
    const publisher=document.getElementById("region-publishers");
    if(publisher)publisher.before(...axes);else root.prepend(...axes);
    addLocalDeskJumps();
    scrollRegionalAnchor();
  }
  function issueTimeline(issue) {
    const timeline=issue.timeline;
    if(!timeline?.id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(timeline.id) || !Array.isArray(timeline.rows))return null;
    const records=timeline.rows.map(r=>({...r,href:safe(r?.href)||storyAnchor(r?.href)})).filter(r=>r.href&&r.title&&r.source&&r.type&&date(r.date));
    if(!records.length)return null;
    const details=E("details","","region-story-timeline");details.id=timeline.id;
    const summary=E("summary");
    summary.append(E("strong","Follow the story"),E("span",timeline.title || issue.title));
    details.append(summary);
    const list=E("ol");
    const refs=new Map();
    for(const r of records.sort((a,b)=>a.date.localeCompare(b.date))){
      const key=linkKey(r.href);
      if(refs.has(key))continue;
      const item=E("li");
      item.id=timeline.id+"-"+(refs.size+1);refs.set(key,item.id);
      const label=E("div","","region-timeline-date");label.append(rowDate(r.date),E("span",r.type,"region-timeline-kind"));
      const content=E("div","","region-timeline-content");
      content.append(E("h4",r.title));
      if(r.context)content.append(E("p",r.context));
      content.append(A(r.source,r.href));
      item.append(label,content);list.append(item);
    }
    details.append(list);
    return {details,refs};
  }

  function nationalDeskHrefList(rows, requiredClass = "") {
    const keys = new Map();
    const list=E("ul","","region-national-outlets");
    for (const row of Array.isArray(rows) ? rows : []) {
      const href=safe(row?.href), title=row?.name;
      if(!href || !title) continue;
      const item=E("li","","region-national-source");
      const key=linkKey(href);
      item.append(E("strong",title));
      const details=[row.city,row.type,row.overlap].filter(Boolean);
      if(details.length)item.append(E("span",details.join(" · ")));
      if(row.description)item.append(E("span",row.description));
      if(!keys.has(key)){
        const a=A(row.label || "Open original source",href);
        a.id=requiredClass+"-directory-source-"+(keys.size+1);
        keys.set(key,a.id);
        item.append(a);
      } else item.append(A("Same official source","#"+keys.get(key)));
      const refs=(Array.isArray(row.related)?row.related:[]).filter(r=>safe(r.href)&&linkKey(safe(r.href))!==key);
      const related=simpleLinks(refs);
      if(related)item.append(related);
      list.append(item);
    }
    return list;
  }
  function nationalStateLabel(section, text, tone) {
    const label=E("p",text,"region-national-state");
    label.dataset.level=tone;
    section.querySelector("header")?.append(label);
  }
  function nationalDirectory(section, title, sources, summary, id) {
    const list=nationalDeskHrefList(sources,id);
    if(!list.children.length)return false;
    const directory=E("details","","region-desk-drawer region-national-directory");
    directory.append(E("summary",title),E("p",summary,"region-source"),list);
    section.append(directory);
    return true;
  }
  function nationalCampus(d) {
    const rows=Array.isArray(d?.rows)?d.rows:[];
    const outlets=Array.isArray(d?.outlets)?d.outlets:[];
    const box=(rows.length && campusDesk({rows,checked:d?.checked})) || section("region-campus","Higher education","Campus desk","Original campus and student news, when a district connection can be verified.");
    box.classList.add("region-extra-desk","region-campus-desk");
    const directory=nationalDirectory(box,"Campus source directory",outlets,
      "These are NCES/IPEDS reporting locations matched to an official congressional outline. A reporting location is not an inventory of every site or campus program.","region-campus");
    if(box.querySelector(".region-desk-item")) nationalStateLabel(box,"Dated campus reporting","published");
    else if(directory)nationalStateLabel(box,"Source directory · no verified campus article published here yet","directory");
    else nationalStateLabel(box,"No verified campus reporting location or article on file","empty");
    return box;
  }
  function nationalDecisions(d, governmentSources) {
    const rows=Array.isArray(d?.rows)?d.rows:[];
    const box=(rows.length && decisionsDesk({rows,checked:d?.checked,nationwide:true})) || section("region-decisions","Official local records","What’s being decided","Local council, county and school-board records. A source listing or agenda does not establish that a proposal passed.");
    box.classList.add("region-extra-desk","region-decision-desk");
    const src = Array.isArray(d?.sourceIds)?d.sourceIds.flatMap(ref=>{
      const id=typeof ref==="string"?ref:ref?.id, source=id&&Object.hasOwn(governmentSources||{},id)?governmentSources[id]:null;
      if(!source?.name||!safe(source.href))return [];
      const overlap=typeof ref==="object" && ref ? ref.overlap : source.overlap;
      const registry=source.coverageLevel==="registered-domain";
      const meeting=date(source.meetingDate);
      const coverage=source.coverageLevel==="official-agenda" ?
        (source.linkOnly ? "Official agenda document"+(meeting?" · "+meeting:"") : "Official agenda or records index") :
        source.coverageLevel==="official-minutes" ?
        (source.linkOnly ? "Official minutes document"+(meeting?" · "+meeting:"") : "Official minutes or recorded proceedings") :
        registry ? "Registered .gov domain · site not checked" : "Official government homepage · agenda not verified";
      return [{name:source.name,city:source.jurisdiction,type:source.type,registry,
        overlap:overlap==="whole"?"Entire jurisdiction in district":overlap==="partial"?"Part of jurisdiction in district":overlap==="reference-point"?"Representative point in district; jurisdiction may cross district lines":typeof overlap==="string"?overlap:"",
        href:source.href,label:coverage}];
    }):[];
    const directory=nationalDirectory(box,"Verified local public-record sources",src.filter(s=>!s.registry),
      "Jurisdiction overlap identifies relevant public offices, not a complete list of city councils, school boards or meetings. A homepage is not a verified live agenda feed.","region-decisions");
    const registry=nationalDirectory(box,"Government domains from the registry",src.filter(s=>s.registry),
      "CISA lists these domains as government-owned. Site availability, agency coverage and live agendas are not verified by this listing.","region-government-registry");
    if(box.querySelector(".region-desk-item")) nationalStateLabel(box,"Dated local records · check each item’s status","published");
    else if(directory)nationalStateLabel(box,"Source directory · no dated agenda or decision published here yet","directory");
    else if(registry)nationalStateLabel(box,"Registry directory only · no verified agency agenda or dated record published here yet","directory");
    else nationalStateLabel(box,"No local government source or dated record verified here yet","empty");
    return box;
  }
  function nationalTimelines(timelines, office, boundaryNote) {
    const box=section("region-story-timelines","Original records, in order","Follow the story","Timelines connect verified documents, public actions or recorded votes. A federal vote is not evidence of a district-level outcome.");
    box.classList.add("region-extra-desk","region-timeline-desk","region-records");
    if(typeof boundaryNote==="string" && boundaryNote)box.append(E("p",boundaryNote,"region-source"));
    if(office?.status==="former; seat vacant" && office.name && date(office.serviceEnded) && safe(office.vacancySource)){
      const vacancy=E("p",office.name+" left office "+date(office.serviceEnded)+". These records are historical. ","region-source");
      vacancy.append(A("House Clerk vacancy record",safe(office.vacancySource)));
      box.append(vacancy);
    }
    const names=new Set();
    for(const t of Array.isArray(timelines)?timelines:[]) {
      if(!t?.id || !t.title || names.has(t.id))continue;
      const story=issueTimeline({title:t.title,timeline:t});
      if(!story || story.refs.size<2)continue;
      names.add(t.id);
      if(t.scope || t.member) {
        const labels=[t.congress===119?"119th Congress":null,t.scope,t.member,t.status].filter(Boolean).join(" · ");
        story.details.querySelector("summary").append(E("small",labels,"region-timeline-scope"));
      }
      const links = simpleLinks(t.references,new Set(story.refs.keys()));
      if(links)story.details.append(links);
      box.append(story.details);
    }
    nationalStateLabel(box,names.size?"Documented timelines":"No documentary timeline published for this district yet",names.size?"published":"empty");
    return box;
  }
  function nationalCoverage(host, info, state, d, missing) {
    const audit=E("details","","region-desk-drawer region-national-audit");
    audit.id="region-district-source-audit";
    audit.append(E("summary","Coverage and sources"));
    const copy=E("p","","region-source");
    const boundary=d?.boundaryLabel || state?.boundaryLabel || info.boundaryLabel;
    const notes=[];
    if(boundary) notes.push(boundary);
    if(date(info.checked))notes.push("National inventory checked "+date(info.checked));
    if(missing)notes.push("The current district source file did not load. This is not proof no public records exist.");
    else notes.push("This is a starting inventory, not full coverage of the district.");
    copy.textContent=notes.join(" · ");audit.append(copy);
    const count=info.coverage||{};
    const titles=[
      ["campusDirectories","districts with at least one campus reporting location"],
      ["datedCampus","districts with initial dated campus reporting in the national inventory"],
      ["governmentDirectories","districts with at least one government source or registry domain"],
      ["verifiedLocalPortals","districts with an independently verified government homepage or record source"],
      ["agendaOrMinutes","districts with a verified agenda or minutes source"],
      ["datedDecisions","districts with dated decisions desk records"],
      ["documentedTimelines","districts with at least one documented timeline"],
      ["localTimelines","districts with a local-action timeline in this national starter"],
      ["regionalNewsrooms","districts with a dedicated regional reporting front in this national inventory"],
      ["reviewedAirportDistricts","districts with a new, dual-map verified airport funding trail"],
      ["faaAwardDistricts","districts with an exact FAA award linked in that airport wave"],
    ];
    const census=E("ul","","region-national-coverage-list");
    for(const [k,label] of titles) if(Number.isSafeInteger(count[k]) && count[k]>=0 && count[k]<=info.districts.length)
      census.append(E("li",number(count[k])+" of "+number(info.districts.length)+" "+label));
    if(census.children.length) audit.append(census);
    const manifest=simpleLinks(info.provenance);
    if(manifest)audit.append(manifest);
    host.append(audit);
  }
  // Native original-publisher collection is an optional, separate 120th
  // Congress input. It cannot replace curated stories or official civic data.
  async function originalLocalWire() {
    if (seat === "FL-12" || seat === "IN-03") return null;
    const code=seat.slice(0,2), folder="data/politics-district-original/";
    const signal=typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(3500) : undefined;
    async function load(path) {
      const r=await fetch(folder+path,{cache:"no-cache",signal});
      return r.ok ? await r.json() : null;
    }
    const correctInfo=(d)=>d?.schema===1 && d?.congress===120 && d?.dataset==="original-local"
      && /^[a-f0-9]{64}$/.test(d.geography_sha256 || "");
    const str=(v,n=320)=>typeof v==="string" && !!v.trim() && v.length<=n;
    const host=(v)=>new URL(v).hostname.replace(/^www\./,"");
    try {
      const index=await load("index.json");
      if (!correctInfo(index) || !Array.isArray(index.states) || !index.states.some(s=>typeof s==="string" && s.toUpperCase()===code)) return null;
      const shard=await load(code.toLowerCase()+".json");
      if (!correctInfo(shard) || shard.state!==code || shard.geography_sha256!==index.geography_sha256) return null;
      const raw=shard.districts?.[seat]?.articles;
      if (!Array.isArray(raw) || !raw.length || raw.length>30) return null;
      const now=Date.now(), pubs=new Map(), normal=new Set();
      const rows=[];
      let checked="";
      for (const m of raw) {
        const href=safe(m?.url), sourceHref=safe(m?.source_url);
        if (!m || m.district_id!==seat || m.scope!=="local" || m.source_kind!=="publisher"
            || m.match_reason!=="verified_district_geography" || m.geography_vintage!=="120th Congress"
            || !str(m.source,120) || !str(m.byline,150) || !str(m.title) || !str(m.geography,100)
            || !href || !sourceHref || host(href)!==host(sourceHref) || /(^|\.)google\.com$/.test(host(href))
            || !Array.isArray(m.geography_proof) || !m.geography_proof.length || !safe(m.geography_proof[0])
            || !date(m.published_local_date) || !date(String(m.collected_at).slice(0,10))) continue;
        const publish=Date.parse(m.published_at), collect=Date.parse(m.collected_at);
        if (!Number.isFinite(publish) || !Number.isFinite(collect) || publish>collect || collect>now
            || now-publish>21*86400000) continue;
        const key=href.replace(/\/$/,"");
        if (normal.has(key)) continue;
        normal.add(key);
        checked=[checked,m.collected_at.slice(0,10)].sort()[1];
        rows.push({href, date:m.published_local_date, source:m.source+" · "+m.byline,
          title:m.title,place:m.geography,scope:"local",kind:"Local reporting"});
        if (!pubs.has(host(href))) pubs.set(host(href),{
          name:m.source,href:sourceHref,area:m.geography,kind:"Original publisher"});
      }
      if (!rows.length) return null;
      return {rows,checked,publishers:[...pubs.values()],label:seat+" Newsroom",localLabel:seat,
        stateLabel:"Statewide",deck:"Recent original publisher reporting from verified places within "+seat+". Additional stories are added as they are verified.",
        boundary:{label:"U.S. Census · current 120th Congress boundaries",href:"https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html"}};
    } catch { return null; }
  }
  async function nationalDistrictDesks() {
    const wire=originalLocalWire();
    let info;
    try {
      const response=await fetch("data/politics-district-national/index.json",{cache:"no-cache"});
      info=response.ok?await response.json():null;
    } catch{return;}
    if(info?.schema!==1 || !Array.isArray(info.districts) || !info.districts.includes(seat))return;
    let state;
    try {
      const response=await fetch("data/politics-district-national/"+seat.slice(0,2).toLowerCase()+".json",{cache:"no-cache"});
      state=response.ok?await response.json():null;
    } catch{}
    const d=state?.schema===1 && state.state===seat.slice(0,2) && Object.hasOwn(state.districts || {},seat) ? state.districts[seat] : null;
    const head=section("region-national-desks","District reporting files","Explore this district’s sources",
      d?"Campuses, local public records and evidence timelines for "+seat+".":"The latest district source file is unavailable. Existing election, member and news records remain on this page.");
    head.classList.add("region-extra-desk","region-national-desk");
    const nav=E("nav","","region-local-jumps");
    nav.setAttribute("aria-label","District reporting files");
    for(const [label,id] of [["Campus desk","region-campus"],["What’s being decided","region-decisions"],["Follow the story","region-story-timelines"],["Coverage & sources","region-district-source-audit"]]){
      if(d || id==="region-district-source-audit")nav.append(A(label,"#"+id));
    }
    const native=d ? await wire : null;
    const regional=d?.regional || native;
    if (regional?.rows?.some(s => Object.hasOwn(scopes,s.scope) && s.source && s.title && s.place && date(s.date) && safe(s.href))) {
      const news=regional===native || !native ? regional.rows : [...regional.rows,...native.rows];
      const directory=new Map((regional.publishers || []).map(p=>[p.name.toLowerCase(),p]));
      for(const p of native?.publishers || []) if(!directory.has(p.name.toLowerCase())) directory.set(p.name.toLowerCase(),p);
      const front={newsroom:true,curatedOnly:true,news,newsChecked:[regional.checked,native?.checked || ""].sort()[1],
        publishers:[...directory.values()],leadPublisher:regional.leadPublisher,
        newsroomLabel:regional.label,newsroomDeck:regional.deck,localLabel:regional.localLabel,
        stateLabel:regional.stateLabel,boundary:regional.boundary};
      document.body.dataset.districtRegionalFront="true";
      reporting(front);
      publishers(front);
      const mast=document.querySelector("#region-reporting .region-section-head");
      if (mast) mast.append(nav);
      addJump("District news","region-reporting");
    } else head.append(nav);
    nationalCoverage(head,info,state,d,!d);
    root.append(head);
    if(d){
      root.append(nationalCampus(d.campus),nationalDecisions(d.decisions,state.governmentSources),nationalTimelines(d.timelines,d.timelineOffice,d.timelineBoundaryNote));
    }
    root.hidden=false;
    document.body.dataset.regionalEdition="true";
    window.addEventListener("hashchange",scrollRegionalAnchor);
    scrollRegionalAnchor();
  }

  function issueFiles(d) {
    const rows = (Array.isArray(d.issues) ? d.issues : []).filter(x =>
      x.id && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.id) && x.title && x.reference && Array.isArray(x.items));
    const member = document.getElementById("district-member-records");
    if (!rows.length || !member) return;
    const box = section("region-issue-files","District public records","Local issue files",
      "Read the original records alongside what they establish about this district.");
    box.classList.add("region-records","region-issues");
    const sourceLinks = (links, timelineRefs) => {
      const verified=(Array.isArray(links)?links:[]).filter(item=>item?.label)
        .map(item=>({...item,href:safe(item.href) || storyAnchor(item.href)}))
        .filter(item=>item.href);
      if (!verified.length) return null;
      const list=E("ul","","region-issue-sources");
      for(const link of verified) {
        const entry=E("li");
        const id=storyAnchor(link.href) ? null : timelineRefs?.get(linkKey(link.href));
        entry.append(A(id ? link.label+" in timeline" : link.label,id?"#"+id:link.href));
        if(date(link.date)) {
          const when=E("time",date(link.date));when.dateTime=link.date;
          entry.append(when);
        }
        list.append(entry);
      }
      return list;
    };
    for (const issue of rows) {
      const timeline=issueTimeline(issue);
      const file=E("article","","region-issue-file");file.id=issue.id;
      file.setAttribute("aria-labelledby",issue.id+"-title");
      const head=E("header","","region-issue-head");
      const line=E("p","","region-issue-meta");
      line.append(E("span",issue.reference,"region-issue-reference"));
      if (issue.status) line.append(E("span",issue.status,"region-issue-status"));
      const name=E("h3",issue.title);name.id=issue.id+"-title";
      head.append(line,name);
      if(issue.deck)head.append(E("p",issue.deck,"region-issue-deck"));
      if(issue.action && date(issue.date)) {
        const stamp=E("p","","region-issue-action");
        const when=E("time",date(issue.date));when.dateTime=issue.date;
        stamp.append(when,document.createTextNode(" · "+issue.action));
        head.append(stamp);
      }
      const introLinks=sourceLinks(issue.sourceLinks,timeline?.refs);
      if(introLinks)head.append(introLinks);
      file.append(head);
      const grid=E("div","","region-issue-grid");
      for (const item of issue.items) {
        const links=sourceLinks(item.links,timeline?.refs);
        if(!item.title || !item.text || !links)continue;
        const card=E("section","","region-issue-card");
        card.append(E("h4",item.title));
        if(item.quote?.text && item.quote?.attribution) {
          const quotation=E("figure","","region-issue-quote");
          const excerpt=E("blockquote","“"+item.quote.text+"”");
          if(safe(item.quote.href))excerpt.cite=safe(item.quote.href);
          quotation.append(excerpt,E("figcaption",item.quote.attribution));card.append(quotation);
        }
        card.append(E("p",item.text),links);grid.append(card);
      }
      if(!grid.children.length) continue;
      if(timeline) file.append(timeline.details);
      file.append(grid);
      box.append(file);
    }
    if(box.children.length>1) member.after(box);
  }

  function newsroomLayout(d) {
    const order=[
      ["District news","#region-reporting"],["Local papers","#region-publishers"],["District data","#region-data"],
      ["Map & photos","#district-overview"],["Member & votes","#district-member-records"],["Issue files","#region-issue-files"],
      ["Election records","#district-election-archive"],["On air","#district-on-air"]
    ];
    if (nav) {
      nav.replaceChildren(...order.filter(([,id])=>document.querySelector(id)).map(([title,id])=>A(title,id,"region-jump")));
      document.getElementById("region-reporting")?.after(nav);
    }
    // Re-home the verified current election result with its full records.
    // The legacy results, poll evidence, candidate files and citations remain available.
    const archive=document.querySelector(".dpe-archive-body");
    const result=election(d,d.election);
    if (archive && result) {
      const box=E("div","","region-records");
      box.id="region-election-returns";
      box.append(result);archive.prepend(box);
      const old=document.querySelector("[data-dpe-returns]");
      if(old) {
        const more=E("details","","dpe-archive region-source-archive");
        more.append(E("summary","Original returns feed and update history"),old);
        box.after(more);
      }
    }
    // The historic 2020–24 Census estimates and prior election comparisons
    // remain reachable by their existing anchors, but no longer repeat the
    // current district profile above the map or through the live edition.
    const legacy=E("details","","dpe-archive region-source-archive region-reference-archive");
    legacy.id="region-reference-archive";
    const label=E("summary","Historical elections & earlier Census data");
    legacy.append(label);
    for(const id of ["district-local-orientation","district-glance","district-factbook","district-census-context","district-dossier"]) {
      const old=document.getElementById(id);
      if(old)legacy.append(old);
    }
    const electionRecord=document.getElementById("district-election-archive");
    if(electionRecord)electionRecord.after(legacy);
    const overview=document.getElementById("district-overview");
    const gallery=document.getElementById("region-places");
    if(overview && gallery) overview.append(gallery);
    const headline=document.getElementById("district-overview-title");
    const description=document.getElementById("district-overview-summary");
    function mapHeading() {
      if(headline && headline.textContent!=="Map & photography") headline.textContent="Map & photography";
      if(description && description.textContent!=="Explore the official boundary, the communities inside it and photographs from around the district.") description.textContent="Explore the official boundary, the communities inside it and photographs from around the district.";
    }
    if(headline && description){
      const observer=new MutationObserver(mapHeading);
      observer.observe(headline,{subtree:true,childList:true,characterData:true});
      observer.observe(description,{subtree:true,childList:true,characterData:true});
      mapHeading();
    }
    const desk=document.getElementById("district-service-desk");
    const target=desk?.querySelector("[data-desk-view='record']");
    const oldNews=desk?.querySelector("[data-desk-view='news']");
    const title=desk?.querySelector("h2");
    if(title)title.textContent="Published polls & voting records";
    if(oldNews)oldNews.hidden=true;
    const chooseRecords=()=>queueMicrotask(()=>{
      if(target && oldNews?.getAttribute("aria-pressed")==="true" && location.hash!=="#desk-local-news") target.click();
    });
    window.addEventListener("politics:district-news",chooseRecords);
    if(window.PoliticsDistrictNewsSnapshot) chooseRecords();
    const lower=document.querySelector(".district-lower-heading");
    if(lower)lower.hidden=true;
  }

  function gallery(d) {
    const images = [...(d.newsroom ? [d.hero] : []),...(Array.isArray(d.places) ? d.places : [])].filter(validPhoto);
    if (!images.length) return;
    const box = section("region-places","The visual atlas","Around the district","Photographs of actual communities in the district, with image credits and originals.");
    const grid = E("div","","region-place-grid");
    grid.append(...images.map(img=>figure(img,false)));box.append(grid);
    sources(d,box,d.placesSource,d.placesNote);
    if(!d.newsroom)box.append(A("Explore the official boundary and communities ↓","#district-overview","region-to-map"));
    if(d.newsroom)box.classList.add("region-records","region-map-gallery");
    root.append(box);if(!d.newsroom)addJump("Places & photos",box.id);
  }
  fetch("data/politics-district-profiles.json", {cache:"no-cache"})
    .then(r => r.ok ? r.json() : null)
    .then(index => {
      if (index?.schema !== 1 || !Array.isArray(index.districts) || !index.districts.includes(seat)) {
        nationalDistrictDesks();
        return null;
      }
      return fetch("data/politics-district-profiles/" + seat.toLowerCase() + ".json",{cache:"no-cache"})
        .then(r=>r.ok?r.json():null);
    })
    .then(d => {
      if (d?.schema !== 1 || d.id !== seat) return;
      document.body.dataset.regionalEdition = "true";
      if(d.newsroom)document.body.dataset.districtNewsroom="true";
      useHero(d);
      reporting(d);
      publishers(d);
      data(d);
      metrics(d);
      gallery(d);
      issueFiles(d);
      if(d.newsroom)newsroomLayout(d);
      root.hidden = !root.children.length;
      addLocalDeskJumps();
      window.addEventListener("hashchange",scrollRegionalAnchor);
      scrollRegionalAnchor();
      localDesks(d);
    }).catch(error=>console.warn("Regional district edition:",error));
})();

