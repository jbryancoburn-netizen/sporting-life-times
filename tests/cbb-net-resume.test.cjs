const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const browser = {window:{},AbortSignal,document:{readyState:'loading',addEventListener(){}}};
for(const file of ['cbb-conference-standings.js','cbb-net-resume.js']){
  vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),browser);
}
const {build,quadrant} = browser.window.SLTCBBNet;
const snapshot = gender => require(path.join(root,'data','ncaa-net-'+gender+'-2026-27.json'));
const ledger = prefix => require(path.join(root,'data',prefix+'-2026-27-retro-primary.json'));

for(const [gender,prefix,fixture] of [
  ['men','ncaam','espn:401921883'],
  ['women','ncaaw','401918811']
]){
  test(gender+' counts the real final even when its date is covered by official NET',()=>{
    const net = snapshot(gender);
    const retro = ledger(prefix);
    const game = retro.events.find(event=>event.id===fixture);
    assert.ok(game);
    // Simulate delayed ingestion after the official through-games date advances.
    const edition = {...net,as_of:'2026-12-10'};
    const before = build(gender,edition,{...retro,events:retro.events.filter(event=>event!==game)});
    const after = build(gender,edition,retro);
    assert.equal(after.byTeam.size,net.rankings.length);
    for(const [id,opp,venue,won] of [
      [game.home_id,game.away_id,'home',game.home_score>game.away_score],
      [game.away_id,game.home_id,'away',game.away_score>game.home_score]
    ]){
      const team = after.byTeam.get(id);
      const q = quadrant(gender,after.byTeam.get(opp).rank,venue)-1;
      const record = before.byTeam.get(id).records[q].split('-').map(Number);
      record[won?0:1]++;
      assert.equal(team.records[q],record.join('-'));
      assert.deepEqual(Array.from(team.officialRecords),net.rankings.find(row=>row.rank===team.rank).quadrants);
    }
  });
}

test('a NET refresh moves a completed neutral game and leaves the NCAA totals intact',()=>{
  const net = snapshot('men');
  const retro = ledger('ncaam');
  const game = retro.events.find(event=>event.id==='espn:401906764');
  assert.equal(game.neutral,true);
  const initial = build('men',net,{...retro,events:[game]});
  const initialRank = initial.byTeam.get(game.away_id).rank;
  const swapRank = initialRank<=50 ? 51 : 50;
  const next = {...net,rankings:net.rankings.map(row=>({...row,
    rank:row.rank===initialRank?swapRank:row.rank===swapRank?initialRank:row.rank}))};
  const updated = build('men',next,{...retro,events:[game]});
  const team = initial.byTeam.get(game.home_id);
  const refreshed = updated.byTeam.get(game.home_id);
  assert.notEqual(team.records.join(),refreshed.records.join());
  assert.equal(refreshed.records[quadrant('men',swapRank,'neutral')-1],'1-0');
  assert.equal(refreshed.records[quadrant('men',initialRank,'neutral')-1],'0-0');
  const visitor = updated.byTeam.get(game.away_id);
  assert.equal(visitor.records[quadrant('men',refreshed.rank,'neutral')-1],'0-1');
  assert.deepEqual(refreshed.officialRecords,team.officialRecords);
});

test('deduplicates finals and skips live, unranked and unverified opponents',()=>{
  const net = snapshot('women');
  const retro = ledger('ncaaw');
  const game = retro.events.find(event=>event.id==='401918811');
  // This final tipped at 01:00 UTC Dec. 9 but belongs to the Dec. 8 Eastern slate.
  // Both representations must deduplicate, even when the feed supplies another ID.
  assert.equal(game.date,'2026-12-08');
  const utcTip='2026-12-09T01:00:00Z';
  const {byTeam} = build('women',net,{...retro,events:[
    game,{...game,id:'espn:'+game.id,date:utcTip},
    {...game,id:'duplicate',date:utcTip,home_id:game.away_id,away_id:game.home_id},
    {...game,id:'live',date:'2026-12-11',status:'in'},
    {...game,id:'no-site',date:'2026-12-12',site_verified:false},
    {...game,id:'outside',date:'2026-12-13',away_id:'999999'}
  ]});
  const team = byTeam.get(game.home_id);
  assert.equal(team.classified,1);
  assert.equal(team.skipped,2);
  assert.equal(team.through,'2026-12-08');
});

test('matches every NCAA quadrant boundary for both editions and all sites',()=>{
  const limits = {
    men:{home:[30,75,160],neutral:[50,100,200],away:[75,135,240]},
    women:{home:[25,55,90],neutral:[35,65,105],away:[45,80,130]}
  };
  for(const [gender,sites] of Object.entries(limits)){
    for(const [site,cuts] of Object.entries(sites)){
      cuts.forEach((rank,index)=>{
        assert.equal(quadrant(gender,rank,site),index+1);
        assert.equal(quadrant(gender,rank+1,site),index+2);
      });
    }
  }
});

