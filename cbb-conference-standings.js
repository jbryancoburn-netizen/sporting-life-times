/* The conference register keeps its verified standings and joins RETRO by school ID. */
(() => {
  'use strict';
  const fields = [
    ['place', 'Conference standings'], ['school', 'School A–Z'],
    ['conference', 'Conference win %'], ['overall', 'Overall win %'],
    ['net', 'NCAA NET rank'], ['retro', 'Overall RETRO'], ['offense', 'RETRO Offense'], ['defense', 'RETRO Defense']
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
  const ns = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
  const confAliases = {
    aac:'american', acc:'acc', atlanticcoast:'acc', atlanticsun:'asun',
    coastalathleticassociation:'caa', colonialathleticassociation:'caa', conferenceusa:'cusa',
    mideasternathletic:'meac', midamerican:'mac', missourivalley:'mvc',
    mountainwest:'mwc', northeast:'nec', ohiovalley:'ovc', southeastern:'sec',
    southern:'socon', southwesternathletic:'swac', unitedathletic:'uac', westcoast:'wcc',
    horizonleague:'horizon', patriotleague:'patriot'
  };
  function leagueKey(name) {
    const k = ns(name).replace(/conference$/, '').replace(/^the/, '');
    return confAliases[k] || k;
  }
  const names = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\bsaint\b/g, 'st').replace(/\bstate\b/g, 'st')
    .replace(/\bmount\b/g, 'mt').replace(/\buniv(?:ersity)?\.?\s+of\b/g, '')
    .replace(/[.']/g, '').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const teamSource = gender => 'https://www.ncaa.com/rankings/basketball-' + gender + '/d1/ncaa-' + gender + 's-basketball-net-rankings';
  // NCAA abbreviations are matched only inside the same edition and conference.
  const schoolAliases = {
    'lsu new orleans':['New Orleans'], 'southern california':['USC'],
    'penn':['Pennsylvania'], 'south fla':['South Florida'], 'fla atlantic':['Florida Atlantic'],
    'lmu':['Loyola Marymount'], 'southern ill':['Southern Illinois'], 'uni':['Northern Iowa'],
    'eastern ky':['Eastern Kentucky'], 'central ark':['Central Arkansas'], 'north ala':['North Alabama'],
    'west ga':['West Georgia'], 'northern colo':['Northern Colorado'], 'eastern wash':['Eastern Washington'],
    'northern ariz':['Northern Arizona'], 'eastern mich':['Eastern Michigan'], 'western mich':['Western Michigan'],
    'central mich':['Central Michigan'], 'uncw':['UNC Wilmington'], 'col of charleston':['Charleston'],
    'nc a t':['North Carolina A&T'], 'ga southern':['Georgia Southern'], 'ulm':['UL Monroe'],
    'army west point':['Army'], 'boston u':['Boston University'], 'middle tenn':['Middle Tennessee'],
    'western ky':['Western Kentucky'], 'fiu':['Florida International'], 'iu indy':['IU Indianapolis'],
    'niu':['Northern Illinois'], 'northern ky':['Northern Kentucky'], 'csun':['Cal State Northridge'],
    'csu bakersfield':['Cal State Bakersfield'], 'usc upstate':['South Carolina Upstate'],
    'charleston so':['Charleston Southern'], 'etsu':['East Tennessee State'], 'western caro':['Western Carolina'],
    'fgcu':['Florida Gulf Coast'], 'fdu':['Fairleigh Dickinson'], 'liu':['Long Island University'],
    'central conn st':['Central Connecticut'], 'southern ind':['Southern Indiana'],
    'western ill':['Western Illinois'], 'siue':['SIU Edwardsville'], 'southeast mo st':['Southeast Missouri State'],
    'eastern ill':['Eastern Illinois'], 'uiw':['Incarnate Word'], 'lamar university':['Lamar'],
    'sfa':['Stephen F. Austin'], 'a m corpus christi':['Texas A&M-Corpus Christi'],
    'utrgv':['UT Rio Grande Valley'], 'southeastern la':['SE Louisiana'],
    'umes':['Maryland Eastern Shore'], 'nc central':['North Carolina Central'],
    'southern u':['Southern'], 'ark pine bluff':['Arkansas-Pine Bluff'], 'mississippi val':['Mississippi Valley State']
  };
  function netEdition(data, gender) {
    if (data?.season !== '2026-27' || data.source_url !== teamSource(gender) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.as_of || '') || !Array.isArray(data.rankings)) return null;
    const rows = data.rankings.filter(t => typeof t?.team === 'string' && typeof t.conference === 'string' &&
      Number.isInteger(t.rank) && t.rank >= 1 && t.rank <= (gender === 'women' ? 363 : 365));
    if (!rows.length || rows.length !== data.rankings.length || new Set(rows.map(t => t.rank)).size !== rows.length) return null;
    return {rows, asOf:data.as_of, url:data.source_url};
  }
  function netRanks(standings, net, conference) {
    const league = leagueKey(conference);
    const candidates = net.rows.filter(t => league && leagueKey(t.conference) === league);
    const byRank = new Map();
    for (const row of standings) {
      const name = names(row.school);
      if (!name) continue;
      const choices = candidates.map(t => {
        const key = names(t.team);
        const alternatives = [key, ...(schoolAliases[key] || []).map(names)];
        const specificity = Math.max(0, ...alternatives.map(n => !n ? 0
          : name === n ? 1000 + n.length : name.startsWith(n + ' ') ? n.length : 0));
        return {rank:t.rank, specificity};
      }).filter(t => t.specificity > 0).sort((a,b) => b.specificity - a.specificity);
      if (!choices.length || (choices[1] && choices[0].specificity === choices[1].specificity)) continue;
      const rank = choices[0].rank;
      byRank.set(rank, byRank.has(rank) ? null : row.id);
    }
    const found = new Map([...byRank].filter(([,id]) => id != null).map(([rank,id]) => [id,rank]));
    return found;
  }
  function netAverage(values) {
    const ranks = values.filter(Number.isInteger);
    return {count:ranks.length, mean:ranks.length ? ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length : null};
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = {sorted, parseRecord, leagueKey, netEdition, netRanks, netAverage};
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
      offense: null, defense: null, net: null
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
  function pill(row, {efficiency=true, net=false}={}) {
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
    if (net) metrics.append(rating('NET', row.net == null ? '—' : '#' + row.net));
    if (net) metrics.classList.add('cfp-metrics--net');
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
    if (!app) return;
    const gender = location.pathname.endsWith('ncaaw-conference.html') || params.get('gender') === 'women' ? 'women' : 'men';
    const conference = params.get('conference');
    let snapshot, ncaa, activeKey = 'place', reversed = false;
    function getNet() {
      return ncaa ||= fetch('data/ncaa-net-' + gender + '-2026-27.json', {cache:'no-store', signal:AbortSignal.timeout(12000)})
        .then(async r => r.ok ? netEdition(await r.json(), gender) : null).catch(() => null);
    }
    const observer = new MutationObserver(mount);
    function mount() {
      if (!conference) {
        const grid = app.querySelector('.di-conference-grid');
        if (!grid || grid.dataset.netAverages) return;
        grid.dataset.netAverages = 'true';
        getNet().then(data => {
          if (!data || !grid.isConnected) return;
          for (const card of grid.querySelectorAll('a.conf-card[href]')) {
            const league = leagueKey(new URL(card.href).searchParams.get('conference'));
            const ranks = data.rows.filter(row => league && leagueKey(row.conference) === league).map(row => row.rank);
            const average = netAverage(ranks);
            const members = card.querySelector('.eyebrow')?.textContent.trim().match(/^(\d+) (?:member )?programs$/)?.[1];
            if (average.count) card.append(make('small', 'cfp-directory-net', 'Avg. NET ' + average.mean.toFixed(1) +
              ' · ' + average.count + (members ? '/' + members : '') + ' ranked'));
            else card.append(make('small', 'cfp-directory-net', 'NET unavailable'));
          }
        });
        return;
      }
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
        option.disabled = key === 'net' || key === 'offense' || key === 'defense';
        select.append(option);
      }
      label.append(make('span', 'cfp-sort-label', 'Sort by'), select);
      const netStatus = make('span', 'cfp-net-status', 'Loading NCAA NET…');
      netStatus.setAttribute('role', 'status');
      toolbar.append(label, order, status, netStatus);
      const list = make('ol', 'cfp-list');
      list.setAttribute('role', 'list');
      list.setAttribute('aria-label', 'Conference standings, RETRO ratings and NCAA NET');
      ui.append(toolbar, list);
      const nodes = new Map();
      let showNet = false;
      function paint(rebuild = false) {
        if (rebuild) rows.forEach(row => nodes.set(row, pill(row, {net:showNet})));
        list.replaceChildren(...sorted(rows, activeKey, reversed).map(row => nodes.get(row)));
        const lowerFirst = ((directions[activeKey] || 1) * (reversed ? -1 : 1)) === 1;
        order.textContent = activeKey === 'school' ? (lowerFirst ? 'A → Z' : 'Z → A')
          : activeKey === 'place' ? (lowerFirst ? 'Leader first ↑' : 'Leader last ↓')
          : activeKey === 'net' ? (lowerFirst ? 'Best rank first ↑' : 'Lowest-ranked first ↓')
          : (lowerFirst ? 'Low first ↑' : 'High first ↓');
        order.setAttribute('aria-label', 'Reverse sort order. Current order: ' + order.textContent);
        select.value = activeKey;
      }
      select.addEventListener('change', () => {activeKey = select.value; reversed = false; paint();});
      order.addEventListener('click', () => {reversed = !reversed; paint();});
      paint(true);
      original.before(ui);
      original.hidden = true; // Keep the original data and forecast anchor; no duplicate visible table.
      getNet().then(data => {
        if (!ui.isConnected) return;
        const ranks = data ? netRanks(rows, data, conference) : new Map();
        for (const row of rows) row.net = ranks.get(row.id) ?? null;
        const average = netAverage(rows.map(row => row.net));
        showNet = average.count > 0;
        const netOption = select.querySelector('option[value="net"]');
        netOption.disabled = !showNet;
        if (activeKey === 'net' && !showNet) {activeKey = 'place'; reversed = false;}
        if (!showNet) {netStatus.textContent = 'NCAA NET unavailable'; paint(true); return;}
        const anchor = make('a', 'cfp-net-source', 'Avg. NCAA NET ' + average.mean.toFixed(1));
        anchor.href = data.url;
        netStatus.replaceChildren(anchor, ' · ' + average.count + '/' + rows.length + ' ranked · through ' + data.asOf);
        netStatus.title = 'Mean national NCAA NET rank of matched conference members; lower is better.';
        paint(true);
      });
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
  window.SLTCBBNetIdentity = {leagueKey, netEdition, netRanks};
  window.SLTConferencePills = {pill};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
