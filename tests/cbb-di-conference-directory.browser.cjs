const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {chromium}=require('playwright');

const base='https://jbryancoburn-netizen.github.io/sporting-life-times/';
const repo=path.resolve(__dirname,'..');
const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',png:'image/png'};
const scope={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(repo,'cbb-conference-marks.js'),'utf8'),scope);
const marks=scope.window.SLTConferenceMarks;
assert.equal(marks.directoryBadge('Unrecognized Conference'),'');
const expected={
 men:JSON.parse(fs.readFileSync(path.join(repo,'data/ncaam-2026-27-retro-primary.json'))).rankings,
 women:JSON.parse(fs.readFileSync(path.join(repo,'data/ncaaw-2026-27-teams.json'))).teams,
};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.MBB_CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const [edition,letter] of [['men','m'],['women','w']])for(const width of [1365,390]){
   const page=await browser.newPage({viewport:{width,height:950}});
   const errors=[], file='ncaa'+letter+'-conference.html';
   page.on('pageerror',error=>errors.push(error.message));
   const names=new Set(expected[edition].map(row=>row.conference));
   assert.equal(names.size,32);
   const missingURL=marks.lookup('Big Ten').url;
   await page.route('**/*',async route=>{
    const url=route.request().url();
    // Keep only the emblem request for Big Ten broken so its text fallback can be checked.
    const src=new URL(url);
    if(src.hostname==='a.espncdn.com'&&src.pathname.includes('/ncaa_conf/')){
     if(url===missingURL)return route.abort();
     return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="56"><rect width="120" height="56"/></svg>'});
    }
    if(!url.startsWith(base))return route.abort();
    const local=path.join(repo,src.pathname.slice('/sporting-life-times/'.length));
    const mime=types[path.extname(local).slice(1)];
    return mime&&fs.existsSync(local)&&fs.statSync(local).isFile()?route.fulfill({path:local,contentType:mime}):route.abort();
   });
   await page.goto(base+file,{waitUntil:'domcontentloaded'});
   const list=page.locator('.di-conference-grid > a.conf-card');
   await list.first().waitFor({timeout:15000});
   assert.equal(await list.count(),32);
   const cards=await list.evaluateAll(cards=>cards.map(card=>({
    destination:new URL(card.href).searchParams.get('conference'), path:new URL(card.href).pathname,
    aria:card.querySelector('.di-conference-emblem')?.getAttribute('aria-hidden'),
    src:card.querySelector('.di-conference-emblem img')?.getAttribute('src'),
    alt:card.querySelector('.di-conference-emblem img')?.getAttribute('alt'),
    fallback:card.querySelector('.di-conference-emblem b')?.textContent,
    schools:card.querySelectorAll('.logos .mbb-mark').length,
    heading:card.querySelector('h3')?.textContent,
   })));
   assert.deepEqual(new Set(cards.map(card=>card.destination)),names);
   for(const card of cards){
    assert(card.path.endsWith('/'+file)&&card.heading&&card.schools>0);
    assert.equal(card.aria,'true');
    assert.equal(card.fallback,marks.buttonLabel(card.destination));
    if(marks.key(card.destination)!=='Big Ten'){
     assert.equal(card.src,marks.lookup(card.destination).url);
     assert.equal(card.alt,'');
    }
   }
   const bigTen=list.filter({has:page.getByRole('heading',{name:/Big Ten/})});
   await bigTen.scrollIntoViewIfNeeded();
   const fallback=bigTen.locator('.di-conference-emblem b');
   await fallback.waitFor({state:'visible'});
   assert.equal(await fallback.textContent(),'B1G');
   assert(await list.evaluateAll(cards=>cards.every(card=>{
    const box=card.getBoundingClientRect();
    const mark=card.querySelector('.di-conference-emblem').getBoundingClientRect();
    return box.left>=0&&box.right<=innerWidth&&mark.left>=box.left&&mark.right<=box.right;
   })));
   assert.deepEqual(errors,[]);
   console.log('PASS',edition,width+'px: all 32 edition-specific links and official logo mappings, existing member marks, accessible decoration and broken-image fallback.');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
