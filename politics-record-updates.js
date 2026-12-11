(() => {
  "use strict";
  const surface = document.getElementById("public-record-updates");
  if (!surface) return;

  const latest = document.getElementById("public-record-updates-status");
  const date = new Intl.DateTimeFormat("en-US", {month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  const iso = s => /^\d{4}-\d{2}-\d{2}$/.test(s??"") && Number.isFinite(Date.parse(s));
  const localDay = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York"}).format(new Date());
  const fmt = s => date.format(new Date(s+"T12:00:00Z"));
  const measure = s => /^119-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-[1-9]\d{0,5}$/.test(s??"");
  const courtId = s => /^(?:\d{2}-\d{1,6}|\d{2}[A-Z]\d{1,6})$/.test(s??"");
  const safe = (raw,host,path) => {
    try {
      const u = new URL(raw);
      return u.protocol==="https:" && u.hostname===host && !u.port && !u.username && !u.password
        && path.test(u.pathname) ? u.href : "";
    } catch {return "";}
  };
  const el=(tag,text="",cls="")=>{
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    return node;
  };
  const link=(url,label)=>{
    const a=el("a",label);
    a.href=url;
    return a;
  };
  const recent = (d, max=2) => d.filter(x=>iso(x.day)&&x.day<=localDay()&&x.title&&x.source)
    .sort((a,b)=>b.day.localeCompare(a.day)).slice(0,max);
  const voteSource = {
    house: ["clerk.house.gov",/^\/Votes\/\d+$/],
    senate: ["www.senate.gov",/^\/legislative\/LIS\/roll_call_votes\/vote\d+\/vote_\d+_\d+_\d+\.htm$/]
  };
  function votes(data,chamber) {
    return recent((data.votes?.[chamber]??[]).map(x=>({
      day:x.day,title:x.title||x.question,
      meta:[x.issue,x.result].filter(Boolean).join(" · "),
      source:safe(x.url,...voteSource[chamber]),
      sourceLabel:"Official roll call "+x.number,
      file:measure(x.bill)? "politics-legislation.html?bill="+x.bill : "",
      fileLabel:"Bill file"
    })));
  }
  function court(data) {
    const cases=(data.cases??[]).filter(c=>courtId(c.id)&&c.title);
    return recent(cases.flatMap(c=>[
      {
        day:c.opinion_date,title:c.title,meta:"Merits opinion · No. "+c.id,
        source:c.kind==="merits"?safe(c.links?.opinion,"www.supremecourt.gov",/^\/opinions\/\d+pdf\/[\w-]+\.pdf$/):"",
        sourceLabel:"Full opinion",file:"politics-supreme-court.html?case="+c.id,fileLabel:"Case file"
      },
      {
        day:c.argument_date,title:c.title,meta:"Oral argument · No. "+c.id,
        source:safe(c.links?.transcript,"www.supremecourt.gov",/^\/oral_arguments\/argument_transcripts\/\d+\/[\w-]+\.pdf$/),
        sourceLabel:"Full transcript",file:"politics-supreme-court.html?case="+c.id,fileLabel:"Case file"
      }
    ]),3);
  }
  function laws(data) {
    return recent(Object.entries(data.laws??{}).filter(([id,row])=>/^119-(?:private-)?[1-9]\d{0,4}$/.test(id)&&
        Array.isArray(row)&&/^PLAW-119(?:pub|pvt)l[1-9]\d*$/.test(row[3])).map(([id,[bill,title,day,pkg]])=>({
      day,title,meta:(id.includes("private")?"Private Law ":"Public Law ")+id.replace("private-",""),
      source:"https://www.congress.gov/119/plaws/"+pkg.slice("PLAW-119".length)+"/"+pkg+".pdf",
      sourceLabel:"Full enacted text",file:"politics-legislation.html?law="+id,fileLabel:"Law file"
    })));
  }
  const load=async url=>{
    const response=await fetch(url,{cache:"no-cache",signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error("Source unavailable");
    return response.json();
  };
  function render(slot,rows,note="") {
    const p=surface.querySelector("#"+slot);
    if(!p)return;
    const list=p.querySelector("ul");
    list.replaceChildren();
    if(!rows.length) list.append(el("li","No verified update in this source snapshot.","public-update-muted"));
    for(const row of rows) {
      const li=el("li");
      const day=el("time",fmt(row.day));
      day.dateTime=row.day;
      const meta=el("p","","public-update-meta");
      meta.append(day);
      if(row.meta) meta.append(" · "+row.meta);
      const heading=el("h4");
      heading.append(link(row.file||row.source,row.title));
      const refs=el("p","","public-update-links");
      refs.append(link(row.source,row.sourceLabel));
      if(row.file)refs.append(link(row.file,row.fileLabel));
      li.append(meta,heading,refs);
      list.append(li);
    }
    p.querySelector(".public-update-muted").textContent=note;
  }
  const roll=load("data/politics-member-records.json");
  const courtTerm=load("data/scotus-term-2026.json");
  const legislation=load("data/politics-legislation/119/index.json");
  const compact=new Intl.NumberFormat("en-US");
  function setCount(kind,value){
    const node=document.querySelector('[data-pol-count="'+kind+'"]');
    if(node&&value)node.textContent=value;
  }
  roll.then(d=>{
    const seats=Object.values(d.house_offices||{}).filter(o=>o.role==="Representative").length;
    const senators=Object.values(d.members||{}).filter(m=>m.chamber==="senate").length;
    if(seats)setCount("house",compact.format(seats)+" voting seats");
    if(senators)setCount("senate",compact.format(senators)+" senators");
  }).catch(()=>{});
  courtTerm.then(d=>{
    if(/^20\d{2}$/.test(d.term))setCount("court","October Term "+d.term);
  }).catch(()=>{});
  legislation.then(d=>{
    if(Number.isInteger(d.measures)&&d.measures>0)setCount("laws",compact.format(d.measures)+" measures");
  }).catch(()=>{});

  const batches=[
    [roll,"public-house-updates",data=>votes(data,"house")],
    [roll,"public-senate-updates",data=>votes(data,"senate")],
    [courtTerm,"public-court-updates",court],
    [legislation,"public-law-updates",laws,
     data=>iso(data.asOfAction)?"Bill history feed through "+fmt(data.asOfAction)+". Roll calls above may be newer.":""]
  ];
  Promise.allSettled(batches.map(async ([promise,slot,rows,note])=>{
    try {
      const data=await promise;
      render(slot,rows(data),note?note(data):"");
      return true;
    } catch {
      render(slot,[],"This feed didn’t load. The archive link still works.");
      return false;
    }
  })).then(out=>{
    const failures=out.filter(x=>x.status!=="fulfilled"||!x.value).length;
    latest.textContent=failures?"Some update feeds are unavailable. The archive links are still open.":
      "Dates are the dates of the official votes, arguments, opinions, or enactments.";
  });
})();

;(()=>{if(document.querySelector('script[data-slt-edition-shortcuts]'))return;const s=document.createElement('script');s.dataset.sltEditionShortcuts='';s.src='slt-edition-shortcuts.js?v=20261211';document.head.append(s);})();
