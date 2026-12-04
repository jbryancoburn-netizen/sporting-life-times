const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

const site='https://jbryancoburn-netizen.github.io/sporting-life-times/';
const repo=path.resolve(__dirname,'..');
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',svg:'image/svg+xml',png:'image/png',webp:'image/webp',jpg:'image/jpeg'};
const dir=JSON.parse(fs.readFileSync(path.join(repo,'data/ncaaw-2026-27-teams.json')));
const model=JSON.parse(fs.readFileSync(path.join(repo,'data/ncaaw-2026-27-retro-primary.json')));
const ranked=model.rankings.filter(t=>t.wins+t.losses>0&&t.rank>=1&&t.rank<=25)
 .sort((a,b)=>a.rank-b.rank||a.team.localeCompare(b.team));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.MBB_CHROMIUM_PATH||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of [1365,390]){
   const page=await browser.newPage({viewport:{width,height:900}});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const u=route.request().url();
    if(!u.startsWith(site))return route.abort();
    const rel=new URL(u).pathname.slice('/sporting-life-times/'.length), ext=path.extname(rel).slice(1);
    const file=path.join(repo,rel);
    return types[ext]&&fs.existsSync(file)&&fs.statSync(file).isFile()
     ?route.fulfill({path:file,contentType:types[ext]}):route.abort();
   });
   await page.goto(site+'college-basketball.html?gender=women#wbb-teams',{waitUntil:'domcontentloaded'});
   const status=page.locator('#wbb-teams-status'),tiles=page.locator('#team-directory > article.cbb-team-pill');
   await page.getByText('RETRO Top 25',{exact:true}).waitFor();
   const expected=ranked.map(t=>'ncaaw-team.html?team='+t.team_id);
   assert.deepEqual(await tiles.locator('a.cbb-team-pill-school').evaluateAll(els=>els.map(a=>a.getAttribute('href'))),expected);
   assert.equal(await page.locator('#wbb-recent, #home-ledger, #team-directory iframe').count(),0);
   assert.equal(await page.getByRole('link',{name:'Open Daily Ledger →'}).getAttribute('href'),'ncaam-slate.html?gender=women');
   assert.equal(await tiles.locator('.cbb-team-pill-conference').count(),ranked.length);
   assert.equal(await tiles.locator('.cbb-team-pill-watermark').count(),ranked.length);
   assert.equal(await tiles.locator('.cbb-team-pill-crest .mbb-mark').count(),ranked.length);
   assert.equal(await tiles.locator('.cbb-team-pill-rank[data-retro-tier]').count(),ranked.length);
   const first=await tiles.first().evaluate(el=>{
    const bmp=el.querySelector('.cbb-team-pill-crest img');
    const watermark=el.querySelector('.cbb-team-pill-watermark');
    return {height:el.getBoundingClientRect().height,artHeight:watermark.getBoundingClientRect().height,
     schoolColor:el.style.getPropertyValue('--team-pill-color'),crest:bmp?.getAttribute('src')};
   });
   assert.match(first.schoolColor,/^#[0-9a-f]{6}$/i);
   assert(first.crest&&first.artHeight>=first.height);
   await page.getByRole('button',{name:'Browse all '+dir.teams.length+' teams'}).click();
   assert.equal(await status.textContent(),'Showing 1–24 of 363 teams');
   await page.getByRole('button',{name:'Next',exact:true}).click();
   assert.equal(await status.textContent(),'Showing 25–48 of 363 teams');
   await page.getByRole('button',{name:'Back to RETRO Top 25'}).click();
   await page.getByRole('searchbox',{name:'School or nickname'}).fill('Hoosiers');
   assert.equal(await status.textContent(),'Showing 1–1 of 1 team');
   assert.equal(await tiles.locator('.cbb-team-pill-school').getAttribute('href'),'ncaaw-team.html?team=84');
   assert.equal(await tiles.locator('.cbb-team-pill-conference').getAttribute('href'),'ncaaw-conference.html?conference=Big%20Ten%20Conference');
   await page.locator('#wbb-team-conference').selectOption('Southeastern Conference');
   assert.equal(await status.textContent(),'No teams found');
   await page.getByRole('button',{name:'Clear filters'}).click();
   assert.equal(await status.textContent(),'RETRO Top 25');
   await page.locator('#wbb-team-conference').selectOption('Big Ten Conference');
   assert.equal(await tiles.count(),dir.teams.filter(t=>t.conference==='Big Ten Conference').length);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.deepEqual(errors,[]);
   console.log('PASS women’s Division I directory,',width,'px: real RETRO order, pillbug crests/watermarks/tier chips, exact conference/team/Ledger links, all 363 teams and filters.');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
