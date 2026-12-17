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
let field=null,logoTiles={},gamedesk=null,fetching=false,generation=0,picked='',latest=null,historyLimit=12,playedIds=[];
const models={};
const storageId=()=>[field?.snapshot??field?.season,edition,seed,version].join('|');
const stored=()=>Object.hasOwn(state.records,storageId())?state.records[storageId()]:null;
function save(){
 if(gamedesk)state.records[storageId()]={ids:playedIds,revealed:gamedesk.isRevealed()};
 state.last={edition,seed,version};
 try{localStorage.setItem(storeKey,JSON.stringify(state));}catch{}
}
function changeURL(){
 const u=new URL(location.href);u.searchParams.set('gender',edition);u.searchParams.set('seed',String(seed));u.searchParams.set('engine',String(version));u.searchParams.delete('through');
 history.replaceState(null,'',u.href);
 $('single-bracket').href='summer-cup-bracket.html?gender='+edition;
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
function render(){
 const select=$('single-match'),filter=$('single-filter'),button=$('single-play'),reveal=$('single-reveal');
 select.disabled=button.disabled=filter.disabled=!gamedesk||fetching;reveal.hidden=!gamedesk?.canReveal();
 if(!gamedesk||fetching){
  select.innerHTML='';$('single-matchup').innerHTML='<p class="empty">Loading the bracket…</p>';
  $('single-latest').innerHTML=final(null);$('single-champion').innerHTML='';return;
 }
 const ready=gamedesk.ready(), search=filter.value.trim().toLowerCase();
 const shown=ready.filter(g=>[matchName(g),g.city,stage(g)].some(t=>String(t).toLowerCase().includes(search)));
 if(!shown.some(x=>x.id===picked))picked=shown[0]?.id??'';
 const g=shown.find(x=>x.id===picked);
 select.disabled=button.disabled=!g;
 select.innerHTML=shown.map(g=>'<option value="'+esc(g.id)+'"'+(g.id===picked?' selected':'')+'>'+esc(df(g.date)+' · '+matchName(g))+'</option>').join('');
 const champ=gamedesk.champion();
 $('single-matchup').innerHTML=g?'<article class="game">'+meta(g)+team(g.away)+team(g.home)+'</article>':
 '<p class="empty">'+(search?'No ready matchups match that search.':gamedesk.canReveal()?'Regionals complete. Reveal the national 64 to continue.':champ?'Tournament complete.':'No matchups are unlocked yet.')+'</p>';
 $('single-champion').innerHTML=champ?'<p class="champ"><strong>Your Summer Cup champion:</strong> '+esc(champ.name)+'</p>':'';
 $('single-latest').innerHTML=final(latest);runStatus(nfmt.format(playedIds.length)+' games played · '+nfmt.format(ready.length)+' ready');
 if($('single-history-title').parentElement?.open)renderHistory();
 else $('single-history-title').textContent='Played games ('+nfmt.format(playedIds.length)+')';
}
async function loadDraw(g=edition,s=seed,v=version){
 if(!legal(s)||!['men','women'].includes(g)||![1,2].includes(v))return;
 const current=++generation;
 edition=g;seed=s;version=v;fetching=true;gamedesk=null;picked='';latest=null;playedIds=[];historyLimit=12;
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
$('single-filter').addEventListener('input',render);
$('single-match').addEventListener('change',e=>{picked=e.target.value;render();});
$('single-play').addEventListener('click',()=>{
 if(fetching||!gamedesk||!picked)return;
 const one=gamedesk.play(picked);
 if(!one)return;
 playedIds.push(one.id);latest=one;save();render();
});
$('single-reveal').addEventListener('click',()=>{if(gamedesk?.reveal()){save();render();runStatus(nfmt.format(playedIds.length)+' games played · National 64 revealed');}});
$('single-copy').addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(location.href);runStatus('Draw link copied. Results stay on this browser.');}
 catch{changeURL();runStatus('Copy the draw link from the address bar.');}
});
$('single-history-title').parentElement?.addEventListener('toggle',e=>{if(e.target.open)renderHistory();});
$('single-more').addEventListener('click',()=>{historyLimit+=12;renderHistory();});
for(const id of ['single-matchup','single-latest','single-history'])$(id).addEventListener('error',e=>{if(e.target.dataset?.crest==='true'){e.target.parentNode.classList.remove('crest--img');e.target.remove();}},true);
Promise.all([get('field.json'),get('tiles/crest-coordinates-v2.json').catch(()=>({}))]).then(([f,tiles])=>{field=f;logoTiles=tiles;loadDraw();}).catch(e=>{console.error(e);runStatus('The field data could not be loaded. Refresh to try again.');});
