const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cmp = (a,b) => String(a ?? '').localeCompare(String(b ?? ''),'en',{numeric:true});
const regions = ['East','Midwest','South','West'];
const dates = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const dateLabel = d => /^\d{4}-\d\d-\d\d$/.test(d||'') && Number.isFinite(Date.parse(d)) ? dates.format(new Date(d+'T12:00:00Z')) : '';
const coordsSafe = a => Array.isArray(a) && a.length===3 && a.every(Number.isInteger) && a[0]>=0 && a[0]<=40 && a[1]>=0 && a[1]<=9 && a[2]>=0 && a[2]<=9;
const rkey = value => typeof value==='number' || /^\d$/.test(String(value)) ? regions[Number(value)] : value;
const get = (directory,key) => key==null ? undefined : directory instanceof Map ? directory.get(key) : directory && Object.hasOwn(directory,key) ? directory[key] : undefined;
const num = value => Number.isFinite(value) ? value : null;
const value = (game, side) => game[side+'From'] ?? game[side];
const national = ['Round of 64','Round of 32','Sweet 16','Elite Eight','Final Four','Championship'];
const rd = (game, isNat) => game.label || (isNat && national[Number(game.round)-1]) || (String(game.round||'').match(/^\d+$/) ? 'Round '+game.round : game.round) || 'Scheduled games';
const matchId = /^SC[RN]-/;
function initials(name) {
 return (name.match(/[\p{L}\d]+/gu)||[]).slice(0,2).map(word=>[...word][0]).join('').toUpperCase() || '–';
}
function mark(team, crests, root) {
 const n = initials(team.name||''), pos=get(crests,team.id);
 if(!coordsSafe(pos)) return '<span class="cup-brk-crest" aria-hidden="true">'+esc(n)+'</span>';
 try {
  const url=new URL('crests-v2-'+String(pos[0]).padStart(2,'0')+'.webp',root);
  if(!['https:','http:'].includes(url.protocol))return '';
  return '<span class="cup-brk-crest cup-brk-crest--atlas" aria-hidden="true"><img alt="" loading="lazy" src="'+esc(url.href)+'" style="left:'+(-23*pos[1])+'px;top:'+(-23*pos[2])+'px"></span>';
 } catch { return ''; }
}
function incoming(ref, ids) {
 const known=ids.get(ref);
 if(known)return 'Winner: '+known;
 return matchId.test(String(ref||'')) ? 'Winner: '+String(ref) : 'To be determined';
}
export function renderBracket({games=[],teams,region,city,pod,staged=false,crests,assetsBase}={}) {
 const pick=(Array.isArray(games)?games:[]).filter(g=>g && (region==null||region==='all'||rkey(g.region)===rkey(region)) && (!city||city==='all'||g.city===city) && (!pod||pod==='all'||String(g.pod)===String(pod)));
 if(!pick.length)return '<p class="cup-brk-empty">No bracket matchups are available for this selection yet.</p>';
 pick.sort((a,b)=>cmp(a.date,b.date)||cmp(a.round,b.round)||cmp(a.id,b.id));
 if(Array.isArray(teams))teams=new Map(teams.map(t=>[t.id,t]));
 const ids=new Map(pick.map(g=>[g.id,String(g.id||'Matchup')]));
 const cols = new Map();
 for(const g of pick) {
  const key = (g.date||'')+'|'+(g.round??'');
  if(!cols.has(key))cols.set(key,[]);
  cols.get(key).push(g);
 }
 function side(g,k,score,winner) {
  const direct = g[k];
  const team = direct&&typeof direct==='object' ? direct : get(teams,direct);
  const tid=team?.id??direct;
  const won=winner!=null&&winner===tid;
  let name=team?.name || (direct && typeof direct==='string' && !matchId.test(direct)&&!/^\d:/.test(direct) ? direct : incoming(value(g,k),ids));
  const badge=Number(team?.div);
  return '<div class="cup-brk-team'+(won?' is-winner':'')+(!team?' is-pending':'')+'">'+(team ? mark(team,crests,assetsBase):'<span class="cup-brk-crest cup-brk-placeholder" aria-hidden="true">·</span>')+'<span class="cup-brk-name">'+esc(name)+'</span>'+(badge>=1&&badge<=3?'<span class="cup-brk-division d'+badge+'">'+['','DI','DII','DIII'][badge]+'</span>':'<span></span>')+'<span class="cup-brk-score">'+(score!==null?esc(score):'')+'</span></div>';
 }
 function card(g) {
  const home=staged?null:num(g.scoreHome??g.homeScore);
  const away=staged?null:num(g.scoreAway??g.awayScore);
  const finished=home!==null&&away!==null;
  const winner=finished ? g.winner??(home!==away?(home>away?(g.home?.id??g.home):(g.away?.id??g.away)):null) : null;
  const ot=Number(g.overtime??g.ot)||0;
  const status=finished?'Sim final'+(ot===1?' · OT':ot>1?' · '+ot+'OT':''):staged?'Preview':'Scheduled';
  return '<article class="cup-brk-game"><header><span>'+esc(g.id||'Matchup')+'</span><span>'+esc(status)+'</span></header>'+side(g,'away',away,winner)+side(g,'home',home,winner)+(g.city?'<p>'+esc(g.city)+'</p>':'')+'</article>';
 }
 return '<p class="cup-brk-help">Rounds run left to right. Scroll sideways to see the later rounds.</p><div class="cup-brk-scroll" role="region" aria-label="Tournament bracket, scroll horizontally" tabindex="0"><div class="cup-brk-columns">'+[...cols.values()].map(list=>{
  const first=list[0], title=rd(first,list.every(x=>String(x.id).startsWith('SCN-')));
  return '<section class="cup-brk-column" aria-label="'+esc(title)+'"><header class="cup-brk-round"><h3>'+esc(title)+'</h3><span>'+esc(dateLabel(first.date))+(first.date?' · ':'')+list.length+' '+(list.length===1?'game':'games')+'</span></header><div class="cup-brk-cards">'+list.map(card).join('')+'</div></section>';
 }).join('')+'</div></div>';
}
