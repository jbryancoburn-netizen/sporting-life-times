import {rehearse,REHEARSAL_DATES as DAYS} from './assets/cbb-hoops-cup/rehearsal-engine.mjs';
const DARK_CRESTS=new Set(["0:0:6","0:1:3","0:1:7","0:3:1","0:4:2","0:5:6","0:5:8","0:6:1","0:7:5","0:9:1","10:1:8","10:3:2","10:7:0","10:7:4","10:7:5","1:0:9","1:1:4","1:6:0","1:7:7","1:9:6","2:3:7","2:4:3","3:0:3","3:0:4","3:1:5","3:2:9","3:4:8","4:0:2","4:0:4","4:0:8","4:2:3","4:5:5","4:7:8","4:9:0","5:1:1","5:2:5","5:5:3","5:6:0","5:9:1","6:0:1","6:2:9","6:3:0","6:3:4","6:5:2","6:8:5","7:0:6","7:0:8","7:5:7","7:5:8","7:6:3","7:6:4","7:7:5","7:7:7","7:9:5","8:0:0","8:1:6","8:2:0","8:4:3","8:4:7","8:6:9","8:9:3","8:9:4","9:0:4","9:4:1","9:6:0","9:8:0"]);
const $=id=>document.getElementById(id), h=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=new URL('./',import.meta.url), dataPath='assets/cbb-hoops-cup/', limit=24, storage='slt-summer-rehearsal-v1';
const nf=new Intl.NumberFormat('en-US');
const dateName=d=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const dateIndex=d=>DAYS.findIndex(a=>a[0]===d);
const legal=n=>Number.isSafeInteger(n)&&n>=1&&n<=4294967295;
const u=new URL(location.href);
let saved={};
try{saved=JSON.parse(localStorage.getItem(storage)??'{}')??{};}catch{}
let gender=(u.searchParams.get('gender')??saved.gender)==='women'?'women':'men';
const askedSeed=Number(u.searchParams.get('seed')??saved.seed??2027);
let seed=legal(askedSeed)?askedSeed:2027;
const savedDate=u.searchParams.has('seed')?'':saved.last;
let cursor=dateIndex(u.searchParams.get('through')??savedDate??'');
let engineVersion=u.searchParams.get('engine')==='2'?2:u.searchParams.get('engine')==='1'?1:u.searchParams.has('seed')?1:saved.engineVersion===2?2:saved.engineVersion===1||saved.last?1:2;
let viewed=cursor, max=limit, field=null, marks={}, run=null, loading=false, generation=0;
const models={};
function crest(t){
 const p=marks[gender]?.[t?.id], initials=(t?.name??'').match(/[\p{L}\d]+/gu)?.slice(0,2).map(w=>w[0]).join('').toUpperCase()||'–';
 if(!Array.isArray(p)||p.length!==3||!p.every(Number.isInteger)||p[0]<0||p[0]>50||p[1]<0||p[1]>9||p[2]<0||p[2]>9)return '<span class="crest" aria-hidden="true">'+h(initials)+'</span>';
 const src=dataPath+'tiles/crests-v2-'+String(p[0]).padStart(2,'0')+'.webp';
 return '<span class="crest crest--img'+(DARK_CRESTS.has(p.join(':'))?' crest--dark':'')+'" aria-hidden="true"><span>'+h(initials)+'</span><img alt="" loading="lazy" data-crest="true" src="'+h(new URL(src,base).href)+'" style="left:'+(-24*p[1])+'px;top:'+(-24*p[2])+'px"></span>';
}
function team(t,points,won=false){
 return '<div class="team'+(won?' winner':'')+'">'+crest(t)+'<span class="team-name">'+h(t?.name??'To be determined')+'</span><span class="badge d'+h(t?.div??'')+'">'+h(['','DI','DII','DIII'][t?.div]??'')+'</span><span class="score">'+(Number.isFinite(points)?points:'')+'</span></div>';
}
function card(g,draw){
 const a=run.cup.teams[g.away], b=run.cup.teams[g.home];
 const caption=draw?'Rehearsal draw':g.ot?'Rehearsal final · '+(g.ot===1?'OT':g.ot+'OT'):'Rehearsal final';
 const details=draw?'':'<details class="gamefile"><summary>Gamefile</summary><table><thead><tr><th>Period</th><th>'+h(a.name)+'</th><th>'+h(b.name)+'</th></tr></thead><tbody>'+g.periods.map((p)=>'<tr><th scope="row">'+h(p[0])+'</th><td>'+p[1]+'</td><td>'+p[2]+'</td></tr>').join('')+'</tbody></table><ul>'+[a,b].map((t,i)=>'<li><b>'+h(t.name)+':</b> '+(g.leaders[i]?.length?(g.box?.[i]?.players??g.leaders[i]).map(([n,p])=>h(n)+' '+p+' pts').join(', ')+(g.box?.[i]?.other?' · '+g.box[i].other+' other team points':''):'Team-level scoring only')+'</li>').join('')+'</ul></details>';
 return '<article class="game"><p class="game-status">'+h(caption)+'</p>'+team(a,g.awayScore,g.winner===g.away)+team(b,g.homeScore,g.winner===g.home)+details+'</article>';
}
function persist(){
 try{localStorage.setItem(storage,JSON.stringify({gender,seed,engineVersion,last:DAYS[cursor]?.[0]??''}));}catch{}
}
function render(){
 const opt=$('run-day'), filter=$('run-filter');
 $('run-next').disabled=!field||loading||cursor>=DAYS.length-1;
 $('run-all').disabled=!field||loading||cursor>=DAYS.length-1;
 $('run-next').textContent=cursor<0?'Play first date':cursor>=DAYS.length-1?'Rehearsal complete':cursor+1===5?'Reveal national draw':'Play '+dateName(DAYS[cursor+1][0]);
 filter.disabled=opt.disabled=!run; $('run-more').hidden=true;
 if(!run){opt.innerHTML='';$('run-champion').innerHTML='';$('run-results').innerHTML='<p class="empty">No rehearsal games played yet.</p>';return;}
 opt.innerHTML=DAYS.slice(0,cursor+1).map(([d,label],i)=>'<option value="'+i+'"'+(i===viewed?' selected':'')+'>'+dateName(d)+' · '+h(label)+'</option>').join('');
 const champ=run.champion;
 $('run-champion').innerHTML=champ?'<div class="rehearsal-champ">'+crest(champ)+'<div>Rehearsal champion<b>'+h(champ.name)+'</b></div></div>':'';
 const [day,label]=DAYS[viewed], draw=viewed===5;
 const q=filter.value.trim().toLowerCase();
 const rows=(draw?run.national?.games.filter(g=>g.round===1):run.games.filter(g=>g.date===day))??[];
 const matches=rows.filter(g=>{
  const aa=run.cup.teams[g.away]?.name??'',bb=run.cup.teams[g.home]?.name??'';
  return (aa+' '+bb+' '+g.city).toLowerCase().includes(q);
 });
 const shown=matches.slice(0,max), byCity=new Map();
 shown.forEach(g=>{if(!byCity.has(g.city))byCity.set(g.city,[]);byCity.get(g.city).push(g);});
 const cards=[...byCity].map(([city,g])=>'<section class="city-group"><h4>'+h(city)+'</h4><div class="games">'+g.map(z=>card(z,draw)).join('')+'</div></section>').join('');
 $('run-results').innerHTML='<div class="round-head"><div><p class="kicker">'+dateName(day)+' · '+(gender==='men'?'Men':'Women')+'</p><h3>'+h(label)+'</h3></div><p>'+nf.format(matches.length)+(draw?' pairings':' games')+'</p></div>'+(cards||'<p class="empty">No games match that filter.</p>');
 $('run-more').hidden=matches.length<=shown.length;
}
async function fetchData(rel){const r=await fetch(new URL(dataPath+rel,base));if(!r.ok)throw new Error('Data response '+r.status);return r.json();}
async function modelFor(g){return models[g]??=(await fetchData('model-'+g+'.json'));}
async function playTo(i){
 if(!field||loading)return;
 if(i<0){cursor=viewed=-1;run=null;persist();render();return;}
 loading=true;render();const gen=++generation;
 $('run-summary').textContent='Simulating '+dateName(DAYS[i][0])+'…';
 try{
  const model=await modelFor(gender);
  if(gen!==generation)return;
  run=rehearse({field,model,edition:gender,seed,through:DAYS[i][0],engineVersion});
  cursor=viewed=i;max=limit;persist();
  const counts=[1,2,3].map(d=>{const f=field.editions[gender].teams.filter(t=>t.div===d);return f.filter(t=>model.teams[t.id]?.players?.length).length+'/'+f.length;});
  $('run-data').textContent='Snapshot: '+field.snapshot+'. Schools with named scoring profiles: DI '+counts[0]+', DII '+counts[1]+', DIII '+counts[2]+'. Team-only data otherwise.';
  $('run-summary').textContent=nf.format(run.games.length)+' simulated finals · draw '+seed;
 }catch(e){$('run-summary').textContent='Could not run this rehearsal. Try again.';console.error(e);}
 finally{if(gen===generation){loading=false;render();}}
}
function set(g,n,version=engineVersion){
 if(!legal(n))return;
 generation++;loading=false;
 gender=g;seed=n;engineVersion=version;cursor=viewed=-1;run=null;max=limit;
 $('run-edition').value=g;$('run-version').value=String(engineVersion);$('run-seed').value=n;$('run-filter').value='';
 $('run-summary').textContent=field?'Draw '+n+' · ready to play':'Loading the data snapshot…';
 if(field)$('run-data').textContent='Available season snapshot: '+field.snapshot+'. Named scoring only where verified player data supports it.';
 persist();render();
}
$('run-form').addEventListener('submit',e=>{e.preventDefault();set($('run-edition').value,Number($('run-seed').value),Number($('run-version').value));});
$('run-edition').addEventListener('change',e=>set(e.target.value,seed));
$('run-version').addEventListener('change',e=>set(gender,seed,Number(e.target.value)));
$('run-random').addEventListener('click',()=>set($('run-edition').value,crypto.getRandomValues(new Uint32Array(1))[0]||1));
$('run-next').addEventListener('click',()=>playTo(cursor+1));$('run-all').addEventListener('click',()=>playTo(DAYS.length-1));
$('run-day').addEventListener('change',e=>{viewed=Number(e.target.value);max=limit;render();});
$('run-filter').addEventListener('input',()=>{max=limit;render();});
$('run-more').addEventListener('click',()=>{max+=limit;render();});
$('run-results').addEventListener('error',e=>{if(e.target.dataset?.crest==='true'){e.target.parentNode.classList.remove('crest--img','crest--dark');e.target.remove();}},true);
$('run-copy').addEventListener('click',async()=>{
 const url=new URL(location.href);url.searchParams.set('gender',gender);url.searchParams.set('seed',seed);url.searchParams.set('engine',engineVersion);
 if(cursor>=0)url.searchParams.set('through',DAYS[cursor][0]);else url.searchParams.delete('through');
 try{await navigator.clipboard.writeText(url.href);$('run-summary').textContent='Rehearsal link copied';}
 catch{history.replaceState(null,'',url.href);$('run-summary').textContent='Rehearsal link is in the address bar';}
});
const resume=cursor;set(gender,seed);
Promise.all([fetchData('field.json'),fetchData('tiles/crest-coordinates-v2.json').catch(()=>({}))]).then(([f,c])=>{
 field=f;marks=c;set(gender,seed);if(resume>=0)playTo(resume);
}).catch(e=>{$('run-summary').textContent='Current data is unavailable. Refresh to retry.';console.error(e);});
