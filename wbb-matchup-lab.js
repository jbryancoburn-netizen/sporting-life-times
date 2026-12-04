(async () => {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (params.get('gender') !== 'women') return;
  const el = id => document.getElementById(id);
  const get = async path => {
    const response = await fetch('data/' + path, {cache:'no-store'});
    if (!response.ok) throw new Error(path);
    return response.json();
  };

  document.title = 'Women’s Matchup Lab | Sporting Life & Times';
  document.querySelector('.lead').textContent =
    'Choose two of the 363 Division I teams for a neutral-court projection using women’s RETRO.';
  for (const id of ['verified-total','blowout-10','roster-a','roster-volatility','multistat-comparison']) {
    const node = el(id);
    const panel = node?.closest('.metric, .panel');
    if (panel) panel.hidden = true;
  }
  try {
    const [ratings, calibration] = await Promise.all([
      get('ncaaw-2026-27-retro-primary.json'),
      get('ncaaw-score-calibration.json'),
      window.MBBLogos.ready
    ]);
    const teams = new Map(ratings.rankings.map(t => [String(t.team_id), t]));
    if (ratings.gender !== 'women' || teams.size !== 363 || !WBBRetroForecast.modelOK(calibration)) {
      throw new Error('Women’s ratings or calibration did not pass verification.');
    }
    const list = [...teams.values()].sort((a,b) => a.team.localeCompare(b.team));
    const aSelect = el('team-a'), bSelect = el('team-b');
    for (const select of [aSelect,bSelect]) {
      select.replaceChildren(...list.map(t => new Option(t.team, t.team_id)));
    }
    aSelect.value = teams.has(params.get('a')) ? params.get('a') : ratings.rankings[0].team_id;
    bSelect.value = teams.has(params.get('b')) ? params.get('b') : ratings.rankings[1].team_id;
    el('model-grade').textContent = 'Women’s holdout calibration passed';
    el('state').textContent = ratings.games_played + ' Division I finals · ratings through ' + ratings.as_of;
    el('caveat').textContent = 'Neutral court. Scores use the women’s historical scoring fit and current RETRO ratings.';
    const set = (id, value) => { const node = el(id); if(node) node.textContent = value; };
    function render() {
      const a = teams.get(aSelect.value), b = teams.get(bSelect.value);
      if (!a || !b || a === b) {
        for (const id of ['score-a','score-b','margin','elo-gap','sensitivity','key-factors']) set(id,'—');
        el('probbar').style.width = '50%';
        set('wintext','Choose two different teams.');
        return;
      }
      const p = WBBRetroForecast.forecast(a,b,'neutral',calibration,ratings);
      if (!p) return;
      for (const [key,t] of [['a',a],['b',b]]) {
        set('name-' + key,t.team);
        set('elo-' + key,t.elo.toFixed(1));
        el('logo-shell-' + key).innerHTML = MBBLogos.byESPN(t.team_id,'hero',t.team);
      }
      let scoreA = Math.round(p.projected_home_score), scoreB = Math.round(p.projected_away_score);
      if (scoreA === scoreB) {
        if (p.home_probability > .5) scoreA++;
        else if (p.home_probability < .5) scoreB++;
      }
      set('score-a',scoreA); set('score-b',scoreB);
      set('margin',(Math.round(Math.abs(p.projected_home_margin)*2)/2).toFixed(1) + ' pts');
      const gap = Math.abs(a.elo-b.elo).toFixed(1);
      set('elo-gap',gap);
      const odds = pct => (pct*100).toFixed(1) + '%';
      set('wintext',a.team + ' ' + odds(p.home_probability) + ' · ' + b.team + ' ' + odds(p.away_probability));
      el('probbar').style.width = odds(p.home_probability);
      set('key-factors','The teams are separated by ' + gap + ' Elo points. Both began the season at 1500.');
      set('sensitivity','The women’s 2025–26 holdout validated the probability scale and point-margin fit.');
      set('uncertainty','Projected scores use a neutral court and a league scoring baseline. Current injuries and lineups are outside the model.');
      const url = new URL(location.href);
      url.searchParams.set('a',a.team_id);
      url.searchParams.set('b',b.team_id);
      history.replaceState(null,'',url);
    }
    aSelect.addEventListener('change',render);
    bSelect.addEventListener('change',render);
    el('copy-link').addEventListener('click',async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        set('copy-link','Copied matchup link');
      } catch {
        window.prompt('Copy matchup URL',location.href);
      }
    });
    render();
  } catch (error) {
    el('state').textContent = 'Women’s matchup projections are unavailable. Please reload.';
    console.error(error);
  }
})();
