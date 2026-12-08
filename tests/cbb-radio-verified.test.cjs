const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const assert=require('node:assert/strict'), test=require('node:test');
const root=path.resolve(__dirname,'..'), read=p=>fs.readFileSync(path.join(root,p),'utf8');
const registry=JSON.parse(read('data/cbb-radio-verified-2026-27.json'));
const url='https://athletics.example/radio';
function domNode(){
 return {isConnected:true,hidden:true,innerHTML:'',setAttribute(){},insertAdjacentHTML(_,markup){this.innerHTML+=markup}};
}
function record(division,gender,team_id,label,scope='Selected games',medium='AM/FM',source_url=url){
 return {division,gender,team_id,label,scope,medium,source_url};
}
test('published directory covers all six editions with distinct safe sources',()=>{
 assert.equal(registry.season,'2026-27');
 const keys=new Set();
 for(const e of registry.entries){
  assert.match(e.source_url,/^https:\/\/[^\s"'<>]+$/);
  assert.ok(e.team_id&&e.label&&e.scope);
  assert.ok(['AM/FM','Digital audio'].includes(e.medium));
  const k=[e.division,e.gender,e.team_id,e.medium,e.label].join('|');
  assert.ok(!keys.has(k),k);keys.add(k);
 }
 for(const division of ['I','II','III'])for(const gender of ['men','women'])
  assert.ok(registry.entries.some(e=>e.division===division&&e.gender===gender&&e.medium==='AM/FM'));
});
test('D-I exact audio survives; team-only station and digital notes do not promise carriage',async()=>{
 const data={season:'2026-27',entries:[
  record('I','men','1234','Station <one>'),
  record('I','women','1234','WRONG EDITION'),record('II','men','1234','WRONG DIVISION'),
  record('I','men','1235','Official campus stream','Online only','Digital audio'),
  record('I','men','1236','UNSAFE','Selected','AM/FM','javascript:demo')
 ]};
 const teamNode=domNode(), game=domNode(), ctx={window:{},document:{querySelectorAll:()=>[]},URLSearchParams,location:{search:'?team=1234'},
  fetch:async p=>({ok:true,json:async()=>p.includes('verified-2026-27')?data:{season:'2026-27',teams:{1234:{source:url,games:{'2026-12-08':{Home:[['Official fixture feed',url]]}}}}}})};
 let code=read('cbb-radio-calendar.js');
 assert.ok(code.includes('window.SLTRadioCalendar={mountGame}'));
 code=code.replace('window.SLTRadioCalendar={mountGame}','window.SLTRadioCalendar={mountGame,mountTeam}');
 vm.runInNewContext(code,ctx);
 await ctx.window.SLTRadioCalendar.mountGame(game,{day:'2026-12-08',away:{name:'Away',id:'1234'},home:{name:'Home',id:'1235'}},'men');
 assert.match(game.innerHTML,/Official fixture feed/);
 assert.match(game.innerHTML,/Station &lt;one&gt; \(team radio; check this game\)/);
 assert.match(game.innerHTML,/Official campus stream \(team audio; check this game\)/);
 assert.doesNotMatch(game.innerHTML,/WRONG|UNSAFE|javascript:/);
 teamNode.dataset={teamRadio:'men'};
 await ctx.window.SLTRadioCalendar.mountTeam(teamNode);
 assert.match(teamNode.innerHTML,/Station &lt;one&gt;.*Selected games/);
 assert.equal(teamNode.hidden,false);
});
test('D-II team radio is scoped separately from TV; empty data is safe',()=>{
 for(const gender of ['men','women']){
  const other=gender==='men'?'women':'men';
  const ctx={window:{},document:{documentElement:{dataset:{}},body:{dataset:{gender}}},URLSearchParams,location:{search:''}};
  const raw=read('d2-basketball.js'), cut=raw.lastIndexOf('\nmount();');
  assert.ok(cut>0);
  vm.runInNewContext(raw.slice(0,cut)+`\nwindow.unit={indexRadio,radioDirectory,ledgerBroadcast,state};})();`,ctx);
  const u=ctx.window.unit;
  u.state.teams.set('x',{name:'School & Campus'});u.state.teams.set('y',{name:'Opponent'});
  u.indexRadio({season:'2026-27',entries:[record('II',gender,'x','Station <one>'),record('II',other,'x','WRONG'),
   record('III',gender,'x','WRONG'),record('II',gender,'x','UNSAFE','Selected','AM/FM','javascript:demo')]});
  const g={away:'x',home:'y',date:'2026-12-08',network:'Existing TV',venue:'Arena',status:'scheduled'};
  const html=u.ledgerBroadcast(g,'scheduled','','',null);
  assert.match(html,/Existing TV/);
  assert.match(html,/Team radio &amp; audio/);
  assert.match(html,/School &amp; Campus.*Station &lt;one&gt;.*Selected games/);
  assert.match(html,/Check individual games/);
  assert.doesNotMatch(html,/WRONG|UNSAFE|javascript:/);
  u.indexRadio(null);assert.equal(u.radioDirectory(['x']), '');
 }
});
test('D-III official fixture audio preserves source and rejects unsafe or guessed audio',()=>{
 for(const gender of ['men','women']){
  const ctx={window:{},document:{body:{dataset:{gender}}}};
  const raw=read('d3-basketball.js'),cut=raw.lastIndexOf('\nstart();');
  assert.ok(cut>0);
  vm.runInNewContext(raw.slice(0,cut)+`\nwindow.unit={radioMetadata,gameRadioMarkup,teamRadioMarkup};})();`,ctx);
  const u=ctx.window.unit;
  assert.equal(u.gameRadioMarkup({radio_as_posted:'Unattributed'}),'');
  assert.equal(u.gameRadioMarkup({radio_as_posted:'Unsafe',source_url:'javascript:demo'}),'');
  assert.match(u.gameRadioMarkup({radio_as_posted:'WJCU <HD>',source_url:url}),/Audio as posted.*WJCU &lt;HD&gt;/);
  const good=record('III',gender,'x','Selected station');
  const html=u.teamRadioMarkup([good,good,record('II',gender,'x','WRONG'),
   record('III',gender==='men'?'women':'men','x','WRONG')],'x');
  assert.equal((html.match(/Selected station/g)||[]).length,1);
  assert.match(html,/Selected games/);assert.doesNotMatch(html,/WRONG/);
 }
});
