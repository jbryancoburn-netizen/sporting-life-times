// 2026–27 only. Source: https://collegefootballplayoff.com/sports/2024/5/29/12-team-format
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CFB_PLAYOFF_2026 = api;
})(globalThis, () => {
  const P4 = ['ACC', 'Big Ten', 'Big 12', 'SEC'];
  const G6 = ['American', 'Conference USA', 'MAC', 'Mountain West', 'Pac-12', 'Sun Belt'];
  const paths = Object.freeze([[1, 8, 9], [4, 5, 12], [2, 7, 10], [3, 6, 11]].map(Object.freeze));
  const titleIds = {'ACC':'401858318','Big Ten':'401869534','Big 12':'401869533','SEC':'401869545'};
  const selectionStart = Date.parse('2026-12-06T17:00:00Z');
  const rankUrl = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/rankings?season=2026';

  function committeePoll(data) {
    const p = data?.rankings?.find(r => r.type === 'cfp' && r.season?.year === 2026);
    const issued = Date.parse(p?.date);
    if (!Number.isFinite(issued) || !Array.isArray(p.ranks) || p.ranks.length !== 25) return null;
    const rows = [...p.ranks].sort((a,b) => a.current - b.current);
    if (rows.some((r,i) => r.current !== i+1 || !r.team?.id) ||
        new Set(rows.map(r => String(r.team.id))).size !== 25) return null;
    // Use the poll's issue date, not its edit timestamp. Do not use postseason/AP ratings.
    const day = new Date(issued).toLocaleDateString('en-CA', {timeZone:'America/New_York'});
    const final = day === '2026-12-06' && Date.now() >= selectionStart;
    return {rows, day, final};
  }

  function titleGames(events) {
    const titles = new Map();
    for (const [conference, id] of Object.entries(titleIds)) {
      const e = events.get(id), c = e?.competitions?.[0], teams = c?.competitors || [];
      if (e?.season?.year !== 2026 || teams.length !== 2 || teams.some(x=>!x.team?.id) ||
          new Set(teams.map(x=>String(x.team.id))).size !== 2) continue;
      if (!e.status?.type?.completed) {
        if (['pre','in'].includes(e.status?.type?.state)) {
          titles.set(conference,{final:false,ids:teams.map(x=>String(x.team.id))});
        }
        continue;
      }
      const winners = teams.filter(x=>x.winner === true);
      if (winners.length !== 1 || !teams.every(x=>x.score != null && /^\d+$/.test(x.score)) ||
          Number(winners[0].score) <= Number(teams.find(x=>x!==winners[0]).score)) continue;
      titles.set(conference,{final:true,ids:teams.map(x=>String(x.team.id)),winner:String(winners[0].team.id)});
    }
    return titles;
  }

  const quarterNames = ['Fiesta Bowl','Cotton Bowl','Peach Bowl','Rose Bowl'];
  function selectionData(data) {
    if (data?.season !== 2026) return null;
    const declined = (Array.isArray(data.optOuts)?data.optOuts:[])
      .filter(row=>typeof row?.id==='string' && /^\d+$/.test(row.id) && /^https:\/\//.test(row.source))
      .map(({id,team,source})=>({id,team,source}));
    const optOuts=declined.map(row=>row.id);
    const a = data.officialBracket;
    const projectedG6=/^https:\/\/collegefootballplayoff\.com\//.test(data.projectedG6?.source||'')?data.projectedG6.id:null;
    if (!/^https:\/\/collegefootballplayoff\.com\//.test(a?.source||'') ||
        !Array.isArray(a.seedOrder) || a.seedOrder.length !== 12 ||
        a.seedOrder.some(id=>typeof id!=='string'||!/^\d+$/.test(id)) ||
        new Set(a.seedOrder).size !== 12 ||
        !Array.isArray(a.quarters) || a.quarters.length !== 4 ||
        new Set(a.quarters).size !== 4 || !a.quarters.every(n=>quarterNames.includes(n)) ||
        !['Orange Bowl','Sugar Bowl'].includes(a.semi)) return {optOuts,declined,projectedG6};
    return {...a,optOuts,declined,projectedG6};
  }

  function selectField(ranked, champions, {final=false, officialOrder=[], projectedG6=null}={}) {
    const positions = new Map(ranked.map((t,i)=>[t.id,i]));
    const byId = new Map(ranked.map(t=>[t.id,t]));
    const bids = new Map();
    for (const c of P4) {
      const pick = champions.get(c);
      const team = byId.get(pick?.id);
      if (!team || team.conference !== c || (final && !pick.final)) return null;
      bids.set(team.id, (pick.final ? '' : 'Projected ') + c + ' champion · automatic');
    }
    // This berth is for the highest ranked team in these leagues, not necessarily a champion.
    const g6 = ranked.find(t => G6.includes(t.conference) && Number.isInteger(t.committeeRank)) ||
      (final ? ranked.find(t => officialOrder.includes(t.id) && G6.includes(t.conference) && !Number.isInteger(t.committeeRank)) :
        ranked.find(t => t.id === projectedG6 && G6.includes(t.conference)) || ranked.find(t => G6.includes(t.conference)));
    if (!g6) return null;
    bids.set(g6.id, 'Highest-ranked Group of Six team · automatic');
    const nd = byId.get('87');
    if (nd && positions.get(nd.id) < 12) bids.set(nd.id, 'Notre Dame · automatic (top 12)');
    const automatic = new Set(bids.keys());
    const atLarge = ranked.filter(t=>!automatic.has(t.id) && (!final || Number.isInteger(t.committeeRank)))
      .slice(0, 12-automatic.size);
    for (const t of atLarge) bids.set(t.id, 'At-large');
    const outside = ranked.filter((t,i)=>i>=12 && automatic.has(t.id));
    if (final && outside.filter(t=>!Number.isInteger(t.committeeRank)).length > 1 && !officialOrder.length) return null;
    let field = ranked.filter((t,i)=>i<12 && bids.has(t.id)).concat(outside);
    if (final && officialOrder.length) {
      if (new Set(officialOrder).size !== 12 || officialOrder.some(id=>!bids.has(id))) return null;
      // Committee fills the ordering among unranked automatic teams, if needed.
      const fixed = field.filter(t=>Number.isInteger(t.committeeRank)).map(t=>t.id);
      if (fixed.some((id,i)=>id!==officialOrder[i])) return null;
      field = officialOrder.map(id=>byId.get(id));
    }
    if (field.length !== 12 || new Set(field.map(t=>t.id)).size !== 12) return null;
    return {field,bids,final};
  }
  return {P4,G6,paths,rankUrl,committeePoll,selectionData,titleGames,selectField,selectionStart};
});
