(() => {
  'use strict';

  const page = location.pathname.split('/').pop();
  const query = new URLSearchParams(location.search);
  const division = /^d2-/.test(page) ? 2 : /^d3-/.test(page) ? 3 : 1;
  const gender = /^ncaaw|^d[23]-womens/.test(page) ? 'women'
    : query.get('gender') === 'women' || document.body.dataset.gender === 'women' ? 'women' : 'men';
  const view = query.get('view');
  const anchor = location.hash.slice(1);
  const lowerPage = /^d[23]-(?:wo)?mens-basketball/.test(page);
  const lowerSection = { scores: 'Scores', ledger: 'Scores', teams: 'Teams', conferences: 'Conferences',
    elo: 'Rankings', retro: 'Rankings', matchup: 'RETRO', 'matchup-lab': 'RETRO', sources: 'Sources & coverage' };
  const sections = {
    'Scores': ['ncaam-slate.html', 'd2-game.html'],
    'Teams': ['ncaam-team.html', 'ncaaw-team.html', 'd2-team.html'],
    'Conferences': ['ncaam-conference.html', 'ncaaw-conference.html'],
    'Rankings': ['ncaam-rankings.html', 'ncaam-elo.html'],
    'Brackets': ['ncaam-tournament.html', 'cbb-conference-championship.html'],
    'Hoops Cup': ['cbb-hoops-cup.html'],
    'Players': ['ncaam-players.html', 'cbb-stats.html', 'cbb-impact.html', 'cbb-player.html', 'd2-players.html'],
    'RETRO': ['retro-intelligence.html', 'retro-forecast-ledger.html', 'ncaam-predictor.html', 'ncaam-preseason-lab.html'],
    'News': ['ncaam.html'],
    'History': ['ncaam-history.html', 'ncaam-rivalry.html', 'cbb-logo-credits.html']
  };
  const section = lowerPage
    ? query.has('team') ? 'Teams' : lowerSection[anchor] || lowerSection[view] || 'News'
    : page === 'college-basketball.html' && /^(teams|wbb-teams)$/.test(anchor) ? 'Teams'
    : Object.keys(sections).find(label => sections[label].includes(page));

  function destinations(level, edition) {
    const suffix = '?gender=' + edition;
    const women = edition === 'women';
    if (level !== 1) {
      const base = 'd' + level + '-' + edition + 's-basketball.html';
      const desk = (view, id) => level === 2 ? base + '?view=' + view
        : base + '?view=' + view + '#' + id;
      return {
        'Scores': desk('ledger', 'scores'), 'Teams': desk('teams', 'teams'),
        'Conferences': desk('conferences', 'conferences'), 'Rankings': desk('retro', 'elo'),
        'News': base,
        ...(level === 2 ? {'Players': 'd2-players.html' + suffix, 'RETRO': desk('matchup', 'matchup-lab'), 'Matchup Lab': desk('matchup','matchup-lab')} : {}),
        'Sources & coverage': desk('sources', 'sources')
      };
    }
    return {
      'Scores': 'ncaam-slate.html' + suffix,
      'Teams': 'college-basketball.html' + suffix + (women ? '#wbb-teams' : '#teams'),
      'Conferences': (women ? 'ncaaw' : 'ncaam') + '-conference.html' + suffix,
      'Rankings': 'ncaam-rankings.html' + suffix + '&poll=retro',
      'NCAA NET': 'ncaam-rankings.html' + suffix + '&poll=net',
      'Brackets': 'ncaam-tournament.html' + suffix,
      'Hoops Cup': 'cbb-hoops-cup.html' + suffix,
      'Players': 'ncaam-players.html' + suffix,
      'RETRO': 'retro-intelligence.html' + suffix,
      'News': 'ncaam.html' + suffix,
      '247Sports': 'ncaam.html' + suffix + '#cbb-247-title',
      'Player statistics': 'cbb-stats.html' + suffix,
      'RETRO Game Impact': 'cbb-impact.html' + suffix,
      'Peegs Champions League': women ? null : 'cbb-peegs.html',
      'Forecast Ledger': 'retro-forecast-ledger.html' + suffix,
      'RETRO rating methodology': women ? 'retro-intelligence.html?gender=women#methodology' : 'ncaam-elo.html?gender=men',
      'Matchup Lab': 'ncaam-predictor.html' + suffix,
      'Preseason Lab': 'ncaam-preseason-lab.html' + suffix,
      'Conference championship projections': 'cbb-conference-championship.html' + suffix,
      'History': 'ncaam-history.html' + suffix,
      'Rivalry Archive': 'ncaam-rivalry.html' + suffix,
      'Logo credits': 'cbb-logo-credits.html',
      'ACC logo archive': 'cbb-acc-1980s-preview.html',
      'Big East logo archive': 'cbb-big-east-1980s-preview.html',
      'Big Ten logo archive': 'cbb-big-ten-1980s-preview.html',
      'SEC logo archive': 'cbb-sec-1980s-preview.html'
    };
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text || '';
    if (className) node.className = className;
    return node;
  }

  function link(label, href) {
    const node = element(href ? 'a' : 'span', label);
    if (href) node.href = href;
    else node.append(element('small', 'Unavailable in this edition'));
    return node;
  }

  function editionDestination(level, edition) {
    const available = destinations(level, edition);
    const isMatchup = page === 'ncaam-predictor.html' || (division === 2 && section === 'RETRO');
    const target = (isMatchup ? available['Matchup Lab'] : null) || available[section] || available.News || available.Scores;
    if (page === 'college-basketball.html' && level === 1 && !anchor) {
      return 'college-basketball.html?gender=' + edition;
    }
    if (level !== 1 || division !== 1) {
      if (section !== 'Scores') return target;
      const date = query.get('date') || query.get('day');
      const url = new URL(target, location.href);
      if (date) url.searchParams.set('date', date);
      return url.href;
    }

    const supportedPages = ['retro-intelligence.html', 'cbb-impact.html', 'cbb-stats.html',
      'cbb-conference-championship.html', 'ncaam-history.html', 'ncaam-rivalry.html',
      'ncaam-predictor.html', 'retro-forecast-ledger.html', 'ncaam-preseason-lab.html'];
    const url = new URL(supportedPages.includes(page) ? page : target, location.href);
    url.searchParams.set('gender', edition);
    if (page === 'retro-intelligence.html' && query.has('metric')) {
      url.searchParams.set('metric', query.get('metric'));
    }
    const filters = page === 'cbb-stats.html' ? ['view', 'stat', 'min', 'q']
      : section === 'Scores' ? ['date', 'day', 'view']
      : section === 'Conferences' ? ['conference'] : section === 'Rankings' ? ['poll'] : [];
    for (const filter of filters) {
      if (!query.has(filter)) continue;
      if (filter === 'poll' && edition === 'women' && query.get(filter) === 'kenpom') continue;
      url.searchParams.set(filter, query.get(filter));
    }
    return url.href;
  }

  const displayLabel = (label,level=division) => label === 'Scores' ? 'Daily Ledger' : label === 'RETRO'&&level===2?'Matchup Lab':label;
  const current = destinations(division, gender);
  if (page === 'college-basketball.html' && /^(teams|wbb-teams)$/.test(anchor)) {
    document.body.classList.add('cbb-directory-view');
  }
  const isLedger = division === 1 && page === 'ncaam-slate.html';
  const header = element('div', '', 'cbb-site-header' + (isLedger ? ' cbb-site-header--ledger' : ''));
  const mast = element('div', '', 'cbb-site-mast');
  const brand = link('Sporting Life & Times', 'college-basketball.html?gender=' + gender);
  brand.className = 'cbb-site-brand';
  mast.append(brand, element('span', 'College Basketball', 'cbb-site-label'));

  const switches = element('div', '', 'cbb-site-switches');
  for (const [label, options] of [['Division', [1, 2, 3]], ['Edition', ['men', 'women']]]) {
    const group = element('div');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const option of options) {
      const isDivision = label === 'Division';
      const active = isDivision ? option === division : option === gender;
      const name = isDivision ? ['DI', 'DII', 'DIII'][option - 1] : option === 'men' ? 'Men' : 'Women';
      const destination = active ? location.href : isDivision
        ? editionDestination(option, gender) : editionDestination(division, option);
      const control = link(name, destination);
      if (active) control.setAttribute('aria-current', 'true');
      else if (!isDivision && page === 'retro-intelligence.html') {
        const metric = document.getElementById('metric');
        metric?.addEventListener('change', () => {
          const url = new URL(control.href);
          url.searchParams.set('metric', metric.value);
          control.href = url.href;
        });
      }
      group.append(control);
    }
    switches.append(group);
  }
  mast.append(switches);

  const nav = element('nav', '', 'cbb-site-nav');
  nav.setAttribute('aria-label', 'College basketball');
  for (const label of Object.keys(sections)) {
    if (!current[label]) continue;
    const item = link(displayLabel(label), current[label]);
    if (section === label) item.setAttribute('aria-current', 'location');
    if (['Scores', 'Teams', 'Rankings', 'Conferences', 'Hoops Cup'].includes(label)) item.classList.add('cbb-site-mobile-link');
    nav.append(item);
  }
  if (current['Peegs Champions League']) {
    const peegs = link('Peegs Champions League', current['Peegs Champions League']);
    peegs.className = 'cbb-site-mobile-link';
    if (page === 'cbb-peegs.html') peegs.setAttribute('aria-current', 'page');
    nav.append(peegs);
  }
  const indexLink = link('All CBB Pages', '#cbb-site-index');
  indexLink.addEventListener('click', () => footer.focus({ preventScroll: true }));
  nav.append(link('All Sports', 'sports.html'), indexLink);
  header.append(mast, nav);
  if (division === 1) {
    const labels = ['Teams', 'Conferences', 'Rankings', 'NCAA NET', 'Brackets', 'Players',
      'Player statistics', 'RETRO Game Impact', 'Forecast Ledger', 'Matchup Lab',
      'Conference championship projections', 'News', 'RETRO'];
    const keys = labels.map(label => {
      const url = new URL(current[label], location.href);
      return [label, url.pathname.split('/').pop(), url.searchParams.get('poll') || '', url.hash];
    });
    const landing = keys.find(([, file, poll, hash]) => file === page &&
      (poll === (query.get('poll') || (page === 'ncaam-rankings.html' ? 'retro' : ''))) &&
      (!hash || hash === location.hash));
    const storageKey = 'slt-cbb-page-visits-' + gender;
    let visits = {};
    try {
      visits = JSON.parse(localStorage.getItem(storageKey) || "{}") || {};
      if (landing) {
        const label = landing[0];
        visits[label] = (Number(visits[label]) || 0) + 1;
        localStorage.setItem(storageKey, JSON.stringify(visits));
      }
    } catch { /* Default links still work with storage disabled. */ }
    if (isLedger) {
      const shortcuts = element('nav', '', 'cbb-ledger-shortcuts');
      shortcuts.setAttribute('aria-label', 'Daily Ledger shortcuts');
      const fixed = ['NCAA NET', 'Forecast Ledger', 'Conference championship projections'];
      const frequent = labels.filter(label => !fixed.includes(label) && Number(visits[label]) > 0)
        .sort((a, b) => Number(visits[b]) - Number(visits[a])).slice(0, 3);
      const group = (title, slug, items) => {
        const part = element('div', '', 'cbb-ledger-link-group cbb-ledger-link-group--' + slug);
        part.setAttribute('role', 'group');
        part.setAttribute('aria-label', title);
        const caption = element('span', title, 'cbb-ledger-link-caption');
        caption.setAttribute('aria-hidden', 'true');
        const links = element('div', '', 'cbb-ledger-link-list');
        for (const label of items) {
          const compact = label === 'Conference championship projections' ? 'Conference projections' : label;
          const item = link(compact, current[label]);
          if (compact !== label) item.setAttribute('aria-label', label);
          links.append(item);
        }
        part.append(caption, links);
        return part;
      };
      shortcuts.append(group('Ledger tools', 'quick', fixed));
      if (frequent.length) shortcuts.append(group('Most visited', 'frequent', frequent));
      header.append(shortcuts);
    }
  }
  if (section && (lowerPage && query.has('team') || sections.Teams.includes(page) || page === 'cbb-player.html')) {
    const back = link('← ' + (page === 'cbb-player.html' ? 'Player statistics' : 'Team directory'), current[section]);
    back.className = 'cbb-site-return';
    header.append(back);
  }
  const deskSwitch = document.body.querySelector(':scope > [data-slt-desk-switch]');
  const skip = document.body.querySelector(':scope > a[href^="#"]');
  if (deskSwitch) deskSwitch.after(header);
  else if (skip) skip.after(header);
  else document.body.prepend(header);

  const footer = element('footer', '', 'cbb-site-index');
  footer.id = 'cbb-site-index';
  footer.tabIndex = -1;
  footer.append(element('h2', 'All CBB Pages'));
  const columns = element('div', '', 'cbb-site-index-grid');
  for (const level of [1, 2, 3]) {
    for (const edition of ['men', 'women']) {
      const group = element('section');
      group.append(element('h3', 'Division ' + ['I', 'II', 'III'][level - 1] + ' · ' + (edition === 'men' ? 'Men' : 'Women')));
      for (const [label, href] of Object.entries(destinations(level, edition))) {
        if (level === 2 && label === 'RETRO') continue;
        if (href || label !== 'Peegs Champions League') group.append(link(displayLabel(label,level), href));
      }
      columns.append(group);
    }
  }
  footer.append(columns, link('All Sports', 'sports.html'));
  document.body.append(footer);

  if (page === 'college-basketball.html' && !section) {
    const hub = element('section', '', 'cbb-hub');
    hub.append(element('h1', 'College Basketball'));
    const editions = element('div', '', 'cbb-hub-editions');
    for (const level of [1, 2, 3]) {
      for (const edition of ['men', 'women']) {
        const routes = destinations(level, edition);
        const card = element('article');
        card.append(element('h2', (edition === 'men' ? 'Men’s' : 'Women’s') + ' Division ' + ['I', 'II', 'III'][level - 1]));
        for (const label of ['Scores', 'Teams', 'Conferences', 'Rankings', 'NCAA NET', 'News']) {
          if (routes[label]) card.append(link(displayLabel(label), routes[label]));
        }
        editions.append(card);
      }
    }
    const cup = link('Hoops Cup · Random regional tournament', current['Hoops Cup']);
    cup.className = 'cbb-site-return';
    hub.append(cup, editions);
    header.after(hub);
  }
  document.documentElement.classList.add('cbb-edition-ready');

  // Directory and desk pages can create anchor targets after their data loads.
  if (anchor && anchor !== footer.id && !document.getElementById(anchor)) {
    const observer = new MutationObserver(() => {
      const target = document.getElementById(anchor);
      if (!target) return;
      observer.disconnect();
      target.scrollIntoView();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 15000);
  }
})();

;(()=>{if(!document.head || typeof document.querySelector !== 'function' || document.querySelector('script[data-slt-edition-shortcuts]'))return;const s=document.createElement('script');s.dataset.sltEditionShortcuts='';s.src='slt-edition-shortcuts.js?v=20261211';document.head.append(s);})();
