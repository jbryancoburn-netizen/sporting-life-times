import {buildSummer,summerSeed} from './assets/cbb-hoops-cup/engine-summer.mjs';
import {renderBracket} from './bracket-view.mjs';
const root=new URL('./',import.meta.url), $=id=>document.getElementById(id);
const q=new URL(location.href).searchParams;
const regions=['East','Midwest','South','West'];
const pods=['Boston','Philadelphia','Chicago','Indianapolis','Atlanta','Dallas','Denver','Las Vegas'];
const validRegion=/^[0-3]$/.test(q.get('region')??'');
let edition=q.get('gender')==='women'?'women':'men', phase=q.get('stage')==='national'?'national':'regional';
let region=validRegion?Number(q.get('region')):0, pod=0, field=null, feed=null, crests={}, status='';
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
 $('bracket-rehearsal').href='play-summer-cup.html?gender='+edition+'&seed=2027&engine=2';
 const url=new URL(location.href);url.searchParams.set('gender',edition);url.searchParams.set('stage',phase);
 if(phase==='regional')url.searchParams.set('region',region);else url.searchParams.delete('region');
 history.replaceState(null,'',url.href);
}
function plannedNational(){
 const days=['2027-07-29','2027-07-31','2027-08-02','2027-08-04','2027-08-06','2027-08-08'];
 const names=['Round of 64','Round of 32','Sweet 16','Elite Eight','Final Four','Championship'];
 const elite=['Philadelphia','Chicago','Atlanta','Las Vegas'];
 const games=[],podWinners=[];
 const add=(id,n,city,pod,awayFrom,homeFrom)=>{
  games.push({id,date:days[n-1],round:n,label:names[n-1],city,pod,away:null,home:null,awayFrom,homeFrom});
  return id;
 };
 for(let p=1;p<=8;p++){
  let prior=[];
  for(let i=1;i<=4;i++)prior.push(add('SCN-P'+p+'-1-'+i,1,pods[p-1],p,null,null));
  for(let n=2;n<=3;n++){const next=[];for(let i=0;i<prior.length;i+=2)next.push(add('SCN-P'+p+'-'+n+'-'+(i/2+1),n,pods[p-1],p,prior[i],prior[i+1]));prior=next;}
  podWinners.push(prior[0]);
 }
 let prior=podWinners;
 for(let n=4;n<=6;n++){const next=[];for(let i=0;i<prior.length;i+=2)next.push(add('SCN-'+n+'-'+(i/2+1),n,n===4?elite[i/2]:'Indianapolis',null,prior[i],prior[i+1]));prior=next;}
 return games;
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
 }else{
  games=plannedNational();
  note='Planned city pods and advancement slots. No teams or scores have been simulated here. Play the regionals one matchup at a time to reveal your own national 64.';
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
Promise.allSettled([get('assets/cbb-hoops-cup/field.json').then(x=>field=x),get('data/summer-hoops-cup-2027.json').then(x=>feed=x),get('assets/cbb-hoops-cup/tiles/crest-coordinates-v2.json').then(x=>crests=x)]).then(()=>{if(!field&&!feed)status='The bracket data did not load. Refresh to try again.';render();});
render();
