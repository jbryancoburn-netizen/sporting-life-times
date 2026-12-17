import {random} from './engine.mjs';
export const usesExplicitHomeBoost=true;
const tunedScale={men:1.375,women:1.45}; // Fitted only on Dec 2–8, 2026.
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
 const left=base+x.o-y.d+bridge/2-miss(x,a.id),right=base+y.o-x.d-bridge/2-miss(y,b.id);
 const factor=cross?1:(Number.isFinite(model.marginScale)?cap(model.marginScale,.75,1.60):(tunedScale[model.edition]??1));
 const adjust=(left-right)*(factor-1)/2, venue=Number.isFinite(model.homeBoost)?cap(model.homeBoost,0,8)/2:0;
 return {pace,teams:[x,y],cross,bridge,observations:cross?model.bridge_n[key]:null,scores:[cap(left+adjust-venue,36,116),cap(right-adjust+venue,36,116)]};
}
// A scoring-event mixture, not a model of shot attempts or play-by-play.
// At a reference 1.05 points per possession: 1 pt .094, 4 pts .008;
// 3 pts tracks 3PA share; 2 pts closes the reference expectation.
// Shift the chance of scoring to hit pre-drawn PPP while preserving this
// plausible mix conditional on a score. This makes E[points]=expect exactly
// for every in-game rate the engine can generate, without a silent p2 clamp.
export function possessionProbabilities(expect,share=.36){
 if(!Number.isFinite(expect)||expect<0||expect>1.96)throw RangeError('Possession mean outside supported range');
 const p3=.315*cap(Number.isFinite(share)?share:.36,.20,.55),p1=.094,p4=.008;
 const p2=(1.05-3*p3-p1-4*p4)/2;
 const scale=expect/1.05, q=[0,p1*scale,p2*scale,p3*scale,p4*scale];
 q[0]=1-q[1]-q[2]-q[3]-q[4];
 return q;
}
function shots(p,r){
 const a=r();return a<p[4]?4:a<p[4]+p[3]?3:a<p[4]+p[3]+p[2]?2:a<1-p[0]?1:0;
}
export function play(model,a,b,seed,{out={},detail=true}={}){
 const proj=estimate(model,a,b,out),r=random(seed);
 const periods=model.edition==='women'?4:2;
 const n=Math.round(cap(proj.pace+normal(r)*4,54,90));
 const pts=[0,0], sections=[], scorer=[new Map(),new Map()], other=[0,0];
 const names=proj.teams.map((t,i)=>t.players.filter(p=>p[0]!==out[(i?b:a).id]));
// Shared game environment plus independent team shooting variation.
 const common=normal(r)*.048;

 const form=names.map(row=>row.map(p=>normal(r)));
 const weights=names.map((row,i)=>row.map((p,j)=>Math.max(0,p[1])*cap(1+form[i][j]*.17,.55,1.50)));
 const originalOther=names.map(row=>Math.max(0,1-row.reduce((s,p)=>s+Math.max(0,p[1]),0)));
 const totals=weights.map((row,i)=>row.reduce((s,w)=>s+w,originalOther[i]));
 const rates=proj.scores.map((m,i)=>cap(m/proj.pace+common+normal(r)*(.055+(proj.teams[i].n<4?.032:0))+
   names[i].reduce((sum,p,j)=>sum+p[1]*cap(form[i][j],-2.5,2.5),0)*.12,.18,1.96));
 const ratesByPossession=rates.map((rate,i)=>possessionProbabilities(rate,proj.teams[i].three??.36));
// Preserve exactly the same final when detailed player allocations are disabled.
 const allocR=random(seed^0x643d2c5a);
 function earn(i,k){
  pts[i]+=k;if(!detail||!k)return;
  if(!weights[i].length){other[i]+=k;return;}
  let t=allocR()*totals[i];for(let p=0;p<weights[i].length;p++){t-=weights[i][p];if(t<0){const who=names[i][p][0];scorer[i].set(who,(scorer[i].get(who)||0)+k);return;}}
  other[i]+=k;
 }
 const playPeriod=(poss,label)=>{
  const pre=[...pts];
  for(let k=0;k<poss;k++)for(let i=0;i<2;i++)earn(i,shots(ratesByPossession[i],r));
  sections.push([label,pts[0]-pre[0],pts[1]-pre[1]]);
 };
 for(let p=0;p<periods;p++)playPeriod(Math.floor((p+1)*n/periods)-Math.floor(p*n/periods),(periods===4?'Q':'H')+(p+1));
 let ot=0;
 while(pts[0]===pts[1]){ot++;playPeriod(Math.round(n/8),ot===1?'OT':ot+'OT');}
 const box=detail?scorer.map((m,i)=>({players:[...m].sort((x,y)=>y[1]-x[1]),other:other[i]})):null;
 return {box,ids:[a.id,b.id],pts,possessions:n+ot*Math.round(n/8),ot,sections,leaders:scorer.map(m=>[...m].sort((x,y)=>y[1]-x[1]).slice(0,3)),winner:pts[0]>pts[1]?a.id:b.id,out};
}
