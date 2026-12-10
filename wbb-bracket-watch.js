(async () => {
  'use strict';
  if (new URLSearchParams(location.search).get('gender') !== 'women') return;
  const root = document.getElementById('app');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const get = async file => {
    const response = await fetch('data/' + file, {cache:'no-store'});
    if (!response.ok) throw new Error(file);
    return response.json();
  };
  document.title = 'Women’s Bracket Watch | Sporting Life & Times';
  try {
    const [ratings, finals] = await Promise.all([
      get('ncaaw-2026-27-retro-primary.json'),
      get('ncaaw-2026-27-verified-games.json'),
      MBBLogos.ready
    ]);
    const teams = ratings.rankings;
    if (ratings.gender !== 'women' || ratings.starting_elo !== 1500 ||
        new Set(teams.map(t => t.team_id)).size !== 363 || finals.season !== '2026-27' || !Array.isArray(finals.games)) {
      throw new Error('Women’s tournament data is incomplete.');
    }
    const field = MBBEngine.field(teams,MBBEngine.verifiedGames(ratings,finals),{women:true});
    const link = team => '<a class="team-name" href="ncaaw-team.html?team=' +
      encodeURIComponent(team.team_id) + '">' + MBBLogos.byESPN(team.team_id,'small',team.team) +
      '<span>' + esc(team.team) + '</span></a>';
    const label = region => 'Region ' + (field.regions.indexOf(region) + 1);
    const {regional,slotHTML,seedList} = window.SLTBracketWatch.render({...field,regionSites:{}}, link, label);
    const teamRows = teams => teams.map(t => '<div class="line">' + link(t) +
      '<span>' + esc(t.conference) + '</span></div>').join('');
    const opening = field.opening.map(game => '<article class="match"><small>' + esc(game.bid) +
      ' · ' + esc(label(game.region)) + ' · ' + esc(game.site?.city || 'Campus host pending') + '</small>' +
      game.teams.map(team => slotHTML({...game,teams:[team]})).join('') +
      '<small>Winner → ' + esc(label(game.region)) + ' #' + game.seed + '</small></article>').join('');
    root.innerHTML = '<header class="tournament-dek"><div class="eyebrow">2027 NCAA tournament · Women’s Division I</div>'+
      '<h1>Bracket Watch</h1><p>RETRO projects the women’s tournament field from verified results.</p>'+ 
      '<dl class="tournament-numbers"><div><dt>Projected teams</dt><dd>'+field.selected.length+'</dd></div>'+ 
      '<div><dt>Projected AQs</dt><dd>'+field.auto.length+'</dd></div><div><dt>At-large bids</dt><dd>'+field.at.length+'</dd></div>'+ 
      '<div><dt>Opening-round games</dt><dd>'+field.opening.length+'</dd></div></dl></header>'+
      '<nav class="tournament-index" aria-label="Bracket sections"><a href="#field">Regional bracket</a>'+
      '<a href="#opening">Opening Round</a><a href="#s-curve">S-Curve 1–76</a><a href="#bubble">Bubble</a><a href="#method">Methodology</a></nav>'+
      '<section class="panel" id="field"><div class="panel-head"><div><div class="eyebrow">Projected first and second rounds</div><h2>Regional bracket</h2></div></div>'+
      regional+'</section>'+
      '<section class="panel" id="opening"><h2>Opening Round</h2><div class="opening-grid">'+opening+'</div></section>'+
      seedList+'<section class="panel" id="bubble"><h2>The Bubble</h2><div class="bubble">'+
      '<div><h3>Last four in</h3>'+teamRows(field.at.slice(-4))+'</div>'+
      '<div><h3>First four out</h3>'+teamRows(field.bubble.slice(0,4))+'</div></div></section>'+
      '<section class="panel" id="method"><h2>Projection methodology</h2>'+
      '<p>Conference representatives and at-large selections use women’s RETRO and verified results. The bracket shows projected campus hosts. The NCAA awards hosting after reviewing bids. Philadelphia’s Xfinity Mobile Arena and Las Vegas’s T-Mobile Arena are the announced regional venues. Regional assignments, full overall-record eligibility, APR clearance, and future rematches remain subject to verification.</p>'+
      '<details id="bracket-audit"'+(field.violations.length?' open':'')+'><summary>Bracket checks</summary><ul>'+field.audit.map(a=>'<li>'+esc(a.label)+' · <strong>'+(a.pass?'Pass':'Review')+'</strong></li>').join('')+'</ul>'+
      ((field.meetingIssues||[]).length?'<div class="note"><strong>Matchups to review</strong><ul>'+field.meetingIssues.map(issue=>'<li>'+esc(issue)+'</li>').join('')+'</ul></div>':'<p class="note">No conference-placement or known early rematch conflicts found in the current projection.</p>')+'</details>'+
      '<p><a href="https://ncaaorg.s3.amazonaws.com/championships/sports/basketball/d1/women/2026-27D1WBB_BasketballSelectionPrinciplesProcedures.pdf">NCAA selection and bracketing principles</a></p></section>';
    window.SLTBracketWatch.bind(root);
    document.getElementById('data-stamp').textContent = 'Women’s RETRO · ' + ratings.as_of;
  } catch (error) {
    root.textContent = 'Women’s Bracket Watch is temporarily unavailable.';
    console.error(error);
  }
})();
