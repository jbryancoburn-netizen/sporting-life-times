/** Only named players independently present on the pinned school roster may influence the Cup. */
const normalize=name=>String(name??'').normalize('NFKD').toLowerCase().replace(/[\p{M}]/gu,'').replace(/[^\p{L}\p{N}]+/gu,'');
const validHttps=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!!u.hostname;}catch{return false;}};
export function lockRosters(field,models,rosterFile){
 if(String(rosterFile?.season).replace('–','-')!=='2026-27')throw Error('Missing 2026–27 roster snapshot.');
 const locked={}, notes={};
 for(const gender of ['men','women']){
  const teams=field.editions[gender].teams, roster=rosterFile.editions?.[gender], m=models[gender], ids=new Set(teams.map(t=>t.id));
  if(!roster||Object.keys(roster).length!==ids.size||Object.keys(roster).some(id=>!ids.has(id)))throw Error('Roster snapshot does not match '+gender+' tournament field.');
  locked[gender]={...m,teams:{...m.teams}}; notes[gender]=Object.create(null);
  for(const team of teams){
   const {source,players}=roster[team.id]??{};
   if(!validHttps(source)||!Array.isArray(players)||players.length<5||!players.every(x=>typeof x==='string'&&x.trim().length>1&&x.length<120))throw Error('Missing school roster evidence: '+gender+' '+team.id);
   const counts=new Map(),canonical=new Map();
   for(const name of players){const k=normalize(name); counts.set(k,(counts.get(k)??0)+1);canonical.set(k,name);}
   if(canonical.size<5)throw Error('Insufficient distinct verified players: '+gender+' '+team.id);
   const model=m.teams?.[team.id];
   if(!model||!Array.isArray(model.players))throw Error('No box or team baseline: '+gender+' '+team.id);
   const used=new Set();
   const verified=model.players.flatMap(p=>{
    const k=normalize(p?.[0]);
    if(counts.get(k)!==1||used.has(k)||!(Number(p[1])>0))return [];
    used.add(k);return [[canonical.get(k),...p.slice(1)]];
   });
   locked[gender].teams[team.id]={...model,players:verified};
   notes[gender][team.id]={rosterSource:source,rosterSize:players.length,scoringProfiles:verified.length};
  }
 }
 return {models:locked,notes};
}
