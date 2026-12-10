(function () {
  'use strict';
  const page = 'politics-justices.html';
  const office = new Set(['supremecourt.gov','www.supremecourt.gov','www.govinfo.gov','www.loc.gov','tile.loc.gov']);
  const client = typeof document !== 'undefined';
  const fmt = new Intl.NumberFormat('en-US');
  const dateFmt = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const words = s => String(s??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function official(value) {
    try {const url = new URL(value); return url.protocol==='https:'&&!url.username&&!url.password&&office.has(url.hostname)?url.href:null;} catch (_) {return null;}
  }
  const immigration = new Set([10480,20110,20260,20270,20280,20300,20310]);
  const voteMap = {majority:'Voted with the majority',dissent:'Dissented',other:'Other recorded position',nonparticipation:'Did not participate',unknown:'Position not established'};
  const authorMap = {court_opinion_or_judgment:'Wrote the Court opinion or judgment',separate_opinion:'Wrote a separate opinion',co_authored_opinion:'Co-wrote an opinion'};
  function date(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s??''))return '';const d=new Date(s+'T12:00:00Z');return Number.isFinite(d.getTime())?dateFmt.format(d):'';}
  function dossierPath(slug) {return page+'?justice='+encodeURIComponent(slug);}
  function citationKey(c){return /^(\d+)\s*U\.?\s*S\.?\s*(\d+)\b/i.exec(c??'')?.slice(1).join('-')??'';}
  function recordLink(c, index) {
    if (official(c.source)) return official(c.source);
    if (official(index?.byCaseId?.[c.caseId])) return official(index.byCaseId[c.caseId]);
    const report = index?.byCitation?.[citationKey(c.citation)];
    const key = String(c.docket??'').match(/\b\d{2}[-A-Z]\d+\b/i)?.[0]?.toUpperCase();
    const slip = key ? index?.byTermDocket?.[c.term+':'+key] : null;
    const suspect = (item) => item && typeof item === 'object' && item.date && c.decided && item.date!==c.decided;
    if (slip && !suspect(slip) && official(slip.url??slip)) return official(slip.url??slip);
    return official(report?.url??report);
  }
  function totals(rows){
    return rows.reduce((a,c)=>{
      a[c.position]=(a[c.position]??0)+1;
      if(authorMap[c.authorship])a.authored++;
      if(c.joins?.length)a.joins++;
      return a;
    },{majority:0,dissent:0,other:0,nonparticipation:0,unknown:0,authored:0,joins:0});
  }
  function filtered(rows, filters){
    const n=words(filters.query);
    return rows.filter(c=>{
      if(filters.issue==='immigration'&&!immigration.has(Number(c.issue)))return false;
      if(filters.issue&&filters.issue!=='immigration'&&String(c.issueArea)!==filters.issue)return false;
      if(filters.role==='authors'&&!authorMap[c.authorship])return false;
      if(filters.role==='joined'&&!c.joins?.length)return false;
      if(filters.role==='dissent'&&c.position!=='dissent')return false;
      if(filters.role==='majority'&&c.position!=='majority')return false;
      if(filters.role==='nonparticipation'&&c.position!=='nonparticipation')return false;
      return !n||words([c.case,c.citation,c.docket,c.term,c.decided].join(' ')).includes(n);
    });
  }
  if(!client){module.exports={official,citationKey,recordLink,totals,filtered};return;}
  const by=id=>document.getElementById(id);
  const el=(tag,value,cls)=>{const n=document.createElement(tag); if(value)n.textContent=value;if(cls)n.className=cls;return n;};
  const a=(label,href,cls)=>{const n=el('a',label,cls);n.href=href;return n;};
  const button=(label,fn)=>{const n=el('button',label,'button');n.type='button';n.addEventListener('click',fn);return n;};
  const cache = new Map();
  let configuration;
  function load(path) {
    if(!cache.has(path))cache.set(path,fetch(path,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Could not load '+path);return r.json();}).then(data=>{
      if(data?.format!=='gzip-base64')return data;
      if(typeof DecompressionStream!=='function')throw Error('This browser cannot open the compressed data');
      const bytes=Uint8Array.from(atob(data.payload),c=>c.charCodeAt(0));
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    }).catch(e=>{cache.delete(path);throw e;}));
    return cache.get(path);
  }
  function sourcePath(p) {return /^data\/scotus-justice-history\/[a-z0-9-]+\.json$/.test(p??'')?p:null;}
  async function justiceRows(j) {
    const path=sourcePath(j.historyPath);
    if(!path)throw Error('Bad history reference');
    const jdata=await load(path);
    if(jdata.id!==j.id)throw Error('Mismatched history');
    if(Array.isArray(jdata.cases))return jdata.cases;
    if(jdata.schema==='scdb-compact-v1'){
      const catalog=await load('data/scotus-justice-case-catalog.json');
      if(catalog.schema!==jdata.schema)throw Error('Bad catalog');
      const unpack=(fields,values)=>Object.fromEntries(fields.map((k,i)=>[k,values[i]]));
      return Object.entries(jdata.votes).map(([id,votes])=>{
        if(!catalog.cases[id])throw Error('Orphan history row');
        const record={caseId:id,...unpack(catalog.caseFields,catalog.cases[id]),...unpack(jdata.voteFields,votes)};
        record.voteReason=configuration?.voteCodes?.[record.vote];
        return record;
      });
    }
    if(!Array.isArray(jdata.historyParts))throw Error('Missing case parts');
    const details=await Promise.all(jdata.historyParts.map(p=>{const safe=sourcePath(p);if(!safe)throw Error('Bad history part');return load(safe);}));
    if(details.some(x=>x.id!==j.id||!Array.isArray(x.cases)))throw Error('Mismatched part');
    return details.flatMap(x=>x.cases);
  }
  function heading(text,desc){
    const p=el('section','','case-section');p.append(el('h2',text));if(desc)p.append(el('p',desc,'caption'));return p;
  }
  function option(value,label){const o=el('option',label);o.value=value;return o;}
  function control(title,node){const l=el('label',title);l.append(node);return l;}
  function scopeLabel(meta, fallback){
    if(typeof meta==='string')return meta;
    return fallback;
  }
  function positionLabel(code) {
    return voteMap[code]??String(code??'Position not established').replaceAll('_',' ');
  }
  function currentTerm(box,current,j){
    const sorted=[...(current?.cases??[])].sort((a,b)=>String(b.date).localeCompare(a.date));
    const known=sorted.filter(c=>c.positions?.some(p=>p.justice===j.id)||c.opinions?.some(o=>o.author===j.id||o.joined?.includes(j.id)));
    box.append(el('p','Current term · Court records','kicker'));
    if(!known.length){box.append(el('p','No named participation is indexed here for this justice in the current term.','caption'));return;}
    for(const c of known){
      const row=el('div','','vote-row');
      const left=el('div');const url=official(c.opinionUrl);
      if(url)left.append(a(c.title,url,'record-title'));else left.append(el('strong',c.title));
      left.append(el('p',[date(c.date),c.docketId,c.classification?.replaceAll('_',' ')].filter(Boolean).join(' · '),'meta-text'));
      const p=c.positions?.find(p=>p.justice===j.id);
      const authored=c.opinions?.filter(o=>o.author===j.id).map(o=>o.role?.replaceAll('_',' '));
      const right=el('div','','role-col');
      if(p)right.append(el('span',positionLabel(p.position),'badge'));
      else if(c.opinions?.some(o=>o.author===j.id||o.joined?.includes(j.id))) right.append(el('span','Named in the opinion','badge'));
      if(authored?.length)right.append(el('p','Authored: '+authored.join(', '),'role-text'));
      const joined=c.opinions?.filter(o=>o.author!==j.id&&o.joined?.includes(j.id)).map(o=>o.role?.replaceAll('_',' '));
      if(joined?.length)right.append(el('p','Joined: '+joined.join(', '),'role-text'));
      row.append(left,right);box.append(row);
    }
  }
  function voteRow(c,links,labels){
    const row=el('div','','vote-row');
    const left=el('div');
    const url=recordLink(c,links);
    if(url)left.append(a(c.case,url,'record-title'));
    else left.append(el('strong',c.case));
    left.append(el('p',[date(links?.canonicalDecisionDatesByCaseId?.[c.caseId]??c.decided),links?.canonicalCitationsByCaseId?.[c.caseId]??c.citation,c.docket&&'No. '+c.docket,labels[String(c.issueArea)]].filter(Boolean).join(' · '),'meta-text'));
    if(!url){
      const dismissal=official(links?.dismissalOrdersByCaseId?.[c.caseId]);
      if(dismissal)left.append(a('Rule 46 dismissal record. No opinion issued.',dismissal,'meta-text'));
      else left.append(el('p','Full official opinion link not yet verified.','meta-text'));
    }
    const right=el('div','','role-col');
    right.append(el('span',positionLabel(c.position),'badge'+(c.position==='dissent'?' split':'')));
    if(authorMap[c.authorship])right.append(el('p',authorMap[c.authorship],'role-text'));
    if(c.joins?.length)right.append(el('p','Joined separate writing by '+c.joins.join(' and '),'role-text'));
    if(c.voteReason&&c.voteReason!==positionLabel(c.position))right.append(el('p',c.voteReason,'role-text'));
    row.append(left,right);return row;
  }
  function sourceNotes(index){
    const method=index.method;
    if(method&&typeof method==='object'){
      const target=by('justice-method');
      const info=el('details');info.append(el('summary','Read the counting method and dataset attribution'));
      for(const key of ['caseUnit','voting','participation','authorship','joinders','scope','presentation','sourceTerms']){
        if(method[key])info.append(el('p',method[key]));
      }
      if(index.sources?.citation)info.append(el('p',index.sources.citation));
      if(index.sources?.license)info.append(a('Dataset license: CC BY-NC 3.0 US',index.sources.license));
      target.after(info);
    }
  }
  async function compare(index,filter,labels,origin){
    const panel=by('comparison-panel');panel.hidden=false;panel.replaceChildren();
    const h=el('h2',filter.issue?'Compare: '+labels[filter.issue]:'Compare all coded issues');h.id='compare-title';
    panel.append(h,el('p','Recorded dissent votes out of cases coded majority or dissent. The denominator excludes nonparticipation, unclear votes and other positions. Justices served in different terms and did not hear identical case mixes. These are not probabilities.','caption'));
    origin.disabled=true;
    for (const j of index.justices){
      const row=el('div','','comparison-row');row.append(a(j.name,dossierPath(j.id)));
      const out=el('span','Loading…','compare-text');row.append(el('span'),out);panel.append(row);
      justiceRows(j).then(cases=>{
        const t=totals(filtered(cases,{issue:filter.issue}));
        const denom=t.dissent+t.majority;
        if(denom){
          const progress=el('progress'); progress.max=denom;progress.value=t.dissent;
          progress.setAttribute('aria-label',j.name+' recorded dissents');row.children[1].replaceWith(progress);
          out.textContent=fmt.format(t.dissent)+' of '+fmt.format(denom)+' dissent votes';
        }else out.textContent='No coded votes';
      }).catch(()=>{out.textContent='Record unavailable';});
    }
    origin.disabled=false;panel.scrollIntoView({block:'nearest'});
  }
  async function show(index,j,links,current,labels){
    const panel=by('justice-panel');panel.hidden=false;
    const head=el('header','','profile-head');head.append(el('p',j.role??'U.S. Supreme Court','kicker'));
    const title=el('h2',j.name);title.id='profile-title';head.append(title);
    head.append(el('p','Took the judicial oath '+(date(j.appointed)||'on record')+' · Historical data through October Term 2025','caption'));
    const jumps=el('nav','','dossier-jumps');jumps.setAttribute('aria-label','On this dossier');
    jumps.append(a('Current-term writings','#justice-current-record'),a('Historical opinions','#justice-vote-record'),a('Sources','#justice-source-heading'));
    head.append(jumps);
    panel.append(head,el('p','Loading this justice’s historical record…','notice'));
    document.title=j.name+' | Justice Dossiers';
    const court=heading('Published current-term writings','Only positions or writing roles stated in the Court’s published record are included. Emergency and certiorari orders are not merits votes.');
    court.classList.add('current-record');court.id='justice-current-record';
    currentTerm(court,current,j);
    let cases;
    try{cases=await justiceRows(j);}catch(_){panel.append(court);panel.querySelector('.notice').textContent='The historical record is temporarily unavailable.';return;}
    cases.sort((a,b)=>String(b.decided).localeCompare(a.decided)||String(a.case).localeCompare(b.case));
    panel.querySelector('.notice').remove();
    panel.append(court);
    const record=heading('Voting record and full opinions','Select a case name to read the full official decision, including separately published concurrences and dissents. No opinion summaries.');
    record.classList.add('vote-record');record.id='justice-vote-record';
    const search=el('input');search.type='search';search.placeholder='Case, docket, citation or term';
    const issue=el('select');issue.append(option('','All issue areas'));
    Object.entries(labels).forEach(([id,title])=>issue.append(option(id,title)));
    const params=new URLSearchParams(location.search);
    if(params.has('issue')&&labels[params.get('issue')])issue.value=params.get('issue');
    const role=el('select');
    for(const [value,title] of [['','All roles'],['authors','Opinions authored'],['joined','Separate writings joined'],['dissent','Dissent votes'],['majority','Majority votes'],['nonparticipation','Nonparticipation']])role.append(option(value,title));
    const filters=el('div','','filters profile-controls');filters.append(control('Find a case',search),control('Issue area',issue),control('Recorded role',role));record.append(filters);
    const counters=el('div','','vote-counters');counters.setAttribute('aria-label','Summary of matching records');record.append(counters);
    const stats=el('p','','caption');stats.setAttribute('aria-live','polite');
    const controls=el('div','','justice-buttons');
    const compareButton=button('Compare all justices',()=>compare(index,{issue:issue.value},labels,compareButton));
    controls.append(compareButton);record.append(controls,stats);
    const list=el('div','','vote-list');record.append(list);
    const more=button('Show more cases',()=>{limit+=30;draw(false);});record.append(more);
    let limit=30;
    function draw(reset=true){
      if(reset)limit=30;
      const subset=filtered(cases,{query:search.value,issue:issue.value,role:role.value});
      const t=totals(subset);counters.replaceChildren();
      for(const [n,k] of [[t.majority,'Majority votes'],[t.dissent,'Dissent votes'],[t.authored,'Cases with coded authorship'],[t.joins,'Cases with a coded joinder']]){
        const card=el('div');card.dataset.stat=k.startsWith('Majority')?'majority':k.startsWith('Dissent')?'dissent':k.includes('authorship')?'authored':'joined';
        card.append(el('strong',fmt.format(n)),el('small',k));counters.append(card);
      }
      const linked=subset.filter(c=>recordLink(c,links)).length;
      stats.textContent=fmt.format(Math.min(subset.length,limit))+' shown · '+fmt.format(subset.length)+' matching coded cases · '+fmt.format(linked)+' verified full-opinion links';
      list.replaceChildren();
      for(const c of subset.slice(0,limit))list.append(voteRow(c,links,labels));
      if(!subset.length)list.append(el('p','No matching cases in the coded record.','notice'));
      more.hidden=subset.length<=limit;
    }
    for(const [node,evt] of [[search,'input'],[issue,'change'],[role,'change']])node.addEventListener(evt,()=>draw());
    panel.append(record);draw();
  }
  function issueLabels(raw){
    const out={immigration:'Immigration and deportation (SCDB codes)'};
    for (const [id,value] of Object.entries(raw??{})){
      if(typeof value==='string')out[String(id)]=value;
      else if(value&&typeof value==='object'&&(value.name||value.label))out[String(value.id??value.code??id)]=value.name??value.label;
    }
    return out;
  }
  (async()=>{
    try{
      const [index,links,current]=await Promise.all([
        load('data/scotus-justices-history.json'),
        load('data/scotus-justice-official-opinions.json').catch(()=>null),
        load('data/scotus-justice-current-term-2026.json').catch(()=>null)
      ]);
      configuration=index;
      if(!Array.isArray(index.justices)||!index.justices.length)throw Error('Missing registry');
      const requested=new URLSearchParams(location.search).get('justice');
      const picked=index.justices.find(j=>j.id===requested)||index.justices[0];
      by('justice-status').textContent='Historical votes through the 2025 term';sourceNotes(index);
      by('justice-roster-count').textContent=index.justices.length+' sitting justices';
      for(const j of index.justices){
        const card=a('',dossierPath(j.id),'justice-card');if(j.id===picked.id)card.setAttribute('aria-current','page');
        const initials=j.name.split(/\s+/).filter(n=>/^[a-z]/i.test(n)).slice(0,3).map(n=>n[0]).join('');
        const crest=el('span',initials,'justice-monogram');crest.setAttribute('aria-hidden','true');const text=el('span');
        text.append(el('strong',j.name),el('small','On the Court since '+String(j.appointed??'').slice(0,4)));
        const header=el('span','','justice-card-heading');header.append(crest,text);
        const counts=el('span','','justice-card-facts');
        for(const [value,label] of [[j.counts?.decisions,'Coded cases'],[j.counts?.authoredCases,'Cases with authored opinions']]){
          if(!Number.isInteger(value))continue;
          const fact=el('span','','justice-card-fact');
          fact.append(el('b',fmt.format(value)),el('span',label));
          counts.append(fact);
        }
        card.append(header,counts);by('justice-cards').append(card);
      }
      await show(index,picked,links,current,issueLabels(index.issueAreas));
      if (/^#justice-(?:current-record|vote-record)$/.test(location.hash)) by(location.hash.slice(1))?.scrollIntoView({block:'start'});
    }catch(_){
      by('justice-status').textContent='Dossiers unavailable. The official source links below still work.';
    }
  })();
}());
