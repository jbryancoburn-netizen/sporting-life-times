const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const payload=JSON.parse(fs.readFileSync('data/cfb-2026-results.json','utf8'));
function harness(snapshot=payload){const elements=new Map();const listeners=new Map();const intervals=[];const el=id=>{if(!elements.has(id))elements.set(id,{id,innerHTML:'',textContent:'',value:({ 'rank-scope':'all','game-status':'all','stats-sort':'ppg'})[id]||'',dataset:{},addEventListener(){},querySelector(){return null}});return elements.get(id)};const document={getElementById:el,body:{classList:{contains:()=>true}},addEventListener:(n,f)=>{if(!listeners.has(n))listeners.set(n,[]);listeners.get(n).push(f)},dispatchEvent:e=>(listeners.get(e.type)||[]).forEach(f=>f(e))};const context=vm.createContext({console,document,window:{},Date,Map,Set,Intl,AbortSignal,Event,setInterval:f=>intervals.push(f),setTimeout,fetch:async()=>({ok:true,json:async()=>snapshot})});return {context,elements,el,intervals,run:f=>vm.runInContext(fs.readFileSync(f,'utf8'),context)}}
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r))};
test('saved ledger has unique valid finals and no score/record arithmetic drift',async()=>{assert.equal(payload.games.length,payload.audit.games);assert.equal(new Set(payload.games.map(g=>g.id)).size,payload.games.length);const h=harness();h.run('cfb-desk-data.js');const d=await h.context.window.CFB_DESK.promise;assert.equal(d.teams.size,138);assert.equal(new Set(d.groups.map(g=>g.name)).size,11);assert.equal(d.groups.find(g=>g.name==='Sun Belt').entries.length,14);for(const s of d.scoring.values()){assert.equal(s.w+s.l,s.gp);assert.ok(Math.abs(s.ppg-s.papg-s.margin)<1e-9)}assert.ok([...d.teams.values()].every(t=>t.confRecord));assert.equal(d.teams.has('2000'),false)});
test('G6 field guarantees six distinct leagues, six at-large bids and exactly 2000 champions',async()=>{const h=harness();h.run('cfb-desk-data.js');h.run('cfb-elo.js');h.run('cfb-g6-playoff.js');await flush();const w=h.context.window;assert.equal(w.CFB_ELO_REPLAY.completedGames,payload.games.length);const f=w.CFB_G6_FIELD;assert.equal(f.length,12);assert.equal(new Set(f.map(t=>t.id)).size,12);const champions=f.filter(t=>t.automatic);assert.equal(champions.length,6);assert.equal(new Set(champions.map(t=>t.conference)).size,6);assert.equal(Object.values(w.CFB_G6_SIMULATION.counts).reduce((a,b)=>a+b,0),2000);assert.equal((h.el('g6-bracket').innerHTML.match(/class="bracket-game"/g)||[]).length,11);assert.ok(f.every((t,i)=>!i||f[i-1].rating>=t.rating));const before=JSON.stringify(w.CFB_G6_SIMULATION.counts);h.context.document.dispatchEvent(new Event('cfb-ratings-ready'));await flush();assert.equal(JSON.stringify(w.CFB_G6_SIMULATION.counts),before)});
test('front page ranks only FBS teams, exposes scoring data and correctly reads conference records',async()=>{const h=harness();h.run('cfb-desk-data.js');h.run('cfb-elo.js');h.run('cfb-desk.js');await flush();assert.equal((h.el('elo-list').innerHTML.match(/<tr>/g)||[]).length,139);assert.ok(h.el('stats-table').innerHTML.includes('OPPG'));assert.ok(h.el('conference-list').innerHTML.includes('Georgia'));assert.ok(!h.el('elo-list').innerHTML.includes('Abilene'));assert.equal((h.el('team-list').innerHTML.match(/cfb-team-card/g)||[]).length,16)});

test('dominant schedules can exceed 1900 adjusted Elo without changing chronological history',async()=>{
  const games=Array.from({length:24},(_,i)=>({
    id:String(i+1),date:new Date(Date.UTC(2026,8,i+1)).toISOString(),neutral:true,
    teams:[{id:'top',name:'Top',score:45},{id:'opp'+i,name:'Opponent '+i,score:0}],
  }));
  const h=harness({games,audit:{season:2026,baseline:1500,complete:true,games:games.length}});
  h.run('cfb-elo.js');await flush();
  const top=h.context.window.CFB_RATINGS.top;
  const backtestSource=fs.readFileSync('scripts/cfb-retro-backtest.js','utf8');
  // Reuse the production backtest entry logic with the same synthetic game input.
  const syntheticBacktest=vm.runInNewContext(backtestSource.split('const dates=')[0]+'\nretro(fixtures)',{require,fixtures:games});
  assert.ok(top.adjustedElo>1900,top.adjustedElo);
  assert.ok(Math.abs(top.adjustedElo-syntheticBacktest.get('top'))<1e-8);
  assert.equal(top.history.length,games.length);
  assert.equal(top.elo,top.history.at(-1).after);
  assert.equal(top.history[0].before,1500);
});
test('verified roster calibration can exceed 1900 while retaining the lower floor',()=>{
  const h=harness();h.run('cfb-roster-model.js');
  const teams=[{players:[{id:'a',position:'QB',productionIndex:10}]},{players:[{id:'b',position:'QB',productionIndex:0}]}];
  const calibrated=h.context.window.CFB_ROSTER_MODEL.calibrate(teams,{backtested:true,mean:8,sd:1,pointsPerSd:100});
  assert.equal(calibrated[0].preseason.rating,2400);
  assert.equal(calibrated[1].preseason.rating,1100);
});
