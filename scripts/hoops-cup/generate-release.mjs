import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {empty,release,verifyAppendOnly} from '../../assets/cbb-hoops-cup/release-core.mjs';
import {lockRosters} from '../../assets/cbb-hoops-cup/roster-lock.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const path=(p)=>root+p;
const dir='assets/cbb-hoops-cup/';
const manifestFile='config/summer-hoops-cup-2027.json';
const target='data/summer-hoops-cup-2027.json';
const guarded=['engine.mjs','engine-summer.mjs','simulation-v2.mjs','release-core.mjs','roster-lock.mjs'];
const utc=new Date();
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(utc);
if(!existsSync(path(manifestFile))){console.log('Summer Cup is not armed: no reviewed frozen-input manifest.');process.exit(0);}
const freeze=JSON.parse(readFileSync(path(manifestFile)));
if(freeze.armed!==true||freeze.event!=='Summer Hoops Cup 2027'){console.log('Summer Cup is not armed.');process.exit(0);}
if(today<'2027-07-19'||today>'2027-08-09'){console.log('Outside authorized July 19–August 8 publishing window (Aug 9 catch-up only).');process.exit(0);}
const secret=process.env.SUMMER_CUP_2027_SEED;
if(typeof secret!=='string'||secret.length<24)throw new Error('Official Summer Cup seed is missing or invalid.');
if(!/^[a-f0-9]{40}$/.test(freeze.snapshotCommit??''))throw new Error('Missing full frozen snapshot commit.');
for(const f of guarded){
 const actual=createHash('sha256').update(readFileSync(path(dir+f))).digest('hex');
 if(actual!==freeze.moduleSha256?.[f])throw new Error('Frozen module hash mismatch: '+f);
}
const fromCommit=(f)=>JSON.parse(execFileSync('git',['show',freeze.snapshotCommit+':'+dir+f],{cwd:root,maxBuffer:8*1024*1024,encoding:'utf8'}));
const field=fromCommit('field.json'),models={men:fromCommit('model-men.json'),women:fromCommit('model-women.json')};
if(String(field.season).replace('–','-')!=='2026-27')throw Error('Wrong frozen field season.');
const prior=existsSync(path(target))?JSON.parse(readFileSync(path(target))):empty();
const locked=lockRosters(field,models,fromCommit('summer-rosters-2027.json'));
const correct=release({field,models:locked.models,rosterNotes:locked.notes,secret,now:utc});
verifyAppendOnly(prior,correct);
if(JSON.stringify(prior)===JSON.stringify(correct)){console.log('No new Summer Cup draw or results are due.');process.exit(0);}
const temp=path(target+'.tmp');
writeFileSync(temp,JSON.stringify(correct)+'\n');
renameSync(temp,path(target));
console.log('Summer Cup published through '+correct.publishedThrough+', '+['men','women'].map(x=>x+' '+correct.editions[x].games.length+' games').join(', '));
