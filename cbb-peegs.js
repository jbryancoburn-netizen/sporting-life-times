(() => {
  'use strict';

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
  const winPercent = (wins, games) => games ? (100 * wins / games).toFixed(1) + '%' : '—';
  const projectionColumns = ['Dec. 3 projected wins', 'Dec. 3 projected losses', 'Dec. 3 projected win %',
    'Live projected wins', 'Live projected losses', 'Live projected win %'];
  function projection(row) {
    const games = row.wins + row.losses + row.remaining;
    const wins = Math.round(row.wins + row.expected);
    return [wins, games - wins, winPercent(wins, games)];
  }
  function actual(row) {
    return [pair(row.wins, row.losses), winPercent(row.wins, row.wins + row.losses), row.remaining];
  }
  function scheduleTotal(row, scheduledRegularGames) {
    const confirmed = row.wins + row.losses + row.remaining;
    return row.regular === scheduledRegularGames ? confirmed :
      confirmed + ' confirmed (' + row.regular + ' of ' + scheduledRegularGames + ' regular-season)';
  }
  const teamHref = id => 'ncaam-team.html?team=' + encodeURIComponent(id);
  const dateFormat = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
  const eastern = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'});
  const key = (day, first, second) => [day, ...[String(first), String(second)].sort()].join('|');
  let entries, baseline, live, scoreboard = new Map();

  function records(dataset) {
    const rows = Object.fromEntries(Object.keys(dataset.teams).map(id =>
      [id, {wins: 0, losses: 0, expected: 0, remaining: 0, regular: 0}]));
    for (const game of dataset.games) {
      const home = rows[game.home], away = rows[game.away];
      if (!game.tournament) {
        home.regular++;
        away.regular++;
      }
      if (game.homeScore != null) {
        const homeWon = game.homeScore > game.awayScore;
        home[homeWon ? 'wins' : 'losses']++;
        away[homeWon ? 'losses' : 'wins']++;
      } else {
        home.remaining++;
        away.remaining++;
        home.expected += game.p;
        away.expected += 1 - game.p;
      }
    }
    return rows;
  }

  function aggregate(entry, records) {
    return entry.teams.reduce((total, pick) => {
      for (const key of Object.keys(total)) total[key] += records[pick.id][key];
      return total;
    }, {wins: 0, losses: 0, expected: 0, remaining: 0, regular: 0});
  }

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
      ...entry, i, frozen: aggregate(entry, frozen), current: aggregate(entry, current)
    })).sort((a, b) => (b.current.wins + b.current.expected) - (a.current.wins + a.current.expected));
    byId('standings').innerHTML = table(['Entry', 'Actual W–L', 'Actual win %', 'Confirmed games left', 'Live schedule total', ...projectionColumns],
      standings.map(row => [
        '<button type="button" data-owner="' + row.i + '">' + esc(row.name) + '</button>',
        ...actual(row.current), scheduleTotal(row.current, row.teams.reduce((sum, pick) => sum + pick.games, 0)),
        ...projection(row.frozen), ...projection(row.current)
      ]));
    const entry = entries[Number(owner.value)];
    const missing = entry.teams.filter(pick => {
      const row = current[pick.id];
      return row.regular !== pick.games;
    }).length;
    byId('roster').innerHTML = table(['School', 'Conference', 'Actual W–L', 'Actual win %', 'Confirmed games left', 'Live schedule total',
      ...projectionColumns],
      entry.teams.map(pick => [
        '<a href="' + teamHref(pick.id) + '">' + esc(baseline.teams[pick.id].name) + '</a>',
        esc(pick.conference), ...actual(current[pick.id]), scheduleTotal(current[pick.id], pick.games),
        ...projection(frozen[pick.id]), ...projection(current[pick.id])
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
