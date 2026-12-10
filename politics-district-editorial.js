(() => {
  "use strict";
  const page = document.body.dataset.housePage;
  if (!document.body.classList.contains("dpe-profile") || !["district","state"].includes(page)) return;
  const params = new URLSearchParams(location.search);
  const state = String(params.get(page==="state"?"state":"district")||"").trim().slice(0,2).toUpperCase();
  const dir = document.getElementById("state-house-records");
  const slot = document.querySelector("[data-dpe-returns]");
  const titleEl = document.getElementById(page==="state"?"state-title":"district-title");
  const make = (tag,value="",cls="") => {
    const node = document.createElement(tag);
    if(value)node.textContent=value;
    if(cls)node.className=cls;
    return node;
  };
  const link = (href,label,cls="") => {const a=make("a",label,cls);a.href=href;return a;};
  const clerk = "https://clerk.house.gov/Members";
  const localMembers = code => "politics-members.html?chamber=house&state="+encodeURIComponent(code);
  const party = {D:"Democratic",R:"Republican",I:"Independent",L:"Libertarian",vacant:"Vacant"};
  const safeMember = m => m && /^[A-Z][0-9]{6}$/.test(m.id);
  const humanDate = iso => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(iso||"") ? new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(iso+"T12:00:00Z")) : "undated";

  function relocateReturns() {
    const result=document.getElementById("house-returns");
    if(!slot || !result || slot.contains(result))return;
    const title=result.querySelector("h2");
    if(title)title.textContent="Reported House election returns";
    slot.append(result);
  }
  function nodeFor(hash){
    try{return document.getElementById(decodeURIComponent(hash.slice(1)));}catch{return null;}
  }
  function reveal(node,scroll=false) {
    if(!node)return false;
    const disclosure=node.matches(".dpe-archive") ? node : node.closest(".dpe-archive,.district-deep-dive,.district-research-archive");
    if(!disclosure)return false;
    let next=disclosure;
    while(next) {
      next.open=true;
      next=next.parentElement?.closest("details");
    }
    if(scroll)requestAnimationFrame(()=>node.scrollIntoView({block:"start"}));
    return true;
  }

  relocateReturns();
  // Shared scripts may create a requested historical anchor after loading data.
  if(location.hash && !reveal(nodeFor(location.hash),true) && !nodeFor(location.hash)){
    const observed=document.querySelector(".dpe-archive");
    if(observed){
      const savedHash=location.hash;
      const observer=new MutationObserver(()=>{
        if(location.hash!==savedHash||reveal(nodeFor(savedHash),true))observer.disconnect();
      });
      observer.observe(observed,{childList:true,subtree:true});
      setTimeout(()=>observer.disconnect(),18000);
    }
  }
  document.addEventListener("click",event=>{
    const a=event.target.closest("a[href^='#']");
    if(!a || a.hash.length<2)return;
    if(reveal(nodeFor(a.hash))) a.closest(".dpe-jump-more")?.removeAttribute("open");
  });
  window.addEventListener("hashchange",()=>reveal(nodeFor(location.hash),true));

  if(/^[A-Z]{2}$/.test(state)) {
    fetch("data/politics-house-state-shapes.json?v=20261210").then(r=>r.ok?r.json():null).then(map=>{
      const path=map?.paths?.[state], hero=document.querySelector(".dpe-hero-art");
      if(!hero || !path || !/^M[0-9.,ZLM-]+Z$/.test(path))return;
      const ns="http://www.w3.org/2000/svg";
      const svg=document.createElementNS(ns,"svg"), shape=document.createElementNS(ns,"path");
      svg.setAttribute("aria-hidden","true");shape.setAttribute("d",path);svg.append(shape);hero.append(svg);
      const b=shape.getBBox();
      if(b.width && b.height)svg.setAttribute("viewBox",`${b.x} ${b.y} ${b.width} ${b.height}`);
    }).catch(()=>{});
  }
  if (!dir) return;
  fetch("data/politics-member-records.json?v=20261210-local-editorial",{cache:"no-cache"}).then(r=>{
    if(!r.ok)throw Error("Current roster unavailable");
    return r.json();
  }).then(d=>{
    if(d.schema!==1 || !d.states?.[state] || !d.house_offices || !d.members)throw Error("Invalid current roster");
    const rows=Object.values(d.house_offices).filter(o=>o.state===state && o.role==="Representative")
      .sort((a,b)=>a.seat.localeCompare(b.seat));
    if(!rows.length)throw Error("No state delegation");
    const counts={};
    const entries=rows.map(o=>{
      const m=o.member?d.members[o.member]:null;
      if(!/^[A-Z]{2}-[0-9]{2}$/.test(o.seat) || (o.member && (!safeMember(m) || m.seat!==o.seat))) throw Error("Seat/member evidence mismatch");
      const code=m?.party||"vacant";
      counts[code]=(counts[code]||0)+1;
      const line=make("li","","dpe-roster-row");
      line.append(link("politics-house-district.html?district="+encodeURIComponent(o.seat),o.seat,"dpe-seat"),m?
        link("politics-members.html?member="+encodeURIComponent(m.id),m.name,"dpe-person"):link(clerk+"/ViewVacancies","Vacant seat","dpe-person"),
        make("span",party[code]||code,"dpe-party dpe-p-"+code.toLowerCase()));
      return line;
    });
    const h=make("h2",d.states[state]+" in the House");
    const sums=make("p","","dpe-seat-summary");
    sums.append(make("strong",rows.length+" "+(rows.length===1?"voting seat":"voting seats")));
    for(const [code,n] of Object.entries(counts)) sums.append(make("span",n+" "+(party[code]||code),"dpe-party dpe-p-"+code.toLowerCase()));
    const list=make("ul","","dpe-roster");
    list.append(...entries);
    const source=make("small","","dpe-current-source");
    source.append(link(clerk,"House Clerk roster"),document.createTextNode(" · "+humanDate(d.roster_dates?.house)));
    const controls=make("div");
    controls.append(link(localMembers(state),"Open all House member files","dpe-btn"));
    let display=list;
    if(rows.length>5){
      display=make("details","","dpe-seat-disclosure");
      display.append(make("summary",`View all ${rows.length} districts and the current members`),list);
    }
    dir.replaceChildren(make("p","Currently serving","dpe-kicker"),h,sums,display,controls,source);
  }).catch(()=>{
    const p=make("p","Current House roster could not be loaded. ");
    p.append(link(clerk,"Read the official roster"));
    dir.replaceChildren(make("h2","Current House delegation"),p);
  }).finally(()=>dir.removeAttribute("aria-busy"));
})();
