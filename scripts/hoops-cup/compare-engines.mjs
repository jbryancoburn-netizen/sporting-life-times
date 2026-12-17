import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const [source,...models]=process.argv.slice(2);
if(!source||!models.length)throw Error('Usage: node compare-engines.mjs HOLDOUT.json ./engine1.mjs [./engine2.mjs]');
const payload=JSON.parse(fs.readFileSync(source,'utf8'));
const reps=192;
const sum=a=>a.reduce((x,y)=>x+y,0);
const avg=a=>a.length?sum(a)/a.length:null;
const sd=a=>a.length?Math.sqrt(avg(a.map(x=>(x-avg(a))**2))):null;
const rnd=(x,n=2)=>x===null?null:Number(x.toFixed(n));
const team=(id)=>({id,div:Number(id[0])});
const groups=['all-in-division','D1','D2','D3','all-cross-division','D1-D2','D1-D3','D2-D3'];
const divName=(a,b)=>a===b?'D'+a:'D'+Math.min(a,b)+'-D'+Math.max(a,b);
function report(rows){
 const exactPace=rows.filter(g=>Number.isFinite(g.pace));
 const exactOT=rows.filter(g=>typeof g.ot==='boolean'||Number.isFinite(g.ot));
 const favored=rows.filter(g=>Math.abs(g.medianMargin)>=4);
 return {n:rows.length,pace_n:exactPace.length,ot_n:exactOT.length,forecast_margin_mae:rnd(avg(rows.map(g=>Math.abs(g.medianMargin-g.margin)))),forecast_total_mae:rnd(avg(rows.map(g=>Math.abs(g.avgTotal-g.total)))),home_win_brier:rnd(avg(rows.map(g=>(g.homeWin-(g.margin>0?1:0))**2)),4),
  actual_total:rnd(avg(rows.map(g=>g.total))),generated_total:rnd(avg(rows.map(g=>g.avgTotal))),
  actual_total_sd:rnd(sd(rows.map(g=>g.total))),generated_total_sd:rnd(rows.length?Math.sqrt(avg(rows.map(g=>g.varTotal+(g.avgTotal-avg(rows.map(z=>z.avgTotal)))**2))):null),
  actual_margin_abs:rnd(avg(rows.map(g=>Math.abs(g.margin)))),generated_margin_abs:rnd(avg(rows.map(g=>g.avgAbsMargin))),
  actual_upset_p:rnd(avg(favored.map(g=>Number(Math.sign(g.medianMargin)!==Math.sign(g.margin)))),4),generated_upset_p:rnd(avg(favored.map(g=>g.medianMargin>=0?1-g.homeWin:g.homeWin)),4),upset_n:favored.length,
  mean_pace_error:rnd(avg(exactPace.map(g=>g.avgPace-g.pace))),
  pace_mae:rnd(avg(exactPace.map(g=>Math.abs(g.avgPace-g.pace)))),
  actual_ot_p:rnd(avg(exactOT.map(g=>Number(Boolean(g.ot)))) ,4),generated_ot_p_on_labeled_games:rnd(avg(exactOT.map(g=>g.pOT)),4),
  simulated_ot_p:rnd(avg(rows.map(g=>g.pOT)),4)};
}
const out={range:[payload.cutoff,payload.observationEnd],drawsPerGame:reps,engines:{}};
for(const impl of models){
 const {play,gameSeed,usesExplicitHomeBoost}=await import(pathToFileURL(resolve(impl)));
 const re={};
 for(const edition of ['men','women']){
  const {model,games}=payload.editions[edition], metrics=[];
  for(const g of games){
   const a=team(g.away),h=team(g.home),ah=model.teams[a.id],hh=model.teams[h.id];
   if(!ah||!hh||!(a.div>0&&h.div>0))throw Error('Invalid canonical holdout game');
   const adj=usesExplicitHomeBoost?{...model,homeBoost:g.neutral?0:3}:g.neutral?model:{...model,teams:{__proto__:model.teams,[h.id]:{...hh,o:hh.o+1.5,d:hh.d+1.5}}}; // equal 3-point adjustment for nonneutral games
   const totals=[], margins=[], paces=[];let ots=0, wins=0;
   for(let i=0;i<reps;i++){
    const res=play(adj,a,h,gameSeed(703412,g.id??(g.date+':'+a.id+':'+h.id),a.id,h.id,i),{detail:false});
    if(res.ids[0]!==a.id||res.ids[1]!==h.id||res.pts[0]===res.pts[1])throw Error('Simulator invalid final');
    const m=res.pts[1]-res.pts[0];wins+=m>0;ots+=res.ot>0;totals.push(sum(res.pts));margins.push(m);paces.push(res.possessions);
   }
   const mt=avg(totals);
   const sorted=[...margins].sort((x,y)=>x-y);
   const avgP=avg(paces);
   metrics.push({pair:divName(a.div,h.div),same:a.div===h.div,total:g.awayScore+g.homeScore,margin:g.homeScore-g.awayScore,pace:g.pace,ot:g.ot,homeWin:wins/reps,pOT:ots/reps,avgTotal:mt,varTotal:avg(totals.map(t=>(t-mt)**2)),medianMargin:(sorted[reps/2-1]+sorted[reps/2])/2,avgPace:avgP,avgAbsMargin:avg(margins.map(Math.abs))});
  }
  re[edition]=Object.fromEntries(groups.map(group=>[group,report(metrics.filter(q=>group==='all-in-division'?q.same:group==='all-cross-division'?!q.same:q.pair===group))]));
 }
 out.engines[impl]=re;
}
console.log(JSON.stringify(out,null,2));
