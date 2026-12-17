/** Audit the roster *evidence*, not player availability or full-roster certification. */
import { readFileSync,readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const SEASON='2026-27', editions=['men','women'];
const key=t=>t==null?'':String(t).trim();
const nonempty=p=>Array.isArray(p)&&p.some(x=>typeof x?.name==='string'&&x.name.trim());
const correctSeason=d=>d?.season?.replace(/–/g,'-')===SEASON;
function rosterHost(src,edition){
 try {const u=new URL(src); return u.protocol==='https:'&&u.pathname.toLowerCase().includes('/sports/'+edition+'s-basketball/roster')&&!/(^|\.)(espn|github)\.com$/i.test(u.hostname);}catch{return false;}
}
function strictPairs(pairs,valid){
 const field=new Map(), provider=new Map();
 for(const [f,p] of pairs){
  if(!f||!p||!valid.has(f))continue;
  if(!field.has(f))field.set(f,new Set());
  if(!provider.has(p))provider.set(p,new Set());
  field.get(f).add(p);provider.get(p).add(f);
 }
 return new Map([...field].filter(([,v])=>v.size===1).map(([f,v])=>[f,[...v][0]]).filter(([,p])=>provider.get(p).size===1));
}
/** Only reviewed explicit identifiers in the prior, versioned identity-to-crest crosswalk are admitted here. A school name or media logo URL alone is not proof. */
function diIdentities(field,source,gender){
 const valid=new Set(field.map(t=>t.id)),pairs=[];
 const crestRows=source?.editions?.[gender];
 if(source?.kind==='hoops-cup-reviewed-di-espn-bridge'&&/^https:\/\/github\.com\/jbryancoburn-netizen\/sporting-life-times\/blob\/[a-f0-9]{40}\/data\/mbb-logo-registry\.json$/.test(source.source))return strictPairs(Object.entries(crestRows??{}).filter(([k,p])=>k.startsWith('1:')&&/^\d+$/.test(p)),valid);
 for(const [id,entries] of Object.entries(crestRows??{})){
  if(!id.startsWith('1:')||!Array.isArray(entries))continue;
  for(const e of entries) {
   const hit=String(e?.url).match(/^assets\/cbb-embossed-crests\/(\d+)\.png$/);
   if(hit&&String(e?.basis).startsWith('Division I ESPN identity; versioned site crest')&&/^https:\/\/github\.com\/jbryancoburn-netizen\/sporting-life-times\/blob\/[a-f0-9]{40}\/data\/mbb-logo-registry\.json$/.test(e?.source))pairs.push([id,hit[1]]);
  }
 }
 return strictPairs(pairs,valid);
}
export function auditRosters({field,crestBridge,models,d2Evidence,d2Sources,d3Schools,menRosterFiles,menProviderCrosswalk,womenRoster,womenOfficial}){
 if(!field||!correctSeason(field))throw Error('Invalid or unsupported Cup roster season');
 const report={season:SEASON,fieldSnapshot:field.snapshot??null,definition:'Official player evidence is not certification of a complete/current team roster. Box-derived model rotation coverage is measured separately.',editions:{}};
 for(const gender of editions){
  const teams=field.editions?.[gender]?.teams, model=models?.[gender]; 
  if(!Array.isArray(teams)||new Set(teams.map(t=>t.id)).size!==teams.length||teams.some(t=>!t.id?.startsWith(t.div+':')||![1,2,3].includes(t.div)))throw Error(gender+': invalid/duplicate field');
  const bridge=diIdentities(teams,crestBridge,gender);
  const menBridge=strictPairs((correctSeason(menProviderCrosswalk)?menProviderCrosswalk.teams??[]:[]).map(x=>[key(x.id),key(x.espn_id)]),new Set((menProviderCrosswalk?.teams??[]).map(x=>key(x.id))));
  const byD2=new Map(), officialD2=correctSeason(d2Evidence?.[gender])&&d2Evidence[gender].gender===gender?d2Evidence[gender].players??[]:[];
  for(const p of officialD2)if(p.roster_verified===true&&key(p.team_id)&&key(p.name)&&rosterHost(p.roster_url,gender)){
   const id='2:'+key(p.team_id);
   if(!byD2.has(id))byD2.set(id,new Map());
   byD2.get(id).set(key(p.id)||key(p.name),p.roster_url);
  }
  const d3ById=new Map((d3Schools?.[gender]?.teams??[]).filter(s=>s.d3_confirmed===true&&key(s.ncaa_org_id)).map(s=>['3:'+key(s.ncaa_org_id),s]));
  const rows=teams.map(t=>{
   const m=model?.teams?.[t.id];
   const row={id:t.id,name:t.name,division:t.div,identity:null,evidence:'none',players:0,source:null,officialRosterCertified:false,knownRotation:Array.isArray(m?.players)&&m.players.length>0,modelTeamBoxGames:Number.isInteger(m?.box)?m.box:null};
   if(t.div===1&&bridge.has(t.id)){
    const esp=bridge.get(t.id);row.identity='espn:'+esp;
    if(gender==='men'){
     const d=menRosterFiles?.[esp];
     if(correctSeason(d)&&nonempty(d.players)&&menBridge.get(key(d.team_id))===esp){
      const src=d.source_url??d.source;
      if((d.source_kind==='official_school' || (esp==='84' && d.team_id==='ncaa:609574' && src==='https://iuhoosiers.com/sports/mens-basketball/roster/2026-27' && d.roster_source_priority==='Official Indiana Athletics first; ESPN fallback only'))&&rosterHost(src,gender))Object.assign(row,{evidence:'official-school-player-snapshot',players:d.players.length,source:src});
      else if(new RegExp('^https://site[.]api[.]espn[.]com/apis/site/v2/sports/basketball/mens-college-basketball/teams/'+esp+'/roster(?:[?]|$)').test(src)&&new URL(src).searchParams.get('season')==='2027')Object.assign(row,{evidence:'provider-roster-snapshot',players:d.players.length,source:src});
     }
    }else{
     const o=womenOfficial?.teams?.[esp], s=womenRoster?.teams?.[esp];
     if(correctSeason(womenOfficial)&&womenOfficial.gender===gender&&o?.source_kind==='official_school'&&rosterHost(o.source_url,gender)&&nonempty(o.players)){
      Object.assign(row,{evidence:'official-school-player-snapshot',source:o.source_url,players:o.players.length});
     }else if(correctSeason(womenRoster)&&womenRoster.gender===gender&&nonempty(s?.players)){
      Object.assign(row,{evidence:'third-party-school-sourced-unaudited',source:womenRoster.source_url??null,players:s.players.length});
     }
    }
   }else if(t.div===2){
    const id=t.id.slice(2);row.identity='dii-ledger:'+id;
    const p=byD2.get(t.id), lead=correctSeason(d2Sources)?d2Sources[gender]?.[id]?.url:null;
    if(p?.size){Object.assign(row,{source:[...p.values()][0],players:p.size,evidence:'official-school-player-snapshot'});}
    else if(rosterHost(lead,gender))Object.assign(row,{source:lead,evidence:'official-roster-url-only'});
   }else if(t.div===3&&d3ById.has(t.id)){
    row.identity='ncaa-org:'+t.id.slice(2);const school=d3ById.get(t.id);
    if(/^https?:\/\//i.test(school.athletics_site??''))Object.assign(row,{source:school.athletics_site,evidence:'athletics-homepage-only'});
   }
   return row;
  });
  const summary={};
  for(const d of [1,2,3]){
   const g=rows.filter(r=>r.division===d), count=fn=>g.filter(fn).length;
   summary[d]={teams:g.length,matchedEvidenceIdentity:count(r=>r.identity),officialSchoolPlayerSnapshots:count(r=>r.evidence==='official-school-player-snapshot'),providerOrThirdPartySnapshots:count(r=>r.evidence==='provider-roster-snapshot'||r.evidence==='third-party-school-sourced-unaudited'),officialRosterUrlOnly:count(r=>r.evidence==='official-roster-url-only'),homepageOnly:count(r=>r.evidence==='athletics-homepage-only'),noRosterEvidence:count(r=>r.evidence==='none'||r.evidence==='athletics-homepage-only'),anyStructuredRosterSnapshot:count(r=>r.players>0),modelNamedRotations:count(r=>r.knownRotation),withoutNamedModelRotation:count(r=>!r.knownRotation),officialCompleteRostersCertified:0};
  }
  report.editions[gender]={modelAsOf:model?.as_of??null,summary,teams:rows};
 }
 return report;
}
function main(args){
 const [staged,rosterDir,crestFile]=args;
 if(!staged||!rosterDir||!crestFile)throw Error('Usage: node audit-rosters.mjs <model/field dir> <evidence dir> <versioned crest identity JSON> [--summary]');
 const j=p=>JSON.parse(readFileSync(p,'utf8'));
 const rosters=join(rosterDir,'mbb-rosters-2026-27');
 const menRosterFiles=Object.fromEntries(readdirSync(rosters).filter(n=>/^\d+\.json$/.test(n)).map(n=>[n.slice(0,-5),j(join(rosters,n))]));
 const load=(path)=>j(join(staged,'inputs',path));
 const gmap=(fn)=>Object.fromEntries(editions.map(g=>[g,fn(g)]));
 const report=auditRosters({field:j(join(staged,'field.json')),models:gmap(g=>j(join(staged,'model-'+g+'.json'))),crestBridge:j(crestFile),d2Evidence:gmap(g=>load('d2-player-'+g+'.json')),d2Sources:j(join(rosterDir,'d2-player-roster-sources-2026-27.json')),d3Schools:gmap(g=>load('d3-'+g+'-2026-27.json')),menRosterFiles,menProviderCrosswalk:j(join(staged,'ncaam-2026-27-espn-team-crosswalk.json')),womenRoster:load('ncaaw-rosters-2026-27.json'),womenOfficial:load('ncaaw-rosters-official-supplement-2026-27.json')});
 for(const dd of Object.values(report.editions))if(args.includes('--summary'))delete dd.teams;
 console.log(JSON.stringify(report,null,2));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main(process.argv.slice(2));
