import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const window = {SLTBasketballScorebug: {render: () => '<div>Scorebug</div>'}};
runInNewContext(readFileSync(new URL('../cbb-team-schedule-pills.js', import.meta.url), 'utf8'), {window});
const {render} = window.SLTCBBTeamScorebug;
const game = {school:{name:'Indiana'}, opponent:{name:'Butler'}, phase:'final', schoolScore:96, opponentScore:68};

test('final win remains a win on the Team Desk at either site', () => {
 for (const schoolIsHome of [false,true]) {
  const html = render({...game,schoolIsHome});
  assert.match(html, /data-team-game-result="win"/);
  assert.match(html, /aria-label="[^"]+Indiana win/);
  assert.doesNotMatch(html, /class="team-game-score"/);
 }
});

test('final loss marks the Team Desk school as the loser', () => {
 const html = render({...game,phase:'final',schoolIsHome:true,schoolScore:65});
 assert.match(html, /data-team-game-result="loss"/);
 assert.match(html, /aria-label="[^"]+Indiana loss/);
 assert.doesNotMatch(html, /class="team-game-score"/);
});

test('live, upcoming, tied and unverified scores get no result background', () => {
 for (const partial of [
  {phase:'live'}, {phase:'pregame'}, {phase:'final',schoolScore:68}, {phase:'final',schoolScore:null}
 ]) assert.doesNotMatch(render({...game,...partial}), /data-team-game-result=/);
});

test('status labels are still shown for ongoing and future games', () => {
 assert.match(render({...game,phase:'live'}), /class="team-game-score">Live</);
 assert.match(render({...game,phase:'pregame'}), /class="team-game-score">Matchup</);
});
