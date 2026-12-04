(async () => {
  'use strict';
  if (new URLSearchParams(location.search).get('gender') !== 'women') return;
  const $ = id => document.getElementById(id);
  const source = 'data/wbb-preseason-continuity-2026-27.json';
  const modes = {continuity:'Roster continuity',published:'2025–26 RETRO reference',reset:'1500 clean slate'};
  const rating = {continuity:t=>t.continuity_elo,published:t=>t.prior_elo,reset:()=>1500};
  const main = document.querySelector('main');
  const summary = $('summary');
  const fmt = number => number == null ? '—' : number.toFixed(1);
  let mode = 'continuity';
  document.title = 'Women’s Preseason Laboratory | Sporting Life & Times';
  document.querySelector('h1').textContent = 'Women’s Preseason Laboratory';
  document.querySelector('.lede').textContent = 'Compare a clean slate with a preseason scenario weighted by returning player minutes.';
  document.querySelector('header a[href="ncaam.html"]').href = 'ncaam.html?gender=women';
  document.querySelector('header a[href="ncaam-elo.html"]').href = 'ncaaw-rankings.html?poll=retro';
  document.querySelector('header a[href="ncaam-history.html"]').href = 'retro-intelligence.html?gender=women';
  document.querySelector('header a[href^="retro-intelligence"]').textContent = 'Women’s RETRO Intelligence';
  const context = $('historical-test').closest('section');
  context.querySelector('.kicker').textContent = '2026–27 research scenario';
  context.querySelector('h2').textContent = 'What returning minutes tell us';
  $('historical-test').textContent = 'The scenario scales each team’s 2025–26 RETRO distance from 1500 by its returning share of observed minutes.';
  context.querySelector('.note').textContent = 'The roster snapshot has no certified opening-day timestamp. This retrospective scenario has no prospective accuracy grade.';
  main.querySelector(':scope > p.note').textContent = 'Returning minutes match unambiguous player names at the same school. Teams require at least seven listed players and 4,000 observed prior-season player minutes. Missing evidence is shown as a dash. Transfer production and current-season results are outside the scenario.';
  const columns = ['Rank','Team','Conference','Elo','vs 1500','Return mins','Matched returners'];
  document.querySelectorAll('.tbl thead th').forEach((th,i) => {th.textContent=columns[i];});
  const buttons = [...$('tabs').querySelectorAll('button')];
  for (const button of buttons) button.textContent=modes[button.dataset.mode];
  try {
    const r=await fetch(source,{cache:'no-cache'});
    if(!r.ok)throw Error('Roster model unavailable');
    const d=await r.json();
    if(d.gender!=='women'||d.season!=='2026-27'||new Set(d.teams.map(t=>t.id)).size!==363)
      throw Error('Incomplete women’s team registry');
    const sources=document.createElement('p');
    sources.className='note';
    for(const [label,href] of [['Prior player box scores',d.source_boxscores],['Roster snapshot source',d.source_rosters]]){
      const link=document.createElement('a');
      link.textContent=label;
      link.href=href;
      if(sources.childNodes.length)sources.append(' · ');
      sources.append(link);
    }
    context.append(sources);
    function render(){
      const value=rating[mode];
      const all=d.teams.slice().sort((a,b)=>(value(b)??-Infinity)-(value(a)??-Infinity)||a.team.localeCompare(b.team));
      const term=$('search').value.trim().toLowerCase();
      const rows=[];
      all.forEach((t,i)=>{
        if(![t.team,t.conference].join(' ').toLowerCase().includes(term))return;
        const row=document.createElement('tr'), elo=value(t);
        const values=[elo==null?'—':mode==='reset'?'T-1':i+1,t.team,t.conference,fmt(elo),
          elo==null?'—':(elo>1500?'+':'')+fmt(elo-1500),
          t.returning_share==null?'—':(100*t.returning_share).toFixed(1)+'%',t.returning_share==null?'—':t.matched_returners];
        for(const value of values){const cell=row.insertCell();cell.textContent=value;}
        const link=document.createElement('a');
        link.href='ncaaw-team.html?team='+encodeURIComponent(t.id);
        link.textContent=t.team;
        row.cells[1].replaceChildren(link);
        rows.push(row);
      });
      $('rows').replaceChildren(...rows);
      summary.textContent=modes[mode]+' · '+rows.length+' shown · '+d.teams_with_projection+' of 363 teams have continuity evidence';
      for(const button of buttons){
        const active=button.dataset.mode===mode;
        button.classList.toggle('on',active);
        button.setAttribute('aria-pressed',String(active));
      }
    }
    for(const button of buttons)button.addEventListener('click',()=>{mode=button.dataset.mode;render();});
    $('search').addEventListener('input',render);
    render();
  }catch(error){
    summary.textContent=error.message;
  }
})();
