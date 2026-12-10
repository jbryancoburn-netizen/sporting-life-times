/* Schedule summaries for the newspaper's RETRO cards. */
(() => {
'use strict';
const zone = 'America/New_York';
const day = new Intl.DateTimeFormat('sv-SE', {timeZone: zone});
const label = new Intl.DateTimeFormat('en-US', {timeZone: zone, month: 'short', day: 'numeric'});
const tip = new Intl.DateTimeFormat('en-US', {timeZone: zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short'});
const dayOf = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : day.format(new Date(value));
const scoreValid = value => value != null && value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0;
const excluded = game => game.exhibition === true || game.exhibition_canceled === true ||
 /exhibition|scrimmage|preseason|cancel|postpon/i.test([
   game.classification, game.name, game.status?.type?.name, game.status?.type?.state,
   typeof game.status === 'string' ? game.status : ''
 ].join(' '));
const read = async path => {
 try {
  const response = await fetch('data/' + path, {signal: AbortSignal.timeout(12000)});
  return response.ok ? await response.json() : null;
 } catch { return null; }
};
const pending = new Map();
const detailedId = value => {
 const id = String(value || '').replace(/^espn:/, '');
 return /^(?:ncaa:)?\d{1,12}$/.test(id) ? id : '';
};
const localTime = value => typeof value === 'string' && /T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(value) && Number.isFinite(Date.parse(value));
const unconfirmedClock = value => /(?:^|[\W_])(?:TBA|TBD)(?=$|[\W_])|\b(?:to be (?:announced|determined)|unconfirmed)\b/i.test(value || '');
function scheduledClock(game, scoreboard=false) {
 const date = game.date || '';
 if (!localTime(date)) return null;
 const competition = game.competitions?.[0];
 const status = game.status?.type || {};
 const text = [status.name, status.description, status.detail, status.shortDetail].filter(Boolean).join(' ');
 if (game.official_time_tba === true || unconfirmedClock(game.official_time) || unconfirmedClock(text) ||
     [competition?.timeValid, competition?.dateValid, game.timeValid, game.dateValid].includes(false)) return null;
 if (game.official_time_tba === false || game.official_tipoff_verified === true || competition?.timeValid === true ||
     game.timeValid === true || /\b\d{1,2}:\d{2}\s*[AP]\.?M\.?\b/i.test(text)) return date;
 // An unqualified provider timestamp is usable only outside the feed's date-only placeholders.
 // School-only synthetic rows may use noon as a sentinel; require explicit confirmation.
 if (scoreboard || !detailedId(game.id) || !date.endsWith('Z') ||
     /T(?:00:00|04:00|05:00)(?::00(?:\.0+)?)?Z$/i.test(date)) return null;
 return date;
}
function espnMatch(events, date, away, home) {
 if (!/^\d+$/.test(away || '') || !/^\d+$/.test(home || '') || away === home) return null;
 const matches = (events || []).filter(event => {
  if (!/^\d+$/.test(String(event.id || '')) || !localTime(event.date) || dayOf(event.date) !== date || excluded(event)) return false;
  const sides = event.competitions?.[0]?.competitors;
  return sides?.length === 2 && sides.some(t => t.homeAway === 'away' && String(t.team?.id ?? t.id) === away) &&
    sides.some(t => t.homeAway === 'home' && String(t.team?.id ?? t.id) === home);
 });
 return matches.length === 1 ? matches[0] : null;
}
const dateBoards = new Map();
function scoreboardFor(gender, date) {
 const key = gender + ':' + date;
 if (!dateBoards.has(key)) {
  const sport = gender === 'women' ? 'womens-college-basketball' : 'mens-college-basketball';
  const params = new URLSearchParams({groups:'50',limit:'365',dates:date.replaceAll('-', '')});
  const url = 'https://site.api.espn.com/apis/site/v2/sports/basketball/' + sport + '/scoreboard?' + params;
  dateBoards.set(key, fetch(url,{signal:AbortSignal.timeout(4500)})
   .then(async response => response.ok ? (await response.json()).events : null)
   .catch(() => null));
 }
 return dateBoards.get(key);
}
const ledgerHref = (gender, date, id) => 'ncaam-slate.html?' + new URLSearchParams(id ?
 {gender,date,game:id} : {gender,date});
if (typeof module === 'object' && module.exports) {
 module.exports = {scheduledClock, espnMatch, detailedId, dayOf, ledgerHref};
 return;
}
function element(tag, className, text) {
 const item = document.createElement(tag);
 item.className = className;
 item.textContent = text;
 return item;
}
function formLights(recent) {
 const lights = element('span', 'cbb-ranking-form__lights', '');
 lights.setAttribute('role', 'group');
 lights.setAttribute('aria-label', 'Last five completed games, oldest first');
 for (let i = recent.length; i < 5; i++) {
  const light = element('span', 'cbb-ranking-form__light', '');
  light.setAttribute('aria-hidden', 'true');
  lights.append(light);
 }
 for (const game of recent) {
  const light = element(game.href ? 'a' : 'span',
   'cbb-ranking-form__light cbb-ranking-form__light--' + game.kind, '');
  const result = game.kind === 'win' ? 'Win' : 'Loss';
  const description = [result, game.location, game.opponent, game.scoreline.slice(2), game.dateLabel].join(' ');
  light.title = description;
  light.setAttribute('aria-label', description);
  if (game.href) light.href = game.href;
  else light.setAttribute('role', 'img');
  lights.append(light);
 }
 return lights;
}
function paintQuadrants(group, game, snapshot) {
 const {gender, teamId, school, opponentId, opponent, venue} = game;
 const net = window.SLTCBBNet;
 if (!snapshot || !net) return;
 const entries = [
  [school, net.quadrant(gender, snapshot.byTeam.get(opponentId)?.rank, venue)],
  [opponent, net.quadrant(gender, snapshot.byTeam.get(teamId)?.rank, net.reverse(venue))]
 ];
 const labels = entries.filter(([name, q]) => name && q);
 const signature = JSON.stringify(labels);
 if (group.dataset.quadrants === signature) return;
 group.dataset.quadrants = signature;
 group.replaceChildren(...labels.map(([name, q]) =>
  element('span', 'cbb-net-game cbb-net-q' + q, 'Q' + q + ' for ' + name)));
}
function gameSlips(last, next, snapshot, quadrantGroups, stableQuadrantRows = false) {
 const slips = element('span', 'cbb-ranking-games', '');
 for (const [title, game, empty] of [
  ['Last game', last, 'No final available'],
  ['Next game', next, 'No upcoming game listed']
 ]) {
  const slip = element(game?.href ? 'a' : 'span', 'cbb-ranking-game', '');
  if (game?.href) {
   slip.href = game.href;
   if (game.ledgerOnly) slip.title = 'View games on the Daily Ledger; exact Gamefile not yet available';
  }
  slip.append(element('span', 'cbb-ranking-game__label', title));
  if (game) {
   slip.classList.add('cbb-ranking-game--' + game.kind);
   const opponent = element('span', 'cbb-ranking-game__opponent', game.location + ' ' + game.opponent);
   if (game.retroRank) {
    const rank = element('span', 'cbb-ranking-game__opponent-rank', ' #' + game.retroRank);
    rank.title = 'Current RETRO rank';
    opponent.append(rank);
   }
   let quadrantRow;
   if (stableQuadrantRows) opponent.title = opponent.textContent;
   if (quadrantGroups) {
    const group = element('span', 'cbb-ranking-game__quadrants', '');
    paintQuadrants(group, game, snapshot);
    quadrantGroups.set(group, game);
    if (stableQuadrantRows) quadrantRow = group;
    else opponent.append(group);
   }
   slip.append(opponent);
   const detail = element('span', 'cbb-ranking-game__detail', '');
   if (game.scoreline) detail.append(element('span', 'cbb-ranking-game__score', game.scoreline));
   const date = element('time', '', game.dateLabel);
   date.dateTime = game.day;
   detail.append(date);
   if (game.tipoff) detail.append(element('span', 'cbb-ranking-game__tip', game.tipoff));
   if (game.ledgerOnly) detail.append(element('span', 'cbb-ranking-game__tip', 'Daily Ledger'));
   slip.append(detail);
   if (quadrantRow) slip.append(quadrantRow);
  } else {
   slip.append(element('span', 'cbb-ranking-game__empty', empty));
  }
  slips.append(slip);
 }
 return slips;
}
function attach(root, gender, retro, directory) {
 const women = gender === 'women';
 const nodes = [...root.querySelectorAll('[data-ranking-games]')];
 if (!nodes.length) return;
 const names = new Map(retro.rankings.map(team => [String(team.team_id), team.team]));
 const ranks = new Map([...retro.rankings].sort((a, b) => b.elo - a.elo)
  .map((team, index) => [String(team.team_id), index + 1]));
 const ranksByEspnId = new Map();
 const ncaaIds = new Map();
 const net = window.SLTCBBNet;
 const netSnapshot = net?.load(gender,retro);
 const quadrantGroups = new Map();
 let currentSnapshot;
 if (net) net.watch?.(gender, snapshot => {
  currentSnapshot = snapshot;
  for (const [group, game] of quadrantGroups) paintQuadrants(group, game, snapshot);
 });
 const games = new Map();
 const add = (id, game) => {
  if (!games.has(id)) games.set(id, []);
  games.get(id).push(game);
 };
 const addFinal = game => {
  if (excluded(game) || !scoreValid(game.home_score) || !scoreValid(game.away_score)) return;
  const home = String(game.home_id), away = String(game.away_id);
  add(home, {...game, opponent: game.away_name || names.get(away), opponentId: away,
   venue: game.site_verified===true&&typeof game.neutral==='boolean'?(game.neutral?'neutral':'home'):null, location: 'vs.',
   score: Number(game.home_score), other: Number(game.away_score), completed: true});
  add(away, {...game, opponent: game.home_name || names.get(home), opponentId: home,
   venue: game.site_verified===true&&typeof game.neutral==='boolean'?(game.neutral?'neutral':'away'):null, location: game.neutral ? 'vs.' : 'at',
   score: Number(game.away_score), other: Number(game.home_score), completed: true});
 };
 (retro.events || []).forEach(addFinal);
 const shared = women
  ? Promise.all([read('ncaaw-schedules-2026-27.json'), read('ncaaw-2026-27-games.json')]).then(([schedule, league]) => {
    for (const game of league?.finals || []) addFinal(game);
    return schedule?.teams;
   })
  : Promise.all([directory || read('ncaam-2026-27-espn-team-crosswalk.json'), read('mbb-non-di-verified-finals-2026-27.json')]).then(([cross, outside]) => {
    for (const game of outside?.games || []) {
     if (!game.verified || game.classification !== 'regular-season' || !scoreValid(game.team_score) || !scoreValid(game.opponent_score)) continue;
     add(String(game.division_i_ncaa_id), {...game, date: game.event_date || game.date, opponent: game.opponent_name,
      location: !game.neutral && game.division_i_espn_id === game.away_espn_id ? 'at' : 'vs.',
      score: Number(game.team_score), other: Number(game.opponent_score), completed: true});
    }
    const espnIds = new Map((cross?.teams || []).map(team => [String(team.id), String(team.espn_id || '')]));
    for (const [id, espnId] of espnIds) {
     if (espnId && ranks.has(id)) {
      ranksByEspnId.set(espnId, ranks.get(id));
      ncaaIds.set(espnId,id);
     }
    }
    return espnIds;
   });
 const jobs = new Map();
 async function schoolGames(id) {
  const index = await shared;
  if (women) return (index?.[id]?.games || []).map(game => {
   const away = String(game.away_id) === id;
   return {...game, location: game.site === 'away' ? 'at' : 'vs.',
    opponentId: String(game.opponent_id ?? (away ? game.home_id : game.away_id)),
    venue: game.neutral===true?'neutral':game.site,
    retroRank: ranks.get(String(game.opponent_id ?? (away ? game.home_id : game.away_id))),
    espnAway: String(game.away_id ?? ''), espnHome: String(game.home_id ?? ''),
    score: away ? game.away_score : game.home_score, other: away ? game.home_score : game.away_score};
  });
  const espn = index.get(id);
  if (!/^\d+$/.test(espn || '')) return [];
  if (!pending.has(espn)) {
   pending.set(espn, read('mbb-schedules-2026-27/' + espn + '.json'));
  }
  const schedule = await pending.get(espn);
  if (!schedule) pending.delete(espn);
  return (schedule?.events || []).map(game => {
   const competition = game.competitions?.[0];
   const teams = competition?.competitors || [];
   const self = teams.find(team => String(team.team?.id) === espn);
   const opponent = teams.find(team => team !== self);
   return {...game, opponent: opponent?.team?.displayName || game.name,
    retroRank: ranksByEspnId.get(String(opponent?.team?.id)),
    opponentId: ncaaIds.get(String(opponent?.team?.id)),
    venue: game.neutralSite || competition?.neutralSite ? 'neutral' : self?.homeAway,
    location: self?.homeAway === 'away' && !game.neutralSite && !competition?.neutralSite ? 'at' : 'vs.',
    espnAway: String(teams.find(t => t.homeAway === 'away')?.team?.id ?? ''),
    espnHome: String(teams.find(t => t.homeAway === 'home')?.team?.id ?? ''),
    completed: game.status?.type?.completed === true || game.status?.type?.state === 'post',
    active: game.status?.type?.state === 'in',
    score: self?.score, other: opponent?.score};
  });
 }
 async function summarize(id, showForm) {
  const calendar = await schoolGames(id);
  const today = day.format(new Date());
  const fixtures = [...(games.get(id) || []), ...calendar].filter(game =>
   game.opponent && game.date && Number.isFinite(Date.parse(game.date)) &&
   dayOf(game.date) >= '2026-11-01' && !excluded(game));
  const finals = fixtures.filter(game => game.completed && scoreValid(game.score) && scoreValid(game.other) &&
    Number(game.score) !== Number(game.other) && dayOf(game.date) <= today);
  finals.sort((a, b) => dayOf(b.date).localeCompare(dayOf(a.date)) || Date.parse(b.date) - Date.parse(a.date));
  const finishedDates = new Set(finals.map(game => dayOf(game.date)));
  const upcoming = calendar.filter(game => fixtures.includes(game) && !game.completed && !game.active && dayOf(game.date) >= today &&
   !finishedDates.has(dayOf(game.date)) && (!scheduledClock(game) || Date.parse(game.date) > Date.now()));
  const sortClock = game => scheduledClock(game) ? Date.parse(game.date) : Infinity;
  upcoming.sort((a, b) => dayOf(a.date).localeCompare(dayOf(b.date)) ||
   (sortClock(a) === sortClock(b) ? 0 : sortClock(a) < sortClock(b) ? -1 : 1));
  const describe = game => {
   const date = dayOf(game.date);
   const gameId = detailedId(game.retro_verified_final || game.id);
   const href = gameId ? ledgerHref(gender,date,gameId) : '';
   return {href,
   location: game.location, opponent: game.opponent, day: dayOf(game.date),
   venue: game.venue, gender, teamId: id, school: names.get(id), opponentId: game.opponentId,
   dateLabel: label.format(new Date(date + 'T12:00:00Z'))
   };
  };
  // A bracketed MTE guarantees games before opponents are assigned in the feed.
  // Keep those slots visible without inventing opponents, tipoffs, or game IDs.
  const playersEra8 = new Set(['Houston', 'Rutgers', 'Florida', 'Notre Dame',
    'Kansas', 'UNLV', 'Auburn', 'West Virginia']);
  const school = names.get(id) || '';
  const eventStart = '2026-11-17', eventEnd = '2026-11-19';
  const last = finals[0];
  let next = upcoming[0];
  if (!women && playersEra8.has(school) && today >= eventStart && today <= eventEnd) {
   const played = new Set(finals.filter(g => dayOf(g.date) >= eventStart && dayOf(g.date) <= eventEnd)
    .map(g => dayOf(g.date)));
   const nextSlot = [eventStart, '2026-11-18', eventEnd]
    .find(d => d >= today && !played.has(d));
   if (nextSlot && (!next || dayOf(next.date) > nextSlot)) {
    next = {date: nextSlot + 'T12:00:00Z', opponent: 'TBD · Players Era 8',
      location: 'vs.', official_time_tba: true, completed: false};
   }
  }
  let nextSlip = null;
  if (next) {
   const desc = describe(next);
   let exactId = detailedId(next.id);
   let clock = scheduledClock(next);
   const exactPair = /^\d+$/.test(next.espnAway || '') && /^\d+$/.test(next.espnHome || '') && next.espnAway !== next.espnHome;
   if (exactPair && (!exactId || !clock)) {
    const match = espnMatch(await scoreboardFor(gender,desc.day),desc.day,next.espnAway,next.espnHome);
    if (match) {
     exactId = detailedId(match.id);
     clock ||= scheduledClock(match,true);
    }
   }
   nextSlip = {...desc, kind:'next', retroRank:next.retroRank,
    tipoff:clock ? tip.format(new Date(clock)) : 'Tipoff TBD',
    href:exactId ? ledgerHref(gender,desc.day,exactId) : exactPair ? ledgerHref(gender,desc.day,'') : '',
    ledgerOnly:!exactId && exactPair};
  }
  const result = game => {
   const won = Number(game.score) > Number(game.other);
   return {...describe(game), kind: won ? 'win' : 'loss',
    scoreline: (won ? 'W ' : 'L ') + game.score + '–' + game.other};
  };
  const recent = [];
  if (showForm) {
   // The same final can appear in the RETRO ledger, verified finals and the team schedule.
   const seenIds = new Set();
   const seenResults = new Set();
   for (const game of finals) {
    const info = result(game);
    const scoreKey = info.day + '|' + info.scoreline;
    const duplicate = (info.href && seenIds.has(info.href)) || seenResults.has(scoreKey);
    if (info.href) seenIds.add(info.href);
    seenResults.add(scoreKey);
    if (duplicate) continue;
    recent.push(info);
    if (recent.length === 5) break;
   }
  }
  return [
   last && result(last),
   nextSlip,
   showForm ? recent.reverse() : null
  ];
 }
 const fill = async node => {
  const id = node.dataset.rankingGames;
  if (!jobs.has(id)) jobs.set(id, summarize(id, node.hasAttribute('data-ranking-form')));
  const [[last, next, recent], snapshot] = await Promise.all([jobs.get(id), netSnapshot]);
  if (!node.isConnected) return;
  node.replaceChildren(gameSlips(last, next, currentSnapshot || snapshot, net ? quadrantGroups : null,
   node.classList.contains('rank-scoreline-games')));
  const form = recent && node.closest('tr')?.querySelector('[data-recent-results]');
  if (form) form.replaceChildren(formLights(recent));
 };
 if (typeof IntersectionObserver !== 'function') {
  nodes.forEach(fill);
  return;
 }
 const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
   if (!entry.isIntersecting) continue;
   observer.unobserve(entry.target);
   fill(entry.target);
  }
 }, {rootMargin: '160px'});
 nodes.forEach(node => observer.observe(node));
}
window.SLTRankingGames = {attach, gameSlips};
})();
