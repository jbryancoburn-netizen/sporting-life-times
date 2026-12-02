import {gameKey} from './metrics.js';

export const sourceNames = {
  men: {
    primary: 'ncaam-2026-27-retro-primary.json',
    archive: 'retro-pregame-archive-2026-27.json',
    accuracy: 'retro-spread-accuracy-2026-27.json',
    cancellations: 'mbb-cancelled-fixtures-2026-27.json',
    replay: 'ncaam-long-history-elo-backtest.json'
  },
  women: {
    primary: 'ncaaw-2026-27-retro-primary.json',
    archive: 'ncaaw-retro-pregame-archive-2026-27.json',
    finals: 'ncaaw-2026-27-verified-games.json'
  }
};

export const sourceUrl = name => new URL('../data/' + name, import.meta.url);
const easternDate = new Intl.DateTimeFormat('en-CA', {
  timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'
});
const eventId = row => String(row.id).replace(/^espn:/, '');
const numericDate = text => Date.parse(text);

function gameDate(text) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (!Number.isFinite(numericDate(text))) return null;
  const parts = Object.fromEntries(easternDate.formatToParts(new Date(text)).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function frozenBeforeGame(row) {
  const {captured_at_utc: captured, tipoff_at_utc: tip} = row;
  if (captured && tip) return numericDate(captured) < numericDate(tip) && gameDate(tip) === row.date;
  if (captured) {
    const date = gameDate(captured);
    return Boolean(date && date < row.date);
  }
  return Boolean(row.historical_snapshot_as_of && row.historical_snapshot_as_of < row.date);
}

export function normalizeEdition(gender, feeds) {
  const {primary, archive, cancellations, accuracy, finals: womenFinals} = feeds;
  const men = gender === 'men';
  const teams = primary.rankings.map((team, index) => ({
    id: String(team.team_id), name: team.team, conf: team.conference,
    elo: team.elo, delta: team.daily_change, rank: team.rank ?? index + 1
  }));
  const members = new Set(teams.map(team => team.id));
  const cancelled = new Set((cancellations?.games ?? []).map(eventId));
  const validTeams = (home, away) => home !== away && members.has(home) && members.has(away);
  const finals = new Map();
  for (const row of (men ? primary.events : womenFinals.games)) {
    const date = gameDate(row.date), id = eventId(row);
    const home = String(row.home_id), away = String(row.away_id);
    if (!date || cancelled.has(id) || !validTeams(home, away) ||
        !Number.isFinite(row.home_score) || !Number.isFinite(row.away_score) || row.home_score === row.away_score) continue;
    finals.set(gameKey(date, id), [date, id, home, away, row.home_score, row.away_score]);
  }

  const grades = new Map((accuracy?.games ?? []).map(row => [gameKey(row.date, eventId(row)), row]));
  const forecasts = new Map();
  for (const row of archive.predictions) {
    const date = gameDate(row.date), id = eventId(row);
    const home = String(row.home_id), away = String(row.away_id);
    const probability = row.home_win_probability, margin = row.projected_home_margin;
    if (!date || cancelled.has(id) || !validTeams(home, away) || !frozenBeforeGame(row) ||
        !Number.isFinite(probability) || probability < 0 || probability > 1 || !Number.isFinite(margin)) continue;
    const key = gameKey(date, id);
    if (forecasts.has(key)) continue;

    const final = finals.get(key);
    const sameOrientation = final?.[2] === home && final?.[3] === away;
    const grade = grades.get(key);
    const matchesOfficialGrade = grade &&
      String(grade.home_id) === home && String(grade.away_id) === away &&
      grade.predicted_home_win_probability === probability && grade.predicted_home_margin === margin &&
      grade.actual_home_margin === final?.[4] - final?.[5];
    forecasts.set(key, [date, id, home, away, probability, margin, row.tipoff_at_utc ?? null,
      row.venue_verification, sameOrientation && (!men || Boolean(matchesOfficialGrade))]);
  }

  if (!teams.length || !finals.size) throw new Error('Missing verified RETRO results for ' + gender);
  return {asOf:primary.as_of, teams, finals:[...finals.values()], forecasts:[...forecasts.values()]};
}

async function read(name) {
  const response = await fetch(sourceUrl(name), {cache:'no-cache'});
  if (!response.ok) throw new Error('RETRO feed unavailable: ' + name);
  return response.json();
}

export async function loadEdition(gender) {
  const files = Object.entries(sourceNames[gender]);
  const tasks = files.map(async ([key, name]) => {
    const feed = key === 'replay' ? await read(name).catch(() => null) : await read(name);
    if (key !== 'replay' && feed.season !== '2026-27') throw new Error('Unexpected RETRO season: ' + name);
    return [key, feed];
  });
  const feeds = Object.fromEntries(await Promise.all(tasks));
  return {edition:normalizeEdition(gender, feeds), replay:feeds.replay?.seasons ?? []};
}
