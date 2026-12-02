const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFile}=require('node:child_process');
const get=require('node:util').promisify(execFile);
const {chromium}=require('playwright');

// Verify the working tree through the real route and published reader feeds.
const site='https://jbryancoburn-netizen.github.io/sporting-life-times/';
const repo=path.resolve(__dirname,'..');
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',svg:'image/svg+xml'};
const cache=new Map();
(async()=>{
 const b=await chromium.launch({executablePath:process.env.MBB_CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of [1365,390]){
   const p=await b.newPage({viewport:{width,height:900}});
   const offsite=[];p.on('pageerror',e=>offsite.push(e.message));
   await p.route('**/*',async route=>{
    const u=route.request().url();
    if(!u.startsWith(site))return route.abort();
    const rel=new URL(u).pathname.slice('/sporting-life-times/'.length)||'index.html',ext=path.extname(rel).slice(1);
    if(!types[ext])return route.abort();
    const local=path.join(repo,rel);
    if(fs.existsSync(local)&&fs.statSync(local).isFile())
     return route.fulfill({status:200,contentType:types[ext],body:fs.readFileSync(local)});
    if(!cache.has(u))cache.set(u,get('curl',['-fsSL','--max-time','10',u],{maxBuffer:16000000,encoding:'buffer'}).then(x=>x.stdout).catch(()=>null));
    const body=await cache.get(u);
    return body?route.fulfill({status:200,contentType:types[ext],body}):route.abort();
   });
   await p.goto(site+'college-basketball.html?gender=men#teams',{waitUntil:'domcontentloaded'});
   await p.locator('#teams-heading').waitFor({timeout:20000});
   const tiles=p.locator('#team-directory > a');
   assert.equal(await p.locator('#home-score-desk, #home-ledger').count(),0);
   assert.equal(await p.getByRole('link',{name:'Open Daily Ledger →'}).getAttribute('href'),'ncaam-slate.html?gender=men');
   assert.equal(await tiles.count(),24);
   assert.match(await p.locator('#teams-page').textContent(),/Showing 1–24 of 365 teams/);
   assert.match(await tiles.first().textContent(),/^A/);
   await p.locator('#teams-next').click();
   assert.match(await p.locator('#teams-page').textContent(),/25–48 of 365 teams/);
   await p.locator('#team-search').fill('Hoosiers');
   assert.equal(await tiles.count(),1);
   assert.match(await tiles.first().textContent(),/Indiana/);
   assert.match(await tiles.first().getAttribute('href'),/ncaam-team\.html\?team=ncaa%3A609574/);
   await p.locator('#team-conference').selectOption('SEC');
   assert.match(await p.locator('#team-directory').textContent(),/No matching teams/);
   await p.locator('#team-clear').click();
   assert.equal(await tiles.count(),24);
   await p.locator('#team-conference').selectOption('Big Ten');
   assert(await tiles.count()>=18);
   assert((await tiles.allTextContents()).every(t=>t.includes('Big Ten')));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.deepEqual(offsite,[]);
   console.log('PASS Teams directory:',width,'px · 365 schools · nickname search · conference filter · clear · paging · canonical links · no duplicate Ledger');
   if(width===1365){
    await p.goto(site+'ncaam.html?gender=men',{waitUntil:'domcontentloaded'});
    await p.locator('#chronicle-main').waitFor({timeout:18000});
    assert.equal(await p.locator('#team-conference').count(),0);
    assert.equal(await p.locator('a[href*="ncaam-slate.html"]').count()>0,true);
    console.log('PASS Hardwood Chronicle remains its own front page with a Ledger link');
   }
   await p.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
