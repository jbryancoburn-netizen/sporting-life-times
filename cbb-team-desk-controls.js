/* Shared team-desk box scores and section navigation. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const teamName = entry => entry.team?.displayName || entry.team?.name || 'School';
  const chip = (label, value) => '<span class="desk-stat-pill"><span>' + esc(label) +
    '</span><strong>' + esc(value ?? '—') + '</strong></span>';
  const disclosure = (title, content, open = false) => content ?
    '<details class="desk-box-section"' + (open ? ' open' : '') + '><summary>' +
    esc(title) + '</summary><div class="desk-box-content">' + content + '</div></details>' : '';

  function sortValue(value) {
    const match = String(value ?? '').trim().match(/^(-?\d+(?:\.\d+)?)(?:([:-])(\d+)|%)?$/);
    if (!match) return null;
    const amount = Number(match[1]);
    return match[2] === ':' ? amount * 60 + Number(match[3]) : amount;
  }

  function playerLines(group, data, gender, eventId, teamId) {
    const section = group.statistics?.find(item => item.labels?.includes('PTS')) || group.statistics?.[0];
    const labels = section?.labels || [];
    const players = section?.athletes || [];
    if (!players.length) return '';
    const ranks = ['PTS', 'REB', 'AST', 'MIN', 'STL', 'BLK', 'TO', 'PF'];
    const sortColumns = ranks.flatMap(label => labels.includes(label) ? [labels.indexOf(label)] : []);
    const day = data.header?.competitions?.[0]?.date?.slice(0, 10) || '';
    const options = '<option value="">Box score order</option>' + sortColumns.map(index =>
      '<option value="' + index + '"' + (labels[index] === 'PTS' ? ' selected' : '') + '>' +
      esc(labels[index]) + '</option>').join('');
    const rows = players.map((player, index) => {
      const athlete = player.athlete;
      const name = athlete?.displayName || athlete?.shortName || 'Player';
      const href = window.SLTCBBPlayer?.href(athlete, data.header?.season?.year, gender, eventId, day, teamId);
      const playerName = href ? '<a href="' + esc(href) + '">' + esc(name) + '</a>' : esc(name);
      const pills = labels.map((label, col) => chip(label, player.stats?.[col])).join('');
      const values = labels.map((_, col) => player.didNotPlay ? null : sortValue(player.stats?.[col]));
      return '<li class="desk-box-player" data-order="' + index + '" data-values="' +
        esc(JSON.stringify(values)) + '"><strong>' + playerName + '</strong><div class="desk-stat-pills">' +
        (player.didNotPlay ? chip('Status', 'Did not play') : pills) + '</div></li>';
    }).join('');
    return disclosure(teamName(group) + ' players',
      '<div data-desk-player-group><label>Sort by <select data-desk-player-sort>' + options +
      '</select></label><label>Order <select data-desk-player-order><option value="desc">High to low</option>' +
      '<option value="asc">Low to high</option></select></label><ul>' + rows + '</ul></div>');
  }

  function sortPlayers(group) {
    const key = group.querySelector('[data-desk-player-sort]').value;
    const direction = group.querySelector('[data-desk-player-order]').value === 'asc' ? 1 : -1;
    const list = group.querySelector('ul');
    const players = [...list.children].map(node => ({
      node, order: Number(node.dataset.order), value: JSON.parse(node.dataset.values)[key] ?? null
    }));
    players.sort((a, b) => {
      if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null) || a.order - b.order;
      return direction * (a.value - b.value) || a.order - b.order;
    });
    list.append(...players.map(player => player.node));
  }

  function render(host, data, gender, eventId, teamId, extra = '') {
    const game = data.header?.competitions?.[0];
    const teams = game?.competitors || [];
    const regulation = gender === 'women' ? 4 : 2;
    const scores = teams.filter(team => team.linescores?.length).map(team =>
      '<div class="desk-box-player"><strong>' + esc(teamName(team)) + '</strong><div class="desk-stat-pills">' +
      team.linescores.map((score, i) => chip(i < regulation ? (regulation === 4 ? 'Q' : 'H') + (i + 1) :
        'OT ' + (i - regulation + 1), score?.displayValue ?? score?.value)).join('') +
      chip('Final', team.score?.displayValue ?? team.score?.value ?? team.score) + '</div></div>').join('');
    const teamStats = data.boxscore?.teams || [];
    const labels = [...new Set(teamStats.flatMap(team => (team.statistics || []).map(stat => stat.label || stat.name).filter(Boolean)))];
    const comparison = labels.map(label => '<div class="desk-box-player"><strong>' + esc(label) +
      '</strong><div class="desk-stat-pills">' + teamStats.map(team => {
        const stat = team.statistics?.find(item => (item.label || item.name) === label);
        return chip(team.team?.abbreviation || teamName(team), stat?.displayValue ?? stat?.value);
      }).join('') + '</div></div>').join('');
    const playerStats = (data.boxscore?.players || []).map(group => playerLines(group, data, gender, eventId, teamId)).join('');
    const content = disclosure('Scoring by period', scores, true) +
      disclosure('Team comparison', comparison) + playerStats + disclosure('Game details', extra);
    host.innerHTML = '<div class="desk-game-box">' + (content || '<p>Detailed statistics have not been published for this game.</p>') + '</div>';
    host.querySelectorAll('[data-desk-player-group]').forEach(group => {
      sortPlayers(group);
      group.addEventListener('change', () => sortPlayers(group));
    });
  }

  window.SLTTeamDeskBox = {render};
  const index = document.querySelector('.team-desk-index');
  if (!index) return;
  const jump = document.createElement('details');
  jump.className = 'desk-section-jump';
  jump.innerHTML = '<summary>Jump to section</summary><nav aria-label="Team page sections"></nav>';
  const menu = jump.querySelector('nav');
  const labels = [...index.querySelectorAll('a[href^="#"]')];
  for (const link of labels) menu.append(link.cloneNode(true));
  document.body.append(jump);
  jump.addEventListener('toggle', () => {
    if (!jump.open) return;
    for (const link of menu.querySelectorAll('a')) {
      link.hidden = !document.getElementById(link.hash.slice(1));
    }
  });
  menu.addEventListener('click', event => {
    if (event.target.closest('a')) {
      jump.open = false;
      jump.querySelector('summary').focus({preventScroll:true});
    }
  });
  document.addEventListener('click', event => {
    if (jump.open && !jump.contains(event.target)) jump.open = false;
  });
  jump.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      jump.open = false;
      jump.querySelector('summary').focus();
    }
  });
})();
