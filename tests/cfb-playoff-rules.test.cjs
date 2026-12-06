const test=require('node:test'), assert=require('node:assert/strict');
const C=require('../cfb-playoff-rules.js'), snapshot=require('../data/cfb-2026-selection.json');
const R=(id,conference,n)=>({id,conference,committeeRank:n});
const seeds=[
 R('61','SEC',1),R('254','Big 12',2),R('87','Independent',3),R('251','SEC',4),
 R('2633','SEC',5),R('154','ACC',6),R('2390','ACC',7),R('252','Big 12',8),
 R('2641','Big 12',9),R('2294','Big Ten',10),R('84','Big Ten',11),R('30','Big Ten',12),
 R('68','Pac-12',13),R('333','SEC',14),R('167','Mountain West',15),
];
const titles=new Map([['ACC','154'],['Big Ten','84'],['Big 12','254'],['SEC','61']].map(([c,id])=>[c,{id,final:true}]));

test('protected Notre Dame bid, six at-larges, and low automatic qualifier at #12',()=>{
 const r=C.selectField(seeds,titles,{final:true});
 assert.equal(r.field.length,12);assert.equal(r.field[11].id,'68');assert.equal(r.field[2].id,'87');
 assert.match(r.bids.get('87'),/automatic/);assert.equal([...r.bids.values()].filter(x=>x==='At-large').length,6);
 assert.ok(!r.bids.has('30'));assert.deepEqual(r.field.slice(0,4).map(t=>t.id),['61','254','87','251']);
});

test('top Group of Six team need not be its conference champion; two out-of-range autos are seeded in order',()=>{
 const rows=seeds.map(t=>({...t}));rows[10]=R('26','Big Ten',11);rows[13]=R('84','Big Ten',14);
 const r=C.selectField(rows,titles,{final:true});
 assert.deepEqual(r.field.slice(-2).map(t=>t.id),['68','84']);
 assert.ok(!r.bids.has('30'));
});

test('an unranked Group of Six selection cannot be presented as final until official bracket verification',()=>{
 const rows=seeds.filter(t=>t.id!=='167').map(t=>t.id==='68'?R('68','Pac-12'):t);
 assert.equal(C.selectField(rows,titles,{final:true}),null);
 const projected=C.selectField(rows,titles,{projectedG6:'68'});
 assert.ok(projected);
 const final=C.selectField(rows,titles,{final:true,officialOrder:projected.field.map(t=>t.id)});
 assert.equal(final.field[11].id,'68');
});

test('championship finals are scoreboard results, never the regular-season leaders',()=>{
 const finals=C.titleGames(new Map(snapshot.championshipFinals.map(e=>[e.id,e])));
 assert.deepEqual([...finals].map(([k,v])=>[k,v.winner]),[['ACC','154'],['Big Ten','84'],['Big 12','254'],['SEC','61']]);
 assert.equal(C.selectField(seeds,new Map(),{final:true}),null);
 assert.deepEqual(C.paths,[[1,8,9],[4,5,12],[2,7,10],[3,6,11]]);
});

test('selection-day committee poll is final, and verified opt-outs remain recorded',()=>{
 assert.equal(C.committeePoll(snapshot).day,'2026-12-06');
 const now=Date.now; Date.now=()=>Date.parse('2026-12-06T22:00:00Z');
 try { assert.equal(C.committeePoll(snapshot).final,true); } finally { Date.now=now; }
 assert.equal(C.committeePoll({...snapshot,rankings:[{...snapshot.rankings[0],type:'ap'}]}),null);
 assert.deepEqual(C.selectionData(snapshot).optOuts,['194','130']);
});

test('official 2026 field, first-round pairings and quarterfinal paths match Selection Day',()=>{
 const {rows}=C.committeePoll(snapshot);
 const fieldCandidates=rows.map(r=>R(r.team.id,r.conference,r.current)).concat(R('68','Pac-12'));
 const titleResults=C.titleGames(new Map(snapshot.championshipFinals.map(e=>[e.id,e])));
 const picks=new Map([...titleResults].map(([c,r])=>[c,{...r,id:r.winner}]));
 const assignments=C.selectionData(snapshot);
 const official=C.selectField(fieldCandidates,picks,{final:true,officialOrder:assignments.seedOrder});
 const names=official.field.map(t=>rows.find(r=>r.team.id===t.id)?.team.location||'Boise State');
 assert.deepEqual(names,['Georgia','Utah','Notre Dame','Wake Forest','Texas','Tennessee','Miami','BYU','Indiana','Texas Tech','Iowa','Boise State']);
 assert.deepEqual(C.paths.map(([bye,host,away])=>[names[away-1],names[host-1],names[bye-1],assignments.quarters[bye-1]]),[
  ['Indiana','BYU','Georgia','Peach Bowl'],['Boise State','Texas','Wake Forest','Rose Bowl'],
  ['Texas Tech','Miami','Utah','Fiesta Bowl'],['Iowa','Tennessee','Notre Dame','Cotton Bowl'],
 ]);
 assert.equal(assignments.semi,'Orange Bowl');
 assert.equal(assignments.first[8][0],'LaVell Edwards Stadium');
});
