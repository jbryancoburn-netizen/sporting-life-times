/* Official chamber roll calls. Loaded on demand from per-session static shards. */
(() => {
  "use strict";
  const SCRIPT = typeof document !== "undefined" ? document.currentScript : null;
  const BASE = SCRIPT ? new URL("data/politics-vote-history/", SCRIPT.src) : null;
  const CACHE = new Map();
  const GENERATIONS = new WeakMap();
  const BIO = /^[A-Z]\d{6}$/;
  const SHARD = /^(house|senate)-\d{3}-[12]\.json$/;
  const CAP = 24;

  const titleCase = (value) => value === "senate" ? "Senate" : "House";
  const norm = (value) => String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const displayDate = (value) => /^\d{4}-\d\d-\d\d$/.test(value || "")
    ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
      .format(new Date(value + "T12:00:00Z")) : "";
  const ordinal = (value) => value + (!([11, 12, 13].includes(value % 100)) && ({1:"st",2:"nd",3:"rd"})[value % 10] || "th");

  function castFor(shard, bio) {
    const i = shard.voter_ids.indexOf(bio);
    return i === -1 ? [] : shard.votes.flatMap((roll) => {
      const position = shard.codes[roll.cast[i]];
      return position ? [{...roll, position}] : [];
    });
  }

  function subset(votes, query, position) {
    const wanted = norm(query);
    return votes.filter((r) => {
      if (position && r.position !== position) return false;
      if (!wanted) return true;
      return [r.title, r.question, r.issue, r.amendment, r.amendment_text, r.result, r.date, r.position, "roll " + r.number, r.number]
        .some((value) => norm(value).includes(wanted));
    });
  }

  function file(name, revision = "") {
    if (!BASE || (name !== "index.json" && !SHARD.test(name))) return Promise.reject(Error("Invalid archive file"));
    const url = new URL(name, BASE);
    if (/^[a-f0-9]{64}$/.test(revision)) url.searchParams.set("v", revision.slice(0, 16));
    const id = url.href;
    if (!CACHE.has(id)) CACHE.set(id, fetch(url, {cache: name === "index.json" ? "no-cache" : "default"})
      .then((r) => {
        if (!r.ok) throw Error("Roll-call archive returned " + r.status);
        return r.json();
      }).catch((err) => { CACHE.delete(id); throw err; }));
    return CACHE.get(id);
  }

  function node(tag, text = "", className = "") {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function official(label, href, className = "") {
    try {
      const u = new URL(href);
      if (u.protocol !== "https:" || !["clerk.house.gov", "www.senate.gov"].includes(u.hostname)) return node("span", label, className);
      const a = node("a", label, className);
      a.href = u.href;
      return a;
    } catch { return node("span", label, className); }
  }

  function billLinks(id) {
    const match = /^(\d{3})-(hr|hres|hjres|hconres|s|sres|sjres|sconres)-([1-9]\d*)$/.exec(id || "");
    if (!match) return [];
    const type = {hr:"house-bill",hres:"house-resolution",hjres:"house-joint-resolution",hconres:"house-concurrent-resolution",
      s:"senate-bill",sres:"senate-resolution",sjres:"senate-joint-resolution",sconres:"senate-concurrent-resolution"}[match[2]];
    const file = node("a", "Bill file", "pl-vote-link");
    file.href = "politics-legislation.html?bill=" + encodeURIComponent(id);
    const congress = node("a", "Congress.gov text", "pl-vote-link");
    congress.href = "https://www.congress.gov/bill/" + ordinal(Number(match[1])) + "-congress/" + type + "/" + match[3] + "/text";
    return [file, congress];
  }

  function control(label, type = "select") {
    const wrapper = node("label", label, "pl-vote-field");
    const input = node(type);
    wrapper.append(input);
    return [wrapper, input];
  }

  function option(value, label) {
    const opt = node("option", label);
    opt.value = value;
    return opt;
  }

  function makeRoll(r) {
    const li = node("li", "", "pl-vote-roll");
    const pos = node("span", r.position, "pl-vote-pos");
    const canonical = r.position.toLowerCase();
    if (["yea","aye"].includes(canonical)) pos.dataset.kind = "yes";
    else if (["nay","no"].includes(canonical)) pos.dataset.kind = "no";
    else pos.dataset.kind = "other";
    const context = node("div", "", "pl-vote-context");
    context.append(node("p", [displayDate(r.date), r.time, "Roll " + r.number, r.issue].filter(Boolean).join(" · "), "pl-vote-meta"));
    context.append(node("h4", r.title || r.question));
    if (r.title && r.question !== r.title) context.append(node("p", r.question, "pl-vote-question"));
    if (r.amendment_text && r.amendment_text !== r.title && r.amendment_text !== r.question) {
      context.append(node("p", r.amendment_text, "pl-vote-question"));
    }
    const tally = Number.isInteger(r.tally?.yea) && Number.isInteger(r.tally?.nay)
      ? r.tally.yea + " yea · " + r.tally.nay + " nay" : "";
    const threshold = r.threshold && !/yea.and.nay/i.test(r.threshold) ? "Required: " + r.threshold : "";
    if (r.result || tally || threshold) context.append(node("p", [r.result, tally, threshold].filter(Boolean).join(" · "), "pl-vote-result"));
    const links = node("div", "", "pl-vote-links");
    links.append(official("Official roll call", r.source_url, "pl-vote-link"), official("Chamber XML", r.source_xml, "pl-vote-link"));
    links.append(...billLinks(r.bill));
    context.append(links);
    li.append(pos, context);
    return li;
  }

  async function mount(host, {bioguide, chamber, incoming = false} = {}) {
    if (!(host instanceof HTMLElement) || !BIO.test(bioguide || "")) return;
    const generation = (GENERATIONS.get(host) || 0) + 1;
    GENERATIONS.set(host, generation);
    let version = 0;
    const active = () => GENERATIONS.get(host) === generation;
    host.classList.add("pl-vote-history");
    const status = node("div", "Loading the official roll-call archive…", "pl-vote-status");
    status.setAttribute("role", "status");
    host.replaceChildren(status);
    try {
      const index = await file("index.json");
      if (!active()) return;
      if (index.schema !== 1 || !Array.isArray(index.sessions)) throw Error("Unrecognized archive format");
      const preferred = chamber === "senate" ? "senate" : "house";
      const [chamberField, chamberInput] = control("Chamber");
      const [sessionField, sessionInput] = control("Congress and session");
      const [positionField, positionInput] = control("Recorded position");
      const [searchField, searchInput] = control("Find bill, roll call or subject", "input");
      searchInput.type = "search";
      searchInput.placeholder = "e.g. H.R. 11235, cloture, Roll 346";
      for (const k of [preferred, preferred === "house" ? "senate" : "house"]) {
        chamberInput.append(option(k, titleCase(k)));
      }
      const coverage = node("p", "", "pl-vote-coverage");
      const officialLinks = node("div", "", "pl-vote-links");
      const controls = node("div", "", "pl-vote-controls");
      controls.append(chamberField, sessionField, positionField, searchField);
      const results = node("ol", "", "pl-vote-rolls");
      const more = node("button", "Show more roll calls", "pl-vote-more");
      more.type = "button";
      more.hidden = true;
      const note = node("p", "Only recorded floor votes are shown. A blank congressional record is not a “Not Voting” position. Voice votes and most committee votes don’t identify individual members here.", "pl-vote-note");
      host.replaceChildren(controls, coverage, officialLinks, status, results, more, note);
      let votes = [];
      let shown = CAP;
      let picked;

      function render() {
        if (!picked) return;
        const filtered = subset(votes, searchInput.value, positionInput.value);
        const list = filtered.slice(0, shown);
        results.replaceChildren(...list.map(makeRoll));
        more.hidden = shown >= filtered.length;
        if (!votes.length) status.textContent = incoming
          ? "No recorded floor votes for this member in the selected session. Votes are added only after they appear in the official roll calls."
          : "This member has no recorded positions in the selected archive. A term may not have begun, or the available rolls may not cover their service.";
        else if (!list.length) status.textContent = "No roll calls match those filters.";
        else status.textContent = "Showing " + list.length.toLocaleString("en-US") + " of "
          + filtered.length.toLocaleString("en-US") + " recorded positions in this view.";
      }

      async function loadSession() {
        const here = ++version;
        votes = [];
        picked = undefined;
        results.replaceChildren();
        more.hidden = true;
        searchInput.value = "";
        positionInput.replaceChildren(option("", "All positions"));
        searchInput.disabled = true;
        positionInput.disabled = true;
        const options = index.sessions.filter((entry) => entry.chamber === chamberInput.value && SHARD.test(entry.path || ""));
        const meta = options.find((entry) => entry.path === sessionInput.value);
        officialLinks.replaceChildren();
        officialLinks.append(official("Full " + titleCase(chamberInput.value) + " archive", index.chamber_archives?.[chamberInput.value], "pl-vote-link"));
        coverage.textContent = "";
        if (!meta) {
          status.textContent = "No archived session is published for this chamber yet. Follow the official archive for the latest record.";
          return;
        }
        officialLinks.prepend(official("Official session index", meta.source_url, "pl-vote-link"));
        status.textContent = "Loading recorded positions…";
        try {
          const shard = await file(meta.path, meta.sha256);
          if (!active() || here !== version) return;
          if (shard.schema !== 1 || shard.chamber !== meta.chamber || shard.session !== meta.session || shard.congress !== meta.congress)
            throw Error("Mismatched roll-call shard");
          votes = castFor(shard, bioguide);
          picked = meta;
          const unresolved = Object.keys(meta.unmapped || {}).length;
          let label = meta.published.toLocaleString("en-US") + " of " + meta.indexed.toLocaleString("en-US") + " indexed chamber rolls verified";
          if (meta.first && meta.through) label += " · " + displayDate(meta.first) + " to " + displayDate(meta.through);
          if (meta.missing.length) label += " · " + meta.missing.length.toLocaleString("en-US") + " chamber rolls not yet available here";
          if (unresolved) label += " · " + unresolved + " historical identity " + (unresolved === 1 ? "match pending" : "matches pending");
          coverage.textContent = label + ".";
          positionInput.append(...[...new Set(votes.map((r) => r.position))].sort().map((p) => option(p, p)));
          searchInput.disabled = false;
          positionInput.disabled = false;
          shown = CAP;
          render();
        } catch {
          if (!active() || here !== version) return;
          status.textContent = "This session could not load. The official source links above are still available.";
        }
      }

      function selectChamber() {
        const options = index.sessions.filter((entry) => entry.chamber === chamberInput.value && SHARD.test(entry.path || ""));
        sessionInput.replaceChildren(...options.map((r) => option(r.path, ordinal(r.congress) + " Congress · " + r.year + " · Session " + r.session)));
        sessionInput.disabled = !options.length;
        loadSession();
      }

      for (const input of [searchInput, positionInput]) input.addEventListener("input", () => { shown = CAP; render(); });
      more.addEventListener("click", () => {
        const existing = results.children.length;
        shown += CAP;
        render();
        results.children[existing]?.querySelector("a")?.focus();
      });
      chamberInput.addEventListener("change", selectChamber);
      sessionInput.addEventListener("change", loadSession);
      selectChamber();
    } catch {
      if (active()) status.textContent = "The roll-call archive could not load. Use the official chamber vote links in this member file.";
    }
  }

  const api = {mount, castFor, subset};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") {
    window.PoliticsVoteHistory = api;
    const standalone = document.querySelector("[data-politics-vote-page]");
    if (!standalone) return;
    const params = new URLSearchParams(location.search);
    const requested = String(params.get("member") || "").toUpperCase();
    const requestedChamber = params.get("chamber") === "senate" ? "senate" : "house";
    const host = standalone.querySelector("[data-vote-host]");
    const heading = standalone.querySelector("[data-vote-title]");
    const profile = standalone.querySelector("[data-vote-profile]");
    const chooser = standalone.querySelector("[data-vote-chooser]");
    const chamberSelector = chooser.elements.chamber;
    const memberSelector = chooser.elements.member;
    const list = standalone.querySelector("datalist");
    const status = standalone.querySelector("[data-vote-selector-status]");

    function profileLink(bio, chamber) {
      profile.href = "politics-members.html?" + new URLSearchParams({chamber, member: bio});
      profile.hidden = false;
    }

    if (BIO.test(requested)) {
      heading.textContent = "Roll Calls · " + requested;
      profileLink(requested, requestedChamber);
      memberSelector.value = requested;
      chamberSelector.value = requestedChamber;
      mount(host, {bioguide: requested, chamber: requestedChamber, incoming: params.get("incoming") === "1"});
    }
    const roster = new Map();
    const chosenBio = () => {
      const raw = memberSelector.value.trim().toUpperCase();
      return BIO.test(raw) ? raw : /\(([A-Z]\d{6})\)$/.exec(raw)?.[1];
    };
    memberSelector.addEventListener("change", () => {
      const known = roster.get(chosenBio());
      if (known) chamberSelector.value = known.chamber;
    });
    chooser.addEventListener("submit", (event) => {
      event.preventDefault();
      const bio = chosenBio();
      if (!bio) {
        status.textContent = "Choose a listed person or enter their full Bioguide ID.";
        return;
      }
      location.search = new URLSearchParams({member: bio, chamber: chamberSelector.value}).toString();
    });
    if (!SCRIPT) return;
    fetch(new URL("data/politics-member-records.json", SCRIPT.src), {cache:"no-cache"})
      .then((r) => { if (!r.ok) throw Error(r.status); return r.json(); })
      .then((catalog) => {
        const members = Object.values(catalog.members || {}).filter((m) => BIO.test(m.id) && m.name && m.chamber);
        members.sort((a,b) => (a.sort || a.name).localeCompare(b.sort || b.name));
        list.replaceChildren(...members.map((m) => {
          roster.set(m.id, m);
          const opt = node("option");
          opt.value = m.name + " (" + m.id + ")";
          opt.label = titleCase(m.chamber) + " · " + m.state;
          return opt;
        }));
        const member = roster.get(requested);
        if (member) {
          heading.textContent = member.name + " · Roll Calls";
          document.title = member.name + " Roll Calls | Political Life & Times";
          profileLink(member.id, member.chamber);
        }
      }).catch(() => { status.textContent = "The name list is unavailable; you can enter a member’s Bioguide ID directly."; });
  }
})();
