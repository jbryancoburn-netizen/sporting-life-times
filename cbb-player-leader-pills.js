(() => {
  'use strict';
  const query = new URLSearchParams(location.search), gender = query.get('gender') === 'women' ? 'women' : 'men';
  const women = gender === 'women';
  const year = Number(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric'}).format(new Date()));
  const month = Number(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', month: 'numeric'}).format(new Date()));
  const endingYear = year + Number(month >= 8);
  const currentLabel = (endingYear - 1) + '–' + String(endingYear).slice(-2);
  const expectedSeason = (endingYear - 1) + '-' + String(endingYear).slice(-2);
  const identitySeason = '2026-27';
  const historical = new Set(['archive','2026','2025-26','2025–26']);
  const seasonFor = value => historical.has(value) ? 'archive' : value && !['current', String(endingYear), expectedSeason, currentLabel].includes(value) ? 'unsupported' : 'current';
  const $ = id => document.getElementById(id);
  const choose = $('stat-season'), search = $('player-search'), sort = $('player-sort'), direction = $('player-sort-direction');
  const output = $('player-table'), status = $('player-count'), source = $('stat-note');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase();
  const personKey = (team, name) => String(team) + ':' + norm(name);
  const byName = new Intl.Collator('en-US', {sensitivity:'base', numeric:true});
  const stats = {
    name:['Player','Name'], pts:['PPG','Points per game'], reb:['RPG','Rebounds per game'], ast:['APG','Assists per game'],
    stl:['SPG','Steals per game'], blk:['BPG','Blocks per game'], fg:['FG%','Field-goal percentage'],
    ts:['TS%','True-shooting percentage'], games:['GP','Games played'], min:['MPG','Minutes per game']
  };
  const metricKeys = {avgPoints:'pts',avgRebounds:'reb',avgAssists:'ast',avgSteals:'stl',avgBlocks:'blk',avgMinutes:'min',fieldGoalPct:'fg',trueShootingPct:'ts'};
  const get = async path => {
    try {
      const r = await fetch(path, {cache:'no-store',signal:AbortSignal.timeout(12000)});
      return r.ok ? await r.json() : null;
    } catch { return null; }
  };
  function inferMen(data, archive, schools) {
    if (!Array.isArray(data?.players) || (archive ? data.historical_season!=='2025-26' : data.season!==expectedSeason)) return null;
    const ids = new Map();
    if (!archive) for (const game of Object.values(data.games || {})) {
      for (const line of game) if (/^\d+$/.test(line.player_id)) {
        const key = personKey(line.team_id, line.name);
        if (!ids.has(key)) ids.set(key, new Set());
        ids.get(key).add(String(line.player_id));
      }
    }
    const teams = new Map((schools?.season===identitySeason ? schools.teams || [] : []).map(t => [String(t.id), {espn:t.espn_id,name:t.name||t.team||t.school||t.espn_name}]));
    const min = archive ? 10 : 1;
    return {
      source:archive ? '2025–26 archive · NCAA-origin box scores via SportsDataverse · minimum 10 games'
        : currentLabel + ' · Verified final box scores · minimum 1 game',
      asOf:archive ? null : data.as_of,
      fields:['games','pts','reb','ast','stl','blk','fg','ts'],
      rows:data.players.filter(p => p.name && p.games >= min).map(p => {
        const matches = ids.get(personKey(p.team_id,p.name));
        const id = matches?.size===1 && !archive ? [...matches][0] : '';
        const t = teams.get(String(p.team_id)) || {};
        return {...p,id,school:t.name || window.MBBLogos?.schoolNameForESPN?.(t.espn) || p.team || '',espn:t.espn};
      })
    };
  }
  function inferWomen(data) {
    if (data?.gender !== 'women' || Number(data.season) !== endingYear || !data.players || !Array.isArray(data.metrics)) return null;
    const fields = ['pts','reb','ast','stl','blk','fg','ts'].filter(k=>data.metrics.some(metric=>metricKeys[metric]===k));
    return {
      source:currentLabel + ' · Current women’s player rankings · minimum ' + (data.minimumGames || 3) + ' games',
      asOf:data.asOf,
      fields:['games',...fields],
      rows:Object.entries(data.players).flatMap(([id,line])=>{
        if (!Array.isArray(line) || !line[0] || !line[1] || line[2] < (data.minimumGames || 3)) return [];
        const teamId = String(line[0]), t = data.teams?.[teamId];
        const record = Object.fromEntries(data.metrics.flatMap((k,i)=>metricKeys[k] ? [[metricKeys[k],line[i+3]]] : []));
        return [{...record,id,name:line[1],games:line[2],team_id:teamId,school:t?.[1]||'',espn:t?.[0]||teamId}];
      })
    };
  }
  async function dataFor(mode) {
    if (mode === 'unsupported' || women && mode==='archive') return null;
    if (women) return inferWomen(await get('data/cbb-stats-players-women.json'));
    const [data,schools] = await Promise.all([get(mode==='archive'?'data/mbb-newspaper-archive.json':'data/mbb-current-player-stats.json'),get('data/ncaam-2026-27-espn-team-crosswalk.json')]);
    return inferMen(data, mode==='archive', schools);
  }
  const crestCache = new Map();
  function teamIdentity(p) {
    if (crestCache.has(p.team_id)) return crestCache.get(p.team_id);
    const logos = window.MBBLogos;
    const logo = women ? logos?.byESPN?.(p.espn,'power',p.school) : logos?.byNCAA?.(p.team_id,'power',p.school);
    const raw = String(logo||'').match(/\bdata-watermark-art=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&');
    const watermark = /^(?:assets\/|https:\/\/)[^\s<>"']+$/i.test(raw||'')
      ? '<img class="player-pill-watermark" src="'+esc(raw)+'" loading="lazy" decoding="async" alt="" aria-hidden="true" onload="window.SLTBasketballScorebug?.cleanWatermark(this)">' : '';
    const color = logos?.colorForESPN?.(p.espn)?.primary;
    const school = p.school || logos?.schoolNameForESPN?.(p.espn) || 'School unavailable';
    const identity = {logo:logo||'',watermark,school,color:/^#[a-f\d]{6}$/i.test(color||'')?color:'#446581'};
    crestCache.set(p.team_id,identity);
    return identity;
  }
  let data = null, desc = true, token = 0, mode = seasonFor(query.get('season'));
  const cache = new Map();
  const format = (key,value) => value == null || !Number.isFinite(Number(value)) ? '—'
    : key==='games' ? String(value) : Number(value).toFixed(1) + (key==='fg'||key==='ts'?'%':'');
  function card(player, rank, fields) {
    const p = player;
    const {logo,watermark,school,color} = teamIdentity(p);
    const teamLink = (women ? 'ncaaw' : 'ncaam')+'-team.html?team='+encodeURIComponent(p.team_id);
    const profile = /^\d+$/.test(p.id) ? 'cbb-player.html?'+new URLSearchParams({gender,season:String(endingYear),player:p.id,name:p.name,team:p.team_id}) : '';
    const name = profile ? '<a class="player-pill-name" href="'+esc(profile)+'">'+esc(p.name)+'</a>' : '<strong class="player-pill-name">'+esc(p.name)+'</strong>';
    return '<li class="player-pill" style="--player-school:'+color+'">'+watermark+
      '<span class="player-pill-rank" aria-label="Result '+rank+'">'+rank+'</span>'+
      '<a class="player-pill-crest" aria-label="'+esc(school)+' team page" href="'+esc(teamLink)+'">'+(logo||'<span>'+esc(school.slice(0,2).toUpperCase())+'</span>')+'</a>'+
      '<div class="player-pill-identity">'+name+'<a class="player-pill-school" href="'+esc(teamLink)+'">'+esc(school)+'</a></div>'+
      '<dl class="player-pill-stats">'+fields.map(key=>'<div'+(key===sort.value?' class="player-pill-active-stat"':'')+'><dt title="'+stats[key][1]+'">'+stats[key][0]+'</dt><dd>'+format(key,p[key])+'</dd></div>').join('')+'</dl></li>';
  }
  function render() {
    if (!data) return;
    const term = norm(search.value.trim());
    const stat = sort.value;
    const rows = data.rows.filter(p => !term || norm(p.name+' '+teamIdentity(p).school).includes(term)).sort((a,b)=>{
      if (stat==='name') return (desc ? -1 : 1)*byName.compare(a.name,b.name);
      if (a[stat]==null && b[stat]!=null) return 1;
      if (a[stat]!=null && b[stat]==null) return -1;
      return (desc ? -1 : 1)*(Number(a[stat]||0)-Number(b[stat]||0)) || byName.compare(a.name,b.name);
    });
    status.textContent = rows.length ? 'Showing '+Math.min(100,rows.length)+' of '+rows.length.toLocaleString()+' players' : 'No players match this search.';
    output.innerHTML = rows.length ? '<ol class="player-pill-list" aria-label="Player leaders">'+rows.slice(0,100).map((p,i)=>card(p,i+1,data.fields)).join('')+'</ol>' : '';
  }
  async function load() {
    const seq = ++token;
    data = null;
    output.textContent = '';
    source.textContent = '';
    status.textContent = 'Loading verified player statistics…';
    if (!cache.has(mode)) cache.set(mode,dataFor(mode));
    const received = await cache.get(mode);
    if (seq !== token) return;
    data = received;
    if (!data?.rows.length) {
      status.textContent = mode==='unsupported' || women && mode==='archive' ? 'No verified player archive is available for this season and edition.'
        : 'Verified player statistics for this season are not available yet.';
      return;
    }
    const previous = sort.value;
    sort.innerHTML = [...data.fields,'name'].map(k=>'<option value="'+k+'">'+stats[k][1]+'</option>').join('');
    sort.value = data.fields.includes(previous) || previous==='name' ? previous : data.fields.includes('pts') ? 'pts' : data.fields[0];
    if (!previous) desc = true;
    displayDirection();
    const date = data.asOf && new Date(data.asOf);
    source.textContent = data.source + (date && Number.isFinite(+date) ? ' · Updated '+date.toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}) : '');
    const stamp = $('data-stamp');
    if (stamp) stamp.textContent = (women?'Women’s':'Men’s')+' Division I · '+(mode==='archive'?'2025–26':currentLabel);
    render();
  }
  function displayDirection() {
    direction.textContent = sort.value==='name' ? (desc?'Z to A':'A to Z') : (desc?'High to low':'Low to high');
  }
  $('player-desk-title').textContent = (women ? 'Women’s' : 'Men’s')+' Player Leaders';
  document.title = $('player-desk-title').textContent+' | Sporting Life & Times';
  $('player-edition-'+gender)?.setAttribute('aria-current','page');
  choose.options[0].textContent = currentLabel+' current season';
  if (mode==='unsupported') choose.add(new Option('Requested season unavailable','unsupported'));
  choose.value = mode;
  choose.addEventListener('change', () => {
    mode = choose.value;
    const next = new URL(location.href);
    next.searchParams.set('season',mode);
    history.replaceState(null,'',next);
    load();
  });
  search.addEventListener('input', render);
  sort.addEventListener('change',()=>{desc=sort.value!=='name';displayDirection();render();});
  direction.addEventListener('click',()=>{desc=!desc;displayDirection();render();});
  load();
  window.MBBLogos?.ready?.then(()=>{crestCache.clear();render();}).catch(()=>{});
})();
