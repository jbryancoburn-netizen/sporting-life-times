import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root=fs.existsSync('assets/cbb-hoops-cup/field.json')?'./':new URL('../../',import.meta.url).pathname;
const json=path=>JSON.parse(fs.readFileSync(root+'assets/cbb-hoops-cup/'+path));
const {createSingleCup}=await import(new URL(root+'assets/cbb-hoops-cup/single-game-cup.mjs', 'file://'+process.cwd()+'/'));
const html=fs.readFileSync(root+'play-summer-cup.html','utf8');
const raw=fs.readFileSync(root+'summer-single-game.mjs','utf8').replace(/^import .*\n/m,'').replace('import.meta.url',JSON.stringify('https://example.test/summer-single-game.mjs'));
const field=json('field.json'),models={men:json('model-men.json'),women:json('model-women.json')};
const STORE='slt-summer-single-game-v1', seed=884421, path='https://example.test/play-summer-cup.html?gender=men&seed='+seed;
const storage={};
async function boot(url){
 const nodes={};const blank=()=>({disabled:false,hidden:false,value:'',innerHTML:'',textContent:'',actions:{},scrollLeft:0,scrollTop:0,addEventListener(k,v){this.actions[k]=v;},querySelector(){},parentElement:null});
 const get=id=>nodes[id]??=blank();
 const env={URL,Intl,console,createSingleCup,location:{href:url,replace(href){this.href=href;}},history:{replaceState(_a,_b,href){env.location.href=href;}},document:{getElementById(id){if(id.startsWith("cup-game-"))return null;assert.match(html,new RegExp('id="'+id+'"'));return get(id);}},fetch:async u=>({ok:true,json:async()=>u.href.endsWith('model-men.json')?models.men:u.href.endsWith('model-women.json')?models.women:u.href.endsWith('field.json')?field:{}}),localStorage:{getItem:k=>storage[k],setItem:(k,v)=>storage[k]=v}};
 vm.runInNewContext(raw,env);await new Promise(r=>setImmediate(r));
 const click=(node,dataset)=>get(node).actions.click({target:{closest(){return {dataset};}}});
 return {get,click,location:env.location};
}
for(const name of ['summer-cup-bracket','cbb-summer-hoops-cup','summer-cup-rehearsal']){
 const s=fs.readFileSync(root+name+'.html','utf8').match(/<script>(.*?)<\/script>/s)[1];
 const location={href:'https://example.test/'+name+'.html?gender=men&seed='+seed+'&through=2027-08-08',replace(href){this.href=href;}};
 vm.runInNewContext(s,{URL,location});
 assert.equal(location.href,path);
}
const key=[field.snapshot,'men',seed,2].join('|');
const a=await boot(path), status=()=>a.get('single-status').textContent;
assert.match(status(),/^0 games played/);
for(let i=0;i<4;i++){
 a.click('cup-regions',{region:String(i)});
 assert.match(a.get('cup-region-title').textContent,/regional bracket/);
 assert.match(a.get('cup-board').innerHTML,/Play one game/);
 assert.match(status(),/^0 games played/);
}
a.click('cup-regions',{region:'0'});
const engine=createSingleCup({field,model:models.men,edition:'men',seed});
const first=engine.ready().find(g=>g.region===0), next=engine.games().find(g=>g.awayRef===first.id||g.homeRef===first.id);
assert(next);
const before=a.get('cup-board').innerHTML;
assert.match(before,new RegExp('Winner of '+first.id));
a.click('cup-board',{play:first.id});
const result=engine.play(first.id), after=a.get('cup-board').innerHTML;
assert.match(status(),/^1 played/);
assert.equal((after.match(/class="game cup-match is-final"/g)||[]).length,1);
assert.match(after.split('id="cup-game-'+next.id+'"')[1].split('</article>')[0],new RegExp('<span class="team-name">'+engine.cup.teams[result.winner].name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
a.click('cup-board',{play:first.id});
assert.deepEqual(JSON.parse(storage[STORE]).records[key].ids,[first.id]);
const b=await boot(path);assert.match(b.get('single-status').textContent,/^1 games played/);
assert.equal(b.get('cup-board').innerHTML,after);
b.click('cup-regions',{region:'national'});
assert.match(b.get('cup-region-info').textContent,/Opens after all four/);
b.get('single-edition').actions.change({target:{value:'women'}});
await new Promise(r=>setImmediate(r));
assert.match(b.get('single-status').textContent,/^0 games played/);
assert.deepEqual(JSON.parse(storage[STORE]).records[key].ids,[first.id]);
while(engine.ready().length)engine.play(engine.ready()[0].id);
const regional=engine.played().map(g=>g.id), completed=JSON.parse(storage[STORE]);
completed.records[key]={ids:regional,revealed:false}; storage[STORE]=JSON.stringify(completed);
const c=await boot(path+'&region=national');
assert(!c.get('single-reveal').hidden);
c.get('single-reveal').actions.click();
assert.match(c.get('cup-region-info').textContent,/0\/63 games played/);
assert.equal(JSON.parse(storage[STORE]).records[key].ids.length,regional.length);
assert.equal(JSON.parse(storage[STORE]).records[key].revealed,true);
const national=c.get('cup-board').innerHTML.match(/data-play="([^"]+)"/)[1];
c.click('cup-board',{play:national});
assert.match(c.get('cup-region-info').textContent,/1\/63 games played/);
assert.equal(JSON.parse(storage[STORE]).records[key].ids.length,regional.length+1);
console.log('PASS: canonical routes, four same-draw brackets, exact single-game score and advancement, save/reload, edition isolation, and national redraw plays zero.');
