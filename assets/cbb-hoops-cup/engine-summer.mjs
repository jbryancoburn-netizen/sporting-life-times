/** Summer Cup schedule/draw only. This module does not generate or expose scores. */
export const SUMMER_REGIONS=Object.freeze(['East','Midwest','South','West']);
const REGIONAL_CITIES=['Boston','Chicago','Atlanta','Denver'];
const REG_DATES=['2027-07-19','2027-07-21','2027-07-23','2027-07-25','2027-07-27'];
const NAT_DATES=['2027-07-29','2027-07-31','2027-08-02','2027-08-04','2027-08-06','2027-08-08'];
const NATIONAL_NAMES=['Round of 64','Round of 32','Sweet 16','Elite Eight','Final Four','Championship'];
const HOSTS=['Boston','Philadelphia','Chicago','Indianapolis','Atlanta','Dallas','Denver','Las Vegas'];
const ELITE_HOSTS=['Philadelphia','Chicago','Atlanta','Las Vegas'];
const FINAL_CITY='Indianapolis';
export const DRAW_DATE='2027-07-28';
const game=(id,round,date,city,region,home,away,pod=null,label=null)=>({id,round,date,city,region,home,away,pod,label});
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export function summerSeed(...parts){
 let h=2166136261;
 for(const c of JSON.stringify(parts)) h=Math.imul(h^c.charCodeAt(0),16777619);
 return h>>>0;
}
function generator(seed){
 let a=seed;
 return ()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=t+Math.imul(t^(t>>>7),61|t)^t;return(t^(t>>>14))>>>0;};
}
/** Rejection preserves equal chances and avoids modulo bias. */
function bitsBelow(n,next){
 if(n<=0n)throw Error('Invalid random range');
 if(n===1n)return 0n;
 const len=(n-1n).toString(2).length, words=Math.ceil(len/32), mask=(1n<<BigInt(len))-1n;
 for(;;){
  let result=0n;
  for(let i=0;i<words;i++) result=result<<32n|BigInt(next());
  result&=mask;
  if(result<n)return result;
 }
}
function shuffle(items,next){
 const a=items.slice();
 for(let i=a.length-1;i>0;i--){
  const j=Number(bitsBelow(BigInt(i+1),next));[a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}
export function buildSummer({teams,edition,seed}){
 if(edition!=='men'&&edition!=='women')throw Error('Unknown Summer Cup edition');
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid draw seed');
 if(!Array.isArray(teams)||teams.some(t=>typeof t?.id!=='string'||!t.id||/^SC[RN]-/.test(t.id)||!Number.isInteger(t.r)||t.r<0||t.r>=4))throw Error('Invalid Summer Cup school');
 if(new Set(teams.map(t=>t.id)).size!==teams.length)throw Error('Duplicate school');
 const next=generator(summerSeed(seed,edition,'summer-2027-regional')), regional=[], qualifierRefs=[], regions=[], lookup=Object.fromEntries(teams.map(t=>[t.id,t]));
 for(let region=0;region<4;region++){
  const draw=shuffle(teams.filter(t=>t.r===region).map(t=>t.id).sort(cmp),next);
  if(draw.length<16||draw.length>512)throw Error('Summer Cup regions must contain 16–512 teams');
  const slots=2**Math.ceil(Math.log2(draw.length)), rounds=Math.log2(slots/16);
  let branches=draw.slice(), byes=0;
  if(rounds>0){
   byes=slots-draw.length;
   const byeSlots=new Set(shuffle(Array.from({length:slots/2},(_,i)=>i),next).slice(0,byes));
   let first=[],cursor=0;
   for(let i=0;i<slots/2;i++){
    const a=draw[cursor++];
    if(byeSlots.has(i)){first.push(a);continue;}
    const b=draw[cursor++], id='SCR-'+(region+1)+'-1-'+(i+1);
    regional.push(game(id,1,REG_DATES[5-rounds],REGIONAL_CITIES[region],region,a,b,null,rounds===1?'Regional qualifying round':'Regional round 1'));
    first.push(id);
   }
   branches=first;
   for(let round=2;round<=rounds;round++){
    const winners=[];
    for(let i=0;i<branches.length;i+=2){
     const id='SCR-'+(region+1)+'-'+round+'-'+(i/2+1);
     regional.push(game(id,round,REG_DATES[5-rounds+round-1],REGIONAL_CITIES[region],region,branches[i],branches[i+1],null,round===rounds?'Regional qualifying round':'Regional round '+round));
     winners.push(id);
    }
    branches=winners;
   }
  }
  qualifierRefs.push(branches);
  regions.push({region,name:SUMMER_REGIONS[region],teams:draw,city:REGIONAL_CITIES[region],rounds,byes});
 }
 regional.sort((a,b)=>cmp(a.date,b.date)||a.region-b.region);
 const pods=HOSTS.map((city,i)=>({id:i+1,city,eliteCity:ELITE_HOSTS[i>>1]}));
 const dateInfo=[...REG_DATES.map((date,i)=>({date,stage:'regional',label:i===4?'Regional qualifying round':'Regional window '+(i+1)})),{date:DRAW_DATE,stage:'draw',label:'National draw reveal · no games'},...NAT_DATES.map((date,i)=>({date,stage:'national',label:NATIONAL_NAMES[i]}))];
 const calendar=[];
 for(let d=new Date('2027-07-19T00:00:00Z');d<=new Date('2027-08-08T00:00:00Z');d.setUTCDate(d.getUTCDate()+1)){
  const date=d.toISOString().slice(0,10);calendar.push(dateInfo.find(x=>x.date===date)??{date,stage:'off',label:'No games · rest day'});
 }
 return {edition,seed,teams:lookup,regional,regions,qualifierRefs,calendar,pods};
}
// Count possible complete pairings of differentiated teams for these remaining
// regional counts. A singled-out team in any one region has counts[b] possible
// opposite-region opponents, each leaving the same count of legal completions.
const pairMemo=new Map();
function pairingCount(counts){
 const ordered=counts.slice().sort((a,b)=>b-a);
 const key=ordered.join(',');
 if(pairMemo.has(key))return pairMemo.get(key);
 const n=ordered.reduce((a,b)=>a+b,0);
 if(n===0)return 1n;
 if(ordered[0]*2>n)return 0n;
 const rem=ordered.slice();rem[0]--;
 let count=0n;
 for(let r=1;r<4;r++)if(rem[r]){
  const choices=rem[r];rem[r]--;count+=BigInt(choices)*pairingCount(rem);rem[r]++;
 }
 pairMemo.set(key,count);
 return count;
}
function crossRegionPairs(qualifiers,next){
 const left=qualifiers.map(ids=>ids.slice().sort(cmp)), pairs=[];
 while(left.some(group=>group.length)){
  // Prefer the largest remaining region. This ordering changes no probabilities
  // because each opponent is weighted by its number of complete matchings.
  let r=0;for(let i=1;i<4;i++)if(left[i].length>left[r].length)r=i;
  const a=left[r].pop(), counts=left.map(list=>list.length);
  const weights=counts.map((n,b)=>{
   if(b===r||!n)return 0n;
   const rem=counts.slice();rem[b]--;return BigInt(n)*pairingCount(rem);
  });
  let ticket=bitsBelow(weights.reduce((total,v)=>total+v,0n),next), opponent=0;
  while(ticket>=weights[opponent]){ticket-=weights[opponent];opponent++;}
  const i=Number(bitsBelow(BigInt(left[opponent].length),next)), b=left[opponent].splice(i,1)[0];
  pairs.push((next()&1)?[b,a]:[a,b]);
 }
 return shuffle(pairs,next);
}
export function buildNational(cup,qualifiers){
 if(!Array.isArray(qualifiers)||qualifiers.length!==4||qualifiers.some((ids,r)=>!Array.isArray(ids)||ids.length!==16||ids.some(id=>!Object.hasOwn(cup.teams,id)||cup.teams[id].r!==r))||new Set(qualifiers.flat()).size!==64) throw Error('National draw requires 16 different qualifiers from each of 4 regions');
 const next=generator(summerSeed(cup.seed,cup.edition,'summer-2027-national-draw'));
 const pairs=crossRegionPairs(qualifiers,next), pods=cup.pods.map(p=>({...p,teams:[],gameIds:[]}));
 const games=[], podWinners=[];
 for(const pod of pods){
  let carry=[];
  for(let i=0;i<4;i++){
   const [a,b]=pairs[(pod.id-1)*4+i],id='SCN-P'+pod.id+'-1-'+(i+1);
   games.push(game(id,1,NAT_DATES[0],pod.city,null,a,b,pod.id,NATIONAL_NAMES[0]));carry.push(id);pod.teams.push(a,b);pod.gameIds.push(id);
  }
  for(let n=2;n<=3;n++){
   const survivors=[];
   for(let i=0;i<carry.length;i+=2){
    const id='SCN-P'+pod.id+'-'+n+'-'+(i/2+1);
    games.push(game(id,n,NAT_DATES[n-1],pod.city,null,carry[i],carry[i+1],pod.id,NATIONAL_NAMES[n-1]));survivors.push(id);pod.gameIds.push(id);
   }
   carry=survivors;
  }
  podWinners.push(carry[0]);
 }
 let carry=podWinners;
 for(let n=4;n<=6;n++){
  const winners=[];
  for(let i=0;i<carry.length;i+=2){
   const id='SCN-'+n+'-'+(i/2+1),city=n===4?ELITE_HOSTS[i>>1]:FINAL_CITY;
   games.push(game(id,n,NAT_DATES[n-1],city,null,carry[i],carry[i+1],null,NATIONAL_NAMES[n-1]));winners.push(id);
  }
  carry=winners;
 }
 games.sort((a,b)=>cmp(a.date,b.date));
 return {games,pods,championRef:carry[0],drawDate:DRAW_DATE};
}
/** Resolve the national-candidate slots once all regional scores are recorded. */
export function summerQualifiers(cup,results){
 return cup.qualifierRefs.map(slots=>slots.map(ref=>Object.hasOwn(cup.teams,ref)?ref:results[ref]?.winner??null));
}
