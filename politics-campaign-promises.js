(function () {
  "use strict";
  const stages = {
    "promised": ["Promise recorded", "waiting", "The pledge exists; no qualifying action has been assessed."],
    "no-yardstick": ["No clear yardstick", "waiting", "The pledge is in the record, but has no defined finish line."],
    "trigger-unmet": ["Trigger not met", "waiting", "A condition in the promise has not occurred."],
    "not-yet-due": ["Not yet due", "waiting", "The stated period has not arrived or closed."],
    "no-opportunity": ["No opportunity yet", "waiting", "The member cannot yet take the required action, or the necessary vote hasn’t happened."],
    "no-evidence": ["Follow-through unverified", "waiting", "No matching action has been verified; this is not evidence of failure."],
    "introduced": ["Introduced", "action", "A bill was filed; check its scope against the promise."],
    "cosponsored": ["Cosponsored", "action", "A cosponsorship is documented in an official record."],
    "personally-voted": ["Personally voted", "action", "A recorded position on a specific question is documented."],
    "advanced": ["Advanced", "action", "The measure cleared a documented intermediate step."],
    "floor-vote": ["Reached a floor vote", "action", "A chamber voted; the stage alone does not say it passed."],
    "passed-one-chamber": ["Passed a chamber", "action", "A chamber passed the measure; it is not yet law."],
    "enacted": ["Enacted", "done", "Legislative text became law; implementation may be a separate test."],
    "implemented": ["Implementation verified", "done", "Official evidence shows the policy or promised action took effect."],
    "acted-against": ["Acted against the pledge", "contrary", "A documented action directly conflicts with the promise."],
  };
  const verdicts = {
    "kept": ["Kept", "done", 1],
    "partly-kept": ["Partly kept", "action", 0.5],
    "not-kept": ["Not kept", "contrary", 0],
    "contradicted": ["Contradicted", "contrary", 0],
  };
  const kinds = { campaign: "Campaign pledge", office: "Office commitment", leadership: "Leadership pledge" };
  const measures = { action: "Action within member’s control", outcome: "Outcome requires other actors", ongoing: "Continuing commitment" };
  const chamberName = { house: "House", senate: "Senate" };
  const deep = new URLSearchParams(globalThis.location?.search || "");
  const minGrade = 3;
  const own = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
  const normalizeMember = (v) => /^(?:[A-Z]\d{6}|elect-[hs]-\d+|elect-d-[a-z]{2})$/i.test(v || "") ?
    (v.toLowerCase().startsWith("elect-") ? v.toLowerCase() : v.toUpperCase()) : "";
  function reportCard(rows, cycle) {
    const audited = rows.filter(x => x.kind === "campaign" && x.cycle === cycle);
    const resolved = audited.filter(x => own(verdicts, x.resolution));
    if (resolved.length < minGrade) return { grade: null, resolved: resolved.length, audited: audited.length };
    const percent = 100 * resolved.reduce((sum, r) => sum + verdicts[r.resolution][2], 0) / resolved.length;
    const grade = percent >= 90 ? "A" : percent >= 80 ? "B" : percent >= 70 ? "C" : percent >= 60 ? "D" : "F";
    return { grade, percent, resolved: resolved.length, audited: audited.length };
  }
  if (typeof module === "object" && module.exports) {
    module.exports = { stages, verdicts, reportCard, normalizeMember };
    return;
  }
  const $ = id => document.getElementById(id);
  if (!$("pl-grid")) return;
  function node(tag, txt, cls) {
    const e = document.createElement(tag);
    if (txt !== undefined && txt !== null) e.textContent = txt;
    if (cls) e.className = cls;
    return e;
  }
  const formatter = new Intl.DateTimeFormat("en-US", {dateStyle:"medium",timeZone:"UTC"});
  function day(str) { return str ? formatter.format(new Date(str + "T00:00:00Z")) : ""; }
  function url(raw) {
    try {
      const target = new URL(raw, location.href);
      if (target.origin === location.origin || target.protocol === "https:") return target.href;
    } catch {}
    return null;
  }
  function link(href, label, cls) {
    const safeUrl = url(href);
    if (!safeUrl) return node("span", label, cls);
    const a = node("a", label, cls); a.href = safeUrl; return a;
  }
  const chapter = {
    up: $("pl-tally"), filter: $("pl-filters"), grid: $("pl-grid"),
    context: $("pl-context"), status: $("pl-results"), search: $("pl-search"),
    chamber: $("pl-chamber"), stage: $("pl-stage")
  };
  let member = normalizeMember(deep.get("member"));
  if (!member && deep.has("member")) history.replaceState(null,"","politics-campaign-promises.html");
  const rosterQuery = id => "politics-members.html?member="+encodeURIComponent(id)+(deep.get("congress")==="120" ? "&congress=120" : "");
  function pledgeUrl(p) {
    return "politics-campaign-promises.html?member="+encodeURIComponent(p.member)+(p.target_congress===120?"&congress=120":"")+"#"+p.id;
  }
  function sourceList(r) {
    const ol = node("ol", null, "pl-trail");
    for (const src of [r.source,...r.evidence]) {
      const li = node("li");
      const dt = src.date_label || day(src.date) || "Date not established";
      li.append(node("span",dt,"pl-trail-date"),link(src.url,src.title),node("span",src.kind,"pl-trail-kind"));
      ol.append(li);
    }
    return ol;
  }
  function card(r) {
    const [label, color, help] = stages[r.stage];
    const article = node("article",null,"pl-card"); article.id = r.id; article.dataset.stage = r.stage;
    const kicker = node("div",null,"pl-card-line");
    kicker.append(node("span",kinds[r.kind],"pl-cap"),node("span",r.seat+" · "+chamberName[r.chamber],"pl-seat"));
    const h = node("h3");h.append(link(pledgeUrl(r),r.title));
    const who = node("p",null,"pl-byline");who.append(link(rosterQuery(r.member),r.name));
    const status = node("div",null,"pl-card-line");
    const step = node("span",label,"pl-pill pl-"+color);step.title=help;status.append(step);
    if (own(verdicts,r.resolution)) status.append(node("span",verdicts[r.resolution][0],"pl-pill pl-"+verdicts[r.resolution][1]));
    const quote = node("blockquote","“"+r.quote+"”");
    quote.append(node("cite",r.source.title+" · "+(r.source.date_label || day(r.source.date))));
    const criteria = node("div",null,"pl-criteria");criteria.append(node("span",measures[r.measure],"pl-cap"),node("p",r.criterion));
    if (r.timing) criteria.append(node("p",r.timing,"pl-timing"));
    const proof = node("details",null,"pl-evidence");proof.append(node("summary","Evidence and dates · "+(1+r.evidence.length)),sourceList(r));
    if (r.bill && /^\d{3}-(hr|hres|s|sres|hjres|sjres|hconres|sconres)-\d+$/.test(r.bill)) {
      const parts=r.bill.split("-");
      proof.append(link("politics-legislation.html?bill="+encodeURIComponent(r.bill),"Open the bill file","pl-inline"));
      const typePath={hr:"house-bill",hres:"house-resolution",s:"senate-bill",sres:"senate-resolution",hjres:"house-joint-resolution",sjres:"senate-joint-resolution",hconres:"house-concurrent-resolution",sconres:"senate-concurrent-resolution"};
      proof.append(link("https://www.congress.gov/bill/"+parts[0]+"th-congress/"+typePath[parts[1]]+"/"+parts[2]+"/text","Full text on Congress.gov","pl-inline"));
    }
    if (globalThis.location.hash === "#"+r.id) proof.open=true;
    article.append(kicker,h,who,status,quote,criteria,proof);
    return article;
  }
  function render(data) {
    const rows=data.promises;
    const seedPeople = [...new Set(rows.map(x=>x.member))];
    const focus = member ? rows.filter(x=>x.member === member) : rows;
    $("pl-coverage-info").textContent = seedPeople.length+" members and "+rows.length+" documented commitments in this pilot. Source review: "+day(data.reviewed)+". No entry is not a failing grade.";
    const counts = new Map();
    for (const r of focus) {
      counts.set(r.stage,(counts.get(r.stage)||0)+1);
    }
    const stagesRanked = Object.entries(stages).filter(([key])=>counts.has(key));
    chapter.up.replaceChildren(node("p", focus.length ? (member?"This member’s documented stages":"Stages in the recorded sample") : "No audited commitments yet", "pl-tally-title"));
    for (const [key,[label,color,help]] of stagesRanked) {
      const tally = node("button",null,"pl-stat pl-"+color);
      tally.type="button"; tally.title=help; tally.setAttribute("aria-label",counts.get(key)+" "+label+"; filter commitments");
      tally.append(node("strong",String(counts.get(key))),node("span",label));
      tally.onclick=()=>{
        chapter.search.value="";chapter.chamber.value=""; chapter.stage.value=key;
        apply(); $("pledges").scrollIntoView(); chapter.stage.focus({preventScroll:true});
      };
      chapter.up.append(tally);
    }
    chapter.up.setAttribute("aria-busy","false");
    for (const [key,[label]] of Object.entries(stages)) {
      const option=node("option",label);option.value=key;chapter.stage.append(option);
    }
    if (member) {
      const named=focus[0];
      const tile=node("div",null,"pl-member-context");
      const identity=node("div");
      identity.append(node("strong",named?.name || "No pledge audit for this member yet"),
        node("p",named?"Individual evidence only. This is not a complete account of what they’ve promised.":"This does not mean the member made no commitments or received a failing grade."));
      const routes=node("div",null,"pl-actions");
      routes.append(link(rosterQuery(member),"Back to the member dossier"),link("politics-campaign-promises.html","View all documented commitments"));
      tile.append(identity,routes);chapter.context.append(tile);
      if (named) {
        for (const cycle of [...new Set(focus.map(x=>x.cycle))]) {
          const grade=reportCard(focus,cycle);
          const line=node("p",grade.grade ?
            cycle+" provisional campaign grade: "+grade.grade+" ("+grade.percent.toFixed(1)+"%). "+
             grade.resolved+" resolved of "+grade.audited+" documented campaign commitments." :
            cycle+": No overall grade. "+grade.resolved+" resolved of "+grade.audited+
             " documented campaign commitments; at least "+minGrade+" resolved are required.","pl-grade");
          chapter.context.append(line);
        }
      }
    } else {
      chapter.context.append(node("p","Select a member’s name in the member directory to see their full public dossier. The ledger does not rank people across uneven evidence.","pl-grade"));
    }
    function apply() {
      const query=chapter.search.value.trim().toLocaleLowerCase("en-US");
      const filtered=focus.filter(x=>(!chapter.stage.value||x.stage===chapter.stage.value) &&
        (!chapter.chamber.value||chapter.chamber.value===x.chamber) &&
        (!query||[x.name,x.title,x.quote,x.seat].join(" ").toLocaleLowerCase("en-US").includes(query)));
      chapter.grid.replaceChildren(...filtered.map(card));
      chapter.status.textContent=filtered.length+" of "+focus.length+" recorded commitments shown.";
      if (!filtered.length) chapter.grid.append(node("p",focus.length?"No records match these filters.":"No documented commitments are available in this pilot for the selected member.","pl-empty"));
    }
    chapter.filter.addEventListener("submit",e=>{e.preventDefault();apply();});
    chapter.search.addEventListener("input",apply);
    chapter.chamber.addEventListener("change",apply);
    chapter.stage.addEventListener("change",apply);
    apply();
    if (/^#[a-z0-9-]+$/.test(location.hash)) { const target=$(location.hash.slice(1)); if(target) target.scrollIntoView(); }
  }
  async function init() {
    try {
      const response = await fetch("data/politics-campaign-promises.json?v=20261210-ledger",{cache:"no-cache"});
      if (!response.ok) throw new Error("source not available");
      const data = await response.json();
      if (data.schema!==1 || !Array.isArray(data.promises)) throw new Error("unsupported source");
      if (member && !data.promises.some(p=>p.member===member)) {
        // If an incoming alias has since received a Bioguide ID, follow the roster’s
        // official identity crosswalk, but do not guess based on names.
        try {
          const res=await fetch("data/politics-congress-dossiers.json",{cache:"no-cache"});
          if(res.ok) {
            const index=await res.json();
            const oldId=data.promises.find(p=>normalizeMember(index.aliases?.[p.member])===member)?.member;
            if(oldId) data.promises.forEach(r=>{if(r.member===oldId) r.member=member;});
          }
        } catch {}
      }
      render(data);
    } catch (error) {
      chapter.up.replaceChildren(node("p","Evidence feed unavailable","pl-tally-title"));
      chapter.up.setAttribute("aria-busy","false");
      chapter.status.textContent="The pledge source index could not be loaded. No grade is shown.";
      chapter.grid.replaceChildren(link("politics-members.html","Return to the member directory"));
    }
  }
  void init();
})();
