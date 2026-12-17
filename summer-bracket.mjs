import {buildSummer,summerSeed} from './assets/cbb-hoops-cup/engine-summer.mjs';
import {rehearse} from './assets/cbb-hoops-cup/rehearsal-engine.mjs';
import {renderBracket} from './bracket-view.mjs';
const root=new URL('./',import.meta.url), $=id=>document.getElementById(id);
const q=new URL(location.href).searchParams;
const regions=['East','Midwest','South','West'];
const pods=['Boston','Philadelphia','Chicago','Indianapolis','Atlanta','Dallas','Denver','Las Vegas'];
const validRegion=/^[0-3]$/.test(q.get('region')??'');
let edition=q.get('gender')==='women'?'women':'men', phase=q.get('stage')==='national'?'national':'regional';
let region=validRegion?Number(q.get('region')):0, pod=0, field=null, feed=null, crests={}, preview=null, loading=false, status='';
const label=()=>edition==='women'?'Women’s':'Men’s';
const entry=()=>feed?.editions?.[edition];
const get=async path=>{const r=await fetch(new URL(path,root));if(!r.ok)throw Error('Could not load '+path);return r.json();};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rootSeed=()=>summerSeed('PERSONAL REHEARSAL ONLY',edition,2027);
function buttonGroup(items,active,kind){
 return '<div class="edition bracket-controls" aria-label="'+(kind==='region'?'Region':'Host pod')+'">'+items.map((t,i)=>'<button type="button" data-'+kind+'="'+i+'" aria-pressed="'+String(active===i)+'">'+escape(t)+'</button>').join('')+'</div>';
}
function materialize(g,teams){
 const home=Object.hasOwn(teams,g.home)?g.home:null,away=Object.hasOwn(teams,g.away)?g.away:null;
 return {...g,home,away,homeFrom:home?null:g.home,awayFrom:away?null:g.away};
}
function join(draw,games){
 const finals=new Map((games??[]).map(g=>[g.id,g]));
 const winners=new Map((games??[]).map(g=>[g.id,g.winner]));
 return draw.map(g=>{const f=finals.get(g.id);
  if(f)return {...g,...f};
  return {...g,home:g.home??winners.get(g.homeFrom)??null,away:g.away??winners.get(g.awayFrom)??null};
 });
}
function reflect(){
 for(const b of $('bracket-edition').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.edition===edition);
 for(const b of $('bracket-phase').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.phase===phase);
 $('bracket-calendar').href='cbb-summer-hoops-cup.html?gender='+edition;
 $('bracket-rehearsal').href='summer-cup-rehearsal.html?gender='+edition+'&seed=2027&engine=2';
 const url=new URL(location.href);url.searchParams.set('gender',edition);url.searchParams.set('stage',phase);
 if(phase==='regional')url.searchParams.set('region',region);else url.searchParams.delete('region');
 history.replaceState(null,'',url.href);
}
function render(){
 reflect();
 if(!field&&!entry()?.regionalDraw&&!entry()?.draw){
  $('bracket-status').textContent=status||'Loading bracket…';
  $('bracket-body').innerHTML='<p class="empty">'+escape(status||'Loading the field…')+'</p>';
  return;
 }
 const fallback=Object.fromEntries((field?.editions?.[edition]?.teams??[]).map(t=>[t.id,t]));
 const teams={...fallback,...entry()?.teams};
 const draw=phase==='regional'?entry()?.regionalDraw:entry()?.draw;
 const published=Array.isArray(draw)&&draw.length>0;
 $('bracket-status').textContent=(published?'Published '+label()+' draw':'Preview · '+label()+' tournament');
 $('bracket-filters').innerHTML=phase==='regional'?buttonGroup(regions,region,'region'):buttonGroup([...pods,'Elite Eight & finals'],pod,'pod');
 let games=[],note='';
 if(published){
  games=join(draw,entry()?.games);
  note='Published draw. Results appear here as they are released.';
 }else if(phase==='regional'&&field){
  const cup=buildSummer({teams:field.editions[edition].teams,edition,seed:rootSeed()});
  games=cup.regional.map(g=>materialize(g,teams));
  note='Preview draw #2027. The published regional pairings go live July 19; these matchups do not count.';
 }else if(phase==='national'&&preview?.edition===edition){
  games=preview.result.national.games.map(g=>materialize(g,teams));
  note='Personal preview only. The published national draw will be released July 28.';
 }else{
  $('bracket-body').innerHTML='<div class="bracket-preview"><strong>Published draw: July 28.</strong><p>Four qualifiers groups will feed one fresh 64-team draw. You can simulate the regional qualifiers to see a complete national preview now.</p><div class="bracket-actions"><button type="button" data-nat-preview="1" '+(loading?'disabled':'')+'>'+escape(loading?'Building preview…':'Generate a rehearsal draw')+'</button></div>'+(status?'<p>'+escape(status)+'</p>':'')+'</div>';
  return;
 }
 const selected=phase==='regional'?games.filter(g=>g.region===region):pod<8?games.filter(g=>g.pod===pod+1):games.filter(g=>g.pod==null);
 $('bracket-body').innerHTML='<p class="bracket-explainer">'+escape(note)+'</p>'+renderBracket({games:selected,teams,staged:!published,crests:crests[edition],assetsBase:new URL('assets/cbb-hoops-cup/tiles/',root).href});
}
$('bracket-edition').addEventListener('click',e=>{const b=e.target.closest('button[data-edition]');if(!b)return;edition=b.dataset.edition;status='';render();});
$('bracket-phase').addEventListener('click',e=>{const b=e.target.closest('button[data-phase]');if(!b)return;phase=b.dataset.phase;status='';render();});
$('bracket-filters').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.region!=null)region=Number(b.dataset.region);else if(b.dataset.pod!=null)pod=Number(b.dataset.pod);else return;
 render();
});
$('bracket-body').addEventListener('click',async e=>{
 if(!e.target.closest('[data-nat-preview]')||loading||!field)return;
 const version=edition;loading=true;status='';render();
 try{const model=await get('assets/cbb-hoops-cup/model-'+version+'.json');preview={edition:version,result:rehearse({field,model,edition:version,seed:2027,through:'2027-07-28',engineVersion:2})};}
 catch{status='Could not load the simulation inputs for this preview.';}
 finally{loading=false;render();}
});
Promise.allSettled([get('assets/cbb-hoops-cup/field.json').then(x=>field=x),get('data/summer-hoops-cup-2027.json').then(x=>feed=x),get('assets/cbb-hoops-cup/tiles/crest-coordinates-v2.json').then(x=>crests=x)]).then(()=>{if(!field&&!feed)status='The bracket data did not load. Refresh to try again.';render();});
render();
