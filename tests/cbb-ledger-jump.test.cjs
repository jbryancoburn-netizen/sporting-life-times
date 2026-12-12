const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../ncaam-slate.js'),'utf8');
const functions=source.slice(source.indexOf('function ledgerSectionLabel('),source.indexOf('function updateLedgerJumps('));
const entry=vm.runInNewContext(functions+';JSON.stringify(ledgerJumpEntries(input))',{
 input:[],formatClock:()=>{}
});
const entries=input=>JSON.parse(vm.runInNewContext(functions+';JSON.stringify(ledgerJumpEntries(input))',{
 input,formatClock:game=>game.label
}));
const upcoming=(time,label='7:00 PM EST')=>({phase:'upcoming',timed:true,date:time,label});
test('jump menu points at actual section headings and first card at each upcoming tipoff',()=>{
 const groups=entries([
  ['Live Games',[{phase:'live'}, {phase:'final'}]],
  ['Marquee Matchups',[upcoming('2026-12-12T00:00:00Z')]],
  ['Rivalry Showcase',[]],
  ['Remaining Schedule',[upcoming('2026-12-11T22:30:00Z','5:30 PM EST'),upcoming('2026-12-12T00:00:51Z'),{phase:'upcoming',timed:false,date:'2026-12-11T17:00:00Z'}]],
  ['Completed Games',[{phase:'final',timed:true,date:'2026-12-11T22:00:00Z'}]]
 ]);
 assert.deepEqual(groups[0][1].map(({label,index})=>[label,index]),[
  ['Live & Recently Finished (2)',0],['Marquee Matchups (1)',1],['Remaining Schedule (3)',2],['Completed Games (1)',3]]);
 assert.deepEqual(groups[1][1].map(({label,index})=>[label,index]),[['5:30 PM EST (1)',3],['7:00 PM EST (2)',2]]);
});
test('empty views have no destinations and completed views have no upcoming tipoffs',()=>{
 assert.equal(entry,'[]');
 assert.deepEqual(entries([['Completed Games',[{phase:'final',timed:true,date:'2026-12-11T22:00:00Z'}]]]).map(group=>group[0]),['Game sections']);
 assert.equal(entries([['Remaining Schedule',[upcoming('not-a-date')]]]).length,1);
});
