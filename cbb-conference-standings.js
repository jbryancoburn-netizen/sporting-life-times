/* The conference register keeps its verified standings and joins RETRO by school ID. */
(() => {
  'use strict';
  const fields = [
    ['place', 'Conference standings'], ['school', 'School A–Z'],
    ['conference', 'Conference win %'], ['overall', 'Overall win %'],
    ['retro', 'Overall RETRO'], ['offense', 'RETRO Offense'], ['defense', 'RETRO Defense']
  ];
  const directions = {conference: -1, overall: -1, retro: -1, offense: -1, defense: 1};
  const finite = value => value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const numeric = text => finite(text?.replaceAll(',', '').trim());
  const parseRecord = text => {
    const m = text.match(/^(\d+)\s*[–-]\s*(\d+)$/);
    return m ? [+m[1], +m[2]] : [0, 0];
  };
  const rate = ([w, l]) => w + l ? w / (w + l) : null;
  // Null values stay last even in the reverse order.
  const compare = (a, b, direction) => a == null ? (b == null ? 0 : 1) : b == null ? -1 : direction * (a - b);
  function sorted(rows, key, reversed) {
    const direction = (directions[key] || 1) * (reversed ? -1 : 1);
    return [...rows].sort((a, b) => {
      if (key === 'school') return direction * a.school.localeCompare(b.school) || a.index - b.index;
      const record = key === 'conference' || key === 'overall';
      return (record ? compare(rate(a[key]), rate(b[key]), direction)
        || direction * (a[key][0] - b[key][0] || b[key][1] - a[key][1])
        : compare(a[key], b[key], direction)) || a.index - b.index;
    });
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = {sorted, parseRecord};
    return;
  }
  const make = (tag, classes, text) => {
    const el = document.createElement(tag);
    if (classes) el.className = classes;
    if (text != null) el.textContent = text;
    return el;
  };
  const text = el => el?.textContent.trim() || '—';
  function read(row, index) {
    const cells = row.cells;
    const anchor = row.querySelector('.ledger-university a[href]');
    if (!anchor) return null;
    const url = new URL(anchor.href);
    const id = url.searchParams.get('team');
    if (!id) return null;
    const mark = anchor.querySelector('.mbb-mark');
    const school = text(anchor.querySelector(':scope > span:last-child'));
    const value = row.querySelector('.ledger-retro-value');
    return {
      id, index, school, href: anchor.getAttribute('href'), mark, place: index,
      placeLabel: text(cells[0]), confText: text(cells[2]), overallText: text(cells[5]),
      conference: parseRecord(text(cells[2])), overall: parseRecord(text(cells[5])),
      confPct: text(cells[3]), overallPct: text(cells[6]),
      gb: text(cells[4]), streak: text(cells[7]), seed: text(cells[9]), ppg: cells[10] ? text(cells[10]) : null,
      retro: numeric(text(value)), retroText: text(value),
      retroRank: text(row.querySelector('.ledger-retro-rank')).replace(/[()]/g, ''),
      offense: null, defense: null
    };
  }
  function rating(label, value, rank, local) {
    const cell = make('div', 'cfp-rating');
    const tier = window.SLTSportsScorebug?.retroRankTier?.(rank);
    if (rank != null && /^\d+$/.test(tier || '')) cell.dataset.retroTier = tier;
    cell.append(make('span', 'cfp-label', label));
    const numbers = make('span', 'cfp-numbers');
    numbers.append(make('strong', '', value));
    if (rank != null) numbers.append(make('span', 'cfp-rank', '#' + rank));
    cell.append(numbers);
    if (local != null) cell.title = 'Conference rank #' + local + ' · national rank #' + rank;
    return cell;
  }
  const fmt = n => n == null ? '—' : n.toFixed(1);
  function pill(row, {efficiency=true}={}) {
    const el = make('li', 'cfp-pill');
    el.dataset.team = row.id;
    const school = make('a', 'cfp-school');
    school.href = row.href;
    const primary = row.mark?.style.getPropertyValue('--mbb-primary').trim();
    if (/^#[\da-f]{6}$/i.test(primary || '')) el.style.setProperty('--cfp-accent', primary);
    const art = row.mark?.dataset.watermarkArt || '';
    if (/^(?:assets\/|https:\/\/)[^\s<>"']+$/i.test(art)) {
      const mark = make('img', 'cfp-watermark');
      mark.alt = '';
      mark.loading = 'lazy';
      mark.decoding = 'async';
      mark.src = art;
      mark.addEventListener('load', () => window.SLTBasketballScorebug?.cleanWatermark?.(mark));
      school.append(mark);
    }
    const place = make('span', 'cfp-place', row.placeLabel);
    place.setAttribute('aria-label', 'Conference place ' + row.placeLabel);
    school.append(place);
    if (row.mark) school.append(row.mark.cloneNode(true));
    school.append(make('strong', 'cfp-school-name', row.school));
    const records = make('div', 'cfp-records');
    for (const [label, record, pct] of [['Conf.', row.confText, row.confPct], ['Overall', row.overallText, row.overallPct]]) {
      const block = make('div', 'cfp-record');
      block.append(make('span', 'cfp-label', label), make('strong', '', record), make('small', '', pct));
      records.append(block);
    }
    const metrics = make('div', 'cfp-metrics');
    const overallRank = row.retroRank.match(/^#?(\d+)$/)?.[1];
    const overall = rating('RETRO', row.retroText, finite(overallRank));
    if (!overallRank && row.retroRank !== '—') overall.lastElementChild.append(make('span', 'cfp-rank', row.retroRank));
    metrics.append(overall);
    if (efficiency) metrics.append(rating('OFF', fmt(row.offense), row.offenseRank, row.localOff), rating('DEF', fmt(row.defense), row.defenseRank, row.localDef));
    const extra = make('div', 'cfp-extra');
    for (const [label, val] of [['GB', row.gb], ['Streak', row.streak], ['Seed', row.seed], ['PPG', row.ppg]]) {
      if (val == null) continue;
      const span = make('span');
      span.append(make('small', '', label), make('b', '', val));
      extra.append(span);
    }
    el.append(school, records, metrics);
    if (efficiency || extra.childElementCount) el.append(extra);
    return el;
  }
  function start() {
    const app = document.getElementById('app');
    const params = new URLSearchParams(location.search);
    if (!app || !params.get('conference')) return;
    const gender = location.pathname.endsWith('ncaaw-conference.html') || params.get('gender') === 'women' ? 'women' : 'men';
    let snapshot, activeKey = 'place', reversed = false;
    const observer = new MutationObserver(mount);
    function mount() {
      const original = app.querySelector('.conference-ledger-scroll');
      if (!original || original.dataset.pillRegister) return;
      const rows = [...original.querySelectorAll('tbody tr')].map(read);
      if (!rows.length || rows.some(row => !row)) return;
      original.dataset.pillRegister = 'true';
      const ui = make('div', 'cfp-register');
      const toolbar = make('div', 'cfp-toolbar');
      const label = make('label');
      const select = make('select');
      const order = make('button', 'cfp-direction');
      order.type = 'button';
      const status = make('span', 'cfp-status', rows.length + ' schools · Loading RETRO Off/Def…');
      status.setAttribute('role', 'status');
      for (const [key, title] of fields) {
        const option = make('option', '', title);
        option.value = key;
        option.disabled = key === 'offense' || key === 'defense';
        select.append(option);
      }
      label.append(make('span', 'cfp-sort-label', 'Sort by'), select);
      toolbar.append(label, order, status);
      const list = make('ol', 'cfp-list');
      list.setAttribute('role', 'list');
      list.setAttribute('aria-label', 'Conference standings and RETRO ratings');
      ui.append(toolbar, list);
      const nodes = new Map();
      function paint(rebuild = false) {
        if (rebuild) rows.forEach(row => nodes.set(row, pill(row)));
        list.replaceChildren(...sorted(rows, activeKey, reversed).map(row => nodes.get(row)));
        const lowerFirst = ((directions[activeKey] || 1) * (reversed ? -1 : 1)) === 1;
        order.textContent = activeKey === 'school' ? (lowerFirst ? 'A → Z' : 'Z → A')
          : activeKey === 'place' ? (lowerFirst ? 'Leader first ↑' : 'Leader last ↓')
          : (lowerFirst ? 'Low first ↑' : 'High first ↓');
        order.setAttribute('aria-label', 'Reverse sort order. Current order: ' + order.textContent);
        select.value = activeKey;
      }
      select.addEventListener('change', () => {activeKey = select.value; reversed = false; paint();});
      order.addEventListener('click', () => {reversed = !reversed; paint();});
      paint(true);
      original.before(ui);
      original.hidden = true; // Keep the original data and forecast anchor; no duplicate visible table.
      snapshot ||= fetch('data/cbb-retro-efficiency-' + gender + '.json', {cache:'no-store', signal:AbortSignal.timeout(12000)})
        .then(async r => {
          if (!r.ok) throw Error('Efficiency unavailable');
          const data = await r.json();
          if (data.gender !== gender || data.season !== '2026-27' || !Array.isArray(data.teams)) throw Error('Edition mismatch');
          const ids = new Map(data.teams.map(t => [String(t.team_id), t]));
          return { lookup: id => ids.get(id) || ids.get(String(data.espn_to_team?.[id] ?? '')), asOf: data.as_of };
        }).catch(() => null);
      snapshot.then(data => {
        if (!ui.isConnected) return;
        if (!data) {
          status.textContent = rows.length + ' schools · RETRO Off/Def unavailable';
          if (activeKey === 'offense' || activeKey === 'defense') {activeKey = 'place'; reversed = false; paint();}
          return;
        }
        let rated = 0;
        for (const row of rows) {
          const t = data.lookup(row.id);
          if (!t) continue;
          row.offense = finite(t.adj_o); row.defense = finite(t.adj_d);
          row.offenseRank = finite(t.offense_rank); row.defenseRank = finite(t.defense_rank);
          row.localOff = finite(t.conference_offense_rank); row.localDef = finite(t.conference_defense_rank);
          if (row.offense != null || row.defense != null) rated++;
        }
        for (const key of ['offense', 'defense']) select.querySelector('option[value="' + key + '"]').disabled = !rows.some(row => row[key] != null);
        if (select.selectedOptions[0]?.disabled) {activeKey = 'place'; reversed = false;}
        status.textContent = rows.length + ' schools · Off/Def coverage ' + rated + '/' + rows.length + (data.asOf ? ' · ' + data.asOf : '');
        const note = make('p', 'cfp-note', 'OFF and DEF are opponent-adjusted points per 100 possessions. Higher OFF and lower DEF are better. # = national rank.');
        ui.append(note);
        paint(true);
      });
    }
    mount();
    observer.observe(app, {childList:true, subtree:true});
  }
  window.SLTConferencePills = {pill};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
