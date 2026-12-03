'use strict';
const assert=require('node:assert/strict');
const retro=require('../cbb-gamefile-retro.js');
const fixture=(names,values)=>names.map((name,i)=>({name,id:String(25101+i),value:values[i]}));
const unlv=['Tyrin Jones','Cam Miles','Dontrez Williams'];
const usf=['Gustav Knudsen','Ben Oosterbaan','Ismaila Diagne'];
const matchup={
 away:{name:'UNLV',colors:{primary:'#cf0a2c'},players:{overall:fixture(unlv,[12.57,8.20,7.22]),offense:fixture(unlv,[6.33,5.10,4.08]),defense:fixture([unlv[0],unlv[2],unlv[1]],[6.24,3.14,3.11])}},
 home:{name:'San Francisco',colors:{primary:'#00573c'},players:{overall:fixture(usf,[10.37,8.05,7.45]),offense:fixture([usf[0],'Andrew Haliman',usf[1]],[4.98,4.08,3.61]),defense:fixture(usf,[5.39,4.44,3.91])}}};
for(const women of [false,true]){
 const html=retro.render(matchup,null,women);
 const lists=[...html.matchAll(/<ol class="slt-retro-player-list" role="list">([\s\S]+?)<\/ol>/g)];
 assert.equal(lists.length,6);
 for(const [,rows] of lists){
  assert.deepEqual([...rows.matchAll(/class="slt-retro-player-number" aria-hidden="true">([\d.]+)</g)].map(m=>m[1]),['1.','2.','3.']);
  assert.equal((rows.match(/class="slt-retro-player-name"/g)||[]).length,3);
 }
 assert.match(lists[0][1],/Tyrin Jones<\/a><\/span><strong>12\.57/);
 assert.match(lists[0][1],new RegExp('gender='+(women?'women':'men')+'&amp;season=2027&amp;player=25101'));
}
module.exports={matchup};
