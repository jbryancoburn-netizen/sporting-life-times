const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const test=require('node:test');
const markup=fs.readFileSync(require('node:path').join(__dirname,'..','cbb-radio-calendar.js'),'utf8');

function testRadio() {
 const fixture={source:'https://athletics.example/schedule',games:{
  '2026-12-09':{'Old team':[['Official game audio','https://listen.example/old']]},
  '2026-12-11':{'Home & State':[
   ['Official game audio','https://listen.example/this-game'],
   ['Station duplicate','https://listen.example/this-game'],
   ['Official schedule only','https://athletics.example/schedule'],
   ['Invalid link','javascript:void(0)']
  ]},
  '2026-12-12':{'Other Tech':[['Station only','']]},
 }};
 let content='';
 const node={dataset:{teamRadio:'women'},hidden:true,
  set innerHTML(v){content=v;},get innerHTML(){return content;},
  insertAdjacentHTML(_position,v){content+=v;}};
 const today=new Date('2026-12-10T22:00:00Z');
 const fixedDate=class extends Date {constructor(...args){super(...(args.length?args:[today]));}};
 const window={};
 const sources={'data/cbb-radio-calendar-women.json':{season:'2026-27',teams:{'10':fixture}},
                'data/cbb-radio-verified-2026-27.json':{season:'2026-27',entries:[]}};
 const context={URLSearchParams,Intl,Date:fixedDate,location:{search:'?team=10'},window,
  document:{querySelectorAll:()=>[node]},
  fetch: async url=>{const body=sources[url.split('?')[0]];return {ok:!!body,json:async()=>body};}};
 vm.runInNewContext(markup,context);
 return [node,window];
}
test('team page lists exact future listen links, avoids duplicates and hides past audio',async()=>{
 const [node]=testRadio();
 await new Promise(r=>setImmediate(r));
 assert.equal(node.hidden,false);
 assert.match(node.innerHTML,/Upcoming game audio \(1\)/);
 assert.match(node.innerHTML,/Home &amp; State/);
 assert.match(node.innerHTML,/datetime="2026-12-11"/);
 assert.equal((node.innerHTML.match(/https:\/\/listen\.example\/this-game/g)||[]).length,1);
 assert.doesNotMatch(node.innerHTML,/listen\.example\/old|javascript:|Other Tech/);
});
test('fixture card requires exact date and normalized opponent on the intended side',async()=>{
 const [_team,window]=testRadio();
 const node={isConnected:true, setAttribute(){}};
 await window.SLTRadioCalendar.mountGame(node,{id:'test',day:'2026-12-11',
   home:{id:'10',name:'School'},away:{id:'20',name:'Home & State'}},'women');
 assert.match(node.innerHTML,/https:\/\/listen\.example\/this-game/);
 assert.match(node.innerHTML,/Radio unconfirmed/);
 await window.SLTRadioCalendar.mountGame(node,{id:'other',day:'2026-12-11',
   home:{id:'10',name:'School'},away:{id:'21',name:'Different State'}},'women');
 assert.doesNotMatch(node.innerHTML,/listen\.example\/this-game/);
});
