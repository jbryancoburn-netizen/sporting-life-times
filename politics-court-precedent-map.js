/* D.V.D. argument: map of cited cases, not an account of votes or positions. */
(function (root) {
  'use strict';
  const docket = '26-426';
  const transcriptPath = '/oral_arguments/argument_transcripts/2026/26-426_j42k.pdf';
  const court = new Set(['www.supremecourt.gov', 'supremecourt.gov']);
  const records = new Set([...court, 'tile.loc.gov', 'www.loc.gov', 'www.govinfo.gov', 'govinfo.gov']);
  const shortCases = {
    nourse: 'Nourse', aarp: 'A.A.R.P.', regents: 'Regents', jennings: 'Jennings',
    munaf: 'Munaf', aadc: 'Reno v. AADC', sinochem: 'Sinochem', steel: 'Steel Co.',
    thuraissigiam: 'Thuraissigiam'
  };
  const justiceLabels = {
    roberts: 'Roberts', thomas: 'Thomas', alito: 'Alito', sotomayor: 'Sotomayor',
    kagan: 'Kagan', gorsuch: 'Gorsuch', kavanaugh: 'Kavanaugh', barrett: 'Barrett', jackson: 'Jackson'
  };
  const shortJustice = {
    roberts: 'JR', thomas: 'CT', alito: 'SA', sotomayor: 'SS',
    kagan: 'EK', gorsuch: 'NG', kavanaugh: 'BK', barrett: 'AB', jackson: 'KJ'
  };
  const goodKey = key => typeof key === 'string' && /^[a-z0-9-]{1,40}$/.test(key);

  function official(value, transcript = false) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || u.username || u.password || u.port || !records.has(u.hostname)) return null;
      if (transcript && (!court.has(u.hostname) || u.pathname !== transcriptPath || !/^#page=\d{1,3}$/.test(u.hash))) return null;
      return u.href;
    } catch (_) { return null; }
  }
  function normalize(source) {
    if (source?.docketId !== docket || !Array.isArray(source.cases) || !Array.isArray(source.justices)) return null;
    const cases = new Map();
    for (const c of source.cases) {
      if (!goodKey(c?.id) || typeof c.title !== 'string' || !c.title || cases.has(c.id)) continue;
      const opinion = official(c.opinionUrl);
      if (opinion) cases.set(c.id, {...c, opinion});
    }
    const justices = new Map(), exchanges = [], included = new Set();
    for (const j of source.justices) {
      if (!goodKey(j?.id) || typeof j.name !== 'string' || !j.name || justices.has(j.id)) continue;
      justices.set(j.id, j);
      for (const r of Array.isArray(j.references) ? j.references : []) {
        if (!r || !cases.has(r.caseId)) continue;
        const transcript = official(r.transcriptUrl, true);
        const page = r.transcriptPrintedPage;
        const lines = r.transcriptLines;
        if (!transcript || !Number.isInteger(page) || page < 1 || typeof lines !== 'string' || !lines
          || new URL(transcript).hash !== '#page=' + r.transcriptPdfPage) continue;
        const key = [j.id, r.caseId, page, lines].join('|');
        if (included.has(key)) continue;
        included.add(key);
        exchanges.push({...r, justice: j.id, transcript, pinpoint: official(r.pinpointOfficialUrl)});
      }
    }
    const caseList = [...cases.values()].filter(c => exchanges.some(r => r.caseId === c.id));
    const justiceIds = new Set(exchanges.map(r => r.justice));
    return {cases: caseList, justiceIds, justices, exchanges};
  }

  const element = (tag, className, content) => {
    const out = document.createElement(tag);
    if (className) out.className = className;
    if (content != null) out.textContent = content;
    return out;
  };
  const words = (n, singular, plural = singular + 's') => n + ' ' + (n === 1 ? singular : plural);
  function link(label, url, className) {
    const a = element('a', className, label);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }
  function choice(label, value) {
    const option = element('option', null, label);
    option.value = value;
    return option;
  }
  function filter(label, className) {
    const wrap = element('label', 'court-pm-filter');
    const select = element('select', className);
    wrap.append(element('span', null, label), select);
    return {wrap, select};
  }
  const justiceName = (data, id) => justiceLabels[id] || data.justices.get(id)?.name || id;
  function exchangeLabel(r) {
    const pages = r.transcriptEndPrintedPage && r.transcriptPrintedPage !== r.transcriptEndPrintedPage
      ? 'pp. ' + r.transcriptPrintedPage + '–' + r.transcriptEndPrintedPage
      : 'p. ' + r.transcriptPrintedPage;
    return 'Transcript ' + pages + ', lines ' + r.transcriptLines;
  }

  function mount(container, source) {
    if (!container || typeof container.replaceChildren !== 'function') return false;
    const data = normalize(source);
    if (!data?.exchanges.length) return false;
    const byCase = (id, justice = '') => data.exchanges.filter(r => r.caseId === id && (!justice || r.justice === justice));
    const caseOrder = (a, b) => new Set(byCase(b.id).map(r => r.justice)).size - new Set(byCase(a.id).map(r => r.justice)).size;
    const ordered = [...data.cases].sort((a, b) => caseOrder(a,b) || a.title.localeCompare(b.title));
    const pane = element('div','court-pm');
    const header = element('header','court-pm-header');
    const mast = element('div','court-pm-mast');
    mast.append(element('p','court-pm-kicker','Oral argument • No. 26-426'),
      element('h2',null,'Precedent Map'),
      element('p','court-pm-deck','Find the earlier decisions raised by the justices, then open the exact exchange and the official opinion.'));
    const metrics = element('div','court-pm-metrics');
    for (const [n,label] of [[data.cases.length,'Precedents'],[data.justiceIds.size,'Justices who cited a case'],[data.exchanges.length,'Indexed exchanges']]) {
      const metric = element('span','court-pm-metric');
      metric.append(element('strong',null,n),element('span',null,label));
      metrics.append(metric);
    }
    header.append(mast,metrics);
    const help = element('p','court-pm-caption','Counts cover the audited prior-case references, including direct quotations where the original opinion was identified. They do not count votes or agreement.');
    const controls = element('div','court-pm-controls');
    const caseFilter = filter('Select a precedent','court-pm-case-select');
    const justiceFilter = filter('Filter by justice','court-pm-justice-select');
    for (const c of ordered) caseFilter.select.append(choice(c.title,c.id));
    justiceFilter.select.append(choice('All justices',''));
    for (const [id,j] of data.justices) justiceFilter.select.append(choice(j.name,id));
    controls.append(caseFilter.wrap,justiceFilter.wrap);

    const matrixWrap = element('div','court-pm-matrix');
    const matrix = element('table','court-pm-table');
    matrix.append(element('caption','court-pm-caption','Number of indexed exchanges in each justice–precedent pair. Select a count to open those transcript passages.'));
    const thead = element('thead'), row = element('tr'), legend = element('th',null,'Earlier decision');
    legend.scope = 'col'; row.append(legend);
    for (const [id,j] of data.justices) {
      const h = element('th',null,shortJustice[id] || justiceName(data,id));
      h.scope = 'col'; h.title = j.name; h.setAttribute('aria-label',j.name); row.append(h);
    }
    thead.append(row);
    const tbody = element('tbody'), matrixButtons = [];
    for (const c of ordered) {
      const tr = element('tr');
      const heading = element('th','court-pm-case-name',shortCases[c.id] || c.title);
      heading.scope = 'row'; heading.title = c.title; tr.append(heading);
      for (const [id,j] of data.justices) {
        const td = element('td'), count = byCase(c.id,id).length;
        if (count) {
          const pick = element('button','court-pm-cell',count);
          pick.type = 'button'; pick.dataset.precedent = c.id; pick.dataset.justice = id;
          pick.setAttribute('aria-label',j.name + ', ' + c.title + ', ' + words(count,'exchange'));
          pick.addEventListener('click',() => {
            caseFilter.select.value = c.id; justiceFilter.select.value = id;
            draw(); resultsTitle.focus();
          });
          matrixButtons.push(pick);
          td.append(pick);
        } else {
          const none = element('span','court-pm-dash','–');
          none.setAttribute('aria-label','No indexed exchange');
          td.append(none);
        }
        tr.append(td);
      }
      tbody.append(tr);
    }
    matrix.append(thead,tbody); matrixWrap.append(matrix);

    const results = element('div','court-pm-exchanges');
    const resultsTitle = element('h3','court-pm-active');
    resultsTitle.tabIndex = -1;
    const status = element('p','court-pm-status');
    status.setAttribute('role','status');
    const relations = element('div','court-pm-relations');
    relations.setAttribute('aria-label','Justices linked to this earlier decision');
    const body = element('div','court-pm-exchange-list');
    results.append(resultsTitle,status,relations,body);
    pane.append(header,help,controls,matrixWrap,results);
    container.replaceChildren(pane);

    function draw() {
      const c = ordered.find(item => item.id === caseFilter.select.value) || ordered[0];
      const justice = justiceFilter.select.value;
      const all = byCase(c.id), matched = byCase(c.id,justice);
      const connected = [...new Set(all.map(r => r.justice))];
      resultsTitle.textContent = c.title;
      status.textContent = words(connected.length,'distinct justice','distinct justices') + ' · ' + words(all.length,'indexed exchange') +
        (justice ? ' · ' + words(matched.length,'shown exchange') + ' for ' + justiceName(data,justice) : '');
      for (const b of matrixButtons) {
        const selected = b.dataset.precedent === c.id && (!justice || b.dataset.justice === justice);
        b.classList.toggle('court-pm-cell-selected',selected);
        b.setAttribute('aria-pressed',String(selected));
      }
      const original = link('Open full official opinion', c.opinion, 'court-pm-opinion');
      if (c.citation) original.title = c.citation;
      relations.replaceChildren();
      for (const id of connected) {
        const jump = element('button','court-pm-chip',justiceName(data,id));
        jump.type = 'button'; jump.setAttribute('aria-pressed',String(justice === id));
        jump.addEventListener('click',() => {
          justiceFilter.select.value = justice === id ? '' : id;
          draw();
          justiceFilter.select.focus();
        });
        relations.append(jump);
      }
      const orderedExchanges = [...matched].sort((a,b) => a.transcriptPrintedPage - b.transcriptPrintedPage ||
        (a.transcriptStartLine || 0) - (b.transcriptStartLine || 0));
      const groups = element('ol','court-pm-citations');
      for (const r of orderedExchanges) {
        const item = element('li','court-pm-exchange');
        const who = element('strong',null,justiceName(data,r.justice));
        const topic = element('span','court-pm-topic',r.issueLabel || '');
        const sources = element('div','court-pm-source-links');
        sources.append(link(exchangeLabel(r),r.transcript,'court-pm-transcript'));
        if (r.pinpoint) {
          const pinpoint = link('Cited opinion passage',r.pinpoint,'court-pm-pinpoint');
          pinpoint.title = r.pinpointLabel || '';
          sources.append(pinpoint);
        }
        item.append(who,topic,sources);
        groups.append(item);
      }
      body.replaceChildren(original);
      if (matched.length) body.append(groups);
      else body.append(element('p','court-pm-no-match','No indexed exchange connects this justice to this precedent. That is not a statement about the justice’s position.'));
    }
    caseFilter.select.addEventListener('change',draw);
    justiceFilter.select.addEventListener('change',draw);
    draw();
    return true;
  }

  const api = {mount, normalize, official};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SLTCourtPrecedentMap = api;
})(typeof window === 'object' ? window : globalThis);
