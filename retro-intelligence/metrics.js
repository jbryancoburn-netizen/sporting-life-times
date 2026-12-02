export const dayShift = (day, amount) => {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
};

export function daysBetween(start, end) {
  const days = [];
  for (let day = start; day <= end; day = dayShift(day, 1)) days.push(day);
  return days;
}

export function monday(day) {
  const dayOfWeek = new Date(day + 'T12:00:00Z').getUTCDay();
  return dayShift(day, -(dayOfWeek + 6) % 7);
}

export const gameKey = (date, id) => date + '/' + id;
export const sample = values => values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;

export function indexEdition(dataset) {
  const teams = new Map(dataset.teams.map(team => [team.id, {...team, games: []}]));
  const days = new Map();
  const finals = new Map();
  const forecasts = new Map();
  const dayRecord = date => {
    if (!days.has(date)) days.set(date, {finals: 0, graded: []});
    return days.get(date);
  };

  for (const [date, id, homeId, awayId, homeScore, awayScore] of dataset.finals) {
    const margin = homeScore - awayScore;
    const final = {date, id, homeId, awayId, homeScore, awayScore, margin};
    finals.set(gameKey(date, id), final);
    dayRecord(date).finals++;
    teams.get(homeId).games.push({...final, opponent: teams.get(awayId), margin});
    teams.get(awayId).games.push({...final, opponent: teams.get(homeId), margin: -margin});
  }

  for (const [date, id, homeId, awayId, probability, margin, tip, venue, graded] of dataset.forecasts) {
    const final = finals.get(gameKey(date, id));
    const homeFavorite = probability >= .5;
    const forecast = {
      date, id, home: teams.get(homeId), away: teams.get(awayId),
      probability, chance: Math.max(probability, 1 - probability),
      favorite: teams.get(homeFavorite ? homeId : awayId),
      margin, tip, venue, graded,
      final: final?.homeId === homeId && final?.awayId === awayId ? final : null
    };

    if (graded) {
      forecast.correct = homeFavorite === (final.margin > 0);
      forecast.error = Math.abs(margin - final.margin);
      forecast.brier = (probability - Number(final.margin > 0)) ** 2;
      dayRecord(date).graded.push(forecast);
    }

    if (!forecasts.has(date)) forecasts.set(date, []);
    forecasts.get(date).push(forecast);
  }

  const finalDays = [...days.keys()].sort();
  return {teams, days, forecasts, asOf: dataset.asOf, first: finalDays[0], last: finalDays.at(-1)};
}

export function summarize(edition, dates) {
  let finals = 0;
  const graded = [];
  for (const day of dates) {
    const record = edition.days.get(day);
    if (record) {
      finals += record.finals;
      graded.push(...record.graded);
    }
  }
  return {
    finals, graded,
    win: sample(graded.map(game => Number(game.correct))),
    mae: sample(graded.map(game => game.error)),
    brier: sample(graded.map(game => game.brier)),
    coverage: finals ? graded.length / finals : null
  };
}

export function describeTeams(edition) {
  return [...edition.teams.values()].map(team => {
    const wins = team.games.filter(game => game.margin > 0);
    const losses = team.games.filter(game => game.margin < 0);
    return {
      team, wins: wins.length, losses: losses.length,
      strength: sample(team.games.map(game => game.opponent.elo)),
      margin: sample(team.games.map(game => game.margin)),
      quality: wins.filter(game => game.opponent.rank <= 50).length,
      upsets: wins.filter(game => game.opponent.elo > team.elo).length,
      best: wins.reduce((best, game) => !best || game.opponent.elo > best.opponent.elo ? game : best, null),
      worst: losses.reduce((worst, game) => !worst || game.opponent.elo < worst.opponent.elo ? game : worst, null),
      change: team.delta
    };
  });
}
