import {random} from './engine.mjs';
const cap=(x,l,h)=>Math.min(h,Math.max(l,x));
const normal=r=>Math.sqrt(-2*Math.log(Math.max(1e-9,r())))*Math.cos(2*Math.PI*r());
export const gameSeed=(seed,game,a,b,run=0)=>{
 let h=(Number(seed)^Math.imul(run+1,0x9e3779b1))>>>0;
 for(const c of JSON.stringify([game,a,b]))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
 return h||1;
};
export function estimate(model,a,b,out={}){
 const x=model.teams[a.id],y=model.teams[b.id];
 if(!x||!y)throw Error('Missing simulation profile');
 const key=[a.div,b.div].sort().join(''), cross=a.div!==b.div;
 const base=(model.base[a.div]+model.base[b.div])/2;
 const bridge=cross?(model.bridge[key]||0)*Math.sign(b.div-a.div):0;
 const pace=cap(((x.p||69)+(y.p||69))/2,59,83);
 const miss=(r,id)=>{const p=r.players.find(v=>v[0]===out[id]);return p?cap(p[1]*base*.42,0,9):0};
 return {pace,teams:[x,y],cross,bridge,observations:cross?model.bridge_n[key]:null,scores:[cap(base+x.o-y.d+bridge/2-miss(x,a.id),36,116),cap(base+y.o-x.d-bridge/2-miss(y,b.id),36,116)]};
}
function shots(expect,share,r){
 const p3=cap(.315*share,.065,.20),p1=.094,p4=.008;
 const p2=cap((expect-3*p3-p1-4*p4)/2,0,.74);
 const a=r();return a<p4?4:a<p4+p3?3:a<p4+p3+p2?2:a<p4+p3+p2+p1?1:0;
}
export function play(model,a,b,seed,{out={},detail=true}={}){
 const proj=estimate(model,a,b,out),r=random(seed);
 const periods=model.edition==='women'?4:2;
 const n=Math.round(cap(proj.pace+normal(r)*4,54,90));
 const pts=[0,0], sections=[], scorer=[new Map(),new Map()];
 const names=proj.teams.map((t,i)=>t.players.filter(p=>p[0]!==out[(i?b:a).id]));
 // Shared game environment plus independent team shooting variation.
 const common=normal(r)*.048;

 const form=names.map(row=>row.map(p=>normal(r)));
 const weights=names.map((row,i)=>row.map((p,j)=>p[1]*cap(1+form[i][j]*.17,.55,1.50)));
 const rates=proj.scores.map((m,i)=>cap(m/proj.pace+common+normal(r)*(.055+(proj.teams[i].n<4?.032:0))+
   names[i].reduce((sum,p,j)=>sum+p[1]*cap(form[i][j],-2.5,2.5),0)*.12,.46,1.83));
 // Preserve exactly the same final when detailed player allocations are disabled.
 const allocR=random(seed^0x643d2c5a);
 function earn(i,k){
  pts[i]+=k;if(!detail||!k||!weights[i].length)return;
  let t=allocR();for(let p=0;p<weights[i].length;p++){t-=weights[i][p];if(t<0){const who=names[i][p][0];scorer[i].set(who,(scorer[i].get(who)||0)+k);return;}}
 }
 const playPeriod=(poss,label)=>{
  const pre=[...pts];
  for(let k=0;k<poss;k++)for(let i=0;i<2;i++)earn(i,shots(rates[i],proj.teams[i].three||.36,r));
  sections.push([label,pts[0]-pre[0],pts[1]-pre[1]]);
 };
 for(let p=0;p<periods;p++)playPeriod(Math.floor((p+1)*n/periods)-Math.floor(p*n/periods),(periods===4?'Q':'H')+(p+1));
 let ot=0;
 while(pts[0]===pts[1]){ot++;playPeriod(Math.round(n/8),ot===1?'OT':ot+'OT');}
 return {ids:[a.id,b.id],pts,possessions:n+ot*Math.round(n/8),ot,sections,leaders:scorer.map(m=>[...m].sort((x,y)=>y[1]-x[1]).slice(0,3)),winner:pts[0]>pts[1]?a.id:b.id,out};
}
