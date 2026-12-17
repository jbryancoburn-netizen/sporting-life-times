import {createSingleCup} from './assets/cbb-hoops-cup/single-game-cup.mjs';
const base=new URL('./',import.meta.url),assets='assets/cbb-hoops-cup/', $=id=>document.getElementById(id);
const q=new URL(location.href).searchParams, storeKey='slt-summer-single-game-v1';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dates=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const df=d=>dates.format(new Date(d+'T12:00:00Z'));
const nfmt=new Intl.NumberFormat('en-US');
const legal=x=>Number.isSafeInteger(x)&&x>=1&&x<=4294967295;
let state={records:{},last:{}};
try {const parsed=JSON.parse(localStorage.getItem(storeKey)??'null');if(parsed?.records&&parsed?.last)state=parsed;}catch{}
const parsedSeed=Number(q.get('seed')??state.last.seed??2027);
let edition=(q.get('gender')??state.last.edition)==='women'?'women':'men',seed=legal(parsedSeed)?parsedSeed:2027;
let version=(q.get('engine')??String(state.last.version??2))==='1'?1:2;
const validRegion=r=>['0','1','2','3','national'].includes(String(r));
let region=validRegion(q.get('region')??state.last.region)?String(q.get('region')??state.last.region):'0';
let field=null,logoTiles={},gamedesk=null,fetching=false,generation=0,latest=null,historyLimit=12,playedIds=[];
const models={};
const storageId=()=>[field?.snapshot??field?.season,edition,seed,version].join('|');
const stored=()=>Object.hasOwn(state.records,storageId())?state.records[storageId()]:null;
function save(){
 if(gamedesk)state.records[storageId()]={ids:playedIds,revealed:gamedesk.isRevealed()};
 state.last={edition,seed,version,region};
 try{localStorage.setItem(storeKey,JSON.stringify(state));}catch{}
}
function changeURL(){
 const u=new URL(location.href);u.searchParams.set('gender',edition);u.searchParams.set('seed',String(seed));u.searchParams.set('engine',String(version));u.searchParams.delete('through');u.searchParams.set('region',region);
 history.replaceState(null,'',u.href);

}
const get=async f=>{const r=await fetch(new URL(assets+f,base));if(!r.ok)throw Error('Could not load '+f);return r.json();};
function mark(t){
 const p=logoTiles[edition]?.[t.id], initial=t.name.match(/[\p{L}\d]+/gu)?.slice(0,2).map(x=>x[0]).join('').toUpperCase()??'–';
 if(!Array.isArray(p)||p.length!==3||!p.every(Number.isInteger)||p[0]<0||p[0]>30||p[1]<0||p[1]>9||p[2]<0||p[2]>9)return '<span class="crest" aria-hidden="true">'+esc(initial)+'</span>';
 const src=new URL(assets+'tiles/crests-v2-'+String(p[0]).padStart(2,'0')+'.webp',base);
 return '<span class="crest crest--img" aria-hidden="true"><span>'+esc(initial)+'</span><img loading="lazy" alt="" data-crest="true" src="'+esc(src.href)+'" style="left:'+(-24*p[1])+'px;top:'+(-24*p[2])+'px"></span>';
}
const school=id=>gamedesk.cup.teams[id];
const team=(id,score,win)=>{const t=school(id);return '<div class="team'+(win?' winner':'')+'">'+mark(t)+'<span class="team-name">'+esc(t.name)+'</span><span class="badge d'+t.div+'">'+['','DI','DII','DIII'][t.div]+'</span><span class="score">'+(Number.isFinite(score)?score:'')+'</span></div>';};
const matchName=g=>school(g.away).name+' vs. '+school(g.home).name;
const stage=g=>g.label??g.round??'Bracket game';
const meta=g=>'<div class="single-summary"><span>'+esc(stage(g))+' · '+df(g.date)+'</span><span>'+esc(g.city)+'</span></div>';
function final(g,detail=true){
 if(!g)return '<p class="empty">No games played yet.</p>';
 const status=g.overtime?'Simulated final · '+(g.overtime===1?'OT':g.overtime+'OT'):'Simulated final';
 const p=detail?'<details class="gamefile"><summary>Gamefile</summary><table><thead><tr><th>Period</th><th>'+esc(school(g.away).name)+'</th><th>'+esc(school(g.home).name)+'</th></tr></thead><tbody>'+g.periods.map(r=>'<tr><th scope="row">'+esc(r[0])+'</th><td>'+r[1]+'</td><td>'+r[2]+'</td></tr>').join('')+'</tbody></table><ul>'+[g.away,g.home].map((id,i)=>{
  const z=g.box?.[i], p=z?.players??g.leaders?.[i]??[];
  return '<li>'+esc(school(id).name)+': '+(p.length?p.map(([n,v])=>esc(n)+' '+v+' pts').join(', ')+(z?.other?' · '+z.other+' other team points':''):'Team-level scoring only')+'</li>';
 }).join('')+'</ul></details>':'';
 return '<article class="game">'+meta(g)+'<p class="game-status">'+esc(status)+'</p>'+team(g.away,g.scoreAway,g.winner===g.away)+team(g.home,g.scoreHome,g.winner===g.home)+p+'</article>';
}
function runStatus(txt){$('single-status').textContent=txt;}
function renderHistory(){
 const rows=gamedesk?.played()??[];
 $('single-history-title').textContent='Played games ('+nfmt.format(rows.length)+')';
 $('single-history').innerHTML=rows.length?'<div class="history-grid">'+rows.slice(-historyLimit).reverse().map(h=>'<div class="historical-game">'+final(h,false)+'</div>').join('')+'</div>':'<p class="empty">Your finals will appear here.</p>';
 $('single-more').hidden=historyLimit>=rows.length;
}
const board=$('cup-board'), viewport=$('cup-scroll'), rounds=$('cup-round'), filter=$('single-filter');
const token=(id)=>esc(id);
const linkTo=(id,label)=>'<button type="button" class="cup-path" data-jump="'+token(id)+'">'+esc(label)+'</button>';
function bracketCard(g,targets){
 const f=g.result, ready=Boolean(g.away&&g.home&&!f);
 const slot=(id,ref,score)=>{
  const name=Object.hasOwn(gamedesk.cup.teams,ref)?null:ref;
  const from=name?'<span class="cup-feeder">'+linkTo(ref,'From '+ref)+'</span>':'';
  return (id?team(id,score,f?.winner===id):'<div class="team cup-pending">Winner of '+esc(ref)+'</div>')+from;
 };
 const status=f?'Simulated final'+(f.overtime?' · '+(f.overtime===1?'OT':f.overtime+'OT'):''):ready?'Ready':'Waiting for winner';
 const next=targets.get(g.id);
 return '<article class="game cup-match '+(f?'is-final':ready?'is-ready':'is-waiting')+'" id="cup-game-'+token(g.id)+'" tabindex="-1" aria-label="'+token(g.id)+': '+esc(status)+'"><div class="cup-card-meta"><span>'+esc(g.id)+'</span><span>'+esc(g.city)+'</span></div><p class="game-status">'+esc(status)+'</p>'+slot(g.away,g.awayRef,f?.scoreAway)+slot(g.home,g.homeRef,f?.scoreHome)+'<div class="cup-card-actions">'+(ready?'<button type="button" class="play-game" data-play="'+token(g.id)+'" aria-label="Play one game: '+esc(matchName(g))+'">Play one game</button>':f?'<button type="button" class="quiet" data-gamefile="'+token(g.id)+'" aria-label="Gamefile: '+esc(matchName(g))+'">Gamefile</button>':'')+(next?linkTo(next,next.startsWith('qual-')?'Qualifier slot':'Next: '+next):'')+'</div></article>';
}
function renderBoard(){
 const y=viewport.scrollTop,x=viewport.scrollLeft;
 const needle=filter.value.trim().toLowerCase();
 const all=gamedesk.games(), national=region==='national', r=national?null:gamedesk.cup.regions[Number(region)];
 $('cup-regions').innerHTML=[...gamedesk.cup.regions.map(r=>[String(r.region),r.name]),['national','National 64']].map(([key,label])=>'<button type="button" class="quiet" data-region="'+key+'" aria-pressed="'+(key===region)+'">'+label+'</button>').join('');
 const games=all.filter(g=>g.region===(r?.region??null)), finals=games.filter(g=>g.result).length, ready=games.filter(g=>!g.result&&g.away&&g.home).length;
 const refs=r?gamedesk.cup.qualifierRefs[r.region]:[], resultMap=new Map(games.map(g=>[g.id,g.result]));
 const qualified=refs.filter(ref=>Object.hasOwn(gamedesk.cup.teams,ref)||resultMap.get(ref)).length;
 $('cup-region-title').textContent=r?r.name+' regional bracket':'National 64 bracket';
 $('cup-region-info').textContent=r?r.teams.length+' schools · '+r.byes+' opening byes · '+qualified+'/16 National 64 spots filled · '+finals+'/'+games.length+' games played · '+ready+' ready':gamedesk.isRevealed()?finals+'/63 games played · '+ready+' ready · Eight host-city pods':'Opens after all four regional brackets are complete. Drawing the National 64 does not play a game.';
 $('single-reveal').hidden=!gamedesk.canReveal();
 filter.disabled=!games.length;rounds.disabled=!games.length;
 const selectedRound=rounds.value;
 const grouped=new Map();
 for(const g of games){if(!grouped.has(g.round))grouped.set(g.round,[]);grouped.get(g.round).push(g);}
 const targets=new Map();
 for(const g of games)for(const ref of [g.awayRef,g.homeRef])if(!Object.hasOwn(gamedesk.cup.teams,ref))targets.set(ref,g.id);
 refs.forEach((ref,i)=>targets.set(ref,'qual-'+i));
 const columns=[...grouped].map(([key,gs])=>{
  const shown=needle?gs.filter(g=>[g.id,g.city,g.label,g.away&&school(g.away).name,g.home&&school(g.home).name].some(v=>String(v??'').toLowerCase().includes(needle))):gs;
  const head=gs[0].label;
  return {key,label:head,markup:'<section class="cup-round" id="cup-round-'+key+'" aria-label="'+esc(head)+'"><header><h4>'+esc(head)+'</h4><p>'+df(gs[0].date)+' · '+gs.filter(g=>g.result).length+'/'+gs.length+' final</p></header><div class="cup-games">'+(shown.length?shown.map(g=>bracketCard(g,targets)).join(''):'<p class="empty">No matching games in this round.</p>')+'</div></section>'};
 });
 if(r)columns.push({key:'qualifiers',label:'National qualifiers',markup:'<section class="cup-round cup-qualifiers" id="cup-round-qualifiers"><header><h4>National qualifiers</h4><p>'+qualified+'/16 places filled</p></header><div class="cup-games">'+refs.map((ref,i)=>{
  const id=Object.hasOwn(gamedesk.cup.teams,ref)?ref:resultMap.get(ref)?.winner;
  return '<article class="game cup-match" id="cup-game-qual-'+i+'" tabindex="-1"><p class="game-status">Qualifier '+(i+1)+'</p>'+(id?team(id):'<p>Winner of '+esc(ref)+'</p>')+(resultMap.has(ref)?linkTo(ref,'From '+ref):'')+'</article>';
 }).join('')+'</div></section>'});
 rounds.innerHTML=columns.map(c=>'<option value="'+c.key+'">'+esc(c.label)+'</option>').join('');
 if(columns.some(c=>String(c.key)===selectedRound))rounds.value=selectedRound;
 board.innerHTML=columns.length?columns.map(c=>c.markup).join(''):'<p class="empty">No national matchups yet. Your 64 qualifiers earn their places in the regional brackets above.</p>';
 viewport.scrollLeft=x;viewport.scrollTop=y;
}
function jump(id){
 let target=$('cup-game-'+id);
 if(!target&&filter.value){filter.value='';renderBoard();target=$('cup-game-'+id);}
 if(!target)return;
 const col=target.closest('.cup-round');
 if(col)rounds.value=col.id.slice('cup-round-'.length);
 target.scrollIntoView({block:'nearest',inline:'nearest'});
 target.focus({preventScroll:true});
}
function render(){
 filter.disabled=!gamedesk||fetching;
 if(!gamedesk||fetching){
  board.innerHTML='<p class="empty">Loading the bracket…</p>';$('cup-regions').innerHTML='';
  $('single-latest-wrap').hidden=true;$('single-champion').innerHTML='';return;
 }
 const champ=gamedesk.champion();
 $('single-champion').innerHTML=champ?'<p class="champ"><strong>Your Summer Cup champion:</strong> '+esc(champ.name)+'</p>':'';
 $('single-latest-wrap').hidden=!latest;
 $('single-latest').innerHTML=final(latest);
 renderBoard();
 runStatus(nfmt.format(playedIds.length)+' games played · Draw '+seed);
 if($('single-history-title').parentElement?.open)renderHistory();
 else $('single-history-title').textContent='Played games ('+nfmt.format(playedIds.length)+')';
}
async function loadDraw(g=edition,s=seed,v=version){
 if(!legal(s)||!['men','women'].includes(g)||![1,2].includes(v))return;
 const current=++generation;
 edition=g;seed=s;version=v;fetching=true;gamedesk=null;latest=null;playedIds=[];historyLimit=12;
 $('single-edition').value=g;$('single-seed').value=String(s);$('single-version').value=String(v);$('single-filter').value='';
 changeURL();render();runStatus('Loading your draw…');
 try{
  const model=models[g]??=(await get('model-'+g+'.json'));
  if(current!==generation)return;
  const prior=stored();playedIds=Array.isArray(prior?.ids)?[...prior.ids]:[];
  gamedesk=createSingleCup({field,model,edition:g,seed:s,engineVersion:v,played:playedIds,revealed:prior?.revealed===true});
  latest=gamedesk.played().at(-1)??null;
  $('single-data').textContent='Real schools · '+field.snapshot+' model snapshot · Named scoring only where verified box profiles support it.';
  save();
 }catch(e){console.error(e);if(current===generation)runStatus('Could not load this draw. Try Open draw again.');}
 finally{if(current===generation){fetching=false;if(gamedesk)render();}}
}
$('single-form').addEventListener('submit',e=>{e.preventDefault();loadDraw($('single-edition').value,Number($('single-seed').value),Number($('single-version').value));});
$('single-edition').addEventListener('change',e=>loadDraw(e.target.value,seed,version));
$('single-version').addEventListener('change',e=>loadDraw(edition,seed,Number(e.target.value)));
$('single-random').addEventListener('click',()=>loadDraw(edition,crypto.getRandomValues(new Uint32Array(1))[0]||1,version));
filter.addEventListener('input',()=>{if(gamedesk)renderBoard();});
rounds.addEventListener('change',()=>{$('cup-round-'+rounds.value)?.scrollIntoView({block:'nearest',inline:'start'});});
function selectRegion(key){
 if(!validRegion(key)||!gamedesk)return;
 region=key;filter.value='';save();changeURL();viewport.scrollLeft=viewport.scrollTop=0;
 rounds.value='';renderBoard();$('cup-regions').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
}
$('cup-regions').addEventListener('click',e=>{const b=e.target.closest('[data-region]');if(b)selectRegion(b.dataset.region);});
board.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b||fetching||!gamedesk)return;
 if(b.dataset.jump){jump(b.dataset.jump);return;}
 if(b.dataset.gamefile){
  const selected=gamedesk.games().find(g=>g.id===b.dataset.gamefile)?.result;
  if(!selected)return;
  $('result-title').textContent='Gamefile · '+matchName(selected);
  $('single-latest-wrap').hidden=false;
  $('single-latest').innerHTML=final(selected);
  $('single-latest').querySelector('details')?.setAttribute('open','');
  $('single-latest-wrap').scrollIntoView({block:'nearest'});
  $('result-title').setAttribute('tabindex','-1');$('result-title').focus({preventScroll:true});
  return;
 }
 if(!b.dataset.play)return;
 const one=gamedesk.play(b.dataset.play);
 if(!one)return;
 playedIds.push(one.id);latest=one;save();
 $('result-title').textContent='Gamefile';
 render();jump(one.id);
 const winner=school(one.winner).name;
 runStatus(nfmt.format(playedIds.length)+' played · '+winner+' advances · '+school(one.away).name+' '+one.scoreAway+', '+school(one.home).name+' '+one.scoreHome);
});
$('single-reveal').addEventListener('click',()=>{if(gamedesk?.reveal()){save();selectRegion('national');runStatus(nfmt.format(playedIds.length)+' games played · National 64 drawn');}});
$('single-copy').addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(location.href);runStatus('Draw link copied. Results stay on this browser.');}
 catch{changeURL();runStatus('Copy the draw link from the address bar.');}
});
$('single-history-title').parentElement?.addEventListener('toggle',e=>{if(e.target.open)renderHistory();});
$('single-more').addEventListener('click',()=>{historyLimit+=12;renderHistory();});
for(const id of ['cup-board','single-latest','single-history'])$(id).addEventListener('error',e=>{if(e.target.dataset?.crest==='true'){e.target.parentNode.classList.remove('crest--img');e.target.remove();}},true);
Promise.all([get('field.json'),get('tiles/crest-coordinates-v2.json').catch(()=>({}))]).then(([f,tiles])=>{field=f;logoTiles=tiles;loadDraw();}).catch(e=>{console.error(e);runStatus('The field data could not be loaded. Refresh to try again.');});
