(function () {
  'use strict';
  const ID = /^(?:\d{2}-\d{1,6}|\d{2}[A-Z]\d{1,6})$/;
  const termURL = 'data/scotus-term-2026.json';
  const guideURL = 'data/scotus-case-guides.json';
  const readingURL = 'data/scotus-reading-2026.json';
  const deskURL = 'politics-supreme-court.html';
  const officialHosts = new Set(['www.supremecourt.gov', 'supremecourt.gov']);
  const mediumNames = {
    'lower-court': 'Lower-court decisions and records',
    reporting: 'Reporting',
    analysis: 'Analysis and legal explainers',
    scholarship: 'Journals and scholarship'
  };
  const documentNames = {
    questions: 'Questions presented', audio: 'Argument recording', transcript: 'Argument transcript',
    audio_mp3: 'Download audio (MP3)', opinion: 'Merits opinion', order: 'Court order', clarification: 'Clarification, concurrence and dissent', calendar: 'Argument calendar', live_audio: 'Court live audio'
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
    if (filter.session && (c.session ?? '') !== filter.session) return false;
    const needle = simplify(filter.query);
    const haystack = simplify([c.id, c.title, ...aliases(c)].join(' '));
    return !needle || needle.split(' ').every(part => haystack.includes(part));
  }
  function sortCases(cases, today) {
    function bucket(c) {
      if (c.kind === 'emergency') return 3;
      if (!c.argument_date) return 2;
      return c.argument_date >= today ? 0 : 1;
    }
    return [...cases].sort((a,b) => {
      const b1 = bucket(a), b2 = bucket(b);
      if (b1 !== b2) return b1 - b2;
      const left = a.argument_date || a.granted_date || a.updated_date || '';
      const right = b.argument_date || b.granted_date || b.updated_date || '';
      return (b1 === 0 ? left.localeCompare(right) : right.localeCompare(left)) || a.title.localeCompare(b.title);
    });
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ID, safeURL, readDate, matches, sortCases };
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
    const a = el('a', label, cls); a.href = url; return a;
  };
  const badge = kind => el('span', kind === 'emergency' ? 'Emergency' : 'Merits', 'badge' + (kind === 'emergency' ? ' emergency' : ''));
  function dateEl(date) {
    const dateText = readDate(date);
    const node = el('time', dateText);
    if (dateText) node.dateTime = date;
    return node;
  }
  async function json(path) {
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Data currently unavailable');
    return response.json();
  }
  function casePath(id) { return deskURL + '?case=' + encodeURIComponent(id); }
  function showList(data, cases, guides) {
    const leadCase = cases.find(c => c.id === guides?.featured);
    if (leadCase) {
      const lead = el('aside','','feature-call');
      lead.append(el('p','Featured case','kicker'),makeLink(guides.cases[leadCase.id]?.label || leadCase.title,casePath(leadCase.id)),el('p',leadCase.title + ' · Timeline, oral argument, filings and reporting.','caption'));
      byId('term-view').prepend(lead);
    }
    const search = byId('case-search');
    const session = byId('case-session');
    const kind = byId('case-kind');
    const values = [...new Set(cases.filter(c => c.session).sort((a,b) => (b.argument_date ?? '').localeCompare(a.argument_date ?? '')).map(c => c.session))];
    values.forEach(value => { const option = el('option', value); option.value = value; session.append(option); });
    const params = new URLSearchParams(location.search);
    if (params.has('q')) search.value = params.get('q').slice(0,120);
    if (params.get('view') === 'emergency') kind.value = 'emergency';
    function render() {
      const filtered = sortCases(cases.filter(c => matches(c, {query: search.value, kind: kind.value, session: session.value})), etToday());
      byId('match-count').textContent = filtered.length + ' of ' + cases.length + ' tracked cases';
      const list = byId('case-list');
      list.replaceChildren();
      filtered.forEach(c => {
        const a = makeLink('', casePath(c.id), 'case-row');
        const detail = el('span', '', 'details');
        detail.append(el('strong',c.title), el('small',[c.id,c.session].filter(Boolean).join(' · ')));
        a.append(badge(c.kind),detail,el('span',readDate(c.argument_date) || c.status || 'No argument date', 'row-status'));
        list.append(a);
      });
      if (!filtered.length) list.append(el('p','No cases match. Try another name or clear a filter.','notice'));
    }
    search.addEventListener('input',render);
    kind.addEventListener('change', () => { if (kind.value === 'emergency') session.value = ''; render(); });
    session.addEventListener('change',render);
    const scope = byId('scope');
    const coverage = data.coverage ?? {};
    scope.textContent = [
      typeof coverage.merits === 'string' ? coverage.merits : 'Merits cases are drawn from the Court’s published term materials.',
      typeof coverage.emergency === 'string' ? coverage.emergency : 'The emergency view lists tracked applications, not every emergency or administrative filing.'
    ].join(' ');
    scope.hidden = false;
    render();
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
    box.append(el('h3','Latest public docket entries'),buildList(sorted.slice(0,10)));
    if (sorted.length > 10) {
      const more = el('details');
      more.append(el('summary','Show ' + (sorted.length - 10) + ' more public docket entries'),buildList(sorted.slice(10)));
      box.append(more);
    }
  }
  async function showCase(c, data, guide) {
    const caseView = byId('case-view');
    byId('term-view').hidden = true;
    caseView.hidden = false;
    document.body.classList.add('is-detail');
    const head = el('header','','case-head');
    head.append(badge(c.kind));
    const title = el('h2',c.title); title.id='case-title';
    head.append(title);
    document.title = c.title + ' | Supreme Court Desk';
    const meta = ['No. ' + c.id,c.status,readDate(c.argument_date),guide?.argument_reported_time || (c.argument_time ? 'Court convenes ' + c.argument_time : ''),c.session].filter(Boolean);
    head.append(el('p',meta.join(' · '),'meta'));
    if (aliases(c).filter(a => a !== c.title).length) head.append(el('p','Also listed as: ' + aliases(c).filter(a => a !== c.title).join('; '),'caption'));
    if (guide?.summary) head.append(el('p',guide.summary,'case-deck'));
    const actions = el('div','','actions');
    const docket = safeURL(c.docket_url,true);
    if (docket) actions.append(makeLink('Official docket ↗',docket,'button primary'));
    const live = safeURL(data.sources?.live_audio,true) || 'https://www.supremecourt.gov/oral_arguments/live.aspx';
    if (c.kind === 'merits' && c.argument_date && c.argument_date >= etToday() && !c.links?.audio && !guide?.argument_links?.length) actions.append(makeLink('Live audio during arguments ↗',live,'button'));
    for (const link of guide?.argument_links ?? []) {
      const url = safeURL(link.url,true);
      if (url) actions.append(makeLink(link.title + ' ↗',url,'button'));
    }
    head.append(actions);
    const layout = el('div','','case-layout');
    const left = el('div','','case-column'), right = el('div','','case-column');
    layout.append(left,right);
    const hearing = section(c.kind === 'emergency' ? 'Orders and case status' : 'Oral argument and decision',
      c.kind === 'emergency' ? 'Emergency applications do not normally have a scheduled argument.' :
      c.argument_date ? 'Recorded audio and transcripts appear here when the Court has posted them.' : 'The official docket lists scheduling changes and other case actions.');
    hearing.id='case-hearing';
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
    left.append(hearing);
    if (guide?.timeline?.length) left.append(guideTimeline(guide));
    left.append(filings);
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
        if (row?.detail_path) json('data/scotus-cases/' + related.id + '.json').then(record => {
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
    const reading = section('Related reading','Coverage and commentary are separate from the official court record.');
    reading.id='case-reading';
    const loading = el('p','Loading source links…','caption'); reading.append(loading);
    if (guide?.key_briefs?.length) {
      const briefs = section('Read the main briefs','Party filings, not statements of the Court.');
      briefs.id='case-briefs';
      guideLinks(briefs,guide.key_briefs,true);
      right.append(briefs);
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
      ['case-hearing','Audio & transcript'], ['case-timeline','Timeline'], ['case-briefs','Main briefs'], ['case-filings','Public docket'],
      ['case-emergencies','Emergency orders'], ['case-prior','Lower courts'], ['case-reading','Reporting']
    ]) if (layout.querySelector('#'+key)) jump.append(makeLink(label,'#'+key));
    head.append(jump);
    caseView.append(makeLink('← Back to cases this term',deskURL,'back'),head,layout);
    const detail = c.detail_path ? 'data/scotus-cases/' + c.id + '.json' : null;
    await Promise.all([
      (detail ? json(detail).then(x => x.id === c.id && Array.isArray(x.filings) ? x.filings : []).catch(() => []) : Promise.resolve(c.filings ?? []))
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
        if (!official) prior.append(el('p','No direct lower-court document is indexed for this docket yet.','caption'));
        let count = 0;
        for (const kind of ['reporting','analysis','scholarship']) count += readingItems(reading,merged.filter(x => x.kind === kind),mediumNames[kind]);
        if (!count) reading.append(el('p','No verified outside reading is indexed for this case yet.','caption'));
      })
    ]);
  }
  async function start() {
    const update = byId('source-update');
    try {
      const [data,guides] = await Promise.all([json(termURL),json(guideURL).catch(() => null)]);
      if (data.term !== 2026 || !Array.isArray(data.cases)) throw new Error('Invalid term index');
      const cases = data.cases.filter(c => c && ID.test(c.id) && c.title && (c.kind === 'merits' || c.kind === 'emergency'));
      if (!cases.length) throw new Error('Empty term index');
      byId('term-mark').textContent = 'October Term ' + data.term;
      const updated = new Date(data.fetched_at);
      if (Number.isNaN(updated.getTime())) update.textContent = 'Court sources linked below.';
      else update.textContent = 'Sources checked ' + stampFormat.format(updated) + ' ET';
      const requested = new URLSearchParams(location.search).get('case')?.toUpperCase();
      if (!requested) { showList(data,cases,guides); return; }
      const item = ID.test(requested) ? cases.find(c => c.id === requested) : null;
      if (item) { await showCase(item,data,guides?.cases?.[item.id]); return; }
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
