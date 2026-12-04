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
    const teamRows = teams => teams.map(t => '<div class="line">' + link(t) +
      '<span>' + esc(t.conference) + '</span></div>').join('');
    const opening = field.opening.map(game => '<article class="match"><small>' + esc(game.bid) +
      ' · Region ' + (field.regions.indexOf(game.region)+1) + ' · Seed ' + game.seed + '</small>' +
      teamRows(game.teams) + '</article>').join('');
    root.innerHTML = '<header class="tournament-dek"><div class="eyebrow">2027 NCAA tournament · Women’s Division I</div>'+
      '<h1>Bracket Watch</h1><p>RETRO projects 76 teams, including 32 conference representatives and 44 at-large bids.</p></header>'+
      '<nav class="tournament-index" aria-label="Bracket sections"><a href="#field">Regional bracket</a>'+
      '<a href="#opening">Opening Round</a><a href="#bubble">Bubble</a><a href="#method">Methodology</a></nav>'+
      '<section class="panel" id="field"><h2>Regional bracket</h2>'+
      '<label>Projected region <select id="wbb-bracket-region">'+field.regions.map((r,i)=>
        '<option value="'+i+'">Region '+(i+1)+'</option>').join('')+'</select></label>'+
      '<div class="opening-grid" id="wbb-bracket-games"></div></section>'+
      '<section class="panel" id="opening"><h2>Opening Round</h2><div class="opening-grid">'+opening+'</div></section>'+
      '<section class="panel" id="bubble"><h2>The Bubble</h2><div class="bubble">'+
      '<div><h3>Last four in</h3>'+teamRows(field.at.slice(-4))+'</div>'+
      '<div><h3>First four out</h3>'+teamRows(field.bubble.slice(0,4))+'</div></div></section>'+
      '<section class="panel" id="method"><h2>Projection methodology</h2>'+
      '<p>Conference representatives and at-large selections use women’s RETRO and verified results. Regions are numbered until site assignments are available. Eligibility and future conference rematches still require review.</p>'+
      '<details><summary>Bracket checks</summary><ul>'+field.audit.map(a=>'<li>'+esc(a.label)+' · '+(a.pass?'Pass':'Review')+'</li>').join('')+'</ul>'+
      (field.violations.length?'<p>'+esc(field.violations.join(' '))+'</p>':'')+'</details>'+
      '<p><a href="https://www.ncaa.org/championships/march-madness/selections-101/division-i-womens-basketball-championship/">NCAA selection and bracketing principles</a></p></section>';
    const select = document.getElementById('wbb-bracket-region');
    function renderRegion() {
      const slots = field.bracket[field.regions[Number(select.value)]];
      document.getElementById('wbb-bracket-games').innerHTML = field.pairs.map(([high,low]) =>
        '<article class="match">' + [high,low].map(seed => '<p><strong>Seed ' + seed +
          (slots[seed].opening?' · Opening Round winner':'') + '</strong></p>' + teamRows(slots[seed].teams)).join('') +
        '</article>').join('');
    }
    select.addEventListener('change',renderRegion);
    renderRegion();
    document.getElementById('data-stamp').textContent = 'Women’s RETRO · ' + ratings.as_of;
  } catch (error) {
    root.textContent = 'Women’s Bracket Watch is temporarily unavailable.';
    console.error(error);
  }
})();
