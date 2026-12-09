(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SLTD2ConferenceStandings = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const league = value => String(value || '').trim().toLowerCase();
  const rate = (wins, losses) => wins + losses > 0 ? wins / (wins + losses) : null;
  const numeric = (a, b) => (b ?? -Infinity) - (a ?? -Infinity) || 0;
  function isLeagueGame(g, teams) {
    const home = teams.get(g.home), away = teams.get(g.away);
    return g.conference_game === true && g.elo_eligible === true && !g.neutral && !g.exhibition &&
      !['cancelled', 'canceled', 'postponed'].includes(g.status) && !g.tournament &&
      !!home && !!away && home !== away && home.d2_confirmed === true && away.d2_confirmed === true &&
      !home.not_eligible_for_dii_elo && !away.not_eligible_for_dii_elo &&
      !!league(home.conference) && league(home.conference) === league(away.conference);
  }
  const overall = (a, b) => numeric(a.overallRate, b.overallRate) || b.w - a.w || a.l - b.l;
  const leagueOrder = (a, b) => numeric(a.leagueRate, b.leagueRate) || b.leagueWins - a.leagueWins || a.leagueLosses - b.leagueLosses;
  const retro = (a, b) => numeric(a.rating, b.rating);
  const name = (a, b) => a.name.localeCompare(b.name);
  function board(teams, games, conference) {
    const key = league(conference);
    if (!key) return {rows:[], fixtures:[], verifiedFinals:0};
    const index = new Map(teams.map(t => [t.id, t]));
    const rows = new Map(teams.filter(t => league(t.conference) === key)
      .map(t => {
        const w = t.overall_w ?? t.w ?? 0, l = t.overall_l ?? t.l ?? 0;
        return [t.id,{...t, w,l,rating:Number.isFinite(t.elo) && !t.not_eligible_for_dii_elo ? t.elo : null,
          overallRate:rate(w,l),leagueWins:0,leagueLosses:0,leagueRate:null}];
      }));
    const seen = new Set(), fixtures = [];
    let verifiedFinals = 0;
    for (const game of games) {
      if (!rows.has(game.home) || !rows.has(game.away) || !isLeagueGame(game,index)) continue;
      const key = game.date + '|' + [game.home,game.away].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      fixtures.push(game);
      if (game.status !== 'final' || game.verified !== true || !Number.isInteger(game.home_score) ||
          !Number.isInteger(game.away_score) || game.home_score === game.away_score ||
          game.home_score < 0 || game.away_score < 0) continue;
      const homeWin = game.home_score > game.away_score;
      rows.get(game.home)[homeWin ? 'leagueWins' : 'leagueLosses']++;
      rows.get(game.away)[homeWin ? 'leagueLosses' : 'leagueWins']++;
      verifiedFinals++;
    }
    for (const row of rows.values()) row.leagueRate = rate(row.leagueWins, row.leagueLosses);
    return {rows:[...rows.values()].sort((a,b) => verifiedFinals ? leagueOrder(a,b)||overall(a,b)||retro(a,b)||name(a,b)
      : retro(a,b)||overall(a,b)||name(a,b)).map((row,i)=>({...row,place:i+1})), fixtures, verifiedFinals};
  }
  function sort(rows, key, reversed=false) {
    if (key==='offense'||key==='defense') {
      const field=key==='offense'?'adj_o':'adj_d';
      const direction=(key==='offense'?-1:1)*(reversed?-1:1);
      return rows.slice().sort((a,b)=>{
        const x=a.efficiency?.[field],y=b.efficiency?.[field];
        if(Number.isFinite(x)!==Number.isFinite(y))return Number.isFinite(x)?-1:1;
        return (Number.isFinite(x)?direction*(x-y):0)||a.place-b.place;
      });
    }
    const comparator = {league:leagueOrder,overall,retro,school:name}[key];
    const metric = {league:'leagueRate',overall:'overallRate',retro:'rating'}[key];
    const direction = reversed ? -1 : 1;
    return rows.slice().sort((a,b) => {
      if (metric && (a[metric] === null) !== (b[metric] === null)) return a[metric] === null ? 1 : -1;
      return comparator ? direction*comparator(a,b) || a.place-b.place : direction*(a.place-b.place);
    });
  }
  function preview(away, home, homeEdge, neutral) {
    if (!away || !home || away.id === home.id || ![away,home].every(t => t.d2_confirmed === true &&
        !t.not_eligible_for_dii_elo && Number.isFinite(t.elo)) ||
        (!neutral && (!Number.isFinite(homeEdge) || homeEdge < 0))) return null;
    const homeWin = 1 / (1 + 10 ** ((away.elo - home.elo - (neutral ? 0 : homeEdge)) / 400));
    return {away:1-homeWin, home:homeWin};
  }
  return {board, sort, isLeagueGame, preview};
});
