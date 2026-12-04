import {dayShift, daysBetween, monday, indexEdition, summarize, describeTeams, sample} from './metrics.js';
import {lineChart} from './chart.js';
import {loadEdition, sourceNames, sourceUrl} from './data.js';

const byId = id => document.getElementById(id);
const number = value => Number(value).toLocaleString('en-US');
const fixed = (value, places = 1) => value == null ? '—' : value.toFixed(places);
const percent = (value, places = 1) => value == null ? '—' : value.toFixed(places) + '%';
const percentOf = (value, places) => percent(value == null ? null : value * 100, places);
const signed = value => value == null ? '—' : (value > 0 ? '+' : '') + fixed(value);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => (
  {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]
));
const shortDate = new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', timeZone:'UTC'});
const longDate = new Intl.DateTimeFormat('en-US', {month:'long', day:'numeric', year:'numeric', timeZone:'UTC'});
const choiceDate = new Intl.DateTimeFormat('en-US', {weekday:'short', month:'short', day:'numeric', timeZone:'UTC'});
const tipTime = new Intl.DateTimeFormat('en-US', {hour:'numeric', minute:'2-digit', timeZone:'America/New_York'});
const formatDate = (day, formatter = shortDate) => formatter.format(new Date(day + 'T12:00:00Z'));
const rangeLabel = (first, last) => first === last ? formatDate(first) : formatDate(first) + ' – ' + formatDate(last);
const mainSite = new URL('.', location.href).href;
const naturalOrder = (a, b) => a.localeCompare(b, 'en');
const updateChart = lineChart(byId('accuracy-chart'), byId('chart-tooltip'), byId('chart-focus'));

let edition, replayRecords, stats, selectedWeek;
const state = {
  gender: new URLSearchParams(location.search).get('gender') === 'women' ? 'women' : 'men',
  allForecasts: false, allLeaders: false, history: 'weeks', replayYear: null
};

function linkToGame(date, id) {
  const query = new URLSearchParams({gender: state.gender, date, game: id});
  return mainSite + 'ncaam-slate.html?' + query;
}

function linkToTeam(id) {
  return mainSite + (state.gender === 'women' ? 'ncaaw' : 'ncaam') + '-team.html?team=' + encodeURIComponent(id);
}

function setOptions(id, choices, selected) {
  const select = byId(id);
  select.replaceChildren(...choices.map(([key, label]) => new Option(label, key)));
  if (selected && choices.some(([key]) => key === selected)) select.value = selected;
}

