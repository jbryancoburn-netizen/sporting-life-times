import fs from 'node:fs';
import {gameSeed,play} from '../../assets/cbb-hoops-cup/simulation-v2.mjs';
const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(data.cutoff!=='2026-12-02'||data.observationEnd!=='2026-12-08')throw Error('Fit only on designated tuning block, not the held-out block.');
const result={cutoff:data.cutoff,end:data.observationEnd,scales:{},scores:{}};
const scales=[1,1.075,1.15,1.225,1.3,1.375,1.45];
for(const edition of ['men','women']){
 const src=data.editions[edition], games=src.games.filter(g=>g.away[0]===g.home[0]);
 const rules=scales.map(marginScale=>{
  let brier=0;
  for(const g of games){
   const a={id:g.away,div:Number(g.away[0])},h={id:g.home,div:Number(g.home[0])};
   const model={...src.model,marginScale,homeBoost:g.neutral?0:3};
   let wins=0;
   for(let i=0;i<112;i++){
    const r=play(model,a,h,gameSeed(116337,g.id,a.id,h.id,i),{detail:false});
    wins+=r.winner===h.id;
   }
   brier+=(wins/112-(g.homeScore>g.awayScore?1:0))**2;
  }
  return {marginScale,n:games.length,brier:brier/games.length,metric:brier/games.length+.002*(marginScale-1)**2};
 });
 rules.sort((a,b)=>a.metric-b.metric);
 result.scores[edition]=rules;
 result.scales[edition]=rules[0].marginScale;
}
console.log(JSON.stringify(result,null,2));
