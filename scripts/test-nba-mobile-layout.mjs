import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try{
 let ready=false;
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:8765/nba.html')).ok){ready=true;break;}}catch{}await delay(350);}
 if(!ready)throw Error('NBA test server did not start');
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHROME_CHANNEL||undefined});
 mkdirSync('test-artifacts',{recursive:true});
 // The NBA owns its crests and deliberately does not load the generic wrapper.
 // Verify that generic cross-sport rings still work on an instrumented non-NBA page.
 {const page=await browser.newPage();
  await page.goto('http://127.0.0.1:8765/sports.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('script[src*="shared-team-crests.js"]',{state:'attached'});
  await page.evaluate(()=>{
    const host=document.createElement('div');host.id='brand-test';document.body.append(host);
    const logos=[
      ['Boston Celtics','https://a.espncdn.com/i/teamlogos/nba/500/bos.png'],
      ['Buffalo Bills','https://a.espncdn.com/i/teamlogos/nfl/500/buf.png'],
      ['Boston Red Sox','https://a.espncdn.com/i/teamlogos/mlb/500/bos.png'],
      ['Toronto Maple Leafs','https://a.espncdn.com/i/teamlogos/nhl/500/tor.png'],
      ['Arsenal','/assets/does-not-exist-arsenal.svg']
    ];
    for(const [label,src] of logos){
      const link=document.createElement('a');link.className='team-link';link.dataset.brand=label;
      const image=document.createElement('img');image.className='team-logo';image.src=src;
      const name=document.createElement('span');name.textContent=label;
      link.append(image,name);host.append(link);
    }
  });
  await page.waitForFunction(()=>document.querySelectorAll('#brand-test .slt-mark').length===5,undefined,{timeout:6000});
  const colors=await page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#brand-test a')].map(a=>[a.dataset.brand,{
    border:getComputedStyle(a.querySelector('.slt-mark')).borderTopColor,
    source:a.querySelector('.slt-mark').dataset.sltColorSource,
    weight:getComputedStyle(a.querySelector('.slt-mark')).borderTopWidth
  }])));
  const expected={'Boston Celtics':'rgb(0, 122, 51)','Buffalo Bills':'rgb(0, 51, 141)','Boston Red Sox':'rgb(189, 48, 57)','Toronto Maple Leafs':'rgb(0, 32, 91)','Arsenal':'rgb(239, 1, 7)'};
  for(const [club,color] of Object.entries(expected)){
    if(colors[club]?.border!==color||colors[club]?.source!=='brand'||colors[club]?.weight!=='3px')throw Error('Cross-sport logo ring has wrong team-primary color for '+club+': '+JSON.stringify(colors[club]));
  }
  await page.close();}

 for(const width of [320,375,390,430,768,1280]){
  const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500,hasTouch:width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8765/nba.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#app h1',{timeout:15000});
  await page.waitForSelector('#app img.slt-dual-image[data-slt-dual-team]',{timeout:15000});
  const crestGeometry=await page.evaluate(()=>[...document.querySelectorAll('#teams img.slt-dual-image[data-slt-dual-team]')].slice(0,15).map(el=>({
    width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,
    team:el.dataset.sltDualTeam,primary:el.style.getPropertyValue('--slt-dual-primary'),
    secondary:el.style.getPropertyValue('--slt-dual-secondary')
  })));
  if(!crestGeometry.length||crestGeometry.some(x=>x.width>105||x.width<15||Math.abs(x.height-x.width)>1||!x.team||!x.primary||!x.secondary||x.primary===x.secondary))throw Error('NBA home team crests are missing square geometry or sourced brand colors: '+JSON.stringify(crestGeometry));
  // The NBA desk is data-first; verify the actual front sections, not a retired feature template.
  await page.waitForSelector('#nba-home-title',{timeout:15000});
  await page.waitForSelector('#nba-at-a-glance .nfr-slate',{timeout:15000});
  await page.waitForSelector('#slt-nba-front-news',{timeout:15000});
  const info=await page.evaluate(()=>{
    const box=s=>document.querySelector(s)?.getBoundingClientRect();
    const first=box('.nfr-slate'),next=box('.nfr-split'),news=box('#slt-nba-front-news'),hero=box('.nba-desk-hero');
    return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyScrollWidth:document.body.scrollWidth,
      heroWidth:hero?.width,newsWidth:news?.width,mainWidth:box('#nba-at-a-glance')?.width,
      slateRight:first?.right,slateLeft:first?.left,slateBottom:first?.bottom,formLeft:next?.left,formTop:next?.top,
      titleFont:getComputedStyle(document.querySelector('#nba-home-title')).fontFamily,
      barColor:getComputedStyle(document.querySelector('.nba-shell')).backgroundColor,
      navPresent:!!document.querySelector('.nba-shell-nav[aria-label="NBA navigation"]'),
      pageTurner:!!document.querySelector('#nba-page-turner,.edition-page-turner')};
  });
  await page.screenshot({path:'test-artifacts/nba-'+width+'.png',fullPage:false});
  console.log(width,JSON.stringify(info),errors.slice(0,3));
  if(info.scrollWidth>width+3||info.bodyScrollWidth>width+3)throw Error('Horizontal overflow at '+width+'px');
  if(!info.heroWidth||info.heroWidth<Math.min(width,1360)*.8||info.newsWidth<Math.min(width,1360)*.8||info.mainWidth<Math.min(width,1360)*.8)throw Error('NBA desk shrank at '+width+'px');
  if(!info.titleFont||/Georgia|Times New Roman|Schoolbook|Caslon/.test(info.titleFont))throw Error('NBA title still uses the retired newspaper font: '+info.titleFont);
  if(width<=768&&(!(info.formTop>info.slateBottom)||Math.abs(info.formLeft-info.slateLeft)>2))throw Error('Mobile form and slate should be stacked: '+JSON.stringify(info));
  if(width>=1280&&!(info.slateRight<info.formLeft))throw Error('Desktop form belongs to the right of the slate: '+JSON.stringify(info));
  if(info.barColor!=='rgb(26, 38, 55)')throw Error('NBA navigation has lost its dark backdrop: '+info.barColor);
  if(info.pageTurner||!info.navPresent)throw Error('NBA must have permanent navigation with no page turner');
  const more=page.locator('.nba-shell summary');
  await more.focus();
  await more.press('Enter');
  const menu=page.locator('.nba-shell-menu');
  if(!await menu.isVisible())throw Error('More did not open with keyboard');
  const menuBox=await menu.boundingBox();
  if(!menuBox||menuBox.x<0||menuBox.x+menuBox.width>width+2)throw Error('NBA section menu overflows at '+width+'px: '+JSON.stringify(menuBox));
  if(!await menu.getByRole('link',{name:'Player Leaders'}).isVisible())throw Error('Player Leaders link missing');
  await more.press('Enter');
  if(await menu.isVisible())throw Error('More did not close with keyboard');
  if(errors.some(e=>/SyntaxError|ReferenceError|TypeError/.test(e)))throw Error('NBA browser error: '+errors.join('; '));
  await page.close();
 }
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:8765/nba-team-desk.html?team=IND');
 await page.waitForSelector('.nba-team-identity h1',{timeout:15000});
 if(!(await page.locator('.nba-team-identity h1').innerText()).includes('Indiana Pacers'))throw Error('Indiana team deep-link missing');
 await page.goto('http://127.0.0.1:8765/nba-players.html');
 await page.waitForSelector('#app h1',{timeout:15000});
 if(!await page.locator('#nba-player-search').count())throw Error('Player search missing');
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:844});
  for(const [dest,selector] of [['nba-team-desk.html?team=IND','.depth-team-upgrade .depth-club-hero'],['nba-players.html','#nba-visual-players .depth-star-grid'],['nba-matchups.html','.depth-matchroom #depth-scout-preview']]){
   const errors=[],onError=err=>errors.push(err.message);
   page.on('pageerror',onError);
   await page.goto('http://127.0.0.1:8765/'+dest,{waitUntil:'domcontentloaded'});
   await page.waitForSelector(selector,{timeout:15000});
   const metrics=await page.evaluate(()=>({width:innerWidth,html:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
   if(metrics.html>width+3||metrics.body>width+3){
    const offenders=await page.evaluate(()=>[...document.querySelectorAll('#app *')].map(el=>{const r=el.getBoundingClientRect();return {tag:el.tagName,cls:String(el.className).slice(0,70),right:Math.round(r.right),left:Math.round(r.left),w:Math.round(r.width),text:(el.textContent||'').trim().slice(0,42)}}).filter(x=>x.right>innerWidth+4||x.left< -4).sort((a,b)=>b.right-a.right).slice(0,22));
    throw Error('NBA depth overflow on '+dest+' at '+width+'px: '+JSON.stringify(metrics)+' offenders='+JSON.stringify(offenders));
   }
   if(errors.some(x=>/SyntaxError|ReferenceError|TypeError/.test(x)))throw Error('NBA browser errors on '+dest+': '+errors.join('; '));
   await page.screenshot({path:'test-artifacts/nba-depth-'+dest.split('?')[0].replace('.html','')+'-'+width+'.png',fullPage:false});
   page.off('pageerror',onError);
  }
  await page.goto('http://127.0.0.1:8765/nba-players.html');
  await page.waitForSelector('[data-stat="apg"]',{timeout:15000});
  await page.click('[data-stat="apg"]');
  if(await page.locator('[data-stat="apg"]').getAttribute('aria-pressed')!=='true')throw Error('NBA player chart selection not working');
  await page.goto('http://127.0.0.1:8765/nba-matchups.html');
  await page.waitForSelector('#depth-away',{timeout:15000});
  await page.selectOption('#depth-away','IND');
  await page.selectOption('#depth-home','BOS');
  const scouting=await page.locator('#depth-scout-preview').innerText();
  if(!scouting.includes('Indiana Pacers')||!scouting.includes('Boston Celtics')||!scouting.includes('win probability'))throw Error('NBA team matchup interaction failed');
 }

 await page.goto('http://127.0.0.1:8765/nba-rankings.html');
 await page.waitForSelector('#app .rank-table tbody tr',{timeout:15000});
 const tableShape=await page.evaluate(()=>{
  const table=document.querySelector('#app .rank-table');
  const rows=[...table.tBodies[0].rows];
  return {headers:[...table.tHead.rows[0].cells].map(x=>x.textContent),
    rows:rows.length,authentic:rows.every(row=>row.querySelector('.rank-school img')&&row.querySelector('.rank-school a')?.href.includes('nba-team-desk.html')),
    stats:rows.every(row=>['PCT','Since 1500','Last five','Streak'].every(label=>row.querySelector('.rank-quick-stats')?.textContent.includes(label))),
    rating:rows.every(row=>Number.isFinite(+row.cells[2].textContent)&&+row.cells[2].textContent>0)};
 });
 if(tableShape.rows!==30||tableShape.headers.join('|')!=='Rank|Team|RETRO Rating|W–L|Statistics'||!tableShape.rating||!tableShape.authentic||!tableShape.stats)
    throw Error('Thirty-team RETRO ranking data is incomplete: '+JSON.stringify(tableShape));
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:844});
  await page.goto('http://127.0.0.1:8765/nba-rankings.html');
  await page.waitForSelector('.rank-table tbody tr:nth-child(10) .rank-school a',{timeout:15000});
  const clubPos=await page.evaluate(()=>[...document.querySelectorAll('.rank-table .rank-school a')].slice(0,15).map(el=>{
    const r=el.getBoundingClientRect(), lane=el.closest('.rank-school').getBoundingClientRect();
    return {x:r.x,center:r.y+r.height/2,lane:lane.y+lane.height/2};
  }));
  if(Math.max(...clubPos.map(x=>x.x))-Math.min(...clubPos.map(x=>x.x))>1.5)throw Error('NBA ranking names are horizontally misaligned at '+width+'px: '+JSON.stringify(clubPos));
  if(clubPos.some(p=>Math.abs(p.center-p.lane)>5))throw Error('NBA ranking names are not centered in the club line at '+width+'px');
  await page.goto('http://127.0.0.1:8765/nba-players.html');
  await page.waitForSelector('.depth-bar-row',{timeout:15000});
  const playerPos=await page.evaluate(()=>({header:document.querySelector('.depth-bars-guide>span:nth-child(2)')?.getBoundingClientRect().x,items:[...document.querySelectorAll('.depth-bar-row>a')].slice(0,10).map(el=>({x:el.getBoundingClientRect().x,center:el.getBoundingClientRect().y+el.getBoundingClientRect().height/2,row:el.closest('.depth-bar-row').getBoundingClientRect().y+el.closest('.depth-bar-row').getBoundingClientRect().height/2}))}));
  if(!playerPos.header||playerPos.items.length<8)throw Error('NBA player stat chart incomplete at '+width+'px');
  if(Math.max(...playerPos.items.map(x=>x.x))-Math.min(...playerPos.items.map(x=>x.x))>1.5||playerPos.items.some(x=>Math.abs(x.x-playerPos.header)>1.5))throw Error('NBA player names are misaligned with their column header at '+width+'px: '+JSON.stringify(playerPos));
  if(playerPos.items.some(x=>Math.abs(x.center-x.row)>5))throw Error('NBA player names are not vertically centered at '+width+'px');
 }


 // EUROLEAGUE: real hashed CDN logos must be detected by data-euroleague-code,
 // and each team must have a visible, correct primary-color ring in every desk.
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:844});
  await page.goto('http://127.0.0.1:8765/euroleague.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#el-elo-table .el-club .slt-mark',{timeout:15000});
  await page.waitForSelector('#el-standings .el-club .slt-mark',{timeout:15000});
  const euro=await page.evaluate(()=>{
   const arr=sel=>[...document.querySelectorAll(sel)].map(el=>{
    const mark=el.closest('.slt-mark');
    const rect=mark?.getBoundingClientRect();
    return {code:el.dataset.euroleagueCode,marked:!!mark,source:mark?.dataset.sltColorSource,
      color:mark?getComputedStyle(mark).borderTopColor:'',weight:mark?getComputedStyle(mark).borderTopWidth:'',
      width:rect?.width,height:rect?.height};
   });
   return {rankings:arr('#el-elo-table img[data-euroleague-code]'),
    standings:arr('#el-standings img[data-euroleague-code]'),
    results:arr('#el-recent-results-list img[data-euroleague-code]'),
    fixtures:arr('#el-forecasts img[data-euroleague-code]'),
    live:arr('#el-live-scorebugs img[data-euroleague-code]')};
  });
  if(euro.rankings.length!==20||euro.standings.length!==20)throw Error('EuroLeague missing 20 real club crest wrappers at '+width+': '+JSON.stringify(euro));

  await page.evaluate(()=>{
   document.querySelectorAll('#el-elo-table img[data-euroleague-code]').forEach(im=>im.loading='eager');
   document.querySelectorAll('#el-recent-results-list img[data-euroleague-code]').forEach(im=>im.loading='eager');
  });
  await page.waitForFunction(()=>{
   const imgs=[...document.querySelectorAll('#el-elo-table img[data-euroleague-code]')];
   return imgs.length===20&&imgs.every(im=>im.complete&&im.naturalWidth>=100&&!im.hidden);
  },undefined,{timeout:16000});
  await page.waitForFunction(()=>{
   const imgs=[...document.querySelectorAll('#el-recent-results-list img[data-euroleague-code]')];
   return imgs.length>=16&&imgs.every(im=>im.complete&&im.naturalWidth>=100&&!im.hidden);
  },undefined,{timeout:16000});
  const images=await page.evaluate(()=>{
   const imgs=[...document.querySelectorAll('#el-recent-results-list img[data-euroleague-code]')];
   return {count:imgs.length,real:imgs.filter(im=>im.complete&&im.naturalWidth>=100&&!im.hidden).length,local:imgs.every(im=>im.getAttribute('src').startsWith('assets/euroleague-logos/'))};
  });
  if(images.count<16||images.real!==images.count||!images.local)throw Error('EuroLeague final cards show fallback initials instead of original club art: '+JSON.stringify(images));
  const all=Object.values(euro).flat();
  if(all.some(x=>!x.marked||x.source!=='brand'||x.weight!=='3px'||!x.code||!x.width||Math.abs(x.width-x.height)>1))
   throw Error('EuroLeague color crest failure at '+width+': '+JSON.stringify(euro));
  const sectionSizes=[
    ['rankings',euro.rankings,width<681?34:38],
    ['standings',euro.standings,width<681?27:31],
    ['recent results',euro.results,width<681?30:34],
    ['upcoming matchups',euro.fixtures,width<681?36:42],
    ['live game rail',euro.live,width<681?32:36]
  ];
  for(const [section,items,expectedSize] of sectionSizes){
    if(items.length&&items.some(x=>Math.abs(x.width-expectedSize)>1))
      throw Error('EuroLeague '+section+' crests wrong size at '+width+'px. Expected '+expectedSize+': '+JSON.stringify(items));
  }
  const layout=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
  if(layout.document>layout.viewport+3)
    throw Error('Enlarged EuroLeague logos cause horizontal page overflow: '+JSON.stringify(layout));
  const expected={OLY:'rgb(207, 16, 45)',PAN:'rgb(0, 122, 61)',MAD:'rgb(0, 82, 159)'};
  for(const [code,color] of Object.entries(expected))
   if(euro.rankings.find(x=>x.code===code)?.color!==color)throw Error('EuroLeague '+code+' has incorrect primary color at '+width+': '+JSON.stringify(euro.rankings));
  await page.screenshot({path:'test-artifacts/euroleague-crests-'+width+'.png',fullPage:false});
 }
 await page.close();
 console.log('PASS: NBA phone/tablet/desktop data desk, permanent accessible navigation, 30-team Elo, team deep links and player search');
}finally{if(browser)await browser.close();server.kill();}
