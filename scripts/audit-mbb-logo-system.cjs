#!/usr/bin/env node
'use strict';
/* MBB visual ownership: exactly one renderer, 365 image identities, 13 page templates.
   The original provider art may already contain circular artwork. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(p,'utf8');
const registry=JSON.parse(read('data/mbb-logo-registry.json'));
const cross=JSON.parse(read('data/ncaam-2026-27-espn-team-crosswalk.json'));
const allColors=JSON.parse(read('data/dual-ring-team-palette.json'));
const colors=allColors.mbb;
const outside=JSON.parse(read('data/mbb-out-of-division-opponent-logos.json')).teams;
async function run(){
 assert.equal(Object.keys(registry.teams).length,365);
 assert.equal(cross.teams.length,365);
 assert.equal(Object.keys(colors).length,365);
 const minnesotaAsset='assets/cbb-big-ten-1980s/minnesota-running-gopher-user.webp';
 const minnesotaImage=fs.readFileSync(minnesotaAsset);
 assert(minnesotaImage.length>=30000,'User-selected Minnesota vintage mascot asset is missing or truncated');
 assert.equal(minnesotaImage.toString('ascii',0,4),'RIFF','Minnesota mascot is not a WebP image');
 assert.equal(minnesotaImage.toString('ascii',8,12),'WEBP','Minnesota mascot is not a WebP image');
 // All 18 current Big Ten schools now use approved local 1980s source PNGs.
 // Keep the full 365-school provider identity registry, ring colors and all
 // non-Big-Ten logo sources unchanged. Do not relax the provenance contract.
 const vintage={
   '84':'indiana','356':'illinois','2294':'iowa','130':'michigan',
   '127':'michigan-state-gruff','135':'minnesota','77':'northwestern',
   '194':'ohio-state','2509':'purdue','275':'wisconsin',
   '213':'penn-state','158':'nebraska','120':'maryland-terrapin',
   '164':'rutgers','26':'ucla','30':'usc','2483':'oregon','264':'washington'
 };

 // Second reviewed conference; exact 18 ESPN IDs, 512px local art.
 const vintageACC={
  "24": "stanford",
  "25": "california",
  "52": "florida-state",
  "59": "georgia-tech",
  "87": "notre-dame",
  "97": "louisville",
  "103": "boston-college",
  "150": "duke",
  "152": "nc-state",
  "153": "north-carolina",
  "154": "wake-forest",
  "183": "syracuse",
  "221": "pittsburgh",
  "228": "clemson",
  "258": "virginia",
  "259": "virginia-tech",
  "2390": "miami",
  "2567": "smu"
};
 assert.equal(Object.keys(vintageACC).length,18,'Current ACC has exactly 18 vintage crests');
 for(const [id,slug] of Object.entries(vintageACC)){
  const bytes=fs.readFileSync('assets/cbb-acc-1980s/'+slug+'.png');
  assert(bytes.length>3000,'ACC art missing '+slug);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','ACC PNG invalid '+slug);
  assert.equal(bytes.readUInt32BE(16),512,'ACC width '+slug);
  assert.equal(bytes.readUInt32BE(20),512,'ACC height '+slug);
 }
 const vintageSEC={
  "333": "alabama",
  "8": "arkansas",
  "2": "auburn",
  "57": "florida",
  "61": "georgia",
  "96": "kentucky",
  "99": "lsu",
  "344": "mississippi-state",
  "142": "missouri",
  "201": "oklahoma",
  "145": "ole-miss",
  "2579": "south-carolina",
  "2633": "tennessee",
  "251": "texas",
  "245": "texas-am",
  "238": "vanderbilt"
};
 assert.equal(Object.keys(vintageSEC).length,16,'SEC archive needs all 16 schools');
 const bigEastManifest=JSON.parse(read('data/cbb-big-east-1980s-source-manifest.json'));
 const vintageBigEast=Object.fromEntries(bigEastManifest.schools.map(s=>[String(s.espn_id),s.slug]));
 assert.equal(Object.keys(vintageBigEast).length,11,'Big East archive needs 11 unique schools');
 // Current A10 and Mountain West local marks are part of the same
 // exact-ID historical registry. Treat their 23 school IDs as vintage.
 const supplementary={};
 const logoSource=read('mbb-logo-system.js');
 for(const line of logoSource.split('\n')){
   if(!line.includes('assets/cbb-atlantic-10-1980s/')&&!line.includes('assets/cbb-mountain-west-1980s/'))continue;
   const match=line.match(/^\s*'([0-9]+)':'([^']+)'/);
   if(!match)continue;
   const id=match[1],url=match[2];
   assert(!supplementary[id],'Duplicate supplementary school identity '+id);
   assert(fs.existsSync(url.split('?')[0]),'Missing verified local vintage art '+id);
   supplementary[id]=url;
 }
 assert.equal(Object.keys(supplementary).length,23,'Expected 13 A10 + 10 Mountain West archive crests');
 const updatedBigEast={};
 for(const line of logoSource.split('\n')){
   if(!line.includes('assets/cbb-big-east-1980s/'))continue;
   const match=line.match(/^\s*'([0-9]+)':'([^']+)'/);
   if(match)updatedBigEast[match[1]]=match[2];
 }
 assert.equal(Object.keys(updatedBigEast).length,11,'Expected 11 original Big East archive crests');
 const archive=JSON.parse(read('data/cbb-retro-archive.json'));
 const archivedIDs=new Set(archive.schools.map(t=>t.id));
 const anyVintage=id=>archivedIDs.has(id)||!!(vintage[id]||vintageACC[id]||vintageSEC[id]||vintageBigEast[id]||supplementary[id]);
 assert.equal(Object.keys(vintage).length,18,'Current Big Ten has exactly 18 vintage crests');
 for(const [id,slug] of Object.entries(vintage)){
   const path='assets/cbb-big-ten-1980s/centered/'+slug+'.png';
   const data=fs.readFileSync(path);
   assert(data.length>3000,'Missing historical Big Ten local logo: '+slug);
   assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Invalid PNG: '+slug);
   assert.equal(data.readUInt32BE(16),512,'Historic PNG must be 512px wide: '+slug);
   assert.equal(data.readUInt32BE(20),512,'Historic PNG must be 512px high: '+slug);
 }
 const assetAudit=JSON.parse(read('data/cbb-precomposed-crest-audit.json'));
 assert.equal(assetAudit.count,365,'Every DI program must have an audited self-hosted crest');
 assert.equal(assetAudit.vintage_count,86+archive.count,'Every approved historical archive must survive');
 assert.equal(assetAudit.rings,2,'Exactly two distinct school-color rings');
 const expectedLogo=id=>'assets/cbb-embossed-crests/'+id+'.png?v=20261116-usf1';
 for(const [id,entry] of Object.entries(assetAudit.crests)){
   assert.equal(entry.primary,colors[id]?.primary,'Wrong baked primary ring '+id);
   assert.equal(entry.secondary,colors[id]?.secondary,'Wrong baked secondary ring '+id);
   assert.equal(entry.heritage,anyVintage(id),'Wrong vintage source identity '+id);
   const png=fs.readFileSync('assets/cbb-embossed-crests/'+id+'.png');
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Not PNG '+id);
   assert.equal(png.readUInt32BE(16),512,'Not high-resolution crest '+id);
   assert.equal(png.readUInt32BE(20),512,'Not square crest '+id);
 }
 const seen=new Set(),kinds={embedded_roundel:0,flat:0,unverified:0};
 for(const t of cross.teams){
  const id=String(t.espn_id),item=registry.teams[id],brand=colors[id];
  assert(!seen.has(id),'Duplicate provider identity '+id);seen.add(id);
  assert.equal(item?.canonical_id,t.id,'Wrong NCAA identity '+t.name);
  assert.equal(String(item?.espn_id),id,'Wrong ESPN identity '+t.name);
  assert.equal(item?.logo_url_verified,true,'Unverified crest URL '+t.name);
  assert.equal(item.logo_url,'https://a.espncdn.com/i/teamlogos/ncaa/500/'+id+'.png','Mismatched crest source '+t.name);
  assert(Object.hasOwn(kinds,item.artwork_type),'Missing roundel-aware flag '+t.name);
  assert(brand?.primary&&brand?.secondary&&brand.primary!==brand.secondary,'Missing two-color team palette '+t.name);
  kinds[item.artwork_type]++;
 }
 const doc={readyState:'loading',addEventListener(){},querySelectorAll(){return[]}};
 const ctx={window:{},document:doc,URL,console,
  fetch:async url=>({ok:true,json:async()=>url.includes('out-of-division-opponent-logos')?{teams:outside}:url.includes('logo-registry')?registry:url.includes('dual-ring-team-palette')?allColors:cross})};
 vm.runInNewContext(read('mbb-logo-system.js'),ctx,{filename:'mbb-logo-system.js'});
 assert.equal(await ctx.window.MBBLogos.ready,true,'Single MBB renderer could not initialize');
 for(const t of cross.teams){
  const id=String(t.espn_id),item=registry.teams[id],brand=colors[id];
  const crest=ctx.window.MBBLogos.byNCAA(t.id,'hero',t.name);
  assert(crest.includes('data-espn-id="'+id+'"'),'Wrong MBB logo identity '+t.name);
  assert(crest.includes('data-artwork="'+(anyVintage(id)?'flat':item.artwork_type)+'"'),
    'Wrong source-artwork classification '+t.name);
  assert(crest.includes(expectedLogo(id)),'Wrong baked crest URL '+t.name);
  if(id==='2116'){
   assert.match(crest, /src="assets\/ucf-citronaut-1968\.webp"/);
   assert(!crest.includes('mbb-mark--precomposed'),'UCF source artwork needs the shared two-ring shell');
   assert(fs.statSync('assets/ucf-citronaut-1968.webp').size>1000,'UCF Citronaut artwork is missing');
  }else{
   assert(crest.includes('mbb-mark--precomposed'),'Browser is recreating CBB rings for '+t.name);
  }
  assert.equal(crest.includes('mbb-mark--heritage'),anyVintage(id),
    'Retro logo was assigned to the wrong conference identity '+t.name);
  if(vintage[id]){
    assert(!crest.includes('data-logo-alternate="https://'),
      'Historical Big Ten logo must not silently fall back to modern CDN: '+t.name);
    assert(ctx.window.MBBLogos.logoURL(t.id).includes(expectedLogo(id)),
      'Historical logo URL accessors must use the same PNG: '+t.name);
  }
  assert(crest.includes('--mbb-primary:'+brand.primary),'Wrong primary team color '+t.name);
  assert(crest.includes('--mbb-secondary:'+brand.secondary),'Wrong secondary team color '+t.name);
  assert(!crest.includes('slt-mark')&&!crest.includes('slt-dual-shell'),'Nested generic ring on '+t.name);
  assert(ctx.window.MBBLogos.byNCAA(t.id,'power',t.name).includes(expectedLogo(id)),'Ranking crest '+t.name);
  assert(ctx.window.MBBLogos.byESPN(id,'schedule',t.espn_name).includes(expectedLogo(id)),'Schedule crest '+t.name);
  assert(ctx.window.MBBLogos.byESPN(id,'score',t.espn_name).includes(expectedLogo(id)),'Score crest '+t.name);
 }
 // Validate exact school identity, not just presence of an image URL.
 for(const [id,school] of Object.entries(outside)){
  const name=school.feed_name||school.corrected_name||school.school;
  const art=ctx.window.MBBLogos.byESPN(id,'score',name);
  assert(!art.includes('mbb-mark--missing'),'Missing curated outside crest '+name);
  assert(art.includes(school.logo_url.replace(/&/g,'&amp;')),'Wrong outside school image '+name);
  assert(art.includes('data-ring-count="2"'),'Outside school lost the double ring '+name);
  assert(art.includes('--mbb-primary:'+school.primary),'Outside primary school identity '+name);
  assert(art.includes('--mbb-secondary:'+school.secondary),'Outside secondary school identity '+name);
 }
 assert.equal(outside['112702']?.school,'Frostburg State','Frostburg State must be keyed by its current scoreboard numeric team ID');
 const frostburgLogo=ctx.window.MBBLogos.byESPN('112702','score','Frostburg State Bobcats');
 assert(frostburgLogo.includes('Frostburg_paw_logo.png')&&!frostburgLogo.includes('mbb-mark--missing'),
   'Frostburg State must show its official paw artwork, not initials');
 assert(frostburgLogo.includes('data-ring-count="2"'),'Frostburg State must retain the existing double-ring shell');
 assert(!ctx.window.MBBLogos.byESPN('126956','score','Grace University Talons').includes('Primary_Logo_.5x.png'),'Outside IDs must never override school name mismatch');
 assert(Object.values(registry.teams).every(t=>!t.ring_override),'Legacy per-school ring exceptions remain');
 assert.equal(kinds.flat,362,'Every visually inspected non-roundel must be classified flat');
 assert.equal(kinds.embedded_roundel,3,'Intrinsic circular team artwork is explicitly documented');
 const css=read('mbb-logo-system.css');
 assert(css.includes('border:var(--mbb-ring) solid var(--mbb-primary'),'Primary outer stroke missing');
 assert(css.includes('border:var(--mbb-ring) solid var(--mbb-secondary'),'Secondary inner stroke missing');
 assert(css.includes('inset:0!important'),'White spacer between rings returned');
 assert(css.includes('.mbb-mark::after{content:none!important'),'Third decorative band returned');
 // Source-artwork sizing is permitted; only the shared shell controls the two rings.
 assert(!css.includes('corrected-two-rings'),'Legacy third-ring override returned');
 for(const type of ['flat','embedded_roundel']){
  const selector='.mbb-mark--art-'+type+'>img.mbb-mark__img';
  const start=css.indexOf(selector+'{');
  assert(start>=0,'Missing artwork-aware image sizing for '+type);
  const style=css.slice(start+selector.length+1,css.indexOf('}',start));
  assert(style.includes('object-fit:contain!important'),'Artwork type '+type+' may crop the source logo');
  assert(!/(?:^|[;\\s])(?:border|outline|box-shadow)\\s*:/.test(style),
    'Artwork type '+type+' must not alter the two-ring shell');
 }
 for(const must of ['object-fit:contain!important','transform:translate(-50%,-50%)!important','clip-path:none!important'])assert(css.includes(must),'Missing safe centering rule '+must);
 assert(!read('ncaaw-team.html').includes('.wbb-identity .mbb-mark__img{'),'Women-specific image sizing overrides shared badge');
 for(const t of cross.teams)assert(ctx.window.MBBLogos.byESPN(t.espn_id,'score',t.espn_name).includes('data-ring-count="2"'),'Missing shared two-ring contract '+t.name);
 const pages=fs.readdirSync('.').filter(p=>p.endsWith('.html')&&(/^(ncaam(?:[-.]|$))/.test(p)||p==='college-basketball.html'));
 assert(pages.length>=14,'Missing NCAA basketball templates including Rankings, Slate and Arena File: '+pages.length);
 for(const page of pages){
  const html=read(page);
  // The Arena File is an intentional canonical redirect, not an active page.
  if(page==='ncaam-arena.html'&&html.includes('The Arena File has been retired.')&&
     html.includes('http-equiv="refresh"')&&html.includes('href="ncaam.html"'))continue;
  assert.equal((html.match(/mbb-logo-system\.js\?v=[a-zA-Z0-9._-]+/g)||[]).length,1,page+' must have exactly one shared logo renderer');
  assert.equal((html.match(/mbb-logo-system\.css\?v=[a-zA-Z0-9._-]+/g)||[]).length,1,page+' must have exactly one shared logo stylesheet');
  for(const extra of ['shared-team-crests.js','shared-team-crests.css','slt-dual-ring.js','slt-dual-ring.css']){
   assert(!html.includes(extra),page+' still loads conflicting crest owner '+extra);
  }
  const loader=html.indexOf('mbb-logo-system.js');
  for(const consumer of ['mbb-newspaper.js','mbb-elo-primary.js','mbb-team-calendar-boot.js','ncaam-predictor.js','ncaam-rivalry.js']){
   const i=html.indexOf(consumer);if(i!==-1)assert(loader<i,'MBB logo module loads after '+consumer+' on '+page);
  }
 }
 const injection=read('scripts/inject-team-crests.py');
 assert(injection.includes('ncaam(?:[-.]|$)'),'Publisher injection must exempt basketball');
 assert(injection.includes('\"mbb-logo-system.js\" in source'),'Publisher must exempt women’s pages by their shared logo owner');
 const shared=read('shared-team-crests.js');
 assert(shared.includes('img.closest(\".mbb-mark\")'),'Generic decorator must never wrap a dedicated NCAA logo');
 assert(shared.includes('ncaa[mw](?:[-.]|$)'),'Old shared enhancer must exempt basketball');
 const dual=read('slt-dual-ring.js');
 assert(dual.includes("if(league==='mbb')return;"),'MBB is still decorated by generic dual ring script');
 for(const file of ['mbb-newspaper.js','mbb-elo-primary.js','mbb-team-calendar-boot.js','ncaam-rivalry.js','ncaam-predictor.js']){
  const src=read(file);assert(src.includes('MBBLogos.'),'Old page-specific crest renderer '+file);
  new Function(src);
 }
 // Audit every published school calendar, including non-DI opponent identity.
 // Recount after source-level D-I crest repair and official fixture ingestion.
 require('./audit-d1-basketball-schedules.cjs')();
 console.log('PASS 365 verified NCAA logos; '+JSON.stringify(kinds)+' artwork flags; '+pages.length+'/'+pages.length+' MBB pages have one owner; no stacked ring imports');
}
run().catch(e=>{console.error(e);process.exitCode=1});
