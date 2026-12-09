const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function ledger(gender, teams) {
  const ctx = vm.createContext({
    window: {}, URLSearchParams,
    location: { search: '?view=ledger&date=2026-12-09' },
    document: { body: { dataset: { gender, page: 'home' } }, documentElement: { dataset: { d2Desk: 'scores' } } }
  });
  for (const path of ['cbb-ledger-scorebug.js','d2-conference-desk.js']) vm.runInContext(fs.readFileSync(path,'utf8'),ctx);
  const app=fs.readFileSync('d2-basketball.js','utf8');
  const start=app.lastIndexOf('\nmount();');
  assert.ok(start>0);
  vm.runInContext(app.slice(0,start)+
    '\nwindow.testAPI={ledgerGame,ledgerConferenceFallback,teams:state.teams};state.data={};\n})();',ctx);
  for (const school of teams) ctx.window.testAPI.teams.set(school.id,school);
  return ctx.window.testAPI;
}
const fixture = (away,home,extra={}) => ({id:'1234567',date:'2026-12-09',start_time:'7:00 PM ET',status:'scheduled',away,home,...extra});

test('DII ledger renders the shared DI glass conference links and existing school links on both editions', () => {
  for(const [gender,edition,first,second] of [
    ['men','mens','LSC','LSC'],['women','womens','Lone Star Conference','Lone Star Conference']
  ]){
    const teams=[{id:'dallas-baptist',name:'Dallas Baptist',d2_confirmed:true,conference:first},
      {id:'st-mary-s-tx',name:'St. Mary’s (TX)',d2_confirmed:true,conference:second}];
    const api=ledger(gender,teams);
    const href='d2-'+edition+'-basketball.html?view=conferences&amp;conference='+encodeURIComponent(first).replace(/%20/g,'+');
    for(const status of ['scheduled','live','final']){
      const html=api.ledgerGame(fixture('dallas-baptist','st-mary-s-tx',{status,away_score:65,home_score:70}));
      assert.equal((html.match(/class="ledger26-conference-link"/g)||[]).length,2);
      assert.equal(html.split(href).length-1,2);
      assert.match(html,/Open Lone Star Conference standings/);
      assert.match(html,/main-logo-stacked\.png/);
      assert.match(html,/d2-team\.html\?gender=(?:men|women)&amp;team=st-mary-s-tx/);
      if(status==='scheduled')assert.match(html,/ledger26-points[^>]*><a class="ledger26-conference-link"/u);
      else assert.match(html,/ledger26-points[^>]*>70<\/b>/u);
    }
  }
});

test('a damaged logo stays a linked label; no badge is invented for guests or independents', () => {
  const api=ledger('men',[{id:'lackawanna-college',name:'Lackawanna',conference:'PSAC',d2_confirmed:false,not_eligible_for_dii_elo:true},
    {id:'salem',name:'Salem',conference:'Independent',d2_confirmed:true}]);
  assert.doesNotMatch(api.ledgerGame(fixture('lackawanna-college','salem')),/class="ledger26-conference-link"/);
  const link={dataset:{}};
  api.ledgerConferenceFallback({target:{dataset:{conferenceLabel:'LSC'},
    matches:s=>s==='.ledger26-conference-mark',closest:s=>s==='a.ledger26-conference-link'?link:null}});
  assert.equal(link.dataset.conferenceFallback,'LSC');
});
