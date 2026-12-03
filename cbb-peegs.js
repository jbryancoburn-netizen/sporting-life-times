(() => {
  'use strict';

  // Keep realized wins/losses separate from remaining probabilities and schedule coverage.
  function records(dataset) {
    const rows = Object.fromEntries(Object.keys(dataset.teams).map(id =>
      [id, {wins: 0, losses: 0, expected: 0, modeled: 0, remaining: 0, regular: 0, tournament: 0}]));
    for (const game of dataset.games) {
      const home = rows[game.home], away = rows[game.away];
      const kind = game.tournament ? 'tournament' : 'regular';
      home[kind]++;
      away[kind]++;
      if (Number.isFinite(game.homeScore) && Number.isFinite(game.awayScore) && game.homeScore !== game.awayScore) {
        const homeWon = game.homeScore > game.awayScore;
        home[homeWon ? 'wins' : 'losses']++;
        away[homeWon ? 'losses' : 'wins']++;
      } else {
        home.remaining++;
        away.remaining++;
        if (!Number.isFinite(game.p) || game.p < 0 || game.p > 1) continue;
        home.modeled++;
        away.modeled++;
        home.expected += game.p;
        away.expected += 1 - game.p;
      }
    }
    return rows;
  }

  const fields = ['wins', 'losses', 'expected', 'modeled', 'remaining', 'planned', 'covered', 'regular', 'tournament'];
  const round = n => Math.round(n + 1e-9);

  function projectEntry(entry, source) {
    const schools = entry.teams.map(pick => {
      const row = source[pick.id];
      const planned = pick.games + row.tournament;
      const covered = row.wins + row.losses + row.modeled;
      return {...row, id: pick.id, planned, covered, excess: Math.max(0, row.regular - pick.games)};
    });
    const total = Object.fromEntries(fields.map(field =>
      [field, schools.reduce((sum, row) => sum + row[field], 0)]));
    total.excess = schools.reduce((sum, row) => sum + row.excess, 0);
    // Round the entry once, then distribute integer wins by largest remainder.
    // Each team's wins stay at floor/ceiling of its expected wins and add up to the entry.
    const allocations = schools.map(row => {
      const wins = Math.min(row.modeled, Math.floor(row.expected + 1e-9));
      return {row, wins, remainder: row.expected - wins};
    });
    const roundedWins = round(total.expected);
    const extra = roundedWins - allocations.reduce((sum, a) => sum + a.wins, 0);
    allocations.filter(a => a.wins < a.row.modeled)
      .sort((a, b) => Math.abs(b.remainder - a.remainder) < 1e-9
        ? a.row.id.localeCompare(b.row.id) : b.remainder - a.remainder)
      .slice(0, extra).forEach(a => { a.wins++; });

    const apply = (row, additionalWins) => ({
      ...row,
      projectedWins: row.wins + additionalWins,
      projectedLosses: row.losses + row.modeled - additionalWins,
      winPct: row.covered ? (row.wins + row.expected) / row.covered : null
    });
    return {
      schools: Object.fromEntries(allocations.map(({row, wins}) => [row.id, apply(row, wins)])),
      total: apply(total, roundedWins)
    };
  }

  const actualWinPct = ({wins, losses}) => wins + losses ? wins / (wins + losses) : null;

  function compareStandings(a, b) {
    // No results is not the same as a played record with zero wins.
    const left = a.current.total, right = b.current.total;
    const aPct = actualWinPct(left), bPct = actualWinPct(right);
    return (bPct ?? -1) - (aPct ?? -1)
      || right.wins - left.wins
      || left.losses - right.losses
      || a.name.localeCompare(b.name);
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {records, projectEntry, actualWinPct, compareStandings};
    return;
  }

  const byId = id => document.getElementById('peegs-' + id);
  const owner = byId('owner'), school = byId('school'), view = byId('view');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const get = async name => {
    const response = await fetch('data/' + name + '.json', {cache: 'no-store'});
    if (!response.ok) throw new Error('Could not load ' + name);
    return response.json();
  };
  const table = (headers, rows) => '<table><thead><tr>' + headers.map(text =>
    '<th scope="col">' + text + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(([head, ...cells]) => '<tr><th scope="row">' + head + '</th>' +
      cells.map(cell => '<td>' + cell + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  const pair = (wins, losses) => wins + '–' + losses;
  const percentage = value => value == null ? '—' : (value * 100).toFixed(1) + '%';
  function projected(row) {
    const percent = percentage(row.winPct);
    const coverage = row.excess ? row.excess + ' extra schedule ' + (row.excess === 1 ? 'listing' : 'listings') + ' to verify'
      : row.covered === row.planned ? row.planned + ' games'
      : row.covered + '/' + row.planned + ' modeled · ' + (row.planned - row.covered) + ' unprojected';
    const record = row.excess ? 'Schedule mismatch' : row.covered ? pair(row.projectedWins, row.projectedLosses) : '—';
    return '<strong class="peegs-projected">' + record + '</strong><small class="peegs-projection-note">' +
      (row.excess ? '' : percent + ' expected win rate · ') + coverage + '</small>';
  }
  const teamHref = id => 'ncaam-team.html?team=' + encodeURIComponent(id);
  const dateFormat = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
  const eastern = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'});
  const key = (day, first, second) => [day, ...[String(first), String(second)].sort()].join('|');
  let entries, baseline, live, scoreboard = new Map();

  function fillSchool() {
    school.replaceChildren(...entries[Number(owner.value)].teams.map(pick =>
      new Option(baseline.teams[pick.id].name, pick.id)));
  }

  function renderMatchups(dataset) {
    const homeSchool = school.value;
    byId('games').innerHTML = dataset.games.filter(game => [game.home, game.away].includes(homeSchool)).map(game => {
      const home = dataset.teams[game.home], away = dataset.teams[game.away];
      const current = dataset === live ? scoreboard.get(key(game.day, home.espn, away.espn)) : null;
      const phase = game.homeScore != null ? 'final' : current?.state === 'in' ? 'live' : 'upcoming';
      const team = (id, info, score) => {
        const colors = window.MBBLogos?.colorForESPN(info.espn);
        return {name: info.name, teamHref: teamHref(id), score,
          color: colors?.primary, secondaryColor: colors?.secondary,
          crest: window.MBBLogos?.byNCAA(id, 'small', info.name),
          retro: 'RETRO ' + info.elo.toFixed(1) + ' (#' + info.rank + ')'};
      };
      const awayScore = game.awayScore ?? current?.teams.find(t => String(t.id) === away.espn)?.score;
      const homeScore = game.homeScore ?? current?.teams.find(t => String(t.id) === home.espn)?.score;
      const forecast = game.p == null ? null : {
        team: game.p >= .5 ? home.name : away.name, probability: Math.max(game.p, 1 - game.p)
      };
      const bug = window.SLTBasketballScorebug.render({
        phase, compactFinal: true, leanLedger: true, suppressPress: true, suppressMonogram: true,
        status: phase === 'live' ? current.status : undefined, tipoff: game.time,
        forecast, home: team(game.home, home, homeScore), away: team(game.away, away, awayScore)
      });
      const pick = forecast && phase !== 'final' ?
        '<p>RETRO pick: ' + esc(forecast.team) + ' · ' + Math.round(forecast.probability * 100) + '%</p>' : '';
      return '<article><h3>' + dateFormat.format(new Date(game.day + 'T12:00Z')) +
        ' · ' + esc(game.tournament || home.conference) + '</h3>' + bug + pick + '</article>';
    }).join('') || '<p>No verified league matchups available.</p>';
  }

  function render() {
    const frozen = records(baseline), current = records(live);
    const standings = entries.map((entry, i) => ({
      ...entry, i, frozen: projectEntry(entry, frozen), current: projectEntry(entry, current)
    })).sort(compareStandings);
    byId('standings').innerHTML = table(['Entry', 'Actual W–L', 'Actual Win %', 'Confirmed games left', 'Dec. 3 projected W–L / Win %', 'Live projected W–L / Win %'],
      standings.map(row => [
        '<button type="button" data-owner="' + row.i + '">' + esc(row.name) + '</button>',
        pair(row.current.total.wins, row.current.total.losses), percentage(actualWinPct(row.current.total)),
        row.current.total.remaining,
        projected(row.frozen.total), projected(row.current.total)
      ]));
    const entry = standings.find(row => row.i === Number(owner.value));
    const missing = entry.teams.filter(pick => {
      const row = current[pick.id];
      return row.regular !== pick.games;
    }).length;
    byId('roster').innerHTML = table(['School', 'Conference', 'Actual W–L', 'Dec. 3 projected W–L / Win %', 'Live projected W–L / Win %'],
      entry.teams.map(pick => [
        '<a href="' + teamHref(pick.id) + '">' + esc(baseline.teams[pick.id].name) + '</a>',
        esc(pick.conference), pair(current[pick.id].wins, current[pick.id].losses),
        projected(entry.frozen.schools[pick.id]), projected(entry.current.schools[pick.id])
      ]));
    byId('status').textContent = 'Live RETRO data through ' + live.asOf + ' · 14 entries · 140 drafted schools' +
      (missing ? ' · ' + missing + ' schedule discrepancies for this entry' : '');
    renderMatchups(view.value === 'baseline' ? baseline : live);
  }

  async function refresh() {
    try {
      const [next, scores] = await Promise.all([
        get('cbb-peegs-live-2027'), get('mbb-live').catch(() => null)
      ]);
      live = next;
      if (scores) scoreboard = new Map(scores.games.filter(g => g.teams?.length === 2).map(g =>
        [key(eastern.format(new Date(g.date)), g.teams[0].id, g.teams[1].id), g]));
      render();
    } catch {
      byId('status').textContent = live
        ? 'Refresh unavailable. Showing the last loaded RETRO data through ' + live.asOf + '.'
        : 'Live standings unavailable. Please reload to try again.';
    }
  }

  async function start() {
    [entries, baseline] = await Promise.all([get('cbb-peegs-rosters-2027'), get('cbb-peegs-dec03-2027')]);
    await window.MBBLogos?.ready;
    owner.replaceChildren(...entries.map((entry, i) => new Option(entry.name, i)));
    fillSchool();
    owner.addEventListener('change', () => { fillSchool(); if (live) render(); });
    school.addEventListener('change', () => { if (live) renderMatchups(view.value === 'baseline' ? baseline : live); });
    view.addEventListener('change', () => { if (live) renderMatchups(view.value === 'baseline' ? baseline : live); });
    byId('standings').addEventListener('click', event => {
      const button = event.target.closest('button[data-owner]');
      if (!button) return;
      owner.value = button.dataset.owner;
      owner.dispatchEvent(new Event('change'));
      owner.focus();
    });
    await refresh();
    setInterval(refresh, 60000);
  }

  start().catch(() => { byId('status').textContent = 'The Champions League data could not be loaded.'; });
})();
