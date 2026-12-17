import {REGIONS,DIV,build,resolve,random} from './engine.mjs';
import {estimate,play,gameSeed} from './simulation.mjs';
const asset=f=>new URL(f,import.meta.url);
const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roman=['','I','II','III'];
const badge=d=>'<span class="badge d'+d+'">D'+roman[d]+'</span>';
const storage='slt-hoops-cup-play-v1';
const params=new URLSearchParams(location.search);
const fixed={men:2379445939,women:3890262751};
let saved={};try{saved=JSON.parse(localStorage.getItem(storage)||'{}')??{}}catch{}
const fresh=()=>crypto.getRandomValues(new Uint32Array(1))[0]||1;
let edition=(params.get('edition')||params.get('gender'))==='women'?'women':'men';
let capDiv=params.get('scope')==='di-dii'?2:3;
const choice=saved && typeof saved==='object'&&!Array.isArray(saved)?saved:{};
if(!Object.keys(choice).length){try{const prior=JSON.parse(localStorage.getItem('slt-hoops-cup-random-v1')||'{}');for(const g of ['men','women'])if(Number.isInteger(prior[g]?.seed)&&prior[g].picks)choice[g+':3']={seed:prior[g].seed,picks:prior[g].picks,played:{},run:0};}catch{}}

const key=()=>edition+':'+capDiv;
const pick=()=>choice[key()]??=( {seed:fixed[edition],picks:{},played:{},run:0} );
const active=()=>field.editions[edition].teams.filter(t=>t.div<=capDiv);
let models={},logoOverrides={},crestCoordinates={},expanded='',unavailable={};
const model=()=>models[edition];
const ensure=async()=>{if(!models[edition]){ const g=edition; const res=await fetch(asset('model-'+g+'.json')); if(!res.ok)throw Error('Model unavailable'); const m=await res.json();if(m.edition!==g)throw Error('Wrong simulation model'); models[g]=m; }};

