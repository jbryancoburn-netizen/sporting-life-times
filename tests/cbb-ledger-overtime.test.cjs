'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const slate=require('../ncaam-slate.js');
require('../cbb-ledger-scorebug.js');
const {render}=globalThis.SLTBasketballScorebug;
const date='2026-12-10T00:00:00Z',day='2026-12-09',id='401918998';
const a={id:'294',name:'Jacksonville',score:82},h={id:'58',name:'South Fla.',score:85};
const game={id,day,date,phase:'final',kind:'regular',status:'Final',away:a,home:h};
const registry={teams:[{id:'ncaa:1',espn_id:a.id,name:a.name},{id:'ncaa:2',espn_id:h.id,name:h.name}]};
const womenRoster=[a,h].map(t=>({team_id:t.id,team:t.name}));
const raw=(period,shortDetail='Final',overrides={})=>({events:[{id,date,
 status:{type:{name:'STATUS_FINAL',state:'post',completed:true,shortDetail,...overrides},period,displayClock:'0:00'},
 competitions:[{competitors:[{homeAway:'away',score:String(a.score),team:{id:a.id,displayName:a.name}},
                             {homeAway:'home',score:String(h.score),team:{id:h.id,displayName:h.name}}]}]}]});
const normalized=(period,label,women=false,overrides)=>slate.liveEvents(raw(period,label,overrides),day,registry,women,womenRoster)[0];

test('two regulation halves for men, four quarters for women',()=>{
 for(const [women,p] of [[false,2],[true,4]]){
  for(const [n,label] of [[0,'FINAL'],[1,'FINAL (OT)'],[2,'FINAL (2OT)'],[3,'FINAL (3OT)'],[7,'FINAL (7OT)']]){
   const g=normalized(p+n,'Final',women);
   assert.equal(g.overtimePeriods,n);
   assert.equal(slate.formatClock(g),label);
   assert.ok(render({...g,gender:women?'women':'men',compactFinal:true}).includes('<strong>'+label+'</strong> · South Fla. by 3'));
  }
 }
});

test('explicit final detail survives absent period; live OT has no FINAL label',()=>{
 assert.equal(normalized(null,'Final/2OT').overtimePeriods,2);
 assert.equal(normalized(null,'Final (3OT)').overtimePeriods,3);
 assert.equal(normalized(null,'Final').overtimePeriods,null);
 const playing=normalized(4,'0:00 - 2OT',false,{state:'in',completed:false,name:'STATUS_IN_PROGRESS'});
 assert.equal(playing.phase,'live');
 assert.equal(playing.overtimePeriods,null);
 assert.match(playing.status,/2OT/);
 assert.doesNotMatch(render({...playing,compactFinal:true}),/FINAL \(2OT\)/);
 const forfeit=normalized(3,'Final/Forfeit',false,{name:'STATUS_FORFEIT'});
 assert.equal(forfeit.overtimePeriods,null);
});

test('archived matches require event, Eastern date, sides and matching final scores',()=>{
 const index=slate.indexFinalOvertime(raw(3,'Final/OT'),day,false);
 const labeled=slate.withFinalOvertime(game,index);
 assert.equal(labeled.status,'Final (OT)');
 assert.equal(labeled.home.score,85);
 assert.equal(labeled.away.score,82);
 assert.equal(slate.withFinalOvertime({...game,away:h,home:a},index).status,'Final (OT)');
 for(const mismatch of [{id:'999'},{day:'2026-12-10'},{kind:'exhibition'},{phase:'live'},
  {away:{...a,id:'999'}},{away:{...a,score:81}},{home:{...h,score:82}}]){
  const input={...game,...mismatch};
  assert.equal(slate.withFinalOvertime(input,index),input);
 }
 const wrongDay=slate.indexFinalOvertime(raw(3,'Final/OT'),'2026-12-10',false);
 assert.equal(wrongDay.size,0);
 const ambiguous={events:[...raw(3).events,...raw(4).events]};
 assert.equal(slate.withFinalOvertime(game,slate.indexFinalOvertime(ambiguous,day,false)),game);
});

test('later plain score snapshot does not erase OT evidence for the identical result',()=>{
 const past=normalized(3,'Final/OT');
 const plain={...past,status:'Final',overtimePeriods:null};
 assert.equal(slate.reconcileLive([past],[plain])[0].status,'Final (OT)');
 assert.equal(slate.reconcileLive([past],[{...plain,away:{...plain.away,score:81}}])[0].status,'Final');
 assert.equal(slate.reconcileLive([past],[{...plain,overtimePeriods:0}])[0].status,'Final');
});

test('NCAA verification keeps an existing OT label only with unchanged final scores',()=>{
 const ncaa_crosscheck={day,games:[{day,phase:'final',ncaa_id:'123',espn_id:id,away_id:a.id,home_id:h.id,away_score:a.score,home_score:h.score}]};
 const feed={games:[{id,date,state:'post',status:'Final/2OT',teams:[a,h]}],ncaa_crosscheck};
 assert.equal(slate.normalizeMen(feed,null,registry)[0].status,'Final (2OT)');
 ncaa_crosscheck.games[0].away_score--;
 assert.equal(slate.normalizeMen(feed,null,registry)[0].status,'Final');
});

test('both common final scorebug layouts display the same OT label',()=>{
 for(const compactFinal of [true,false]){
  const html=render({...game,compactFinal,status:'Final/3OT'});
  assert.match(html,/>FINAL \(3OT\)</);
  assert.match(html,/South Fla\. by 3/);
  assert.doesNotMatch(render({...game,compactFinal}),/FINAL \(.*OT\)/);
 }
});