function table(headers, rows, classes = '', caption = '') {
  return '<div class="table-scroll"><table class="' + classes + '">' +
    (caption ? '<caption class="sr-only">' + escape(caption) + '</caption>' : '') +
    '<thead><tr>' + headers.map(value => '<th scope="col">' + escape(value) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr' + (row.selected ? ' class="archive-highlight"' : '') +
      '><th scope="row">' + row.cells[0] + '</th>' + row.cells.slice(1).map(value => '<td>' + value + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>';
}

const chartMetrics = {
  win: {max:100, get: data => data.win == null ? null : 100 * data.win,
    axis: value => percent(value, 0), value: percent, unit:'Winner accuracy', denominator:'graded'},
  mae: {get: data => data.mae, axis: value => fixed(value, 0), value: value => value == null ? '—' : fixed(value) + ' pts',
    unit:'Mean absolute margin error', denominator:'graded'},
  coverage: {max:100, get: data => data.coverage == null ? null : 100 * data.coverage,
    axis: value => percent(value, 0), value: percent, unit:'Forecast coverage of verified finals', denominator:'finals'}
};

function selectedDates() {
  const period = byId('period').value;
  if (period === 'week') return daysBetween(selectedWeek, [dayShift(selectedWeek, 6), edition.last].sort()[0]);
  const start = period === 'season' ? edition.first : dayShift(edition.last, 1 - Number(period));
  return daysBetween(start, edition.last);
}

function renderAccuracy() {
  const dateList = selectedDates();
  const first = dateList[0], last = dateList.at(-1);
  const summary = summarize(edition, dateList);
  const wins = summary.graded.filter(game => game.correct).length;
  const card = (label, value, note) =>
    '<div class="kpi"><dt>' + label + '</dt><dd class="kpi-value">' + value + '</dd><dd class="kpi-note">' + note + '</dd></div>';
  byId('kpis').innerHTML =
    card('Winner accuracy', percentOf(summary.win), summary.graded.length ? number(wins) + ' correct picks' : 'No graded picks') +
    card('Avg. margin error', fixed(summary.mae) + (summary.mae == null ? '' : ' <small>pts</small>'), 'Mean absolute error') +
    card('Graded forecasts', number(summary.graded.length), rangeLabel(first, last)) +
    card('Archive coverage', percentOf(summary.coverage), 'Of ' + number(summary.finals) + ' verified finals');

  const metric = chartMetrics[byId('chart-metric').value];
  const previousDays = dateList.map(date => dayShift(date, -dateList.length));
  const previous = summarize(edition, previousDays);
  const noPrevious = byId('period').value === 'season' || !previous[metric.denominator] ||
    (metric.denominator === 'graded' && !previous.graded.length);
  byId('prior-control').hidden = noPrevious;
  const includePrior = !noPrevious && byId('prior').checked;
  const points = dateList.map((date, index) => {
    const current = summarize(edition, [date]);
    const prior = summarize(edition, [previousDays[index]]);
    const sampleLabel = stats => number(metric.denominator === 'finals' ? stats.finals : stats.graded.length) +
      (metric.denominator === 'finals' ? ' finals' : ' graded');
    return {label: formatDate(date), value: metric.get(current), sample: sampleLabel(current),
      priorLabel: includePrior ? formatDate(previousDays[index]) : '',
      prior: includePrior ? metric.get(prior) : null, priorSample: sampleLabel(prior)};
  });
  updateChart(points, metric);
  byId('chart-caption').textContent =
    metric.unit + ' · ' + rangeLabel(first, last) +
    (includePrior ? ' vs. ' + rangeLabel(previousDays[0], previousDays.at(-1)) : '') +
    (metric.denominator === 'graded' ? ' · Gaps indicate no graded forecasts.' : ' · Days without verified finals are blank.');
  const headers = ['Date', 'Value', metric.denominator === 'finals' ? 'Verified finals' : 'Graded games'];
  if (includePrior) headers.push('Previous date', 'Previous value');
  byId('accuracy-table').innerHTML = table(headers, points.map(point => ({
    cells:[point.label, metric.value(point.value), point.sample, ...(includePrior ? [point.priorLabel, metric.value(point.prior)] : [])]
  })), '', 'Daily forecast accuracy');
  renderCalibration(summary.graded);
  byId('filter-status').textContent = (state.gender === 'men' ? 'Men’s' : 'Women’s') + ' edition, ' + rangeLabel(first, last) +
    '. ' + number(summary.graded.length) + ' graded forecasts.';
}

function renderCalibration(graded) {
  const bands = [
    ['50% to under 65%', .50, .65],
    ['65% to under 80%', .65, .80],
    ['80% and up', .80, 1.01]
  ];
  byId('calibration').innerHTML = bands.map(([label, low, high]) => {
    const games = graded.filter(game => game.chance >= low && game.chance < high);
    if (!games.length) return '<article class="calibration-card"><h3>' + label + '</h3><p>No graded forecasts in this band.</p></article>';
    const observed = sample(games.map(game => Number(game.correct)));
    const predicted = sample(games.map(game => game.chance));
    return '<article class="calibration-card"><h3>' + label + '</h3><p>' + number(games.length) +
      ' graded · ' + percentOf(predicted) + ' average forecast</p><div class="calibration-track" aria-hidden="true">' +
      '<span style="width:' + observed * 100 + '%"></span><i style="left:' + predicted * 100 + '%"></i></div><p><strong>' +
      percentOf(observed) + '</strong> favorites won</p></article>';
  }).join('');
}

function forecastRow(game) {
  const matchup = escape(game.away.name) + ' vs. ' + escape(game.home.name);
  const favorite = game.probability === .5 ? 'Even odds' : escape(game.favorite.name) + ' win probability';
  const relative = game.margin === 0 ? 'Pick’em (0 pts)' : escape(game.margin > 0 ? game.home.name : game.away.name) +
    ' by ' + fixed(Math.abs(game.margin)) + ' pts';
  const forecastSummary = game.margin === 0 ? 'Pick’em on margin' : relative;
  const final = game.final;
  const winner = final && (final.margin > 0 ? game.home : game.away);
  const score = final ? 'Final · ' + escape(winner.name) + ' ' + Math.max(final.homeScore, final.awayScore) +
    '–' + Math.min(final.homeScore, final.awayScore) : 'No verified final in the current feed';
  const grade = game.graded ? (game.correct ? 'Winner picked correctly' : 'Winner missed') + ' · Margin error ' + fixed(game.error) + ' pts'
    : final ? 'No published grade' : '';
  const venue = game.venue === 'verified-home' ? 'Verified home site' : game.venue === 'verified-neutral' ? 'Verified neutral site' : '';
  return '<details class="forecast-row"><summary><span class="matchup"><strong>' + matchup +
    '</strong><small>' + forecastSummary + '</small></span><span class="forecast-number" title="' + favorite + '">' + percentOf(game.chance, 1) +
    '</span></summary><div class="forecast-detail"><p><strong>' + favorite + '</strong> · ' + percentOf(game.chance, 1) +
    '</p><p><strong>Projected margin</strong> · ' + relative +
    '</p><p>' + (game.tip ? tipTime.format(new Date(game.tip)) + ' ET · ' : '') + score + '</p>' +
    ([venue, grade].filter(Boolean).length ? '<p>' + [venue, grade].filter(Boolean).join(' · ') + '</p>' : '') +
    '<a href="' + escape(linkToGame(game.date, game.id)) + '">Open in the Daily Ledger</a></div></details>';
}

function renderForecasts(replaceFooter = true) {
  const date = byId('forecast-date').value;
  const forecasts = [...(edition.forecasts.get(date) || [])];
  const sort = byId('forecast-sort').value;
  const rankSum = game => game.home.rank + game.away.rank;
  const byTime = (a, b) => (a.tip || '9999').localeCompare(b.tip || '9999');
  const comparators = {
    marquee:(a, b) => rankSum(a) - rankSum(b) || a.chance - b.chance,
    close:(a, b) => a.chance - b.chance,
    fav:(a, b) => b.chance - a.chance,
    tip:byTime
  };
  forecasts.sort(comparators[sort]);
  byId('forecast-count').textContent = number(forecasts.length) + (forecasts.length === 1 ? ' game' : ' games');
  const shown = state.allForecasts ? forecasts : forecasts.slice(0, 4);
  byId('forecast-list').innerHTML = shown.map(forecastRow).join('') ||
    '<p class="empty">No frozen forecasts for this date.</p>';
  const footer = byId('forecast-footer');
  if (forecasts.length > 4) {
    if (replaceFooter) footer.innerHTML = '<button type="button" class="text-button" id="all-forecasts" aria-expanded="false" aria-controls="forecast-list"></button>';
    const button = byId('all-forecasts');
    button.textContent = state.allForecasts ? 'Show first 4 forecasts' : 'Show all ' + number(forecasts.length) + ' forecasts';
    button.setAttribute('aria-expanded', state.allForecasts);
  } else footer.replaceChildren();
  footer.hidden = !footer.childElementCount;
}

const teamMetrics = {
  strength: {value: row => row.strength, format: fixed},
  margin: {value: row => row.margin, format: value => signed(value) + ' pts'},
  quality: {value: row => row.team.games.length ? row.quality : null, format: number},
  improve: {value: row => row.change, format: signed},
  best: {value: row => row.best?.opponent.elo, format: fixed},
  worst: {value: row => row.worst?.opponent.elo, format: fixed},
  upsets: {value: row => row.team.games.length ? row.upsets : null, format: number}
};

function renderLeaders(replaceFooter = true) {
  const key = byId('metric').value;
  const metric = teamMetrics[key];
  const conference = byId('conference').value;
  const entries = [...stats.values()].filter(row => conference === 'all' || row.team.conf === conference)
    .map(row => ({...row, value: metric.value(row)})).filter(row => Number.isFinite(row.value));
  entries.sort((a, b) => (key === 'worst' ? a.value - b.value : b.value - a.value) ||
    naturalOrder(a.team.name, b.team.name));
  const firstValue = entries[0]?.value, lastValue = entries.at(-1)?.value;
  function rowHTML(row, index) {
    const {team} = row;
    const bar = firstValue === lastValue ? 100 : 8 + 92 * (row.value - lastValue) / (firstValue - lastValue);
    const evidence = key === 'best' || key === 'worst' ? row[key] : null;
    return '<li class="leader"><span class="leader-rank">' + (index + 1) + '</span><div><a href="' +
      escape(linkToTeam(team.id)) + '">' + escape(team.name) + '</a><small>' + escape(team.conf) +
      (evidence ? ' · <a href="' + escape(linkToGame(evidence.date, evidence.id)) + '">' +
        escape(evidence.opponent.name) + ' (' + (evidence.margin > 0 ? 'W' : 'L') + ' by ' + Math.abs(evidence.margin) + ')</a>' :
        ' · ' + team.games.length + ' finals') + '</small></div><div class="leader-value">' + metric.format(row.value) +
      '<div class="leader-track" aria-hidden="true"><span style="width:' + bar + '%"></span></div></div></li>';
  }
  byId('leaders').innerHTML = (state.allLeaders ? entries : entries.slice(0, 5)).map(rowHTML).join('') ||
    '<li class="empty">No eligible teams for these filters.</li>';
  const footer = byId('leaders-footer');
  if (entries.length > 5) {
    if (replaceFooter) footer.innerHTML = '<button type="button" class="text-button" id="all-leaders" aria-expanded="false" aria-controls="leaders"></button>';
    const button = byId('all-leaders');
    button.textContent = state.allLeaders ? 'Show first 5 teams' : 'Show all ' + number(entries.length) + ' teams';
    button.setAttribute('aria-expanded', state.allLeaders);
  } else footer.replaceChildren();
  footer.hidden = !footer.childElementCount;
}

function renderComparison() {
  const a = stats.get(byId('team-a').value), b = stats.get(byId('team-b').value);
  const target = byId('team-comparison');
  if (a === b) {
    target.innerHTML = '<p class="empty">Choose two different teams to compare their records and ratings.</p>';
    return;
  }
  const record = row => row.wins + '–' + row.losses;
  const row = (label, get, format) => '<tr><th scope="row">' + label + '</th>' + [[a, b], [b, a]].map(([left, right]) =>
    '<td' + (get(left) != null && get(right) != null && get(left) > get(right) ? ' class="lead"' : '') + '>' + format(get(left)) + '</td>'
  ).join('') + '</tr>';
  target.innerHTML = '<table class="comparison"><thead><tr><th scope="col">Measure</th>' +
    [a, b].map(team => '<th scope="col"><a href="' + escape(linkToTeam(team.team.id)) + '">' + escape(team.team.name) + '</a></th>').join('') +
    '</tr></thead><tbody>' + row('RETRO rating', row => row.team.elo, fixed) + row('D-I record', record, escape).replaceAll(' class="lead"', '') +
    row('Avg. scoring margin', row => row.margin, signed) + row('Avg. opponent RETRO', row => row.strength, fixed) +
    row('Wins vs. Top 50', row => row.quality, number) + '</tbody></table>' +
    '<p class="comparison-note">Records use verified D-I finals. Opponent strength and Top 50 wins use the current published ratings.</p>';
}

function renderWeeks() {
  const weeks = [];
  const first = monday(edition.first);
  for (let week = monday(edition.last); week >= first; week = dayShift(week, -7)) {
    const last = [dayShift(week, 6), edition.last].sort()[0];
    const summary = summarize(edition, daysBetween(week, last));
    weeks.push({
      selected: byId('period').value === 'week' && selectedWeek === week,
      cells:[
        '<button type="button" class="text-button" data-week="' + week + '" title="View daily accuracy for this week">' + rangeLabel(week, last) + '</button>',
        number(summary.graded.length) + ' / ' + number(summary.finals),
        percentOf(summary.win), fixed(summary.mae), fixed(summary.brier, 3)
      ]
    });
  }
  return '<p class="history-note">Select a week to open its daily accuracy chart. Margin error is in points.</p>' +
    table(['Game week', 'Graded / finals', 'Winner accuracy', 'Margin error', 'Brier score'], weeks, 'history-table', 'Season by week');
}

function renderReplay() {
  const era = Number(byId('replay-era').value);
  const replay = replayRecords.filter(row => Math.floor(row.season / 10) * 10 === era);
  const current = replay.find(row => row.season === state.replayYear) ?? replay.at(-1);
  const rows = replay.map(row => ({selected: row === current,
    cells:[number(row.season).replace(',', ''), number(row.games), fixed(row.brier, 3), fixed(row.log_loss, 3)]}));
  return '<p class="history-note">Men’s score-only Elo backtest. The archive covers the 1985–2019 regular seasons and may have incomplete coverage. Lower Brier scores indicate better probability forecasts.</p>' +
    '<div class="replay-bars" style="--columns:' + replay.length + '" role="group" aria-label="Brier score by season (zero baseline)">' +
    replay.map(row => '<button class="replay-bar" type="button" data-year="' + row.season + '" aria-pressed="' + (row === current) +
      '" aria-label="' + row.season + ' · Brier ' + fixed(row.brier, 3) + '"><span style="--bar-height:' + row.brier / .25 * 100 + '%"></span>' + row.season + '</button>').join('') +
    '</div><p class="replay-readout" aria-live="polite">' + current.season + ' season · ' + number(current.games) +
    ' games · Brier ' + fixed(current.brier, 3) + '</p>' +
    '<details><summary>View season values</summary>' + table(['Season ending', 'Games', 'Brier score', 'Log loss'], rows, '', 'Historical replay by season') + '</details>';
}

function renderHistory() {
  byId('era-control').hidden = state.history !== 'replay';
  document.querySelectorAll('[data-history]').forEach(button => {
    button.hidden = button.dataset.history === 'replay' && !replayRecords.length;
    button.setAttribute('aria-pressed', button.dataset.history === state.history);
  });
  byId('history-content').innerHTML = state.history === 'weeks' ? renderWeeks() : renderReplay();
}

function renderMethods() {
  const sources = sourceNames[state.gender];
  const sourceLink = (name, label) => '<a href="' + escape(sourceUrl(name)) + '">' + label + '</a>';
  const links = [
    sourceLink(sources.archive, 'Pregame forecasts'),
    sourceLink(sources.primary, 'RETRO ratings and finals'),
    ...(state.gender === 'men' ? [
      sourceLink(sources.accuracy, 'Men’s accuracy report'),
      sourceLink(sources.replay, 'Historical replay')
    ] : [sourceLink(sources.finals, 'Women’s timestamped finals')])
  ];
  byId('method-content').innerHTML =
    '<p>Accuracy windows end at the most recent verified final in the selected edition. Coverage includes every verified D-I final in that window.</p>' +
    '<p>Accuracy uses archived pregame win probabilities and projected margins matched to verified finals by game ID, date, and team orientation. ' +
    'Men’s grades follow the published accuracy report. The women’s grades use timestamped pre-tip captures and Eastern game dates. ' +
    'Margin error is the average absolute difference between projected and actual point margins. Brier score measures the squared probability error, averaged across games.</p>' +
    '<p>Team trends use the current published ratings and verified D-I finals. Top matchups are ordered by the sum of the teams’ published RETRO ranks. ' +
    'Historical replay used a separate score-only Elo model with season-to-season carryover.</p>' +
    '<p>Sources · ' + links.join(' · ') +
    ' · <a href="https://digitalcommons.usf.edu/robertson_and_fresh/175/">Photo courtesy of USF Libraries</a></p>';
}

function renderEdition() {
  stats = new Map(describeTeams(edition).map(row => [row.team.id, row]));
  byId('snapshot-date').textContent = formatDate(edition.last, longDate);
  const ledger = byId('forecast-ledger-link');
  ledger.hidden = false;
  const link = ledger.querySelector('a');
  link.href = 'retro-forecast-ledger.html?gender=' + state.gender;
  link.textContent = 'Forecast Ledger';
  const dates = [...edition.forecasts.keys()].sort().reverse();
  setOptions('forecast-date', dates.map(day => [day, formatDate(day, choiceDate)]));
  const conferenceList = [...new Set([...edition.teams.values()].map(team => team.conf).filter(Boolean))].sort(naturalOrder);
  const metric = new URLSearchParams(location.search).get('metric');
  if (Object.hasOwn(teamMetrics, metric)) byId('metric').value = metric;
  setOptions('conference', [['all', 'All conferences'], ...conferenceList.map(conference => [conference, conference])]);
  const teams = [...edition.teams.values()];
  const names = [...teams].sort((a, b) => naturalOrder(a.name, b.name)).map(team => [team.id, team.name]);
  setOptions('team-a', names, teams[0].id);
  setOptions('team-b', names, teams[1].id);
  byId('teams-caption').textContent = number(teams.length) + ' ranked programs · Ratings through ' + formatDate(edition.asOf);
  renderAccuracy();
  renderForecasts();
  renderLeaders();
  renderComparison();
  renderHistory();
  renderMethods();
}

function openWeek(week) {
  selectedWeek = week;
  const select = byId('period');
  select.querySelector('[value="week"]')?.remove();
  select.add(new Option('Week of ' + formatDate(week), 'week', true, true));
  renderAccuracy();
  renderHistory();
  byId('chart-metric').focus({preventScroll:true});
  byId('accuracy').scrollIntoView({behavior:'instant', block:'start'});
}

function bindControls() {
  document.querySelectorAll('.navigation a').forEach(link => link.addEventListener('click', () => {
    document.querySelector('.navigation [aria-current]')?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
  }));
  for (const id of ['period', 'chart-metric', 'prior']) byId(id).addEventListener('change', () => {
    renderAccuracy();
    if (id === 'period') renderHistory();
  });
  for (const id of ['forecast-date', 'forecast-sort']) byId(id).addEventListener('change', () => {
    state.allForecasts = false;
    renderForecasts();
  });
  for (const id of ['conference', 'metric']) byId(id).addEventListener('change', () => {
    if (id === 'metric') {
      const url = new URL(location.href);
      url.searchParams.set('metric', byId('metric').value);
      history.replaceState(null, '', url);
    }
    state.allLeaders = false;
    renderLeaders();
  });
  for (const id of ['team-a', 'team-b']) byId(id).addEventListener('change', renderComparison);
  byId('forecast-footer').addEventListener('click', event => {
    if (event.target.id !== 'all-forecasts') return;
    state.allForecasts = !state.allForecasts;
    if (!state.allForecasts && byId('forecast-footer').getBoundingClientRect().top > window.innerHeight) {
      byId('forecasts').scrollIntoView({behavior:'instant', block:'start'});
    }
    renderForecasts(false);
  });
  byId('leaders-footer').addEventListener('click', event => {
    if (event.target.id !== 'all-leaders') return;
    state.allLeaders = !state.allLeaders;
    renderLeaders(false);
  });
  byId('history-views').addEventListener('click', event => {
    if (!event.target.dataset.history) return;
    state.history = event.target.dataset.history;
    renderHistory();
  });
  byId('replay-era').addEventListener('change', () => {
    state.replayYear = null;
    renderHistory();
  });
  byId('history-content').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.week) openWeek(button.dataset.week);
    if (button?.dataset.year) {
      const tableOpen = byId('history-content').querySelector('details')?.open;
      state.replayYear = Number(button.dataset.year);
      renderHistory();
      byId('history-content').querySelector('details').open = Boolean(tableOpen);
      document.querySelector('[data-year="' + state.replayYear + '"]')?.focus();
    }
  });
}

try {
  const loaded = await loadEdition(state.gender);
  edition = indexEdition(loaded.edition);
  replayRecords = loaded.replay;
  byId('desk').hidden = false;
  renderEdition();
  bindControls();
  byId('loading').hidden = true;
  if (location.hash && document.getElementById(location.hash.slice(1))) {
    document.getElementById(location.hash.slice(1)).scrollIntoView({behavior:'instant'});
  }
} catch (error) {
  byId('desk').hidden = true;
  byId('loading').textContent = 'The RETRO archive could not be opened. Reload the page to try again.';
  console.error(error);
}