const incoming=Number(params.get('draw'));
if(params.has('draw')&&Number.isInteger(incoming)&&incoming>0&&incoming<=4294967295&&pick().seed!==incoming)choice[key()]={seed:incoming,picks:{},played:{},run:0};
let field, cup, scores, view='overview', region=0, query='', division='any', listingRegion='any', limit=80, tracked='', confirmAction='', note='';
let open=new Set(['R1-0','F4']);
const gamesById=()=>Object.fromEntries(cup.games.map(g=>[g.id,g]));
const tabLabels={overview:'Overview',regional:'Regional brackets',finals:'Final Four',field:'Find a team'};
function persist(){try{localStorage.setItem(storage,JSON.stringify(choice));}catch{}}
function calculate(){cup=build(active(),pick().seed);update();}
function update(){scores=resolve(cup,pick().picks);pick().picks=scores.picks;for(const [id,r] of Object.entries(pick().played||{})){const live=scores.result[id];if(!live||live.a!==r.ids[0]||live.b!==r.ids[1]||live.winner!==r.winner)delete pick().played[id];}persist();}
const DARK_CRESTS=new Set(["0:0:6","0:1:3","0:1:7","0:3:1","0:4:2","0:5:6","0:5:8","0:6:1","0:7:5","0:9:1","10:1:8","10:3:2","10:7:0","10:7:4","10:7:5","1:0:9","1:1:4","1:6:0","1:7:7","1:9:6","2:3:7","2:4:3","3:0:3","3:0:4","3:1:5","3:2:9","3:4:8","4:0:2","4:0:4","4:0:8","4:2:3","4:5:5","4:7:8","4:9:0","5:1:1","5:2:5","5:5:3","5:6:0","5:9:1","6:0:1","6:2:9","6:3:0","6:3:4","6:5:2","6:8:5","7:0:6","7:0:8","7:5:7","7:5:8","7:6:3","7:6:4","7:7:5","7:7:7","7:9:5","8:0:0","8:1:6","8:2:0","8:4:3","8:4:7","8:6:9","8:9:3","8:9:4","9:0:4","9:4:1","9:6:0","9:8:0"]);
const logo=t=>{
 const initials=t.name.replace(/[^A-Za-z ]/g,'').split(/ +/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 const override=logoOverrides[edition]?.[t.id], urls=[...new Set((Array.isArray(override)?override:override?[override]:[]).filter(x=>/^https:\/\//.test(x)))];
 const tile=crestCoordinates[edition]?.[t.id];
 if(Array.isArray(tile)&&tile.length===3&&tile.every(Number.isInteger)&&tile[0]>=0&&tile[0]<=30&&tile[1]>=0&&tile[1]<10&&tile[2]>=0&&tile[2]<10){
  const [sheet,col,row]=tile, file=asset('tiles/crests-v2-'+String(sheet).padStart(2,'0')+'.webp');
  return '<span class="logo logo--crest'+(DARK_CRESTS.has(tile.join(':'))?' logo--dark':'')+'" aria-hidden="true"><span>'+esc(initials)+'</span><i class="crest-window"><img alt="" loading="lazy" src="'+esc(file)+'" data-atlas="1" data-fallback="'+esc(urls.join('|'))+'" style="left:'+(-col*26)+'px;top:'+(-row*26)+'px"></i></span>';
 }
 return '<span class="logo" aria-hidden="true"><span>'+esc(initials)+'</span>'+(urls.length?'<img alt="" loading="lazy" src="'+esc(urls[0])+'" data-fallback="'+esc(urls.slice(1).join('|'))+'">':'')+'</span>';
};
const champ=()=>scores.champion?'<div class="champ">Your champion: <strong>'+esc(cup.teams[scores.champion].name)+'</strong></div>':'';
const fmt=n=>n.toLocaleString('en-US');
function button(action,label,attrs=''){return '<button class="pill" type="button" '+attrs+' data-action="'+action+'">'+label+'</button>'}
function drawControls(){return '<div class="controls">'+button('draw','New random draw')+button('simulate','Simulate remaining games')+button('reset','Clear winners')+button('link','Copy draw link')+'</div>'+(confirmAction?'<p class="tracker">'+(confirmAction==='draw'?'A new draw replaces this edition’s pairings and picks.':'Clear every winner in this edition?')+' '+button('confirm','Confirm')+' '+button('cancel','Cancel')+'</p>':'')+(note?'<p role="status" class="tracker">'+esc(note)+'</p>':'')}
function overview(){
 return '<section class="view"><h2>Four regions. One open draw.</h2><p class="muted">School geography sets the region. After that, every team has the same chance to draw a slot or a bye. Schools from the selected divisions can meet from the opening round.</p>'+drawControls()+champ()+'<div class="fields">'+cup.regions.map(p=>'<article class="card"><h3>'+REGIONS[p.r]+' · '+fmt(p.list.length)+' teams</h3><p class="muted">'+p.bye+' randomly drawn byes · '+(p.list.length-1)+' games</p><p>'+[1,2,3].slice(0,capDiv).map(d=>badge(d)+' '+p.list.filter(t=>t.div===d).length).join(' &nbsp; ')+'</p><button class="jump" data-action="region" data-value="'+p.r+'"><b>Open '+REGIONS[p.r]+' bracket</b><span>1 advances</span></button></article>').join('')+'</div></section>';
}
function teamLine(g,ref,id,w,pos){
 const t=cup.teams[id],score=pick().played[g.id]?.pts[pos],ready=!!(scores.result[g.id].a&&scores.result[g.id].b);
 return '<button class="matchteam" data-action="win" data-match="'+esc(g.id)+'" data-team="'+esc(id||'')+'" data-pos="'+pos+'" aria-pressed="'+String(!!(id&&w===id))+'" '+(ready?'':'disabled')+'>'+(t?logo(t)+'<span class="teamname">'+esc(t.name)+'</span>'+badge(t.div)+(score!=null?'<strong class="game-score">'+score+'</strong>':''):'<span class="teamname">'+esc(ref.label||'Awaiting winner')+'</span>')+'</button>';
}
function match(g){
 const s=scores.result[g.id], rec=pick().played[g.id], ready=s.a&&s.b, a=cup.teams[s.a], b=cup.teams[s.b];
 let preview='', extra='';
 if(ready&&model()){
  const projection=estimate(model(),a,b,unavailable[g.id]||{});
  preview='<small class="projection">Model lean: '+esc(projection.scores[0]>=projection.scores[1]?a.name:b.name)+' '+Math.abs(projection.scores[0]-projection.scores[1]).toFixed(1)+' pts'+(projection.cross?' · cross-division estimate':'')+'</small>';
  const opt=t=>{const rows=model().teams[t.id].players;if(!rows.length)return '<small>'+esc(t.name)+': team-data fallback</small>';return '<label>'+esc(t.name)+' rotation <select data-outgame="'+esc(g.id)+'" data-outteam="'+esc(t.id)+'"><option value="">Estimated rotation</option>'+rows.map(p=>'<option value="'+esc(p[0])+'" '+(unavailable[g.id]?.[t.id]===p[0]?'selected':'')+'>'+esc(p[0])+' out</option>').join('')+'</select></label>'};
  if(expanded===g.id)extra='<div class="game-details">'+(rec?'<p>'+rec.possessions+' simulated possessions per side · '+rec.sections.map(z=>z[0]+' '+z[1]+'–'+z[2]).join(' · ')+'</p>'+rec.leaders.map((z,i)=>'<p><b>'+esc((i?b:a).name)+'</b>: '+(z.length?z.map(k=>esc(k[0])+' '+k[1]).join(', ')+' projected points':'No individual projections')+'</p>').join(''):'<p>Choose an optional absence before simulating. No live injury data is assumed.</p>')+opt(a)+opt(b)+'</div>';
 }
 return '<article class="match" id="match-'+g.id+'"><header><span>'+g.id+'</span><span>'+ (rec?'Simulated final'+(rec.ot?' · '+(rec.ot===1?'OT':rec.ot+'OT'):''):s.winner?'Manual winner':ready?'Ready to play':'Awaiting winners')+'</span></header>'+teamLine(g,g.a,s.a,s.winner,0)+teamLine(g,g.b,s.b,s.winner,1)+preview+(ready?'<div class="match-actions">'+button('play',rec?'Replay game':'Play game','data-match="'+g.id+'"')+button('details',expanded===g.id?'Hide gamefile':'Gamefile','data-match="'+g.id+'" aria-expanded="'+(expanded===g.id)+'"')+'</div>':'')+extra+'</article>';
}
function trackLine(){
 if(!tracked||!cup.teams[tracked])return '';
 const t=cup.teams[tracked], found=cup.games.filter(g=>{const s=scores.result[g.id];return s.a===tracked||s.b===tracked;});
 const lost=found.find(g=>scores.result[g.id].winner&&scores.result[g.id].winner!==tracked);
 const next=found.find(g=>!scores.result[g.id].winner), p=cup.regions[t.r];
 const txt=lost?'Eliminated in '+lost.id+'.':scores.champion===tracked?'Champion.':next?(p.holders[t.id]?'Opening bye. ':'')+'Next: '+next.id+'.':'All available games picked.';
 return '<div class="tracker"><strong>'+esc(t.name)+'</strong> '+esc(txt)+'</div>';
}
function regional(){
 const p=cup.regions[region], gm=gamesById();
 return '<section class="view"><h2>'+REGIONS[region]+' regional bracket</h2><p class="muted">'+p.list.length+' teams · '+p.bye+' byes · click either team when both are known.</p><div class="filters" aria-label="Select region">'+REGIONS.map((n,i)=>button('region',n,'data-value="'+i+'" aria-pressed="'+(i===region)+'"')).join('')+'</div>'+trackLine()+p.groups.map((ids,i)=>{const size=p.size/2**i,k=p.prefix+'-'+i;
    return '<details class="round" data-round="'+k+'" '+(open.has(k)||(!tracked&&i===0)?'open':'')+'><summary>'+ (i===0?'Opening round':size===2?'Regional final':size===4?'Regional semifinals':'Round of '+size)+' · '+ids.length+' games</summary><div class="roundgrid">'+ids.map(id=>match(gm[id])).join('')+'</div></details>'}).join('')+'</section>';
}
function finals(){
 const gm=gamesById();return '<section class="view"><h2>Final Four</h2><p class="muted">The four regional champions face off. Semifinal pairings are part of the draw.</p>'+champ()+'<details class="round" open><summary>National semifinals</summary><div class="roundgrid">'+match(gm['F4-1'])+match(gm['F4-2'])+'</div></details><details class="round" open><summary>National championship</summary><div class="roundgrid">'+match(gm.Title)+'</div></details></section>';
}
function fieldView(){
 return '<section class="view"><h2>Find any team</h2><p class="muted">Select a school to jump to its first game.</p><div class="fieldtop"><input id="search" type="search" aria-label="Search team or conference" placeholder="Search school or conference…" value="'+esc(query)+'"><select id="division" aria-label="Filter division"><option value="any">All divisions</option>'+[1,2,3].slice(0,capDiv).map(d=>'<option value="'+d+'" '+(division===String(d)?'selected':'')+'>'+DIV[d]+'</option>').join('')+'</select><select id="listingRegion" aria-label="Filter region"><option value="any">All regions</option>'+REGIONS.map((x,i)=>'<option value="'+i+'" '+(listingRegion===String(i)?'selected':'')+'>'+x+'</option>').join('')+'</select></div><div id="field-results"></div></section>'
}
const canon=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
function renderList(){
 const el=$('#field-results');if(!el)return;
 const q=canon(query.trim());const t=Object.values(cup.teams).filter(t=>(division==='any'||String(t.div)===division)&&(listingRegion==='any'||String(t.r)===listingRegion)&&(!q||canon(t.name).includes(q)||canon(t.conf).includes(q))).sort((a,b)=>a.name.localeCompare(b.name));
 el.innerHTML='<p class="muted" role="status">'+fmt(t.length)+' matching teams</p><ul class="fieldrows">'+t.slice(0,limit).map(x=>'<li><button data-action="track" data-value="'+esc(x.id)+'">'+logo(x)+'<span><b>'+esc(x.name)+'</b><small>'+REGIONS[x.r]+' · '+esc(x.state)+' · '+esc(x.conf||'Independent')+'</small></span>'+badge(x.div)+'</button></li>').join('')+'</ul>'+(t.length>limit?button('more','Show 80 more'):'');
}
function proof(){
 const f=field.editions[edition].sources;
 const date=s=>String(s||'').slice(0,10);
 return '<p><strong>Draw '+pick().seed+'</strong> · '+field.snapshot+' roster snapshot. New draws randomize slots; the same number recreates the same draw.</p><ul>'+[1,2,3].slice(0,capDiv).map(d=>'<li><a href="'+esc(f[d].url)+'">'+DIV[d]+' field</a>: '+f[d].count+' programs, snapshot '+esc(date(f[d].date))+'.'+(d===2&&f[d].target&&f[d].target!==f[d].count?' The ledger lists a target of '+f[d].target+'; unverified membership is not inserted into the draw.':'')+'</li>').join('')+'</ul><p><strong>Model snapshot:</strong> '+esc(model()?.as_of||'loading')+' · '+fmt(model()?.games||0)+' finals. Cross-division samples are sparse and nonrepresentative; results are simulations, not calibrated cross-division predictions. Exact bridge sample counts: DI–DII '+(model()?.bridge_n?.[12]||0)+', DI–DIII '+(model()?.bridge_n?.[13]||0)+', DII–DIII '+(model()?.bridge_n?.[23]||0)+'.</p><p>DI uses the NCAA NET roster, not its order. DII uses the published member roster. DIII uses NCAA sport-sponsorship identities retained in the DIII ledger; its RETRO locks are unchanged.</p><p>Teams are grouped by campus state. DI campus states come from the <a href="https://en.wikipedia.org/wiki/List_of_NCAA_Division_I_institutions">school location table</a> and a crosswalk for abbreviated school names. Region sizes are not forced equal.</p><p>Within each region, the draw ignores rank, record, conference and division. Byes are assigned at random to distinct opening-game slots. All games are single elimination. The simulator uses opponent-adjusted scoring, measured pace where available, and a provisional division adjustment. Verified box scores inform real-player scoring shares and optional absences. Teams with sparse records regress toward their division average. No current injury or minutes estimates are implied. DIII uses sourced team results, but individual projections and official DIII RETRO certification remain withheld. The engine does not edit RETRO or real scores. If authentic logo artwork is not verified, the card uses school initials. Model results and picks are saved only in this browser. A copied draw link shares the pairings, not picks.</p>';
}
function startView(v){view=v;confirmAction='';note='';render()}
function render(){
 $('#gender').innerHTML=['men','women'].map(g=>button('edition',g==='men'?'Men’s tournament':'Women’s tournament','data-value="'+g+'" aria-pressed="'+(edition===g)+'"')).join('');
 const teams=active();
 $('#scope').innerHTML=[[3,'DI–DIII'],[2,'DI–DII']].map(([n,t])=>button('scope',t,'data-value="'+n+'" aria-pressed="'+(capDiv===n)+'"')).join('');
 $('#stats').innerHTML=[[teams.length,'Teams'],[cup.games.length,'Games'],[4,'Regions'],[Object.keys(scores.picks).length,'Winners picked']].map(([n,l])=>'<div class="stat"><b>'+fmt(n)+'</b><span>'+l+'</span></div>').join('');
 $('#tabs').innerHTML=Object.entries(tabLabels).map(([k,n])=>button('view',n,'data-value="'+k+'" aria-pressed="'+(view===k)+'"')).join('');
 $('#panel').innerHTML=({overview,regional,finals,field:fieldView})[view]();
 $('#proof').innerHTML=proof();renderList();
}
document.addEventListener('error',e=>{if(e.target.matches?.('.logo img')){if(e.target.dataset.atlas){const glyph=e.target.closest('.logo'),window=e.target.parentElement; glyph.classList.remove('logo--crest','logo--dark'); glyph.append(e.target); window.remove(); e.target.removeAttribute('style'); delete e.target.dataset.atlas;}const [a,...b]=e.target.dataset.fallback.split('|').filter(Boolean);if(a){e.target.dataset.fallback=b.join('|');e.target.src=a;}else e.target.remove();}},true);
document.addEventListener('toggle',e=>{const k=e.target.dataset?.round;if(k)e.target.open?open.add(k):open.delete(k);},true);
document.addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;limit=80;renderList()}});
document.addEventListener('change',e=>{if(e.target.dataset?.outgame){const g=e.target.dataset.outgame; unavailable[g]??={};unavailable[g][e.target.dataset.outteam]=e.target.value;return;}if(e.target.id==='division'||e.target.id==='listingRegion'){if(e.target.id==='division')division=e.target.value;else listingRegion=e.target.value;limit=80;renderList()}});
document.addEventListener('click',async e=>{
 const el=e.target.closest('button[data-action]');if(!el||!cup)return;
 const {action,value,team,match:id,pos}=el.dataset;
 if(action==='scope'){capDiv=Number(value);expanded='';unavailable={};tracked='';division='any';listingRegion='any';calculate();startView('overview');}
 if(action==='edition'){const old=edition;edition=value;expanded='';unavailable={};try{await ensure();}catch{edition=old;note='This edition’s model could not load. Try again.';render();return;}tracked='';query='';division='any';listingRegion='any';limit=80;calculate();startView('overview');}
 if(action==='view')startView(value);
 if(action==='region'){region=Number(value);tracked='';open.add(cup.regions[region].prefix+'-0');startView('regional');}
 if(action==='track'){
    tracked=value;const t=cup.teams[value];region=t.r;
    const g=cup.games.find(m=>m.a.id===value||m.b.id===value);
    if(g)open.add(g.pool+'-'+g.round);
    startView('regional');if(g)document.getElementById('match-'+g.id)?.scrollIntoView({block:'center'});
 }
 if(action==='more'){limit+=80;renderList();}
 if(action==='win'){
    const s=scores.result[id];if(!s?.a||!s?.b||![s.a,s.b].includes(team))return;
    delete pick().played[id];if(s.winner===team)delete pick().picks[id];else pick().picks[id]=team;
    update();render(); document.querySelector('[data-match="'+id+'"][data-pos="'+pos+'"]')?.focus({preventScroll:true});
 }
 if(action==='draw'||action==='reset'){confirmAction=action;note='';render();}
 if(action==='confirm'){
    if(confirmAction==='draw'){pick().seed=fresh();const u=new URL(location.href);u.searchParams.delete('draw');history.replaceState(null,'',u);}
    pick().picks={};pick().played={};pick().run=0;expanded='';unavailable={};confirmAction='';tracked='';calculate();render();
 }
 if(action==='cancel'){confirmAction='';render();}
 if(action==='details'){expanded=expanded===id?'':id;render();}
 if(action==='play'){
    const st=scores.result[id];if(!st?.a||!st?.b)return;
    const run=++pick().run;const rec=play(model(),cup.teams[st.a],cup.teams[st.b],gameSeed(pick().seed,id,st.a,st.b,run),{out:unavailable[id]||{}});
    pick().played[id]=rec;pick().picks[id]=rec.winner;update();expanded=id;render();document.getElementById('match-'+id)?.scrollIntoView({block:'nearest'});
 }
 if(action==='simulate'){
    const run=++pick().run, winners={};for(const m of cup.games){const a=m.a.type==='team'?m.a.id:winners[m.a.id],b=m.b.type==='team'?m.b.id:winners[m.b.id];const manual=pick().picks[m.id];if(manual===a||manual===b){winners[m.id]=manual;continue;}const rec=play(model(),cup.teams[a],cup.teams[b],gameSeed(pick().seed,m.id,a,b,run),{out:unavailable[m.id]||{}});winners[m.id]=rec.winner;pick().picks[m.id]=rec.winner;pick().played[m.id]=rec;}
    update();startView('finals');
 }
 if(action==='link'){
    const u=new URL(location.href);u.searchParams.set('edition',edition);u.searchParams.set('draw',pick().seed);u.searchParams.set('scope',capDiv===2?'di-dii':'di-diii');
    try{await navigator.clipboard.writeText(u.href);note='Draw link copied.';}catch{note='Draw link: '+u.href;}render();
 }
});
try{
 const r=await fetch(asset('field.json'));if(!r.ok)throw Error('roster unavailable');field=await r.json();await ensure();await Promise.all([fetch(asset('tiles/crest-coordinates-v2.json')).then(r=>r.ok?r.json():{}).then(x=>{crestCoordinates=x;}).catch(()=>{}),fetch(asset('logos.json')).then(r=>r.ok?r.json():{}).then(x=>{logoOverrides=x;}).catch(()=>{})]);calculate();render();
}catch(e){$('#panel').textContent='The roster could not load. Refresh to try again.';console.error(e);}
