/* MBB conference and selection comparison, independent of Elo publication. */
(()=>{'use strict';
if(new URLSearchParams(location.search).get('gender')==='women'||!['conference','tournament'].includes(document.body.dataset.page))return;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fetchJSON=async p=>{try{const r=await fetch(p,{cache:'no-store'});return r.ok?await r.json():null}catch{return null}};
const name=t=>'<a href="ncaam-team.html?team='+encodeURIComponent(t.team_id)+'">'+esc(t.team)+'</a>';
const record=t=>((t.conference_wins||0)+'–'+(t.conference_losses||0));
function currentConferenceOrder(members){
 const percentage=(w,l)=>w+l?w/(w+l):0;
 const played=members.some(t=>Number(t.conference_wins||0)+Number(t.conference_losses||0)>0);
 const rows=members.slice().sort((a,b)=>{
  return (played?percentage(b.conference_wins||0,b.conference_losses||0)-percentage(a.conference_wins||0,a.conference_losses||0):0)||
   b.elo-a.elo||a.team.localeCompare(b.team);
 });
 return {played,rows};
}
function conferenceBracketSlot(seeds,n,showRecord=false){
  const team=typeof n==='number'?seeds[n-1]:null;
  const content=team?'<span class="bten-seed">'+n+'</span>'+
   (window.MBBLogos?.byNCAA(team.team_id,'small',team.team)||'')+name(team)+(showRecord?'<span class="conference-format-record">'+esc(record(team))+'</span>':''):
   '<span class="conference-format-placeholder">'+esc(typeof n==='number'?'Seed '+n+' pending':n)+'</span>';
  return '<div class="conference-format-entry'+(team?'':' is-pending')+'">'+content+'</div>';
}
function resolveBigTen(stages,seeds,picks){
 const games={};
 for(const round of stages)for(const g of round){
 const slot=v=>typeof v==='number'?seeds[v-1]:games[v]?.winner;
 const a=slot(g.one),b=slot(g.two);
 if(!a||!b)throw Error('Incomplete bracket');
 const key=JSON.stringify([a.team_id,b.team_id]);
 const p=1/(1+10**(-(a.elo-b.elo)/400));
 const favorite=p>=.5?a:b;
 const pick=picks[g.id];
 if(pick&&(pick.key!==key||![a.team_id,b.team_id].includes(pick.id)))delete picks[g.id];
 const winner=picks[g.id]?[a,b].find(t=>t.team_id===picks[g.id].id):favorite;
 games[g.id]={a,b,key,p,favorite,winner};
 }return games;
}
const bigTenState={order:null,picks:{},expanded:false};
function bigTenBracket(seedRows){
 if(seedRows.length!==18)return '<p class="note">Big Ten membership is incomplete; scenario unavailable.</p>';
 const stages=[[{"id":"G1","one":16,"two":17},{"id":"G2","one":15,"two":18}],[{"id":"G3","one":"G1","two":9},{"id":"G4","one":12,"two":13},{"id":"G5","one":"G2","two":10},{"id":"G6","one":11,"two":14}],[{"id":"G7","one":"G3","two":8},{"id":"G8","one":"G4","two":5},{"id":"G9","one":"G5","two":7},{"id":"G10","one":"G6","two":6}],[{"id":"G11","one":"G7","two":1},{"id":"G12","one":"G8","two":4},{"id":"G13","one":"G9","two":2},{"id":"G14","one":"G10","two":3}],[{"id":"G15","one":"G11","two":"G12"},{"id":"G16","one":"G13","two":"G14"}],[{"id":"G17","one":"G15","two":"G16"}]];
 const labels=['Mar 9 · First','Mar 10 · Second','Mar 11 · Third','Mar 12 · Quarters','Mar 13 · Semis','Mar 14 · Final'];
 const byId=new Map(seedRows.map(t=>[String(t.team_id),t]));
 const seeds=bigTenState.order?.length===18&&bigTenState.order.every(id=>byId.has(id))?bigTenState.order.map(id=>byId.get(id)):seedRows;
 const games=resolveBigTen(stages,seeds,bigTenState.picks);
 const slot=(g,t)=>'<div class="bten-scenario-team">'+conferenceBracketSlot(seeds,seeds.indexOf(t)+1)+'<button type="button" class="bten-scenario-pick" data-bten-game="'+g+'" data-bten-team="'+esc(t.team_id)+'" aria-label="Advance '+esc(t.team)+'" aria-pressed="'+(games[g].winner===t)+'">'+(games[g].winner===t?'✓':'Pick')+'</button></div>';
 return '<div class="bten-scenario"><p class="note">Scenario only · neutral-court RETRO win chance uses current verified ratings. No hypothetical winner is an actual result. Official seeds and results are not inferred from picks.</p>'+
 '<div class="bten-scenario-toolbar"><strong>Projected automatic bid: '+esc(games.G17.winner.team)+'</strong><button type="button" data-bten-reset>Reset scenario</button></div>'+
 '<details data-bten-seeds '+(bigTenState.expanded?'open':'')+'><summary>Edit hypothetical seeds</summary><div class="bten-scenario-seeds">'+seeds.map((t,i)=>'<label>Seed '+(i+1)+' <select data-bten-seed="'+i+'">'+seeds.map(u=>'<option value="'+esc(u.team_id)+'" '+(u===t?'selected':'')+'>'+esc(u.team)+'</option>').join('')+'</select></label>').join('')+'</div></details>'+
 '<div class="conference-format-grid">'+stages.map((round,index)=>'<div class="conference-format-round"><h3>'+labels[index]+'</h3>'+round.map(({id})=>{const g=games[id];return '<div class="conference-format-game"><div class="conference-format-game-id">Game '+id.slice(1)+' · '+(bigTenState.picks[id]?'Your pick':'Projected')+'</div>'+slot(id,g.a)+slot(id,g.b)+'<div class="bten-scenario-forecast">RETRO · '+esc(g.favorite.team)+' '+(Math.max(g.p,1-g.p)*100).toFixed(1)+'%</div><details><summary>Matchup details</summary><p>'+esc(g.a.team)+' '+g.a.elo.toFixed(1)+' · '+esc(g.b.team)+' '+g.b.elo.toFixed(1)+'</p><p>Neutral-court rating-based win probability · no actual score.</p></details></div>'}).join('')+'</div>').join('')+'</div></div>';
}
function bindBigTenScenario(section,rows){
 const root=section.querySelector('.bten-scenario');if(!root)return;
 const redraw=()=>{const replacement=document.createElement('div');replacement.innerHTML=bigTenBracket(rows);root.replaceWith(replacement.firstElementChild);bindBigTenScenario(section,rows)};
 root.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-bten-reset')){bigTenState.order=null;bigTenState.picks={};redraw();return}
 if(!b.dataset.btenGame)return;
 const card=b.closest('.conference-format-game');const buttons=[...card.querySelectorAll('[data-bten-team]')];
 const byId=new Map(rows.map(t=>[String(t.team_id),t]));
 const a=byId.get(buttons[0].dataset.btenTeam),c=byId.get(buttons[1].dataset.btenTeam),chosen=byId.get(b.dataset.btenTeam);
 bigTenState.picks[b.dataset.btenGame]={key:JSON.stringify([a.team_id,c.team_id]),id:chosen.team_id};redraw();
 });
 root.addEventListener('change',e=>{if(e.target.dataset.btenSeed===undefined)return;
 const order=[...root.querySelectorAll('[data-bten-seed]')].map(s=>s.dataset.btenSeed===e.target.dataset.btenSeed?null:s.value);
 const a=Number(e.target.dataset.btenSeed),b=order.indexOf(e.target.value);
 const missing=rows.map(t=>String(t.team_id)).find(id=>!order.includes(id));
 order[a]=e.target.value;order[b]=missing;bigTenState.order=order;bigTenState.picks={};bigTenState.expanded=true;redraw();
 });
 root.querySelector('[data-bten-seeds]').addEventListener('toggle',e=>{bigTenState.expanded=e.target.open});
}
function americaEastField(members){
 const {played,rows}=currentConferenceOrder(members);
 return {played,qualified:rows.slice(0,8),outside:rows.slice(8)};
}
function americaEastBracket(members){
 const {played,qualified,outside}=americaEastField(members);
 if(qualified.length!==8)return '<p class="note">America East membership is incomplete.</p>';
 const source='https://americaeast.com/news/2026/7/29/2026-27_championship_calendar.aspx';
 const quarterfinals=[[1,8],[4,5],[3,6],[2,7]].map(pair=>'<article class="conference-format-game">'+
  pair.map(seed=>conferenceBracketSlot(qualified,seed,true)).join('')+'</article>').join('');
 return '<p class="note">'+(played?'Today’s field uses current conference winning percentage. RETRO orders tied teams until official seeds are set.':
   'League play begins January 2. Today’s preview uses current RETRO order.')+'</p>'+
  '<div class="ae-tournament-dates"><span><strong>Mar 6</strong> Quarterfinals</span>'+
  '<span><strong>Mar 9</strong> Semifinals</span><span><strong>Mar 13</strong> Championship</span></div>'+
  '<div class="conference-format-grid"><div class="conference-format-round"><h3>Quarterfinals</h3>'+quarterfinals+'</div></div>'+
  '<p class="note">Eight teams qualify. The higher seed hosts each round. Later-round opponents depend on the results.</p>'+
  (outside.length?'<p class="note">Below today’s cut: '+outside.map(name).join(', ')+'</p>':'')+
  '<p class="note"><a href="'+source+'">America East championship calendar</a></p>';
}
const championship=['Championship',[['Winner of semifinal 1','Winner of semifinal 2']]];
const quarterfinalWinners=['Semifinals',[
 ['Winner of quarterfinal 1','Winner of quarterfinal 2'],
 ['Winner of quarterfinal 3','Winner of quarterfinal 4']
]];
const eightTeamLadder=[
 ['Opening round',[[5,8],[6,7]]],
 ['Quarterfinals',[[4,'Winner 5/8'],[3,'Winner 6/7']]],
 ['Semifinals',[[1,'Winner of quarterfinal 1'],[2,'Winner of quarterfinal 2']]],
 championship
];
const tenTeamLadder=[
 ['Opening round',[[8,9],[7,10]]],
 ['Second round',[[5,'Winner 8/9'],[6,'Winner 7/10']]],
 ['Quarterfinals',[[4,'Winner of second-round game 1'],[3,'Winner of second-round game 2']]],
 ['Semifinals',[[1,'Winner of quarterfinal 1'],[2,'Winner of quarterfinal 2']]],
 championship
];
const tenTeamBracket=[
 ['Opening round',[[8,9],[7,10]]],
 ['Quarterfinals',[[1,'Winner 8/9'],[4,5],[2,'Winner 7/10'],[3,6]]],
 quarterfinalWinners,championship
];
const researchedRounds={
  bigsky:[
   ['Play-in',[[10,11]]],
   ['Opening round',[[9,'Winner 10/11'],[7,8]]],
   ['Quarterfinals',[[1,'Winner of opening game 1'],[4,5],[2,'Winner 7/8'],[3,6]]],
   quarterfinalWinners,championship
  ],
  bigeast:[
   ['Opening round',[[8,9],[7,10],[6,11]]],
   ['Quarterfinals',[[1,'Winner 8/9'],[4,5],[2,'Winner 7/10'],[3,'Winner 6/11']]],
   quarterfinalWinners,championship
  ],
  a10:[
   ['Opening round',[[12,13],[11,14]]],
   ['Second round',[[8,9],[5,'Winner 12/13'],[7,10],[6,'Winner 11/14']]],
   ['Quarterfinals',[[1,'Winner of second-round game 1'],[4,'Winner of second-round game 2'],[2,'Winner of second-round game 3'],[3,'Winner of second-round game 4']]],
   quarterfinalWinners,championship
  ],
  cusa:tenTeamBracket,
  metro:tenTeamBracket,
  patriot:tenTeamBracket,
  swac:tenTeamLadder,
  ovc:eightTeamLadder,
  southland:eightTeamLadder,
  uac:eightTeamLadder,
  sunbelt:[
   ['Mar 2 · First round',[[12,13],[11,14]]],
   ['Mar 3 · Second round',[[9,'Winner 12/13'],[10,'Winner 11/14']]],
   ['Mar 4 · Third round',[[8,'Winner of second-round game 1'],[7,'Winner of second-round game 2']]],
   ['Mar 5 · Fourth round',[[5,'Winner of third-round game 1'],[6,'Winner of third-round game 2']]],
   ['Mar 6 · Quarterfinals',[[4,'Winner of fourth-round game 1'],[3,'Winner of fourth-round game 2']]],
   ['Mar 7 · Semifinals',[[1,'Winner of quarterfinal 1'],[2,'Winner of quarterfinal 2']]],
   championship
  ],
  horizon:[
   ['Play-in',[[10,11]]],
   ['First round',[[1,'Play-in winner'],[2,9],[3,8],[4,7],[5,6]]],
   ['Second round · reseeded',[['Fourth-highest remaining seed','Fifth-highest remaining seed']]],
   ['Semifinals · reseeded',[
    ['Highest remaining first-round winner','Second-round winner'],
    ['Second-highest remaining first-round winner','Third-highest remaining first-round winner']
   ]],championship
  ],
  mvc10:[
   ['Opening round · four games',[]],
   ['Second round · two games',[]],
   ['Semifinals',[[1,'Second-round survivor'],[2,'Second-round survivor']]],
   championship
  ],
  caa13:[
   ['Opening round',[[12,13]]],
   ['Second round · seeds 5–11 enter',[]],
   ['Quarterfinals · seeds 1–4 enter',[]],
   quarterfinalWinners,championship
  ],
  pac12:[
   ['Play-in',[[8,9]]],
   ['First round · two games',[]],
   ['Quarterfinals · four games',[]],
   quarterfinalWinners,championship
  ],
  wcc:[
   ['First round · two games',[]],
   ['Quarterfinals · four games',[]],
   quarterfinalWinners,championship
  ],
  bigsouth:[
   ['Opening round',[]],
   ['Quarterfinals',[]],
   quarterfinalWinners,championship
  ],
  socon:[
   ['Opening round',[[10,11],[8,9],[6,7]]],
   ['Quarterfinals',[[1,'Winner 10/11'],[4,5],[2,'Winner 8/9'],[3,'Winner 6/7']]],
   quarterfinalWinners,championship
  ]
};
function buildConference(app,teams,conference){
 const members=teams.filter(t=>t.conference===conference);if(!members.length)return;
 let section=app.querySelector('#conference-tournament-watch');
 if(!section){
  section=document.createElement('section');
  section.id='conference-tournament-watch';
  (app.querySelector('.grid.two')||app).after(section);
 }
 section.className='panel conference-format-section';
 if(conference==='America East'){
  section.innerHTML='<div class="eyebrow">America East · Field today</div><h2>Road to the automatic bid</h2>'+
   americaEastBracket(members);
  return;
 }
 const o=currentConferenceOrder(members);
 if(conference==='Big Ten'){
  section.innerHTML='<div class="eyebrow">2027 Big Ten Men’s Basketball Tournament</div><h2>Road to the automatic bid</h2>'+
   '<p class="note">Official tournament structure: 18 teams · March 9–14, 2027 · Gainbridge Fieldhouse, Indianapolis. These are <strong>projected seed positions</strong>, not official seeds or actual game results. Future tip times and networks are not yet announced.</p>'+
   '<div class="bten-bracket-key">Seeds 1–4 enter quarterfinals · 5–8 enter third round · 9–14 enter second round · 15–18 begin in the first round</div>'+
   bigTenBracket(o.rows);
  bindBigTenScenario(section,o.rows);
  return;
 }
 const formats={
  'Big South':{size:null,kind:'bigsouth',source:'https://csusports.com/news/2026/9/23/csu-mens-basketball-announces-2026-27-big-south-conference-slate',note:'The confirmed schedule runs March 3 and 5–7 in Johnson City. The 2027 seed-to-game rules still need confirmation.'},
  'Metro':{size:10,kind:'metro',source:'https://themetro.org/news/2026/8/20/metro-conference-announces-2026-27-mens-basketball-conference-schedule.aspx',note:"The top ten qualify. The provisional matchup paths use the official 2026 bracket, pending a 2027 bracket release."},
  'NEC':{size:8,kind:'nec',source:'https://necsports.com/news/2026/2/19/MBB_Tournament_Preview_26.aspx',note:"Provisional matchup paths use the 2026 eight-team format. Higher seeds host and semifinal matchups are reseeded. The 2027 field and NCAA eligibility rules still need confirmation."},
  'Patriot':{size:10,kind:'patriot',source:'https://patriotleague.org/news/2026/2/28/patriot-league-mens-basketball-2026-penfed-credit-union-mens-basketball-championship-bracket-determined-2-28-26.aspx',note:"Provisional matchup paths use the official 2026 bracket. Higher seeds host. The 2027 pairings still need confirmation."},
  'SWAC':{size:10,kind:'swac',source:'https://swac.org/news/2026/6/11/mens-basketball-swac-announces-new-basketball-tournaments-format-beginning-in-2027.aspx',note:"The top ten qualify under the new bracket. Seeds 1–2 enter in the semifinals, 3–4 in the quarterfinals, and 5–6 in round two."},
  'Southland':{size:8,kind:'southland',source:'https://en.wikipedia.org/wiki/2027_Southland_Conference_men%27s_basketball_tournament',note:'Provisional eight-team ladder based on the reported format. Seeds 3–4 enter in the quarterfinals and 1–2 in the semifinals. Official seed paths still need confirmation.'},
  'MVC':{size:10,kind:'mvc10',source:'https://mvc-sports.com/news/2026/8/19/general-missouri-valley-conference-announces-2026-27-championship-schedule.aspx',note:'New 2027 ten-qualifier tournament: 11th-place school excluded; seeds 1–2 enter in semifinals. Remaining pairings not certified.'},
  'CAA':{size:13,kind:'caa13',source:'https://caasports.com/news/2026/7/15/caa-announces-2026-27-mens-basketball-conference-schedule.aspx',note:'Thirteen teams qualify; 12 and 13 open March 5, seeds 5–11 join March 6, seeds 1–4 enter March 7. Precise later matchups provisional.'},
  'Atlantic 10':{size:14,kind:'a10',source:'https://s3.amazonaws.com/atlantic10.com/documents/2026/9/24/27MBB_Bracket.pdf',note:"All 14 schools enter March 10–14 in Brooklyn. Seeds 1–4 enter in the quarterfinals."},
  'MEAC':{size:8,kind:'traditional8',source:'https://meacsports.com/sports/2025/7/2/2526championships.aspx',note:'Eight-member championship, March 10–13, 2027; eligibility still subject to conference rules.'},
  'ACC':{size:15,kind:'acc15',source:'https://goduke.com/news/2026/5/28/mens-basketball-acc-announces-conference-matchups-for-2026-27-mens-basketball-season',note:'Top 15 of 18 teams qualify for the March 9–13 tournament in Greensboro; bottom three are excluded.'},
  'SEC':{size:16,kind:'sec16',source:'https://www.secsports.com/championships/mens-basketball-championship',note:'All 16 teams; March 10–14 at Bridgestone Arena, Nashville.'},
  'Ivy League':{size:4,kind:'ivy4',source:'https://ivyleague.com/news/2026/4/6/general-ivy-madness-to-return-to-the-palestra-in-2027-as-part-of-centennial-celebration.aspx',note:'Top four qualify for Ivy Madness at The Palestra in Philadelphia.'},
  'Mountain West':{size:10,kind:'mountain',source:'https://themw.com/news/2026/7/23/mountain-west-announces-2027-credit-union-1-mens-womens-basketball-championships-brackets.aspx',note:'Official July 23, 2026 bracket. Seeds 7–10 open; top six receive first-round byes.'},
  'Big Sky':{size:11,kind:'bigsky',source:'https://s3.amazonaws.com/sidearm.sites/bigskyconf.com/documents/2026/7/17/STARCH_2027_BRACKET.pdf',note:"All 11 qualify. The winner of 10–11 faces seed 9 for a quarterfinal berth."},
  'Big East':{size:11,kind:'bigeast',source:'https://s3.amazonaws.com/sidearm.sites/bigeast.com/documents/2026/10/30/2026_27_BIG_EAST_MBB_Media_Guide_SIDEARM.pdf#page=21',note:"All 11 schools enter March 10–13 at Madison Square Garden. Seeds 1–5 enter in the quarterfinals."},
  'Summit League':{size:8,kind:'traditional8',note:'Eight-team traditional field; split quarterfinal doubleheaders. Verify final 2027 field eligibility.'},
  'Conference USA':{size:10,kind:'cusa',source:'https://conferenceusa.com/documents/2026/10/8/bkbch27m_bracket.pdf',note:"Ten qualify. Seeds 1–6 enter in the quarterfinals."},
  'Big West':{size:8,kind:'bigwest8',source:'https://bigwest.org/sports/2026/7/20/2027-big-west-basketball-championships.aspx',note:'The top eight qualify for March 10–13 in Henderson. Seeds 3–4 enter in the quarterfinals, and seeds 1–2 enter in the semifinals.'},
  'West Coast':{size:10,kind:'wcc',source:'https://wccsports.com/news/2026/10/5/wcc-finalizes-2026-27-mens-basketball-conference-schedule.aspx',note:"The WCC confirmed ten teams and four rounds. Exact seed paths are pending verification."},
  'Pac-12':{size:9,kind:'pac12',source:'https://pac-12.com/news/2026/11/9/this-week-in-pac-12-mens-basketball-nov-9-2026.aspx',note:"All nine qualify. Seeds 8–9 open. Exact seed paths after the play-in are pending verification."},
  'Horizon':{size:11,kind:'horizon',source:'https://horizonleague.org/news/2026/9/16/mens-basketball-horizon-league-unveils-2027-hlmbb-and-hlwbb-brackets.aspx',note:"The five campus-round winners are reseeded. The best three remaining seeds advance directly to the semifinals. Detroit Mercy is ineligible."},
  'Sun Belt':{size:14,kind:'sunbelt',source:'https://sunbeltsports.org/sports/2026/7/24/mbb-champ-2027.aspx',note:"All 14 teams qualify. Seeds 1–2 enter in the semifinals of the seven-round ladder."},
  'Southern':{size:11,kind:'socon',source:'https://soconsports.com/documents/2026/10/5/26_27_MBK_Bracket_20_.pdf',note:"All 11 qualify March 5–8 in Asheville under the published bracket."},
  'Ohio Valley':{size:8,kind:'ovc',source:'https://admin.ovcsports.com/news/2026/11/23/ovc-mens-basketball-report-november-23.aspx',note:"The top eight qualify. Seeds 1–2 enter in the semifinals and 3–4 enter in the quarterfinals."},
  'Mid-American':{size:8,kind:'mac8',source:'https://getsomemaction.com/news/2026/8/13/mac-announces-revised-format-for-2027-mens-womens-basketball-tournaments.aspx',note:'Official 2027 eight-team bracket; 1–2 double bye to semifinals, 3–4 bye to quarterfinals, 5–8 start first round.'},
  'ASUN':{size:8,kind:'asun8',source:'https://asunsports.org/news/2026/10/20/general-atlantic-sun-conference-announces-adjusted-eight-team-mens-and-womens-basketball-tournament-brackets.aspx',note:'Official eight-team bracket. Seeds 5–8 enter first, 3–4 enter second, 1–2 enter semifinals.'},
  'Atlantic Sun':{size:8,kind:'field',note:'Eight-team stepladder field; reclassifying-team eligibility must be confirmed.'},
  'United Athletic':{size:8,kind:'uac',source:'https://uacsports.com/documents/2026/12/3/2027_UAC_MBB_Bracket.pdf',note:"Eight of nine qualify. Seeds 3–4 enter in the quarterfinals and 1–2 in the semifinals."}
 };
 const alias={'AAC':'American','MWC':'Mountain West','C-USA':'Conference USA','MAC':'Mid-American','OVC':'Ohio Valley','SoCon':'Southern','WCC':'West Coast','UAC':'United Athletic'};
 const format=formats[alias[conference]||conference]||null;
 const american=conference==='AAC'||conference==='American',big12=conference==='Big 12'&&members.length===16;
 const eligible=o.rows.filter(t=>!(conference==='Horizon'&&/detroit mercy/i.test(t.team)));
 const fieldSize=american?10:big12?16:format?.size||null;
 const seeds=eligible.slice(0,fieldSize||eligible.length);
 const slot=n=>conferenceBracketSlot(seeds,n);
 let stages=[];
 const publishedRounds=american?tenTeamLadder:researchedRounds[format?.kind];
 if(publishedRounds)stages=publishedRounds.map(([name,games])=>({name,games}));
 else if(big12)stages=[
  {name:'Opening round',games:[[9,16],[12,13],[10,15],[11,14]]},
  {name:'Second round',games:[[8,'Winner 9/16'],[5,'Winner 12/13'],[7,'Winner 10/15'],[6,'Winner 11/14']]},
  {name:'Quarterfinals',games:[[1,'Second-round winner'],[4,'Second-round winner'],[2,'Second-round winner'],[3,'Second-round winner']]},
  {name:'Semifinals',games:[['Quarterfinal winner','Quarterfinal winner'],['Quarterfinal winner','Quarterfinal winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='bigwest8')stages=[
  {name:'Mar 10 · Opening round',games:[[5,8],[6,7]]},
  {name:'Mar 11 · Quarterfinals',games:[[4,'Winner 5/8'],[3,'Winner 6/7']]},
  {name:'Mar 12 · Semifinals',games:[[1,'Winner 4/5/8'],[2,'Winner 3/6/7']]},
  {name:'Mar 13 · Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='mac8')stages=[
  {name:'Opening round',games:[[5,8],[6,7]]},
  {name:'Quarterfinals',games:[[3,'Opening-round winner'],[4,'Opening-round winner']]},
  {name:'Semifinals',games:[[1,'Quarterfinal winner'],[2,'Quarterfinal winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='ivy4')stages=[
  {name:'Semifinals',games:[[1,4],[2,3]]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='asun8')stages=[
  {name:'Opening round',games:[[5,8],[6,7]]},
  {name:'Second round',games:[[3,'Opening-round winner'],[4,'Opening-round winner']]},
  {name:'Semifinals',games:[[1,'Second-round winner'],[2,'Second-round winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='sec16')stages=[
  {name:'First round',games:[[9,16],[12,13],[10,15],[11,14]]},
  {name:'Second round',games:[[8,'Winner 9/16'],[5,'Winner 12/13'],[7,'Winner 10/15'],[6,'Winner 11/14']]},
  {name:'Quarterfinals',games:[[1,'Second-round winner'],[4,'Second-round winner'],[2,'Second-round winner'],[3,'Second-round winner']]},
  {name:'Semifinals',games:[['Quarterfinal winner','Quarterfinal winner'],['Quarterfinal winner','Quarterfinal winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='acc15')stages=[
  {name:'First round',games:[[10,15],[11,14],[12,13]]},
  {name:'Second round',games:[[8,9],[5,'Winner 12/13'],[6,'Winner 11/14'],[7,'Winner 10/15']]},
  {name:'Quarterfinals',games:[[1,'Second-round winner'],[4,'Second-round winner'],[2,'Second-round winner'],[3,'Second-round winner']]},
  {name:'Semifinals',games:[['Quarterfinal winner','Quarterfinal winner'],['Quarterfinal winner','Quarterfinal winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='mountain')stages=[
  {name:'Opening round',games:[[7,10],[8,9]]},
  {name:'Quarterfinals',games:[[1,'Winner 7/10'],[4,5],[3,6],[2,'Winner 8/9']]},
  {name:'Semifinals',games:[['Quarterfinal winner','Quarterfinal winner'],['Quarterfinal winner','Quarterfinal winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='traditional8')stages=[
  {name:'Quarterfinals',games:[[1,8],[4,5],[3,6],[2,7]]},
  {name:'Semifinals',games:[['Quarterfinal winner','Quarterfinal winner'],['Quarterfinal winner','Quarterfinal winner']]},
  {name:'Championship',games:[['Semifinal winner','Semifinal winner']]}
 ];
 else if(format?.kind==='nec')stages=[
  {name:'Quarterfinals',games:[[1,8],[4,5],[2,7],[3,6]]},
  {name:'Semifinals · reseeded',games:[['Highest remaining seed','Lowest remaining seed'],['Second-highest remaining seed','Third-highest remaining seed']]},
  {name:championship[0],games:championship[1]}
 ];
 const renderGame=pair=>'<div class="conference-format-game">'+pair.map(slot).join('')+'</div>';
 const bracketHTML=stages.map(stage=>'<div class="conference-format-round"><h3>'+esc(stage.name)+'</h3>'+(stage.games.length?stage.games.map(renderGame).join(''):renderGame(['Matchup paths pending']))+'</div>').join('');
 const seededList='<div class="conference-format-round conference-format-field"><h3>'+esc(fieldSize?'Projected qualifying field':'Projected seed order')+'</h3>'+
  '<div class="conference-format-field-entries">'+seeds.map((_,i)=>slot(i+1)).join('')+'</div></div>';
 const roundHTML=bracketHTML+(!stages.length||stages.some(stage=>!stage.games.length)?seededList:'');
 const note=american?'American: confirmed top-10 stepladder with two highest seeds entering the semifinals.':
  big12?'Big 12: all 16 schools enter, with top four joining at the quarterfinals.':
  format?format.note:'The exact 2027 tournament field, exclusions and matchup structure are not verified for this league; only projected standings are shown.';
 const ref=format?.source|| (american?'https://theamerican.org/news/2026/9/30/american-conference-announces-2026-27-mens-basketball-conference-schedule.aspx':null);
 const sourceLink=ref?' <a href="'+esc(ref)+'" target="_blank" rel="noopener">Tournament format source ↗</a>':'';
 section.innerHTML='<div class="eyebrow">'+esc(conference)+' · 2027 Men’s Basketball Championship</div>'+
  '<h2>Road to the automatic bid</h2><p class="note">'+note+sourceLink+'</p>'+
  '<div class="conference-format-grid">'+roundHTML+'</div>'+
  '<p class="note">Teams are placed using provisional current-season seed order; these are not official seeds. Winner positions remain undecided.'+
  (fieldSize?' Projected field: '+seeds.length+' of '+members.length+' programs.':' Exact qualification rules still require certification.')+'</p>';
}
function committee(teams,games,polls,venueUsage){
 const base=MBBEngine.resume(teams,games);
 const map=new Map(base.map(t=>[t.team_id,t]));
 const pollPts=new Map();
 const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
 const byName=new Map(teams.map(t=>[norm(t.team),t]));
 for(const key of ['ap','coaches'])for(const x of polls?.polls?.[key]?.rankings||[]){const t=byName.get(norm(x.team));if(t)pollPts.set(t.team_id,(pollPts.get(t.team_id)||0)+(26-x.rank));}
 // The desk passes only verified, deduplicated finals to the comparison.
 const anyGames=games.length>0,hasPolls=pollPts.size>0;
 const adjusted=teams.map(t=>{const r=map.get(t.team_id)?.resume||{};const pts=pollPts.get(t.team_id)||0;
 // Editorial committee-style proxy: résumé first when games exist; polls provide modest independent context.
 // Do not imply committee certification or official NET.
 const adjustment=(anyGames?Math.max(-190,Math.min(190,90*(r.wab||0)+3*(r.road||0))):0)+(hasPolls?pts*2.7:0);
 return {...t,elo:t.elo+adjustment};});
 const result=MBBEngine.field(adjusted,[],{venueUsage});
 return {result,anyGames,hasPolls};
}
function teamList(list,limit){
 const shown=Number.isInteger(limit)?list.slice(0,limit):list;
 return '<div class="selection-compact-list">'+shown.map(t=>'<div class="selection-row">'+
  '<span class="selection-seed">'+esc(t.trueSeed||'—')+'</span>'+name(t)+
  '<small>'+esc(t.bid==='Projected AQ'?'Projected AQ':t.bid||'At-large')+'</small></div>').join('')+'</div>';
}
function buildTournament(app,teams,games,polls,venueUsage){
 const proxy=committee(teams,games,polls,venueUsage),f=proxy.result;
 const elo=MBBEngine.field(teams,games,{venueUsage});
 const eloIds=new Set(elo.selected.map(t=>t.team_id)),commIds=new Set(f.selected.map(t=>t.team_id));
 const shared=f.selected.filter(t=>eloIds.has(t.team_id));
 const onlyProxy=f.selected.filter(t=>!eloIds.has(t.team_id));
 const onlyElo=elo.selected.filter(t=>!commIds.has(t.team_id));
 const label=proxy.anyGames?'Experimental résumé model':'Preseason poll-adjusted illustration';
 const explainer=proxy.anyGames?
  'The résumé model uses game results and opponent-based adjustments; it is not a trained or validated NCAA committee simulator.':
  'No verified 2026–27 résumé exists yet. Preseason polls can illustrate a possible field, but they cannot establish committee selection or seeding.';
 const block=document.createElement('section');block.className='panel selection-comparison';block.id='committee-vs-elo';
 block.innerHTML='<div class="eyebrow">Optional analysis / not official NCAA seeding</div>'+
  '<h2>Where our models disagree</h2><p class="selection-compare-intro">'+esc(explainer)+
  ' '+(proxy.hasPolls?'Published AP and Coaches polls inform the illustration.':'Contemporary polls were unavailable.')+
  ' Independent RETRO Elo ratings are not adjusted by this comparison.</p>'+
  '<div class="selection-summary">'+
    '<div><strong>'+shared.length+'</strong><span>Common picks</span></div>'+
    '<div><strong>'+onlyProxy.length+'</strong><span>'+esc(proxy.anyGames?'Résumé-only':'Poll-only')+'</span></div>'+
    '<div><strong>'+onlyElo.length+'</strong><span>RETRO-only</span></div></div>'+
  '<div class="selection-exclusive"><div><h3>'+esc(proxy.anyGames?'Résumé model only':'Poll-adjusted only')+'</h3>'+
   (onlyProxy.length?teamList(onlyProxy,4):'<p>No differences.</p>')+
   (onlyProxy.length>4?'<details><summary>See all '+onlyProxy.length+' differences</summary>'+teamList(onlyProxy)+'</details>':'')+'</div>'+
  '<div><h3>RETRO-only selections</h3>'+(onlyElo.length?teamList(onlyElo,4):'<p>No differences.</p>')+
   (onlyElo.length>4?'<details><summary>See all '+onlyElo.length+' differences</summary>'+teamList(onlyElo)+'</details>':'')+'</div></div>'+
  '<details class="selection-all"><summary>Compare complete 76-team fields</summary>'+
    '<p class="selection-method-note">Model order is not official NCAA seeding. All automatic bids remain projected.</p>'+
    '<details><summary>'+esc(label)+' · 76 teams</summary>'+teamList(f.selected)+'</details>'+
    '<details><summary>Independent RETRO Elo · 76 teams</summary>'+teamList(elo.selected)+'</details></details>'+
  '<details class="selection-all"><summary>Compare projected regional placements and Opening Round</summary>'+
    '<p class="selection-method-note">These are not approved NCAA assignments.</p>'+
    '<div class="bracket-grid">'+f.regions.map(r=>'<div class="region"><h3>'+esc(r)+'</h3>'+
     Array.from({length:16},(_,i)=>{const s=f.bracket[r][i+1];return '<div class="slot"><span class="seed">'+(i+1)+'</span>'+s.teams.map(name).join(' / ')+'</div>'}).join('')+
     '</div>').join('')+'</div><h3>Opening Round · 12 games</h3>'+
     f.opening.map(o=>'<p>'+o.teams.map(name).join(' vs. ')+' → '+esc(o.region)+' #'+o.seed+'</p>').join('')+'</details>';
 const method=app.querySelector('#method');
 if(method)method.parentNode.insertBefore(block,method);
 else app.appendChild(block);
}

(async()=>{
 const sources=await Promise.all(['data/ncaam-2026-27-retro-primary.json','data/ncaam-2026-27-game-ledger.json','data/ncaam-2026-27-national-polls.json','data/mbb-bracket-venue-usage.json'].map(fetchJSON));
 const [retro,ledger,polls,venueUseDoc]=sources;
 const venueUsage=venueUseDoc?.season==='2026-27'?venueUseDoc:{};
 const valid=retro?.season==='2026-27'&&retro.model==='retro-clean-slate'&&retro.starting_elo===1500&&retro.rankings?.length===365&&
  new Set(retro.rankings.map(t=>t.team_id)).size===365&&retro.rankings.every(t=>t.base_elo===1500&&Number.isFinite(t.elo));
 // The comparison must use the same team-only RETRO ratings as the main RETRO desk.
 if(!valid||!window.MBBEngine?.verifiedGames)return;
 let teams=retro.rankings;
 let games=MBBEngine.verifiedGames(retro,ledger);
 const render=()=>{const app=document.getElementById('app');if(!app||app.querySelector('#conference-tournament-watch,#committee-vs-elo'))return false;
 if(document.body.dataset.page==='conference'){const c=new URLSearchParams(location.search).get('conference');if(!c||!app.querySelector('.grid.two'))return false;buildConference(app,teams,c);}
 else{if(!app.querySelector('#field'))return false;buildTournament(app,teams,games,polls,venueUsage);}
 return true;};
 window.addEventListener('mbb:ratings-updated',async()=>{
  const [fresh,latestLedger]=await Promise.all(['data/ncaam-2026-27-retro-primary.json','data/ncaam-2026-27-game-ledger.json'].map(fetchJSON));
  const approved=fresh?.season==='2026-27'&&fresh.model==='retro-clean-slate'&&fresh.starting_elo===1500&&fresh.rankings?.length===365&&
    new Set(fresh.rankings.map(t=>t.team_id)).size===365&&fresh.rankings.every(t=>t.base_elo===1500&&Number.isFinite(t.elo));
  if(!approved)return;
  teams=fresh.rankings;
  games=MBBEngine.verifiedGames(fresh,latestLedger);
  const app=document.getElementById('app');
  const conference=new URLSearchParams(location.search).get('conference');
  const existing=app?.querySelector('#conference-tournament-watch');
  if(document.body.dataset.page==='conference'&&conference&&existing){
   buildConference(app,teams,conference);
  }else render();
 });
 if(render())return;const observer=new MutationObserver(()=>{if(render())observer.disconnect()});observer.observe(document.getElementById('app'),{childList:true,subtree:false});setTimeout(()=>observer.disconnect(),20000);
})().catch(e=>console.error('MBB comparison desk:',e));
})();