import fs from 'node:fs';
import '../mbb-retro.js';

const read = name => JSON.parse(fs.readFileSync('data/' + name + '.json', 'utf8'));
const model = read('ncaam-2026-27-retro-primary');
const owners = read('cbb-peegs-rosters-2027');
const crosswalk = read('ncaam-2026-27-espn-team-crosswalk').teams;
const ids = new Map(crosswalk.map(t => [String(t.espn_id), String(t.id)]));
const teams = Object.fromEntries(model.rankings.map(t => [t.team_id, {
  name: t.team, conference: t.conference, elo: t.elo, rank: t.rank
}]));
const rosterIds = new Set(owners.flatMap(owner => owner.teams.map(team => team.id)));
if (owners.length !== 14 || owners.some(owner => owner.teams.length !== 10) ||
    rosterIds.size !== 140 || [...rosterIds].some(id => !teams[id])) {
  throw new Error('Invalid Champions League draft');
}
// Published conference calendars resolve these missing or duplicate source rows.
// https://bigten.org/schedule.aspx?schedule=4389
// https://sfajacks.com/sports/mbball/schedule/
// https://bigten.org/schedule.aspx?schedule=17677
// https://12thman.com/sports/mens-basketball/schedule/season/2026-27
const official = [
  ['2026-12-07', 'Iowa', 'Indiana', '7:00 PM ET'],
  ['2027-01-30', 'Indiana', 'UCLA', '12:00 PM ET'],
  ['2027-02-02', 'Penn St.', 'Indiana', '6:00 PM ET'],
  ['2027-02-16', 'Indiana', 'Purdue', '7:00 PM ET'],
  ['2027-03-05', 'Purdue', 'Indiana', '8:00 PM ET'],
  ['2027-01-20', 'Penn St.', 'Purdue', '6:30 PM ET'],
  ['2027-01-12', 'Texas A&M', 'Arkansas', '7:00 PM ET'],
  ['2027-03-03', 'Kentucky', 'Texas A&M', '7:00 PM ET']
];
const fixtures = new Map();
const conflicts = new Set();
const keyFor = (day, home, away) => [day, ...[home, away].sort()].join('|');
function eligible(day, home, away, tournament = false) {
  return teams[home]?.conference && teams[home].conference === teams[away]?.conference &&
    (rosterIds.has(home) || rosterIds.has(away)) &&
    day >= '2026-11-02' && day <= (tournament ? '2027-03-14' : '2027-03-07') &&
    !globalThis.MBB_RETRO.isNonconferenceGame(day, home, away);
}

for (const file of fs.readdirSync('data/mbb-schedules-2026-27').filter(name => /^\d+\.json$/.test(name))) {
  const {events = []} = read('mbb-schedules-2026-27/' + file.slice(0, -5));
  for (const event of events) {
    const competition = event.competitions?.[0];
    const side = role => competition?.competitors?.find(t => t.homeAway === role);
    const homeTeam = side('home')?.team;
    const awayTeam = side('away')?.team;
    const home = ids.get(String(homeTeam?.id));
    const away = ids.get(String(awayTeam?.id));
    const day = event.date?.slice(0, 10);
    if (!eligible(day, home, away)) continue;
    const key = keyFor(day, home, away);
    const conference = event.conferenceGame ?? competition.conferenceCompetition;
    const neutral = event.neutralSite || competition.neutralSite;
    if (conference === false || neutral || /cancel|postpon/i.test(event.status?.type?.name || '') ||
        /tournament|championship/i.test(event.season_type || event.event_type || '')) continue;
    if (day === '2027-02-20' && [home, away].map(id => teams[id].name).sort().join('|') === 'Nicholls|SFA') continue;
    if (conference !== true && (day < '2026-12-01' || !event.official_source)) continue;
    for (const [id, source] of [[home, homeTeam], [away, awayTeam]]) {
      teams[id].logo ||= source.logo;
      teams[id].espn ||= String(source.id);
    }
    const prior = fixtures.get(key);
    if (prior && prior.home !== home) conflicts.add(key);
    const verified = event.site_verified === true;
    if (!prior || (verified && !prior.verified)) {
      fixtures.set(key, {day, home, away, verified, time: event.official_time || ''});
    }
  }
}
for (const key of conflicts) fixtures.delete(key);
const byName = new Map(Object.entries(teams).map(([id, team]) => [team.name, id]));
for (const [day, host, visitor, time] of official) {
  const home = byName.get(host), away = byName.get(visitor);
  if (!eligible(day, home, away)) throw new Error('Invalid official fixture: ' + host + ' / ' + visitor);
  const key = keyFor(day, home, away);
  fixtures.set(key, {day, home, away, time, verified: true});
}
for (const bracket of read('mbb-retro-live-finals').conference_tournaments ?? []) {
  const {day, home, away, time, tournament, verified} = bracket;
  if (!eligible(day, home, away, true)) continue;
  fixtures.set(keyFor(day, home, away), {day, home, away, time, tournament, verified});
}
for (const event of model.events) {
  const {date: day, home_id: home, away_id: away, home_score: homeScore, away_score: awayScore} = event;
  const key = keyFor(day, home, away);
  const bracket = fixtures.get(key)?.tournament;
  if (!eligible(day, home, away, Boolean(bracket))) continue;
  fixtures.delete(key);
  if ((bracket || event.conference_game === true) && homeScore !== awayScore) {
    fixtures.set(key, {day, home, away, homeScore, awayScore, ...(bracket && {tournament: bracket})});
  }
}

const games = [...fixtures.values()].sort((a, b) => a.day.localeCompare(b.day));
for (const game of games) {
  if (game.homeScore != null) continue;
  const edge = game.verified ? model.parameters.home_edge : 0;
  game.p = 1 / (1 + 10 ** (-(teams[game.home].elo - teams[game.away].elo + edge) / 400));
}
for (const team of crosswalk) {
  const entry = teams[team.id];
  if (!entry) continue;
  entry.espn = String(team.espn_id);
  entry.logo ||= 'https://a.espncdn.com/i/teamlogos/ncaa/500/' + entry.espn + '.png';
}
const used = new Set([...rosterIds, ...games.flatMap(game => [game.home, game.away])]);
const output = JSON.stringify({
  asOf: model.as_of,
  teams: Object.fromEntries([...used].map(id => [id, teams[id]])),
  games
}) + '\n';
fs.writeFileSync('data/cbb-peegs-live-2027.json', output);
const totals = new Map([...rosterIds].map(id => [id, 0]));
for (const game of games.filter(game => !game.tournament)) for (const id of [game.home, game.away]) {
  if (totals.has(id)) totals.set(id, totals.get(id) + 1);
}
const gaps = owners.flatMap(owner => owner.teams).filter(t => totals.get(t.id) !== t.games);
console.log(games.length, 'fixtures;', gaps.length, 'drafted teams with schedule count discrepancies');
console.log(gaps.map(t => [teams[t.id].name, totals.get(t.id), t.games]));
