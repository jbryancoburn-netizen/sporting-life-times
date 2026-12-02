(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const period = byId('forecast-period');
  const measure = byId('forecast-measure');
  const gameDate = byId('forecast-game-date');
  const status = byId('forecast-status');
  const percent = value => value == null ? '—' : (100 * value).toFixed(1) + '%';
  const points = value => value == null ? '—' : value.toFixed(2) + ' pts';

  function node(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value ?? '—';
    return element;
  }

  function renderGames(data, names) {
    const games = (data.games || []).filter(game => game.date === gameDate.value);
    const teamName = id => names.get(String(id).replace(/^ncaa:/, '')) || String(id);
    byId('forecast-games').replaceChildren(...games.map(game => {
      const row = node('li', '');
      const label = teamName(game.away_id) + ' at ' + teamName(game.home_id);
      const match = /^espn:(\d+)$/.exec(game.id);
      if (match) {
        const link = node('a', label);
        link.href = 'ncaam-slate.html?' + new URLSearchParams({ gender: 'men', date: game.date, game: match[1] });
        row.append(link);
      } else {
        row.append(node('strong', label));
      }
      row.append(node('span', 'Home margin: forecast ' + points(game.predicted_home_margin)
        + ', actual ' + points(game.actual_home_margin)));
      return row;
    }));
    if (!games.length) byId('forecast-games').append(node('li', 'No scored forecasts on this date.'));
  }

  function render(data, names) {
    const dates = [...new Set([...Object.keys(data.by_date || {}), ...Object.keys(data.coverage_by_date || {})])].sort();
    const rows = (period.value === 'all' ? dates : dates.slice(-Number(period.value))).map(date => ({
      date,
      games: data.by_date?.[date]?.games || 0,
      correct: data.by_date?.[date]?.correct_winners,
      winner: data.by_date?.[date]?.winner_accuracy,
      margin: data.by_date?.[date]?.margin_mae,
      finals: data.coverage_by_date?.[date]?.verified_finals,
      coverage: data.coverage_by_date?.[date]?.coverage
    }));
    const sum = (items, value) => items.reduce((total, item) => total + value(item), 0);
    const scored = sum(rows, row => row.games);
    const winnerRows = rows.filter(row => Number.isFinite(row.correct));
    const marginRows = rows.filter(row => Number.isFinite(row.margin));
    const winnerCount = sum(winnerRows, row => row.games);
    const marginCount = sum(marginRows, row => row.games);
    const accuracy = winnerCount ? sum(winnerRows, row => row.correct) / winnerCount : null;
    const error = marginCount ? sum(marginRows, row => row.margin * row.games) / marginCount : null;
    const brierRows = rows.filter(row => Number.isFinite(data.by_date?.[row.date]?.brier));
    const brierCount = sum(brierRows, row => row.games);
    const brier = brierCount ? sum(brierRows, row => data.by_date[row.date].brier * row.games) / brierCount : null;
    const metrics = [['Games scored', scored], ['Winner accuracy', percent(accuracy)], ['Margin error', points(error)], ['Brier score', brier?.toFixed(4) || '—']];
    byId('forecast-metrics').replaceChildren(...metrics.map(([label, value]) => {
      const card = node('div', '');
      card.append(node('span', label), node('strong', value));
      return card;
    }));

    const accuracySelected = measure.value === 'winner_accuracy';
    byId('forecast-trend-heading').textContent = accuracySelected ? 'Daily winner accuracy' : 'Daily margin error';
    const key = accuracySelected ? 'winner' : 'margin';
    const max = accuracySelected ? 1 : Math.max(1, ...rows.map(row => row.margin || 0));
    byId('forecast-trend').replaceChildren(...rows.map(row => {
      const bar = node('div', '');
      const track = node('div', '');
      const fill = node('span', '');
      const value = row[key];
      fill.style.width = (value == null ? 0 : 100 * value / max) + '%';
      track.append(fill);
      bar.append(node('time', row.date.slice(5)), track, node('span', accuracySelected ? percent(value) : points(value)));
      return bar;
    }));

    byId('forecast-days').replaceChildren(...rows.slice().reverse().map(row => {
      const tr = node('tr', '');
      const date = node('th', row.date);
      date.scope = 'row';
      tr.append(date, ...[row.finals, row.games, percent(row.coverage), row.correct, percent(row.winner), points(row.margin)]
        .map(value => node('td', value)));
      return tr;
    }));
    const previous = gameDate.value;
    gameDate.replaceChildren(...rows.slice().reverse().map(row => {
      const option = node('option', row.date);
      option.value = row.date;
      return option;
    }));
    if (rows.some(row => row.date === previous)) gameDate.value = previous;
    renderGames(data, names);

    status.textContent = rows.length
      ? rows[0].date + ' through ' + rows.at(-1).date + ' · Last audit ' + (data.updated_at_utc || 'unavailable')
      : 'No dated forecasts are available.';
  }

  fetch('data/retro-spread-accuracy-2026-27.json', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error('Forecast feed unavailable');
      return response.json();
    })
    .then(async data => {
      const teams = await fetch('data/ncaam-2026-27-espn-team-crosswalk.json', { signal: AbortSignal.timeout(5000) })
        .then(response => response.ok ? response.json() : null).catch(() => null);
      const names = new Map((teams?.teams || []).map(team => [String(team.id).replace(/^ncaa:/, ''), team.name]));
      byId('forecast-archive-summary').textContent = 'Season archive · '
        + (data.archived_predictions ?? '—') + ' predictions · ' + (data.pending_finals ?? '—') + ' awaiting finals';
      byId('forecast-controls').hidden = false;
      byId('forecast-report').hidden = false;
      period.addEventListener('change', () => render(data, names));
      measure.addEventListener('change', () => render(data, names));
      gameDate.addEventListener('change', () => renderGames(data, names));
      render(data, names);
    })
    .catch(() => {
      status.textContent = 'Forecast accuracy data is unavailable.';
    });
})();
