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
  const k=[e.division,e.gender,e.team_id,e.medium,e.label,e.game_date,e.opponent_team_id].join('|');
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
  assert.equal(u.gameRadioMarkup({status:'scheduled',radio_as_posted:'Unattributed'}),'');
  assert.equal(u.gameRadioMarkup({status:'scheduled',radio_as_posted:'Unsafe',source_url:'javascript:demo'}),'');
  assert.match(u.gameRadioMarkup({status:'scheduled',radio_as_posted:'WJCU <HD>',source_url:url}),/Audio as posted.*WJCU &lt;HD&gt;/);
  const good=record('III',gender,'x','Selected station');
  const html=u.teamRadioMarkup([good,good,record('II',gender,'x','WRONG'),
   record('III',gender==='men'?'women':'men','x','WRONG')],'x');
  assert.equal((html.match(/Selected station/g)||[]).length,1);
  assert.match(html,/Selected games/);assert.doesNotMatch(html,/WRONG/);
 }
});
test('D-I confirmed radio only follows the exact edition, school, opponent and game day',async()=>{
 const base=record('I','men','125','Confirmed 96.3 FM','Dec. 9 only');
 const data={season:'2026-27',entries:[
  {...base,game_date:'2026-12-09',opponent_team_id:'126'},
  {...record('I','men','125','NO DATE'),opponent_team_id:'126'},
  {...record('I','men','125','WRONG OPPONENT'),game_date:'2026-12-09',opponent_team_id:'127'},
  {...record('I','women','125','WRONG EDITION'),game_date:'2026-12-09',opponent_team_id:'126'}
 ]};
 const ctx={window:{},document:{querySelectorAll:()=>[]},URLSearchParams,location:{search:''},
   fetch:async k=>({ok:true,json:async()=>k.includes('verified-2026-27')?data:{season:'2026-27',teams:{}}})};
 vm.runInNewContext(read('cbb-radio-calendar.js'),ctx);
 const g={day:'2026-12-09',away:{id:'125',name:'Visitors'},home:{id:'126',name:'Hosts'}};
 const node=domNode();
 await ctx.window.SLTRadioCalendar.mountGame(node,g,'men');
 assert.match(node.innerHTML,/Confirmed 96\.3 FM ↗/);
 assert.doesNotMatch(node.innerHTML,/check this game|NO DATE|WRONG OPPONENT|WRONG EDITION/);
 await ctx.window.SLTRadioCalendar.mountGame(node,{...g,day:'2026-12-10'},'men');
 assert.doesNotMatch(node.innerHTML,/Confirmed 96\.3 FM/);
});
test('D-I official calendar match accepts the exact source school name when the scorebug abbreviates it',async()=>{
 const data={season:'2026-27',teams:{125:{source:url,games:{'2026-12-09':{'Central University':[['91.1 FM',url]]}}}}};
 const ctx={window:{},document:{querySelectorAll:()=>[]},URLSearchParams,location:{search:''},
   fetch:async k=>({ok:true,json:async()=>k.includes('verified-2026-27')?{season:'2026-27',entries:[]}:data})};
 vm.runInNewContext(read('cbb-radio-calendar.js'),ctx);
 const node=domNode();
 const g={day:'2026-12-09',away:{id:'125',name:'Visitors'},home:{id:'126',name:'Cent. U',full:'Central Bears',schoolName:'Central University'}};
 await ctx.window.SLTRadioCalendar.mountGame(node,g,'women');
 assert.match(node.innerHTML,/91\.1 FM/);
});
test('DIII Ledger reveals sourced team audio, and rivalry-only audio never appears for another matchup',()=>{
 const ctx={window:{},document:{body:{dataset:{gender:'men'}}}};
 const raw=read('d3-basketball.js'),cut=raw.lastIndexOf('\nstart();');
 assert.ok(cut>0);
 vm.runInNewContext(raw.slice(0,cut)+`\nwindow.unit={gameRadioMarkup,state};})();`,ctx);
 const u=ctx.window.unit;
 u.state.teams.set('hope-college',{name:'Hope College'});
 u.state.teams.set('calvin-university',{name:'Calvin University'});
 u.state.teams.set('other-opponent',{name:'Other'});
 const base={...record('III','men','hope-college','Rivalry Audio','Rivalry only','Digital audio'),
  game_id:'men-1112233',game_date:'2027-01-23',listen_url:'https://example.edu/direct-radio?x=1&y=2'};
 u.state.radioEntries=[{...base,opponent_team_id:'calvin-university'},
  {...base,team_id:'calvin-university',opponent_team_id:'hope-college'},
  {...base,label:'WRONG EDITION',gender:'women',opponent_team_id:'calvin-university'}];
 const game={id:'men-1112233',away:'hope-college',home:'calvin-university',date:'2027-01-23',status:'scheduled'};
 const html=u.gameRadioMarkup(game);
 assert.match(html,/Confirmed for this game.*Rivalry Audio/);
 assert.match(html,/example.edu\/direct-radio\?x=1&amp;y=2/);
 assert.match(html,/>Source</);
 assert.equal((html.match(/Rivalry Audio/g)||[]).length,1);
 assert.doesNotMatch(html,/WRONG EDITION/);
 assert.equal(u.gameRadioMarkup({...game,home:'other-opponent'}),'');
  const exactWithSchool=u.gameRadioMarkup({...game,radio_as_posted:'Game listing',source_url:url});
 assert.match(exactWithSchool,/direct-radio/);
 assert.doesNotMatch(exactWithSchool,/Game listing/);
 assert.equal(u.gameRadioMarkup({...game,status:'postponed'}),'');
 assert.equal(u.gameRadioMarkup({...game,id:'wrong-same-pair'}),'');
 assert.equal(u.gameRadioMarkup({...game,date:'2027-01-24'}),'');
 assert.match(u.gameRadioMarkup({...game,id:'different',official_radio_fixture_id:game.id}),/direct-radio/);
 assert.match(u.gameRadioMarkup({...game,id:'wrong-same-pair',radio_as_posted:'Game listing',source_url:url}),/Game listing/);
});
test('D-II confirmed radio requires exact game identity and never becomes another team’s listing',()=>{
 const accepted=registry.entries.filter(e=>e.division==='II' && e.game_id);
 assert.ok(accepted.some(row=>row.game_id==='6656891' && row.label==='KCJC 102.3 FM'));
 assert.ok(accepted.some(row=>row.game_id==='6656736' && row.label.includes('99.9 FM')));
 for(const gender of ['men','women']){
  const ctx={window:{},document:{documentElement:{dataset:{}},body:{dataset:{gender}}},URLSearchParams,location:{search:''}};
  const raw=read('d2-basketball.js'),cut=raw.lastIndexOf('\nmount();');
  vm.runInNewContext(raw.slice(0,cut)+`\nwindow.unit={indexRadio,radioForGame,scopedRadio,radioDirectory,ledgerBroadcast,state};})();`,ctx);
  const u=ctx.window.unit, own=accepted.filter(e=>e.gender===gender);
  for(const row of accepted)u.state.teams.set(row.team_id,{name:row.team});
  u.indexRadio(registry);
  for(const row of own){
   const exact={id:row.game_id,date:row.game_date,away:row.team_id,home:row.opponent_team_id,status:'scheduled',network:'TV unaffected'};
   const resolved=u.scopedRadio(exact);
   assert.ok(resolved.some(m=>m.team_id===row.team_id && m.label===row.label),row.game_id);
   const html=u.ledgerBroadcast(exact,'scheduled','','',null);
   assert.match(html,/Confirmed game radio and audio/);
   assert.match(html,/TV unaffected/);
   assert.ok(html.includes(row.label));
   assert.doesNotMatch(u.radioDirectory([row.team_id],exact),new RegExp(row.game_id));
   if(row.listen_url){
    assert.ok(u.radioForGame(exact).includes(row.listen_url.replace(/&/g,'&amp;')));
    assert.match(u.radioForGame(exact),/>Source</);
   }
   for(const invalid of [
    {...exact,id:'same-pair-wrong-id'}, {...exact,date:'2026-10-01'},
    {...exact,home:'wrong-school'}, {...exact,status:'postponed'},
    {...exact,status_detail:'Cancelled'}]) assert.equal(u.radioForGame(invalid),'');
  }
  const other=accepted.find(r=>r.gender!==gender);
  assert.equal(u.radioForGame({id:other.game_id,date:other.game_date,away:other.team_id,home:other.opponent_team_id,status:'scheduled'}),'');
 }
});
test('High Point Dec. 12 game audio uses the verified player without inferring an AM/FM station',async()=>{
 const data={season:'2026-27',entries:registry.entries.filter(r=>r.team_id==='2272')};
 const ctx={window:{},document:{querySelectorAll:()=>[]},URLSearchParams,location:{search:''},
  fetch:async k=>({ok:true,json:async()=>k.includes('verified-2026-27')?data:{season:'2026-27',teams:{}}})};
 vm.runInNewContext(read('cbb-radio-calendar.js'),ctx);
 const node=domNode(), g={id:'401911052',day:'2026-12-12',phase:'upcoming',
   away:{name:'Miami (Ohio)',id:'193'},home:{name:'High Point',id:'2272'}};
 await ctx.window.SLTRadioCalendar.mountGame(node,g,'men');
 assert.match(node.innerHTML,/triadtalknetwork\.com\/hpu/);
 assert.match(node.innerHTML,/Source ↗/);
 assert.doesNotMatch(node.innerHTML,/WSJS|AM\/FM/);
 for(const x of [{...g,id:'duplicate-not-verified'},{...g,phase:'postponed'},{...g,day:'2026-12-11'}]){
   await ctx.window.SLTRadioCalendar.mountGame(node,x,'men');
   assert.doesNotMatch(node.innerHTML,/triadtalknetwork\.com\/hpu/);
 }
});
