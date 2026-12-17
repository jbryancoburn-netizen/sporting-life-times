import {createHmac} from 'node:crypto';
import {buildSummer,buildNational} from './engine-summer.mjs';
import {play} from './simulation-v2.mjs';

export const FIRST = '2027-07-19', LAST = '2027-08-08';
export const EDITIONS=['men','women'];
const REVEAL='2027-07-28T23:00:00Z'; // 7 pm Eastern in July
export const empty = () => ({version:1,season:'2026–27',event:'Summer Hoops Cup 2027',mode:'simulated',publishedThrough:null,editions:{men:{draw:null,regionalDraw:null,games:[],teams:{}},women:{draw:null,regionalDraw:null,games:[],teams:{}}}});
function key(secret, ...parts){
 const s=createHmac('sha256',secret).update(JSON.stringify(parts)).digest().readUInt32BE(0);
 return s||1;
}
const waveUTC=['17:00:00','20:00:00','23:00:00']; // 1, 4, 7 pm ET
function schedule(games){
 const byDate=new Map();
 for (const g of games) {
  if (!byDate.has(g.date)) byDate.set(g.date,[]);
  byDate.get(g.date).push(g);
 }
 const out=[];
 for(const [date,rows] of [...byDate].sort(([a],[b])=>a.localeCompare(b))){
  const city=new Map();
  for(const r of rows){
   const k=r.city??r.region;
   if(!city.has(k))city.set(k,[]);
   city.get(k).push(r);
  }
  // Each location keeps a coherent block, spread across three same-day windows.
  for(const list of city.values()){
   list.sort((a,b)=>String(a.id).localeCompare(String(b.id),'en',{numeric:true}));
   list.forEach((r,i)=>{
    const wave=list.length===1?2:Math.min(2,Math.floor(i*3/list.length));
    out.push({...r,releaseAt:date+'T'+waveUTC[wave]+'Z'});
   });
  }
 }
 return out.sort((a,b)=>a.releaseAt.localeCompare(b.releaseAt)||String(a.id).localeCompare(String(b.id)));
}
const pick=(teamMap,winners,ref)=>Object.hasOwn(teamMap,ref)?ref:winners.get(ref);
const label=g=>String(g.label??g.round??'');
const clean=(g,home,away)=>({id:g.id,date:g.date,city:g.city,round:label(g),region:g.region??null,pod:g.pod??null,home,away,releaseAt:g.releaseAt});
export function release({field,models,rosterNotes=null,secret,now,simulation=play}){
 if(!Number.isFinite(+new Date(now))||typeof secret!=='string'||secret.length<24)throw new Error('Invalid clock or Summer Cup secret');
 const asOf=+new Date(now), store=empty();
 store.season=String(field.season);
 const canReveal=asOf>=Date.parse(REVEAL);
 const canRevealRegion=asOf>=Date.parse(FIRST+"T17:00:00Z");
 if(asOf<Date.parse(FIRST)) return store;
 for (const edition of EDITIONS){
  const teamList=field.editions[edition].teams;
  if(!models[edition]||models[edition].edition!==edition||teamList.some(t=>!models[edition].teams[t.id]))throw new Error('Frozen model is incomplete for '+edition);
  const seeds=key(secret,'summer-2027','draw',edition);
  const cup=buildSummer({teams:teamList,edition,seed:seeds});
  const teams=Object.fromEntries(teamList.map(t=>[t.id,t]));
  const winners=new Map(), lastDate=new Map(), result=store.editions[edition];
  function execute(games){
   for(const g of schedule(games)){
    if(Date.parse(g.releaseAt)>asOf)continue;
    const home=pick(teams,winners,g.home),away=pick(teams,winners,g.away);
    if(!home||!away||home===away)throw new Error('Game is not ready: '+g.id);
    for(const t of [home,away]){
     const prev=lastDate.get(t);
     if(prev&&Date.parse(g.date)-Date.parse(prev)<172800000)throw new Error('Missing a full off day: '+g.id+' / '+t);
     lastDate.set(t,g.date);
     const {id,name,div,r,state}=teams[t];result.teams[t]={id,name,div,r,state,...(rosterNotes?.[edition]?.[t]??{})};
    }
    const s=simulation(models[edition],teams[home],teams[away],key(secret,'summer-2027','score',edition,g.id,home,away));
    if(s.ids[0]!==home||s.ids[1]!==away||s.pts[0]===s.pts[1]||![home,away].includes(s.winner))throw new Error('Invalid final: '+g.id);
    const final={...clean(g,home,away),scoreHome:s.pts[0],scoreAway:s.pts[1],overtime:s.ot,winner:s.winner,periods:s.sections,leaders:s.leaders,box:s.box??null};
    winners.set(g.id,s.winner);
    result.games.push(final);
    if(!store.publishedThrough||g.date>store.publishedThrough)store.publishedThrough=g.date;
   }
  }
  function drawSlots(games){
   return schedule(games).map(g=>{
    const hp=Object.hasOwn(teams,g.home),ap=Object.hasOwn(teams,g.away);
    for(const id of [hp?g.home:null,ap?g.away:null])if(id){const {id:teamId,name,div,r,state}=teams[id];result.teams[id]={id:teamId,name,div,r,state,...(rosterNotes?.[edition]?.[id]??{})};}
    return {...clean(g,hp?g.home:null,ap?g.away:null),homeFrom:hp?null:g.home,awayFrom:ap?null:g.away};
   });
  }
  if(canRevealRegion)result.regionalDraw=drawSlots(cup.regional);
  execute(cup.regional);
  if(canReveal){
   const qualifiers=cup.qualifierRefs.map(list=>list.map(ref=>pick(teams,winners,ref)));
   if(qualifiers.some(group=>group.some(id=>!id)))throw new Error('National draw cannot reveal before every qualifier is known');
   const national=buildNational(cup,qualifiers);
   result.draw=drawSlots(national.games);
   execute(national.games);
   if(asOf>=Date.parse(LAST+'T23:00:00Z')&&result.games.length!==teamList.length-1)throw new Error('Incomplete final edition '+edition);
  }
 }
 return store;
}
export function verifyAppendOnly(prior,next){
 const normalized=v=>JSON.stringify(v);
 if(prior?.version!==next.version||prior?.mode!=='simulated')throw new Error('Unexpected prior feed');
 for(const edition of EDITIONS){
  const before=prior.editions[edition],after=next.editions[edition];
  if(before.regionalDraw&&normalized(before.regionalDraw)!==normalized(after.regionalDraw))throw new Error('Published regional draw cannot change: '+edition);
  if(before.draw&&normalized(before.draw)!==normalized(after.draw))throw new Error('Published draw cannot change: '+edition);
  const published=new Map(after.games.map(g=>[g.id,g]));
  if(published.size!==after.games.length)throw new Error('Repeated game ID: '+edition);
  for(const g of before.games)if(normalized(g)!==normalized(published.get(g.id)))throw new Error('Published score changed or was removed: '+edition+' '+g.id);
 }
 return true;
}
