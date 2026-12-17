export const REGIONS=['East','Midwest','South','West'];
export const DIV=['','Division I','Division II','Division III'];
export function random(seed){
 let a=(Number(seed)>>>0)||1;
 return ()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=t+Math.imul(t^(t>>>7),61|t)^t;return((t^(t>>>14))>>>0)/4294967296};
}
export function shuffle(values,rng){
 const a=values.slice();
 for(let i=a.length-1;i>0;i--){let j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
 return a;
}
export function build(teams,seed){
 if(new Set(teams.map(t=>t.id)).size!==teams.length)throw Error('Duplicate team ID');
 const games=[],regions=[], rng=random(seed);
 const team=t=>({type:'team',id:t.id}),slot=(id,label)=>({type:'game',id,label});
 function game(id,a,b,stage,round,pool,position){
   games.push({id,a,b,stage,round,pool,position});
   return slot(id,'Winner '+id);
 }
 for(let r=0;r<REGIONS.length;r++){
   const list=shuffle(teams.filter(t=>t.r===r).sort((a,b)=>a.id.localeCompare(b.id)),rng);
   if(list.length<2)throw Error('Region needs at least two teams');
   const size=2**Math.ceil(Math.log2(list.length)), bye=size-list.length, prefix='R'+(r+1);
   const byeSlots=new Set(shuffle(Array.from({length:size/2},(_,i)=>i),rng).slice(0,bye));
   let branches=[], groups=[], holders={}, nextIndex=0, first=[];
   for(let i=0;i<size/2;i++){
      const a=team(list[nextIndex++]);
      if(byeSlots.has(i)){branches.push(a);holders[a.id]=true;}
      else {const id=prefix+'-1-'+(i+1);branches.push(game(id,a,team(list[nextIndex++]),'Regional',0,prefix,i+1));first.push(id);}
   }
   groups.push(first);
   while(branches.length>1){
      const next=[], ids=[], ri=groups.length;
      for(let i=0;i<branches.length;i+=2){
        const id=prefix+'-'+(ri+1)+'-'+(i/2+1);
        next.push(game(id,branches[i],branches[i+1],'Regional',ri,prefix,i/2+1));ids.push(id);
      }
      groups.push(ids);branches=next;
   }
   regions.push({r,size,bye,list,holders,prefix,groups,champion:branches[0]});
 }
 const pair=shuffle(regions,rng);
 const f1=game('F4-1',{...pair[0].champion,label:REGIONS[pair[0].r]+' champion'},{...pair[1].champion,label:REGIONS[pair[1].r]+' champion'},'Finals',0,'F4',1);
 const f2=game('F4-2',{...pair[2].champion,label:REGIONS[pair[2].r]+' champion'},{...pair[3].champion,label:REGIONS[pair[3].r]+' champion'},'Finals',0,'F4',2);
 const title=game('Title',f1,f2,'Finals',1,'F4',1);
 return {games,regions,title,teams:Object.fromEntries(teams.map(t=>[t.id,t]))};
}
export function resolve(cup,picks={},fill=null){
 const result={},valid={};
 const find=s=>s.type==='team'?s.id:result[s.id]?.winner;
 for(const g of cup.games){
   const a=find(g.a),b=find(g.b);
   let winner=(a&&b&&(picks[g.id]===a||picks[g.id]===b))?picks[g.id]:null;
   if(!winner&&a&&b&&fill)winner=fill()<.5?a:b;
   result[g.id]={a,b,winner};
   if(winner)valid[g.id]=winner;
 }
 return {result,picks:valid,champion:result.Title?.winner};
}