test('renders each quadrant and its record in a single no-wrap badge',async()=>{
  class Element {
    constructor(tag){
      this.tag=tag;
      this.dataset={};
      this.children=[];
      this.classList={add:name=>{this.className+=' '+name;}};
    }
    append(...elements){this.children.push(...elements);}
    setAttribute(){}
    addEventListener(){}
  }
  browser.document.createElement=tag=>new Element(tag);
  const net=snapshot('men');
  const retro=ledger('ncaam');
  browser.fetch=async()=>({ok:true,json:async()=>net});
  const host=new Element('div');
  host.dataset.netResume='ncaa:609554';
  await browser.window.SLTCBBNet.render('men',retro,{querySelectorAll:()=>[host]});
  const group=host.children.find(el=>el.className?.includes('cbb-net-records'));
  assert.equal(group.children.length,4);
  const team=build('men',net,retro).byTeam.get(host.dataset.netResume);
  group.children.forEach((badge,index)=>{
    const [button,popup]=badge.children;
    const [,wins,losses]=button.textContent.match(new RegExp('^Q'+(index+1)+' (\\d+)-(\\d+)$'));
    const lists=popup.children.filter(el=>el.tag==='ul');
    assert.equal(lists.flatMap(list=>list.children).length,Number(wins)+Number(losses));
    const games=team.games[index];
    for(const game of games){
      assert.ok(lists.flatMap(list=>list.children).some(el=>
        el.textContent.includes(game.name)&&el.textContent.includes(game.points+'–'+game.allowed)));
    }
  });
  const css=fs.readFileSync(path.join(root,'cbb-net-resume.css'),'utf8');
  assert.match(css,/\.cbb-net-records\{[^}]*flex-wrap:nowrap;white-space:nowrap/);
  assert.match(css,/\.cbb-net-record button\{white-space:nowrap\}/);
  const ranking=fs.readFileSync(path.join(root,'ncaam-rankings.html'),'utf8');
  assert.match(ranking,/\.cbb-net-badges\.cbb-net-records\{flex-wrap:nowrap\}/);
});

test('refreshes an open page from both feeds and retains the prior snapshot on fetch failure',async()=>{
  const net = snapshot('men');
  const retro = ledger('ncaam');
  const game = retro.events.find(event=>event.id==='espn:401906764');
  const initial = build('men',net,{...retro,events:[game]});
  const oldRank = initial.byTeam.get(game.away_id).rank;
  const newRank = oldRank<=50 ? 51 : 50;
  const nextDay = new Date(net.as_of+'T00:00:00Z');
  nextDay.setUTCDate(nextDay.getUTCDate()+1);
  const edition = {...net,as_of:nextDay.toISOString().slice(0,10),rankings:net.rankings.map(row=>({...row,
    rank:row.rank===oldRank?newRank:row.rank===newRank?oldRank:row.rank}))};
  // Give the simulated open tab its own cache and seed it explicitly.
  const tab = {window:{},AbortSignal,document:{readyState:'loading',addEventListener(){}}};
  for(const file of ['cbb-conference-standings.js','cbb-net-resume.js']){
    vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),tab);
  }
  let tick;
  let available = true;
  let candidate = net;
  tab.setInterval = callback => {tick = callback;};
  tab.fetch = async (url,options) => {
    assert.equal(options.cache,'no-store');
    if(url.includes('retro-primary')&&!available)return {ok:false};
    return {ok:true,json:async()=>url.includes('retro-primary')?{...retro,events:[game]}:candidate};
  };
  const updates = [];
  const api = tab.window.SLTCBBNet;
  assert.equal((await api.load('men')).asOf,net.as_of);
  candidate = edition;
  api.watch('men',value=>updates.push(value));
  await tick();
  assert.equal(updates.length,1);
  assert.equal(updates[0].byTeam.get(game.home_id).records[quadrant('men',newRank,'neutral')-1],'1-0');
  assert.equal(updates[0].byTeam.get(game.home_id).records[quadrant('men',oldRank,'neutral')-1],'0-0');
  assert.equal(updates[0].asOf,edition.as_of);
  candidate = net;
  await tick();
  assert.equal(updates.length,1,'an out-of-order NCAA release cannot roll the open page back');
  assert.equal(await api.load('men'),updates[0]);
  candidate = edition;
  available = false;
  await tick();
  assert.equal(updates.length,1);
  assert.equal(await api.load('men'),updates[0]);
});
