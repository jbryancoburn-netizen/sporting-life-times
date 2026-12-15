(function () {
  'use strict';
  const ID = /^(?:\d{2}-\d{1,6}|\d{2}[A-Z]\d{1,6})$/;
  const termURL = 'data/scotus-term-2026.json';
  const guideURL = 'data/scotus-case-guides.json';
  const readingURL = 'data/scotus-reading-2026.json';
  const deskURL = 'politics-supreme-court.html';
  const caseStudies = {
    '26-426': {key:'dvd', justiceLink:'politics-justices.html?issue=immigration',
      justiceLabel:'Compare historical immigration and deportation votes'},
    '25-246': {key:'jouppi'},
    '25-965': {key:'grand'}
  };
  const officialHosts = new Set(['www.supremecourt.gov', 'supremecourt.gov']);
  const mediumNames = {
    'lower-court': 'Lower-court decisions and records',
    'related-record': 'Related original documents',
    'first-person': 'First-person accounts',
    'agency-statement': 'Agency statements',
    reporting: 'Independent reporting',
    analysis: 'Analysis and legal explainers',
    scholarship: 'Journals and scholarship'
  };
  const documentNames = {
    questions: 'Questions presented', audio: 'Argument recording', transcript: 'Argument transcript',
    audio_mp3: 'Download audio (MP3)', opinion: 'Full opinion', order_opinion: 'Opinion relating to an order', order: 'Court order', clarification: 'Clarification, concurrence and dissent', calendar: 'Argument calendar', live_audio: 'Court live audio'
  };
  const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const stampFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  function safeURL(value, official = false) {
    try {
      const url = new URL(typeof value === 'object' && value ? value.url : value);
      if (url.protocol !== 'https:' || url.username || url.password || (official && !officialHosts.has(url.hostname))) return null;
      return url.href;
    } catch (_) { return null; }
  }
  function officialDoc(c,key) {
    const links = c.links?.[key];
    return (Array.isArray(links) ? links : [links]).map(link=>safeURL(link,true)).find(Boolean) || null;
  }
  function recordScout(c) {
    const docket=safeURL(c.docket_url,true);
    const steps=[['Official docket',docket],['Indexed docket entries',Number.isInteger(c.filing_count)&&c.filing_count>0?'#case-filings':null]];
    let pending='';
    if(c.kind==='merits'){
      steps.push(['Questions presented',officialDoc(c,'questions')]);
      const audio=officialDoc(c,'audio')||officialDoc(c,'audio_mp3'),transcript=officialDoc(c,'transcript');
      if(c.status==='Argued'||c.status==='Decided'||audio||transcript)steps.push(['Argument audio',audio],['Argument transcript',transcript]);
      const opinion=officialDoc(c,'opinion');
      if(c.opinion_date||c.status==='Decided'||opinion)steps.push(['Merits opinion',opinion]);
      else if(c.status==='Argued')pending='A merits decision isn’t indexed yet and does not count against this grade.';
      else if(/dismissed/i.test(c.status||''))pending='Dismissed before argument. Argument materials and a merits opinion are not counted.';
      else if(c.status==='Argument scheduled'||!c.argument_date)pending='Argument materials and a merits decision don’t count before they are due.';
    }else if(c.kind==='certiorari'){
      steps.push(['Opinion relating to the order',officialDoc(c,'order_opinion')]);
    }else{
      const order=officialDoc(c,'order')||officialDoc(c,'clarification')||officialDoc(c,'opinion');
      if(order||/granted|denied|dismissed|disposed|resolved/i.test(c.status||''))steps.push(['Linked Court order',order]);
      else pending='A pending emergency application is not a merits ruling.';
    }
    const linked=steps.filter(([,url])=>url).length;
    const ratio=linked/steps.length;
    return {steps,linked,grade:ratio>=.9?'A':ratio>=.8?'B':ratio>=.7?'C':ratio>=.6?'D':'F',pending};
  }
  function readDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return '';
    const dt = new Date(value + 'T12:00:00Z');
    return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0,10) !== value ? '' : dateFormat.format(dt);
  }
  function etToday() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date());
  }
  function simplify(value) {
    return String(value ?? '').normalize('NFKD').replace(/[\p{Diacritic}]/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function aliases(c) {
    return Array.isArray(c.aliases) ? c.aliases : [c.alias, c.calendar_title].filter(Boolean);
  }
  function matches(c, filter) {
    if (filter.kind && c.kind !== filter.kind) return false;
    if (filter.state && caseStatus(c).state !== filter.state) return false;
    if (filter.session && (c.session ?? '') !== filter.session) return false;
    if (filter.material === 'transcript' && !(c.kind === 'merits' && officialDoc(c,'transcript'))) return false;
    if (filter.material === 'opinion' && !(c.kind === 'merits' && officialDoc(c,'opinion'))) return false;
    const needle = simplify(filter.query);
    const haystack = simplify([c.id, c.title, ...aliases(c)].join(' '));
    return !needle || needle.split(' ').every(part => haystack.includes(part));
  }
  function sortCases(cases, today) {
    function bucket(c) {
      if (c.kind !== 'merits') return 3;
      if (!c.argument_date) return 2;
      return c.argument_date >= today ? 0 : 1;
    }
    return [...cases].sort((a,b) => {
      const b1 = bucket(a), b2 = bucket(b);
      if (b1 !== b2) return b1 - b2;
      const left = a.argument_date || a.opinion_date || a.granted_date || a.updated_date || '';
      const right = b.argument_date || b.opinion_date || b.granted_date || b.updated_date || '';
      return (b1 === 0 ? left.localeCompare(right) : right.localeCompare(left)) || a.title.localeCompare(b.title);
    });
  }
  const sourceClassLabels = {
    'merits-opinion':'Merits opinion', 'order-writing':'Opinion relating to an order',
    'court-order':'Court order', 'transcript':'Argument transcript', 'audio':'Argument audio',
    'question':'Questions presented', 'brief':'Brief', 'petition':'Petition or application',
    'record':'Record or appendix', 'filing':'Other docket filing'
  };
  const documentKeys = {
    questions:'question', audio:'audio', audio_mp3:'audio', transcript:'transcript',
    order:'court-order', clarification:'court-order'
  };

  const courtStatusStates = new Set(['granted','denied','partial','withdrawn','dismissed','decided','pending','unknown','cert-denied']);
  const caseStatusFilters = [
    ['','All case statuses'],['pending','Pending'],['decided','Merits decided'],
    ['dismissed','Dismissed'],['cert-denied','Review denied'],['granted','Emergency relief granted'],
    ['denied','Emergency relief denied'],['partial','Emergency relief partly granted'],
    ['withdrawn','Emergency request withdrawn'],['unknown','Status not verified']
  ];
  function caseStatus(c) {
    const docket=safeURL(c.docket_url,true);
    const row=c.procedural_record;
    const verified=courtStatusStates.has(row?.state) && !!safeURL(row.sourceUrl,true) ? row : null;
    const newerThanVerified=Boolean(verified?.date&&c.latest_date>verified.date);
    const original=String(c.status||'').trim();
    if(c.kind==='emergency') {
      const fallback = [
        ['partial',/^(?:application|emergency relief) (?:partly granted|granted in part|denied in part)\b/i],
        ['granted',/^(?:application|emergency relief) granted\b/i],
        ['denied',/^(?:application|emergency relief) denied\b/i],
        ['withdrawn',/^(?:application|emergency request) withdrawn\b/i],
        ['dismissed',/^(?:application|emergency request) dismissed\b/i],
        ['pending',/^(?:application (?:pending|filed)|pending)\b/i]
      ].find(([,rule])=>rule.test(original))?.[0] || 'unknown';
      const checked=verified && !(newerThanVerified && fallback!=='unknown' && fallback!==verified.state)?verified:null;
      const state=checked && !['decided','cert-denied'].includes(checked.state) ? checked.state : fallback;
      const label={
        granted:'Emergency relief granted', denied:'Emergency relief denied', partial:'Emergency relief partly granted',
        withdrawn:'Emergency request withdrawn', dismissed:'Emergency request dismissed', pending:'Emergency request pending',
        unknown:'Emergency outcome not verified'
      }[state];
      return {
        state,label,scope:'Emergency request',
        date:checked?.date || c.opinion_date,
        source:safeURL(checked?.sourceUrl,true)||officialDoc(c,'opinion')||officialDoc(c,'order')||docket,
        sourceLabel:checked?.sourceUrl?.toLowerCase().includes('.pdf')||officialDoc(c,'opinion')||officialDoc(c,'order')?'Official emergency order':'Official emergency docket',
        detail:checked?.relief||null,position:checked?.disclosedPosition||null,
        context:'This status is for the emergency request, not a ruling on the underlying merits.'
      };
    }
    if(c.kind==='certiorari') {
      const state=/\bdenied\b/i.test(original)?'cert-denied':'unknown';
      return {
        state,label:state==='cert-denied'?'Supreme Court review denied':'Review status not verified',scope:'Review petition',
        date:c.opinion_date,
        source:docket||officialDoc(c,'order_opinion'),sourceLabel:docket?'Official Supreme Court docket':'Official separate writing',
        context:'A denial of review is not a Supreme Court ruling on the underlying merits.'
      };
    }
    const fallback= /^dismissed\b/i.test(original)?'dismissed'
      : /^decided$/i.test(original)||officialDoc(c,'opinion')?'decided'
      : /^(?:argued|argument scheduled|granted|pending)\b/i.test(original)?'pending':'unknown';
    const changed = verified?.state==='pending' && ['decided','dismissed'].includes(fallback)
      || newerThanVerified && fallback!=='unknown' && fallback!==verified?.state;
    const checked=changed?null:verified;
    const state=checked && ['dismissed','decided','pending','unknown'].includes(checked.state) ? checked.state : fallback;
    const labels={decided:'Supreme Court merits decided',dismissed:'Dismissed at the Supreme Court',
      pending:'Supreme Court merits pending',unknown:'Supreme Court merits status not verified'};
    const detail=checked?.labelDetail || (
      state==='pending' && /^argued$/i.test(original)?'Argued'
      : state==='pending' && /^argument scheduled$/i.test(original)?'Argument scheduled'
      : state==='pending' && /^granted\b/i.test(original)?'Review granted; argument date not announced'
      : null);
    return {
      state,label:labels[state],scope:'Merits case',
      date:checked?.date||(state==='decided'?c.opinion_date:state==='pending'&&detail==='Argued'?c.argument_date:null),
      source:safeURL(checked?.sourceUrl,true)||(state==='decided'?officialDoc(c,'opinion'):null)||docket,
      sourceLabel:state==='decided'&&officialDoc(c,'opinion')?'Full official opinion':'Official Supreme Court docket',
      detail,context:state==='dismissed'?'The Supreme Court case was dismissed without a merits opinion.':null
    };
  }
  function relatedEmergencyRows(c, cases) {
    if(c.kind!=='merits')return [];
    const ids=new Set((c.related_cases??c.related??[]).map(x=>typeof x==='string'?x:x?.id));
    return cases.filter(x=>x.kind==='emergency'&&ids.has(x.id)).map(x=>({case:x,status:caseStatus(x)}))
      .sort((a,b)=>String(b.status.date??'').localeCompare(String(a.status.date??'')));
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ID, safeURL, readDate, matches, sortCases, officialDoc, recordScout, filingKind, filingDocs, caseDocs, certCase, caseStatus, relatedEmergencyRows };
    return;
  }
  const el = (name, value, cls) => {
    const out = document.createElement(name);
    if (value) out.textContent = value;
    if (cls) out.className = cls;
    return out;
  };
  const byId = id => document.getElementById(id);
  const makeLink = (label, url, cls) => {
    const externalMark = label.endsWith(' ↗');
    const a = el('a',externalMark ? label.slice(0,-2) : label,cls); a.href = url;
    if (externalMark) {
      const mark = el('span','','out-mark'); mark.setAttribute('aria-hidden','true'); a.append(mark);
    }
    return a;
  };
  const badge = kind => el('span', kind === 'emergency' ? 'Emergency' : kind === 'certiorari' ? 'Certiorari order' : 'Merits', 'badge' + (kind !== 'merits' ? ' '+kind : ''));
  function dateEl(date) {
    const dateText = readDate(date);
    const node = el('time', dateText);
    if (dateText) node.dateTime = date;
    return node;
  }
  async function json(path) {
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Data currently unavailable');
    const data=await response.json();
    if(data?.format!=='gzip-base64')return data;
    if(typeof DecompressionStream!=='function')throw Error('Unsupported dataset compression');
    const bytes=Uint8Array.from(atob(data.payload),c=>c.charCodeAt(0));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }

  function createDetailLoader() {
    const packs = new Map();
    return async c => {
      if(!ID.test(c.id||''))return {id:c.id,filings:[]};
      if(/^data\/scotus-term-packs\/2026-[0-7]\.json$/.test(c.detail_pack??'')){
        if(!packs.has(c.detail_pack))packs.set(c.detail_pack,json(c.detail_pack));
        const bundle=await packs.get(c.detail_pack);
        if(bundle.term!==2026||bundle.cases?.[c.id]?.id!==c.id)throw Error('Mismatched docket pack');
        return bundle.cases[c.id];
      }
      if(c.detail_path)return json('data/scotus-cases/'+c.id+'.json');
      return {id:c.id,filings:c.filings??[]};
    };
  }
  const loadCaseDetail = createDetailLoader();

  function filingKind(item) {
    const title = simplify(item.title);
    if (/\bproof of service\b|\bcertificate\b/.test(title)) return 'filing';
    if (/\bbrief\b/.test(title)) return 'brief';
    if (/\bappendix\b|\bjoint record\b/.test(title)) return 'record';
    if (/^(petition|application)\b.*\b(filed|submitted)\b/.test(title)) return 'petition';
    if (/^(order|judgment|mandate)\b/.test(title)) return 'court-order';
    return 'filing';
  }
  function filingDocs(c, filings) {
    return filings.flatMap(row => (row.links ?? []).map(link => {
      const url = safeURL(link,true);
      const name = link?.title;
      if (!url || !name || !row.title) return null;
      const kind = /^(?:appendix|joint appendix)\b/i.test(name) ? 'record'
        : /\b(?:certificate|proof of service)\b/i.test(name) ? 'filing' : filingKind(row);
      return { id:c.id, caseTitle:c.title, docketKind:c.kind, date:row.date, kind, title:row.title, name, url };
    }).filter(Boolean));
  }
  function caseDocs(c) {
    const docs = [];
    for (const [key,value] of Object.entries(c.links ?? {})) {
      const kind = key === 'opinion' ? c.kind === 'merits' ? 'merits-opinion' : 'order-writing'
        : key === 'order_opinion' ? 'order-writing' : documentKeys[key];
      if (!kind) continue;
      for (const link of Array.isArray(value) ? value : [value]) {
        const url = safeURL(link,true);
        if (!url) continue;
        const name = link?.title || documentNames[key] || sourceClassLabels[kind];
        const date = key === 'opinion' || key === 'order_opinion' ? c.opinion_date
          : ['audio','audio_mp3','transcript'].includes(key) ? c.argument_date : null;
        docs.push({id:c.id,caseTitle:c.title,docketKind:c.kind,date,kind,title:name,url});
      }
    }
    return docs;
  }
  function certCase(record, pack) {
    const id=record?.docketId;
    if (!ID.test(id || '') || record.classification !== 'certiorari-order' ||
      !record.title || !safeURL(record.docketUrl,true) || !safeURL(record.opinionUrl,true)) return null;
    const detail = pack?.cases?.[id];
    const linked = {
      order_opinion:{url:record.opinionUrl,title:'Full opinion relating to the order (PDF)'}
    };
    if(safeURL(record.revisionComparisonUrl,true)) linked.order_opinion = [
      linked.order_opinion,{url:record.revisionComparisonUrl,title:'Official revision comparison (PDF)'}
    ];
    return {
      id,title:record.title,kind:'certiorari',status:record.outcome || 'Order issued',docket_url:record.docketUrl,
      opinion_date:record.date, links:linked,
      ...(detail?.id===id && Array.isArray(detail.filings) ? {filings:detail.filings,filing_count:detail.filings.length} : {})
    };
  }
  function selectLabel(title, options, cls) {
    const label = el('label',title,cls);
    const select = el('select');
    for (const [value,text] of options) {
      const option=el('option',text);option.value=value;select.append(option);
    }
    label.append(select);
    return [label,select];
  }
  function mountDocumentLibrary(cases, detailLoader) {
    const panel=byId('court-document-library');
    if(!panel)return;
    const body=el('div','','document-library-body');
    const controls=el('div','','filters document-library-filters');
    const searchTitle=el('label','Find an official document','search');
    const input=el('input');input.type='search';
    input.placeholder='Case name, docket number, or filing title';
    input.autocomplete='off';searchTitle.append(input);
    const [typeLabel,type]=selectLabel('Source type',[['','All source types'],...Object.entries(sourceClassLabels)]);
    const [kindLabel,kind]=selectLabel('Docket type',[['','All tracked dockets'],['merits','Merits cases'],['emergency','Emergency applications'],['certiorari','Certiorari orders']]);
    controls.append(searchTitle,typeLabel,kindLabel);
    const stats=el('p','Loading the official document index…','caption');stats.setAttribute('role','status');
    const results=el('ul','','document-library-results');
    results.setAttribute('aria-label','Matching official records');
    const more=el('button','Show 18 more documents','button');more.type='button';more.hidden=true;
    body.append(el('p','Search the titles of original materials linked in the casefiles, not the text inside the files. This index covers the tracked casefiles, not the entire Court docket.','caption'),controls,stats,results,more);
    panel.append(body);
    let started=false, loading=true, docs=[], missing=0, limit=18, total=0;
    function index(list) {
      const unique=new Map();
      for (const d of list) {
        const key=d.id+'|'+d.url;
        if(!unique.has(key))unique.set(key,{...d,search:simplify([d.id,d.caseTitle,d.title,d.name,sourceClassLabels[d.kind]].join(' '))});
      }
      docs=[...unique.values()].sort((a,b)=>String(b.date??'').localeCompare(String(a.date??''))||a.title.localeCompare(b.title));
      total=docs.length;render();
    }
    function render() {
      const words=simplify(input.value).split(' ').filter(Boolean);
      const matches=docs.filter(d=>(!type.value||d.kind===type.value)&&(!kind.value||d.docketKind===kind.value)&&words.every(w=>d.search.includes(w)));
      stats.textContent=String(matches.length)+' of '+total+' indexed official links'
        +(loading?' · Loading additional docket filings…':'')
        +(missing ? ' · '+missing+(missing===1?' docket could':' dockets could')+' not load; official source links remain available.' : '');
      results.replaceChildren();
      for(const d of matches.slice(0,limit)) {
        const item=el('li');item.dataset.sourceKind=d.kind;
        item.append(el('small',[sourceClassLabels[d.kind],readDate(d.date)].filter(Boolean).join(' · '),'document-source-kind'),
          el('span',d.title,'record-title'));
        const actions=el('div','','filing-links');
        actions.append(makeLink(d.name ? 'Open original: '+d.name+' ↗' : 'Open official source ↗',d.url),
          makeLink(d.caseTitle+' · No. '+d.id,casePath(d.id)+(d.name?'#case-filings':'#case-hearing')));
        item.append(actions);results.append(item);
      }
      if(!matches.length) results.append(el('li',loading?'Checking the remaining dockets…':'No indexed links match. Try another title or source type.'));
      more.hidden=matches.length<=limit;
    }
    function refilter(){limit=18;render();}
    input.addEventListener('input',refilter);
    type.addEventListener('change',refilter);
    kind.addEventListener('change',refilter);
    more.addEventListener('click',()=>{limit+=18;render();});
    async function load() {
      if(started)return;started=true;
      const headDocs=cases.flatMap(caseDocs);
      index(headDocs);
      const parts=await Promise.allSettled(cases.map(async c=>{
        const detail=await detailLoader(c);
        if(detail?.id!==c.id||!Array.isArray(detail.filings))throw Error('Docket index not available');
        return filingDocs(c,detail.filings);
      }));
      missing=parts.filter(p=>p.status==='rejected').length;
      loading=false;
      // Prefer explicitly typed originals over a duplicate link found on a docket row.
      index([...headDocs,...parts.flatMap(p=>p.status==='fulfilled'?p.value:[])]);
    }
    function openLibrary(){
      load().catch(()=>{stats.textContent='Some docket records did not load. The Court’s original links remain available.';});
    }
    index(cases.flatMap(caseDocs));
    panel.querySelector('summary')?.addEventListener('click',openLibrary);
    panel.addEventListener('toggle',()=>{if(panel.open)openLibrary();});
    if(location.hash==='#court-document-library'){panel.open=true;openLibrary();panel.scrollIntoView({block:'start'});}
  }
  function casePath(id) { return deskURL + '?case=' + encodeURIComponent(id); }

  function renderCaseStatusBadge(info) {
    const badge=el('span',info.label,'case-status-badge');
    badge.dataset.state=info.state;
    return badge;
  }
  function caseStatusPanel(c, cases) {
    const primary=caseStatus(c);
    const box=section('Case status','');
    box.classList.add('case-status-panel');
    box.id='case-status';
    function row(info, linkedCase) {
      const item=el('div','','case-status-item');
      const line=el('div','','case-status-line');
      line.append(renderCaseStatusBadge(info));
      if(info.date&&readDate(info.date))line.append(dateEl(info.date));
      item.append(el('p',linkedCase?'Related emergency request · No. '+linkedCase.id:info.scope,'kicker'),line);
      if(info.detail)item.append(el('p',info.detail,'case-status-context'));
      if(info.position)item.append(el('p','Disclosed position: '+info.position,'case-status-context'));
      if(info.context&&!linkedCase)item.append(el('p',info.context,'case-status-context'));
      const sources=el('div','','case-status-source');
      if(info.source)sources.append(makeLink(info.sourceLabel+' ↗',info.source));
      if(linkedCase)sources.append(makeLink('Open emergency casefile',casePath(linkedCase.id)+'#case-status'));
      if(sources.childElementCount)item.append(sources);
      return item;
    }
    box.append(row(primary));
    for(const related of relatedEmergencyRows(c,cases))box.append(row(related.status,related.case));
    return box;
  }
  function showList(data, cases, guides) {
    mountDocumentLibrary(cases,loadCaseDetail);
    const leadCase = cases.find(c => c.id === guides?.featured);
    if (leadCase) {
      const lead = el('aside','','feature-call');
      const header = el('div','','feature-heading');
      const label = guides.cases[leadCase.id]?.label || leadCase.title;
      const title = el('h2');
      const titleLink = makeLink(label,casePath(leadCase.id));
      titleLink.append(el('span','','out-mark feature-arrow'));
      titleLink.lastChild.setAttribute('aria-hidden','true');
      title.append(titleLink);
      header.append(el('p','Featured case','kicker'),title);
      if (label !== leadCase.title) header.append(el('p',leadCase.title,'feature-subtitle'));
      const meta = el('div','','feature-meta');
      meta.append(el('p','No. '+leadCase.id,'kicker'),el('p','Oral argument, filings and the case timeline.','caption'));
      lead.append(header,meta);
      byId('term-view').prepend(lead);
    }
    const stats=byId('term-stats');
    const number = new Intl.NumberFormat('en-US');
    for(const [type,value,label,note,href] of [
      ['merits',cases.filter(c=>c.kind==='merits').length,'Merits casefiles','Granted or noted cases. This includes pending and decided cases.','?view=merits'],
      ['emergency',cases.filter(c=>c.kind==='emergency').length,'Emergency applications','Tracked requests for stays and other urgent relief, not a full Court census.','?view=emergency'],
      ['argument',cases.filter(c=>c.kind==='merits'&&officialDoc(c,'transcript')).length,'Casefiles with transcripts','Counts casefiles, not hearings. Consolidated cases may share a transcript.','?view=merits&material=transcript'],
      ['opinion',cases.filter(c=>c.kind==='merits'&&officialDoc(c,'opinion')).length,'Merits opinions linked','Casefiles with a full official merits opinion. Excludes emergency and certiorari orders.','?view=merits&material=opinion'],
      ['certiorari',cases.filter(c=>c.kind==='certiorari').length,'Certiorari writings','Only tracked orders with a separate writing, not every denial of review.','?view=certiorari']
    ]){
      const stat=makeLink('',deskURL+href+'#term-index-title','term-stat stat-'+type+' evidence-total');
      stat.dataset.evidence=type;
      stat.append(el('strong',number.format(value)),el('span',label),el('small',note),el('span','Open '+number.format(value)+' casefiles →','evidence-total-link'));stats.append(stat);
    }
    stats.hidden=false;
    window.SLTCourtPositionBoard?.mount(byId('published-justice-positions'),{cases,term:data.term});
    const search = byId('case-search');
    const session = byId('case-session');
    const kind = byId('case-kind');
    const [stateLabel,state]=selectLabel('Case status',caseStatusFilters,'case-status-filter');
    kind.closest('.filters').append(stateLabel);
    const [materialLabel,material]=selectLabel('Linked record',[
      ['','Any linked record'],['transcript','Argument transcript'],['opinion','Merits opinion']
    ],'case-material-filter');
    kind.closest('.filters').append(materialLabel);
    const values = [...new Set(cases.filter(c => c.session).sort((a,b) => (b.argument_date ?? '').localeCompare(a.argument_date ?? '')).map(c => c.session))];
    values.forEach(value => { const option = el('option', value); option.value = value; session.append(option); });
    const params = new URLSearchParams(location.search);
    if (params.has('q')) search.value = params.get('q').slice(0,120);
    if (['merits','emergency','certiorari'].includes(params.get('view'))) kind.value = params.get('view');
    if (['transcript','opinion'].includes(params.get('material'))) material.value=params.get('material');
    if (courtStatusStates.has(params.get('status'))) state.value = params.get('status');
    function render() {
      const filtered = sortCases(cases.filter(c => matches(c, {query: search.value, kind: kind.value, session: session.value, state: state.value, material: material.value})), etToday());
      byId('match-count').textContent = filtered.length + ' of ' + cases.length + ' tracked cases';
      const list = byId('case-list');
      list.replaceChildren();
      filtered.forEach(c => {
        const a = makeLink('', casePath(c.id), 'case-row');
        a.dataset.kind=c.kind;
        const cardTop=el('span','','case-card-top');
        cardTop.append(badge(c.kind),el('small','No. '+c.id,'case-card-docket'));
        const detail = el('span', '', 'details');
        detail.append(el('strong',c.title));
        const info=caseStatus(c);
        const displayDate=info.date||c.argument_date;
        const status=el('span','','case-card-status');
        status.append(renderCaseStatusBadge(info));
        if(info.detail)status.append(el('small',info.detail,'case-status-context'));
        if(readDate(displayDate))status.append(dateEl(displayDate));
        const facts = el('span','','case-card-facts');
        if(Number.isInteger(c.filing_count))facts.append(el('span',c.filing_count+' docket entries'));
        if(officialDoc(c,'transcript'))facts.append(el('span','Transcript'));
        if(c.kind==='merits'&&officialDoc(c,'opinion'))facts.append(el('span','Opinion'));
        if(c.kind==='emergency'&&officialDoc(c,'order'))facts.append(el('span','Court order'));
        if(c.kind==='certiorari'&&officialDoc(c,'order_opinion'))facts.append(el('span','Full separate writing'));
        const footer=el('span','','case-card-footer');
        footer.append(el('span','Open casefile'),el('span','→','row-arrow'));
        footer.setAttribute('aria-hidden','true');
        a.append(cardTop,detail,status,facts,footer);
        list.append(a);
      });
      if (!filtered.length) list.append(el('p','No cases match. Try another name or clear a filter.','notice'));
    }
    search.addEventListener('input',render);
    kind.addEventListener('change', () => {
      if (['emergency','certiorari'].includes(kind.value)) { session.value = ''; material.value = ''; }
      render();
    });
    material.addEventListener('change', () => { if (material.value) kind.value='merits'; render(); });
    session.addEventListener('change',render);
    state.addEventListener('change',render);
    const scope = byId('scope');
    const coverage = data.coverage ?? {};
    scope.textContent = [
      typeof coverage.merits === 'string' ? coverage.merits : 'Merits cases are drawn from the Court’s published term materials.',
      typeof coverage.emergency === 'string' ? coverage.emergency : 'The emergency view lists tracked applications, not every emergency or administrative filing.',
      'The certiorari view lists denials with separate writings indexed in the Court’s opinions relating to orders archive, not every denial.'
    ].join(' ');
    scope.hidden = false;
    render();
    if(location.hash==='#term-index-title')byId('term-index-title')?.scrollIntoView({block:'start'});
  }
  function section(label, copy) {
    const s = el('section', '', 'case-section');
    s.append(el('h2',label));
    if (copy) s.append(el('p',copy,'caption'));
    return s;
  }
  function relatedRecord(c) {
    const box = section('The case before the Supreme Court','The originating court and source-backed links to the earlier case.');
    const court = c.lower_court;
    if (court) {
      const label = [court.name, court.number, readDate(court.decision_date)].filter(Boolean).join(' · ');
      if (label) box.append(el('p',label));
      const courtUrl = safeURL(court.url);
      if (courtUrl) box.append(makeLink('Lower-court opinion and docket record ↗',courtUrl));
    }
    const originals=(c.procedural_record?.lowerCourtRecords??[]).filter(row=>courtRecordURL(row.url)&&row.title);
    if(originals.length){
      box.append(el('h3','Full lower-court orders'));
      guideLinks(box,originals);
    }
    const cases = c.related_cases ?? c.related ?? [];
    if (cases.length) {
      const links = el('ul');
      for (const raw of cases) {
        const id = typeof raw === 'string' ? raw : raw.id;
        if (!ID.test(id)) continue;
        const li = el('li');
        li.append(makeLink(id + (raw.title ? ' · ' + raw.title : ''),casePath(id)));
        links.append(li);
      }
      if (links.childElementCount) box.append(el('h3','Related Supreme Court dockets'),links);
    }
    return box;
  }
  function guideLinks(box, rows, official = false) {
    const list = el('ul');
    for (const row of rows ?? []) {
      const url = safeURL(row.url,official);
      if (!url) continue;
      const li = el('li');
      if (row.date) li.append(dateEl(row.date));
      li.append(makeLink(row.title,url,'record-title'));
      list.append(li);
    }
    if (list.childElementCount) box.append(list);
  }
  function guideTimeline(guide) {
    const box = section('How the case reached the Court','A chronological guide with a source for each step.');
    box.id='case-timeline';
    const list = el('ol','','timeline');
    for (const event of guide.timeline ?? []) {
      const li = el('li');
      li.append(dateEl(event.date),el('span',event.title,'record-title'),el('p',event.text));
      const links = el('div','','filing-links');
      for (const a of event.links ?? []) {
        const url = safeURL(a.url);
        if (url) links.append(makeLink(a.title,url));
      }
      li.append(links);
      list.append(li);
    }
    box.append(list);
    return box;
  }
  function readingItems(box, entries, group) {
    if (!entries.length) return 0;
    const list = el('ul');
    for (const item of entries) {
      const url = safeURL(item.url);
      if (!url || !item.title || !item.source) continue;
      const li = el('li');
      const label = makeLink(item.title,url,'reading-title');
      li.append(label,el('small',[item.source,readDate(item.date),item.paywall ? 'Subscription may be required' : ''].filter(Boolean).join(' · ')));
      list.append(li);
    }
    if (list.childElementCount) {
      if (group) box.append(el('h3',group));
      box.append(list);
    }
    return list.childElementCount;
  }
  function appendFilings(box, c, filings) {
    const official = safeURL(c.docket_url,true);
    const sorted = [...filings].filter(x => x.title).sort((a,b) => (b.date ?? '').localeCompare(a.date ?? ''));
    function buildList(rows) {
      const list = el('ul');
      for (const item of rows) {
        const li = el('li'); li.append(dateEl(item.date),el('span',item.title,'record-title'));
        const links = el('span','','filing-links');
        for (const doc of item.links ?? []) {
          const url = safeURL(doc,true);
          if (url) links.append(makeLink(doc.title || 'Court document',url));
        }
        if (links.childElementCount) li.append(links);
        list.append(li);
      }
      return list;
    }
    if (official) box.append(makeLink('Open the full official docket ↗',official,'button'));
    if (!sorted.length) { box.append(el('p','No filing rows were loaded here. Use the official docket for the current record.','notice')); return; }
    const controls=el('div','','filing-tools');
    const searchLabel=el('label','Find in this docket');
    const search=el('input');search.type='search';search.placeholder='Filing title or document label';searchLabel.append(search);
    const docOnlyLabel=el('label','','filing-doc-switch');
    const docOnly=el('input');docOnly.type='checkbox';docOnlyLabel.append(docOnly,el('span','Only entries with documents'));
    controls.append(searchLabel,docOnlyLabel);
    const list=el('div');
    const status=el('p','','caption');status.setAttribute('role','status');
    box.append(controls,status,list);
    function draw() {
      const words=simplify(search.value).split(' ').filter(Boolean);
      const rows=sorted.filter(row=>{
        const officialLinks=(row.links??[]).filter(link=>safeURL(link,true));
        return (!docOnly.checked||officialLinks.length>0)
          && (!words.length||words.every(word=>simplify([row.title,...officialLinks.map(link=>link.title)].join(' ')).includes(word)));
      });
      status.textContent=rows.length+' of '+sorted.length+' indexed docket entries';
      list.replaceChildren();
      if(!rows.length){list.append(el('p','No indexed docket entries match.','notice'));return;}
      list.append(el('h3',words.length||docOnly.checked?'Matching docket entries':'Latest public docket entries'),buildList(rows.slice(0,10)));
      if(rows.length>10) {
        const more=el('details');
        more.append(el('summary','Show '+(rows.length-10)+' more public docket entries'),buildList(rows.slice(10)));
        list.append(more);
      }
    }
    search.addEventListener('input',draw);docOnly.addEventListener('change',draw);draw();
  }
  function courtRecordURL(source) {
    const url=safeURL(source);
    return url && ['www.supremecourt.gov','supremecourt.gov','www.govinfo.gov','www.loc.gov','tile.loc.gov','uscode.house.gov','www.opn.ca6.uscourts.gov','media.ca1.uscourts.gov','www.ca1.uscourts.gov'].includes(new URL(url).hostname) ? url : null;
  }
  function showPrecedents(box,source) {
    const groups=new Map();
    const labels=new Map((source?.questionGroups??[]).map(g=>[g.id,g.label]));
    const rows=(source?.cases??[]).filter(c=>c.title&&courtRecordURL(c.opinionUrl));
    const sorted=rows.sort((a,b)=>String(a.date).localeCompare(b.date));
    for(const c of sorted){
      const keys=c.groupIds?.length?c.groupIds:(c.issueTags?.length?c.issueTags:['Other court records']);
      for(const tag of keys){
        if(!groups.has(tag))groups.set(tag,[]);
        groups.get(tag).push(c);
      }
    }
    if(!rows.length) { box.append(el('p','No source-verified precedents are available here yet.','caption'));return; }
    const filter=el('select');
    const all=el('option','All topics');all.value='';filter.append(all);
    for(const group of groups.keys()){
      const opt=el('option',labels.get(group)||group);opt.value=group;filter.append(opt);
    }
    const label=el('label','Filter official decisions by topic','precedent-filter');label.append(filter);box.append(label);
    const out=el('ul');box.append(out);
    function draw(){
      out.replaceChildren();
      const selected=filter.value?groups.get(filter.value):sorted;
      for(const c of selected){
        const li=el('li');
        li.append(el('small',[c.citation,readDate(c.date)||c.year,c.documentType].filter(Boolean).join(' · ')));
        li.append(makeLink(c.title+' ↗',courtRecordURL(c.opinionUrl),'record-title'));
        const links=el('div','','filing-links');
        if(c.selection==='supplemental')li.append(el('small','Supplemental reading; not cited in the opening merits briefs.'));
        for(const row of c.relatedDocuments??[]){
          const url=courtRecordURL(row.opinionUrl);
          if(url)links.append(makeLink(row.documentType||row.title,url));
        }
        for(const mention of c.briefCitations??[]){
          const url=courtRecordURL(mention.firstPageUrl??mention.briefUrl);
          if(!url)continue;
          const p=(mention.printedPages??[]).join(', ');
          const filer=source.partyLabels?.[mention.party] ?? (mention.party==='petitioners'?'DHS':mention.party==='respondents'?'D.V.D.':'Merits');
          links.append(makeLink((mention.label || filer+' brief'+(p?' · p. '+p:''))+' ↗',url));
        }
        if(links.childElementCount)li.append(links);
        out.append(li);
      }
    }
    filter.addEventListener('change',draw);draw();
  }
  function showTranscriptCitations(box,source) {
    const readers=source?.justices??[];
    const cases=new Map((source?.cases??[]).map(x=>[x.id,x]));
    const root=source?.references??readers.flatMap(j=>(j.references??[]).map(r=>({
      ...(cases.get(r.caseId)??{}),...r,justice:j.name,
      caseTitle:cases.get(r.caseId)?.title,
      lines:Array.isArray(r.transcriptLines)?r.transcriptLines.join('–'):(r.transcriptLines??r.lines)
    })));
    if(!Array.isArray(root)||!root.length){box.append(el('p','The speaker-by-speaker audit is not available here yet.','caption'));return;}
    const filter=el('select'),all=el('option','All justices');all.value='';filter.append(all);
    const names=[...new Set([...readers.map(j=>typeof j==='string'?j:j.name),...root.map(r=>r.justice)])].filter(Boolean);
    for(const name of names){const o=el('option',name);o.value=name;filter.append(o);}
    const label=el('label','Find citations by justice','precedent-filter');label.append(filter);box.append(label);
    const list=el('ul');const stats=el('p','','caption');stats.setAttribute('aria-live','polite');box.append(stats,list);
    function draw(){
      list.replaceChildren();
      const entries=root.filter(x=>!filter.value||x.justice===filter.value);
      const justice=readers.find(j=>j.name===filter.value);
      stats.textContent=entries.length===1?'1 verified reference':entries.length+' verified references';
      if(!entries.length) {
        const li=el('li',justice?.note||'No case reference was identified for this justice in the transcript.');
        const questions=el('div','','filing-links');
        for(const q of justice?.questionLinks??[]) {
          const url=courtRecordURL(q.url);
          if(url)questions.append(makeLink(q.title+' ↗',url));
        }
        const link=courtRecordURL(justice?.transcriptUrl);
        if(!questions.childElementCount&&link)questions.append(makeLink('Official transcript ↗',link));
        if(questions.childElementCount)li.append(questions);
        list.append(li);
      }
      for(const r of entries){
        const row=el('li');
        const officialURL=courtRecordURL(r.opinionUrl);
        const pinpoint=courtRecordURL(r.pinpointOfficialUrl??r.pinpointUrl);
        const transcriptPage=r.transcriptPdfPage??r.pdfPage;
        const printed=r.transcriptPrintedPage??r.printedPage;
        const rawTranscript=courtRecordURL(r.transcriptUrl??source.transcriptUrl);
        const rawAtPage=rawTranscript&&transcriptPage?rawTranscript.replace(/#.*$/,'')+'#page='+transcriptPage:rawTranscript;
        row.append(el('small',[r.justice,r.citation].filter(Boolean).join(' · ')));
        if(r.referenceNote)row.append(el('small',r.referenceNote));
        if(officialURL)row.append(makeLink((r.caseTitle??r.title)+' ↗',officialURL,'record-title'));
        else row.append(el('span',r.caseTitle??r.title,'record-title'));
        const links=el('div','','filing-links');
        if(rawAtPage){
          const cross=r.transcriptEndPrintedPage>printed;
          const loc=cross
            ? ' · pp. '+printed+'–'+r.transcriptEndPrintedPage+(r.lines?' · '+r.lines:r.transcriptStartLine?' (starts at line '+r.transcriptStartLine+')':'')
            : (printed?' · p. '+printed:'')+(r.lines?' · lines '+r.lines:'');
          links.append(makeLink('Official transcript'+loc,rawAtPage));
        }
        if(pinpoint)links.append(makeLink(r.pinpointLabel||'Referenced passage',pinpoint));
        else if(officialURL)links.append(el('small','No verified passage pinpoint.'));
        if(links.childElementCount)row.append(links);
        list.append(row);
      }
      if(entries.length && justice?.questionLinks?.length){
        const row=el('li');
        row.append(el('small','Other questions from this justice'));
        const links=el('div','','filing-links');
        for(const q of justice.questionLinks){
          const url=courtRecordURL(q.url);
          if(url)links.append(makeLink(q.title+' ↗',url));
        }
        if(links.childElementCount){row.append(links);list.append(row);}
      }
    }
    filter.addEventListener('change',draw);draw();
    if(source?.counselAuthorities?.length){
      const separate=el('details');
      separate.append(el('summary','Additional cases cited by counsel'));
      separate.append(el('p','These links are to the lawyers’ arguments, not the justices’ own citations.','caption'));
      const cited=el('ul');
      for(const record of source.counselAuthorities){
        const url=courtRecordURL(record.opinionUrl);
        if(!url)continue;
        const row=el('li');
        row.append(el('small',record.citation),makeLink(record.title+' ↗',url,'record-title'));
        const links=el('div','','filing-links');
        const pinpoint=courtRecordURL(record.pinpointOfficialUrl);
        if(pinpoint)links.append(makeLink(record.pinpointLabel||'Referenced passage',pinpoint));
        for(const q of [...(record.otherOpinionLinks??[]),...(record.transcriptLinks??[])]){
          const qurl=courtRecordURL(q.url);
          if(qurl)links.append(makeLink(q.title+' ↗',qurl));
        }
        if(links.childElementCount)row.append(links);
        cited.append(row);
      }
      if(cited.childElementCount){separate.append(cited);box.append(separate);}
    }
  }
  function makeCaseScout(c) {
    const data=recordScout(c);
    const box=section('Scout the case','The grade measures how much of the official record is indexed here. It does not grade the arguments, the justices, or the likely outcome.');
    box.id='case-scout';
    box.dataset.kind=c.kind;
    const result=el('div','','scout-grade');
    result.append(el('strong',data.grade,'scout-letter'),el('span',data.linked+' of '+data.steps.length+' applicable source checks linked'));
    box.append(result);
    const list=el('ul','','scout-checks');
    for(const [name,url] of data.steps){
      const item=el('li','','scout-check');
      item.append(url?makeLink(name,url):el('span',name),el('small',url?'Linked':'Not indexed'));
      list.append(item);
    }
    box.append(list);
    if(data.pending)box.append(el('p',data.pending,'caption'));
    const scale=el('details','','scout-challenge');
    scale.append(el('summary','How the research grade works'),el('p','Each applicable source check counts equally. A starts at 90%, B at 80%, C at 70%, and D at 60%. Below 60% is F. A missing link means it is not indexed here, not necessarily that it was never published.','caption'));
    box.append(scale);
    const study=el('details','','scout-challenge');
    study.append(el('summary','Take the record challenge'));
    study.append(el('p','Find the answer in the official source, then check your work.','caption'));
    const docket=safeURL(c.docket_url,true),transcript=officialDoc(c,'transcript');
    const scenarios=[];
    if(docket)scenarios.push({
      prompt:'Which document shows the sequence of filings and Court actions?',
      choices:['The oral argument transcript','The official docket','The questions presented'],correct:1,source:docket,
      explanation:'The docket lists the filings and procedural actions for this case.'});
    if(transcript)scenarios.push({
      prompt:'Where can you read the exact words spoken at argument?',
      choices:['The Court’s calendar','The docket’s case title','The official transcript'],correct:2,source:transcript,
      explanation:'The transcript identifies speakers and records what was said.'});
    if(c.kind==='emergency'&&officialDoc(c,'order'))scenarios.push({
      prompt:'Does an emergency order automatically decide the underlying merits?',
      choices:['No. Read the order to see what the Court actually decided.','Yes. An emergency order always resolves the merits.'],correct:0,source:officialDoc(c,'order'),
      explanation:'The order’s own text controls. Do not assume the Court ruled on the underlying merits.'});
    if(c.kind==='merits'&&officialDoc(c,'questions'))scenarios.push({
      prompt:'Which document states the legal questions the Court was asked to address?',
      choices:['The questions presented','The hearing calendar','The argument audio archive'],correct:0,source:officialDoc(c,'questions'),
      explanation:'The questions-presented document lists the legal questions submitted for review.'});
    const report=el('details','','scout-challenge');
    report.append(el('summary','Grade the arguments yourself'));
    report.append(el('p','Read the filings. How clearly does each side answer the question presented and support its argument with evidence or precedent? These are your grades, not a prediction.','caption'));
    const grades=el('div','','scout-grade-fields');
    let saved={};
    const storageKey='slt-court-argument-grades:'+c.id;
    try{saved=JSON.parse(localStorage.getItem(storageKey))||{};}catch(_){}
    for(const [side,label] of [['first',c.kind==='emergency'?'Applicant':'Petitioner'],['second','Respondent']]){
      const field=el('label',label);
      const select=el('select');
      for(const value of ['','A','B','C','D','F']){
        const option=el('option',value||'Not graded');option.value=value;select.append(option);
      }
      select.value=['A','B','C','D','F'].includes(saved[side])?saved[side]:'';
      select.addEventListener('change',()=>{
        saved={...saved,[side]:select.value};
        try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch(_){}
      });
      field.append(select);grades.append(field);
    }
    report.append(grades,el('p','Grades are kept only in this browser when local storage is available.','caption'));
    if(!scenarios.length){box.append(report);return box;}
    const resultLine=el('p','0 of '+scenarios.length+' correct','scout-score');
    resultLine.setAttribute('role','status');
    const answers=new Map();
    for(const [i,q] of scenarios.entries()){
      const field=el('fieldset','','scout-question');
      field.append(el('legend',(i+1)+'. '+q.prompt));
      for(const [j,choice] of q.choices.entries()){
        const option=el('label','','scout-choice');
        const control=el('input');control.type='radio';control.name='scout-q-'+i;control.value=String(j);
        option.append(control,el('span',choice));field.append(option);
      }
      const check=el('button','Check answer','button');check.type='button';
      const feedback=el('p','','scout-feedback'); feedback.setAttribute('role','status');
      field.append(check,feedback);
      check.addEventListener('click',()=>{
        const chosen=field.querySelector('input:checked');
        if(!chosen){feedback.textContent='Choose an answer first.';return;}
        const correct=Number(chosen.value)===q.correct;
        answers.set(i,correct);
        feedback.textContent=(correct?'Correct. ':'Not quite. ')+q.explanation+' ';
        feedback.append(makeLink('Read the official source ↗',q.source));
        resultLine.textContent=[...answers.values()].filter(Boolean).length+' of '+scenarios.length+' correct';
      });
      study.append(field);
    }
    study.append(resultLine);box.append(study,report);
    return box;
  }
  async function showCase(c, data, guide) {
    const caseView = byId('case-view');
    byId('term-view').hidden = true;
    caseView.hidden = false;
    document.body.classList.add('is-detail');
    const head = el('header','','case-head');
    const caseKind = el('p',c.kind === 'emergency' ? 'Emergency docket' : c.kind === 'certiorari' ? 'Certiorari order' : 'Merits docket','kicker');
    head.append(caseKind);
    head.dataset.kind=c.kind;
    const title = el('h1',c.title); title.id='case-title';
    head.append(title);
    document.title = c.title + ' | Supreme Court Desk';
    const meta = ['No. ' + c.id,c.argument_date?'Argument: '+readDate(c.argument_date):null,guide?.argument_reported_time || (c.argument_time ? 'Court convenes ' + c.argument_time : ''),c.session].filter(Boolean);
    head.append(el('p',meta.join(' · '),'meta'));
    if (aliases(c).filter(a => a !== c.title).length) head.append(el('p','Also listed as: ' + aliases(c).filter(a => a !== c.title).join('; '),'caption'));
    const actions = el('div','','actions');
    const docket = safeURL(c.docket_url,true);
    if (c.id === '26A512') {
      actions.append(makeLink('Read Justice Jackson’s dissent (PDF, p. 2) ↗',
        'https://www.supremecourt.gov/opinions/26pdf/26a512_new_daeh.pdf#page=2','button primary'));
    }
    if (docket) actions.append(makeLink('Official docket ↗',docket,'button primary'));
    const live = safeURL(data.sources?.live_audio,true) || 'https://www.supremecourt.gov/oral_arguments/live.aspx';
    if (c.kind === 'merits' && c.argument_date && c.argument_date >= etToday() && !c.links?.audio && !guide?.argument_links?.length) actions.append(makeLink('Live audio during arguments ↗',live,'button'));
    for (const link of guide?.argument_links ?? []) {
      const url = safeURL(link.url,true);
      if (url) actions.append(makeLink(link.title + ' ↗',url,'button'));
    }
    head.append(actions);
    const layout = el('div','','case-layout');
    const recordStrip = el('div','','case-record-strip');
    recordStrip.append(caseStatusPanel(c,data.cases));
    const left = el('div','','case-column'), right = el('div','','case-column');
    layout.append(left,right);
    const hearing = section(c.kind === 'certiorari' ? 'Orders and separate writings' : c.kind === 'emergency' ? 'Orders and case status' : 'Oral argument and decision',
      c.kind === 'certiorari' ? 'An opinion accompanying a denial of review is not a merits ruling. These links go to full official PDFs.' :
      c.kind === 'emergency' ? 'Emergency applications do not normally have a scheduled argument.' :
      c.argument_date ? 'Recorded audio and transcripts appear here when the Court has posted them.' : 'The official docket lists scheduling changes and other case actions.');
    hearing.id='case-hearing';
    if(c.shared_argument_with)hearing.append(el('p','Audio and transcript are shared with the consolidated lead case, No. '+c.shared_argument_with+'.','caption'));
    const documentList = el('ul');
    for (const [key,title] of Object.entries(documentNames)) {
      const links = Array.isArray(c.links?.[key]) ? c.links[key] : [c.links?.[key]];
      for (const link of links) {
        const url = safeURL(link,true);
        if (!url) continue;
        const li = el('li'); li.append(makeLink((link?.title || title) + ' ↗',url,'record-title')); documentList.append(li);
      }
    }
    if (documentList.childElementCount) hearing.append(documentList);
    else hearing.append(el('p','No matching decision or argument materials are indexed here yet.','caption'));
    if (guide?.transcript_guide?.length) {
      const index = el('details'); index.append(el('summary','Jump to a speaker in the transcript'));
      guideLinks(index,guide.transcript_guide,true); hearing.append(index);
    }
    const filings = section('Public docket and filings','Petitions, briefs, clerk-posted letters, orders and other public docket entries, as available.');
    filings.id='case-filings';
    const skeleton = el('p','Loading the public docket…','caption'); filings.append(skeleton);
    const isFilmCase=c.id==='26-426';
    const film=isFilmCase?el('section','','case-film-feature'):null;
    const questionTracker=isFilmCase?el('section','','case-film-feature'):null;
    const precedentMap=isFilmCase?el('section','','case-film-feature'):null;
    if(film){
      film.id='case-film-room';questionTracker.id='case-question-tracker';precedentMap.id='case-precedent-map';
      film.hidden=questionTracker.hidden=precedentMap.hidden=true;
      recordStrip.append(film,questionTracker,precedentMap);
    }
    recordStrip.append(hearing);
    const positionBoard=el('section','','court-position-board');
    positionBoard.id='case-justice-positions';
    positionBoard.setAttribute('aria-label','What the justices said and decided');
    positionBoard.hidden=true;
    recordStrip.append(positionBoard);
    const scout=makeCaseScout(c);
    layout.querySelector('.case-column:last-child').append(scout);
    left.append(filings);
    if (guide?.timeline?.length) left.append(guideTimeline(guide));
    let precedentLoad=null;
    const study=caseStudies[c.id];
    if (study) {
      const date=readDate(c.argument_date);
      const citations=section('Cases cited by the justices',
       (date?date+' oral argument. ':'')+'Each entry links its transcript page and the full official opinion. Quoted but unnamed cases are included only when the source can be verified.');
      citations.id='case-citations';right.append(citations);
      if(study.justiceLink)citations.append(makeLink(study.justiceLabel+' ↗',study.justiceLink,'button'));
      const precedents=section('Earlier decisions','Full official court opinions and related orders. Where indexed, links point to the filing that cites the case.');
      precedents.id='case-precedents';left.append(precedents);
      precedentLoad=Promise.all([
        json('data/scotus-'+study.key+'-official-decisions.json').catch(()=>null).then(record=>showPrecedents(precedents,record)),
        json('data/scotus-'+study.key+'-transcript-references.json').catch(()=>null).then(async record=>{
          showTranscriptCitations(citations,record);
          if(!film||record?.docketId!==c.id)return;
          const [cues,writings]=await Promise.all([
            json('data/scotus-dvd-audio-cues.json').catch(()=>null),
            officialDoc(c,'opinion')?json('data/scotus-justice-current-term-2026.json').catch(()=>null):null
          ]);
          if(window.SLTCourtFilmRoom?.mount(film,{c,guide,refs:record,cues,writings}))film.hidden=false;
          if(window.SLTCourtPrecedentMap?.mount(precedentMap,record))precedentMap.hidden=false;
        })
      ]);
    }
    if (guide?.related?.length) {
      const emergencies = section('Emergency proceedings','These stays and orders are separate from the merits decision. Earlier proceedings are included for context.');
      emergencies.id='case-emergencies';
      for (const related of guide.related) {
        const part = el('details');
        part.append(el('summary',related.id + ' · ' + related.label));
        const official = safeURL(related.url,true);
        if (official) part.append(makeLink('Official emergency docket ↗',official,'button'));
        emergencies.append(part);
        const row = data.cases.find(x => x.id === related.id);
        if (row?.detail_path) loadCaseDetail(row).then(record => {
          if (record.id !== related.id || !Array.isArray(record.filings)) return;
          const subsection = el('div');
          appendFilings(subsection,{...row,docket_url:''},record.filings);
          part.append(subsection);
        }).catch(() => {});
      }
      left.append(emergencies);
    }
    const prior = relatedRecord(c);
    prior.id='case-prior';
    const reading = section('Related reading','Related original documents, reporting, and commentary are labeled separately from this case’s official record.');
    reading.id='case-reading';
    const loading = el('p','Loading source links…','caption'); reading.append(loading);
    if (guide?.key_briefs?.length) {
      const briefs = section('Read the main briefs','Party filings, not statements of the Court.');
      briefs.id='case-briefs';
      guideLinks(briefs,guide.key_briefs,true);
      right.append(briefs);
    }
    if (guide?.case_record?.length) {
      const record=section('Key pages in the record','Direct links to the filed facts, lower-court passages, and governing text.');
      record.id='case-record';
      guideLinks(record,guide.case_record);
      right.append(record);
    }
    if (guide?.policy_documents?.length) {
      const policy = section('The policies being challenged','Government guidance reproduced in exhibits to court filings.');
      guideLinks(policy,guide.policy_documents,true);
      right.append(policy);
    }
    right.append(prior,reading);
    const jump = el('nav','','case-jumps');
    jump.setAttribute('aria-label','On this case page');
    for (const [key,label] of [
      ['case-status','Case status'], ['case-justice-positions','Justice positions'], ['case-film-room','Film room'], ['case-question-tracker','Question tracker'], ['case-precedent-map','Precedent map'],
      ['case-hearing',c.kind==='merits'?'Audio & transcript':'Orders & writings'], ['case-scout','Scout the case'], ['case-timeline','Timeline'], ['case-citations','Justices’ citations'], ['case-precedents','Earlier decisions'], ['case-briefs','Main briefs'], ['case-record','Key record pages'], ['case-filings','Public docket'],
      ['case-emergencies','Emergency orders'], ['case-prior','Lower courts'], ['case-reading','Reporting']
    ]) if (recordStrip.querySelector('#'+key) || layout.querySelector('#'+key)) {
      const anchor=makeLink(label,'#'+key);
      if(key==='case-justice-positions'||key==='case-film-room'||key==='case-question-tracker'||key==='case-precedent-map')anchor.hidden=true;
      jump.append(anchor);
    }
    const strip = el('div','','case-breadcrumb');
    strip.append(makeLink('← Back to cases this term',deskURL,'back'),el('span','U.S. Supreme Court · '+byId('term-mark').textContent,'breadcrumb-term'));
    caseView.append(strip,head,jump,recordStrip,layout);

    await Promise.all([
      Promise.resolve(window.SLTCourtPositionBoard?.mount(positionBoard,{cases:data.cases,term:data.term,casefile:c}))
        .then(ready=>{if(ready)jump.querySelector('[href="#case-justice-positions"]').hidden=false;}),
      precedentLoad,
      questionTracker?Promise.resolve(window.SLTCourtQuestionTracker?.mount(questionTracker,c))
        .then(ready=>{if(ready)questionTracker.hidden=false;}).catch(()=>{}):null,
      loadCaseDetail(c).then(x => x.id === c.id && Array.isArray(x.filings) ? x.filings : []).catch(() => [])
        .then(rows => { skeleton.remove(); appendFilings(filings,c,rows); }),
      json(readingURL).catch(() => null).then(source => {
        loading.remove();
        const merged = [];
        for (const id of [c.id,...(c.related_cases ?? c.related ?? []).map(x=>typeof x === 'string' ? x : x.id),...(guide?.related ?? []).map(x=>x.id)]) {
          for (const item of source?.cases?.[id] ?? []) {
            if (!merged.some(x => x.url === item.url)) merged.push(item);
          }
        }
        const official = readingItems(prior,merged.filter(x => x.kind === 'lower-court'));
        if (!official && !c.procedural_record?.lowerCourtRecords?.some(row=>courtRecordURL(row.url))) prior.append(el('p','No direct lower-court document is indexed for this docket yet.','caption'));
        let count = 0;
        for (const kind of ['related-record','reporting','first-person','agency-statement','analysis','scholarship']) {
          const items=merged.filter(x => x.kind === kind).sort((a,b)=>(b.date??'').localeCompare(a.date??''));
          count += readingItems(reading,items,mediumNames[kind]);
        }
        if (!count) reading.append(el('p','No verified outside reading is indexed for this case yet.','caption'));
      })
    ]);
    for(const part of [film,questionTracker,precedentMap]){
      if(part&&!part.hidden)jump.querySelector('[href="#'+part.id+'"]').hidden=false;
    }
  }
  async function start() {
    const update = byId('source-update');
    try {
      const [data,guides,writings,rawSupplement,statusSources] = await Promise.all([
        json(termURL),json(guideURL).catch(() => null),
        json('data/scotus-justice-current-term-2026.json').catch(() => null),
        json('data/scotus-source-files-2026.json').catch(() => null),
        json('data/scotus-procedural-status-2026.json').catch(() => null)
      ]);
      const supplement=rawSupplement?.term===2026 ? rawSupplement : null;
      if (data.term !== 2026 || !Array.isArray(data.cases)) throw new Error('Invalid term index');
      const cases = data.cases.filter(c => c && ID.test(c.id) && c.title && (c.kind === 'merits' || c.kind === 'emergency'));
      if (!cases.length) throw new Error('Empty term index');
      if(supplement) {
        // This case’s latest Court-sourced snapshot supersedes its stale packed docket.
        const active = cases.find(c=>c.id==='25-7026');
        const newer = supplement.cases?.['25-7026'];
        if(active && newer?.id===active.id && Array.isArray(newer.filings) && newer.filings.length > active.filing_count) {
          const i=cases.indexOf(active);
          cases[i]={...active,detail_pack:null,detail_path:null,filings:newer.filings,filing_count:newer.filings.length};
        }
      }
      if(writings?.term===2026 && Array.isArray(writings.cases)) {
        cases.push(...writings.cases.map(record=>certCase(record,supplement)).filter(c=>c&&!cases.some(x=>x.id===c.id)));
      }
      if(statusSources?.term===data.term)for(const c of cases){
        const row=statusSources.cases?.[c.id];
        if(row && courtStatusStates.has(row.state) && safeURL(row.sourceUrl,true))c.procedural_record=row;
      }
      byId('term-mark').textContent = 'October Term ' + data.term;
      const updated = new Date(data.fetched_at);
      if (Number.isNaN(updated.getTime())) update.textContent = 'Court sources linked below.';
      else update.textContent = 'Term index checked ' + stampFormat.format(updated) + ' ET';
      const requested = new URLSearchParams(location.search).get('case')?.toUpperCase();
      if (!requested) { showList(data,cases,guides); return; }
      const item = ID.test(requested) ? cases.find(c => c.id === requested) : null;
      if (item) {
        await showCase(item,{...data,cases},guides?.cases?.[item.id]);
        if (/^#case-[a-z-]+$/.test(location.hash)) byId(location.hash.slice(1))?.scrollIntoView({block:'start'});
        return;
      }
      showList(data,cases,guides);
      const note = el('p','That docket is not in this term index. You can still search the Court’s full docket below.','notice');
      byId('term-view').prepend(note);
    } catch (_) {
      update.textContent = 'Case index unavailable. The official Court links below still work.';
      const notice = el('p','The case index did not load. Try reloading this page, or open the full official docket below.','notice');
      byId('term-view').prepend(notice);
    }
  }
  start();
}());
