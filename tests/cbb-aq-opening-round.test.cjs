'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const engine = require('../mbb-engine.js');

const fixture = () => [
  ...Array.from({length: 32}, (_, i) => ({
    team_id: 'aq-' + i, team: 'Automatic ' + String(i).padStart(2, '0'),
    conference: 'League ' + i, elo: i < 20 ? 2500 - i : 1200 - i,
    wins: 5, losses: 3,
  })),
  ...Array.from({length: 44}, (_, i) => ({
    team_id: 'al-' + i, team: 'At large ' + String(i).padStart(2, '0'),
    conference: 'League ' + (i % 20), elo: 1900 - i,
    wins: 5, losses: 3,
  })),
];
const expected = Array.from({length: 6}, (_, i) => [65 + i * 2, 66 + i * 2]);
const aqGames = field => field.opening.filter(game => game.bid === 'AQ');
const identities = group => group.map(team => team.team_id);
function numericPairs(field){
  const games = aqGames(field);
  assert.deepEqual(games.map(game => game.teams.map(team => team.trueSeed)), expected);
  assert.deepEqual(games.map(game => game.seed), [15, 15, 16, 16, 16, 16]);
  assert.deepEqual(identities(games.flatMap(game => game.teams)), identities(field.selected.slice(64)));
  assert.ok(field.audit.find(check => check.label.includes('AQ pairings follow true seeds')).pass);
  assert.equal(new Set(field.selected.map(team => team.team_id)).size, 76);
  assert.equal(field.opening.filter(game => game.bid === 'At-large').length, 6);
}
function final(a, b, day = '2026-12-04'){
  return {home_id: a, away_id: b, home_score: 77, away_score: 71, date: day, neutral: true};
}

test('the AQ cutoff moves only the crossed teams before freezing the seed list', {timeout: 30000}, () => {
  const teams = fixture();
  teams.find(team => team.team_id === 'aq-20').elo = 1857.5;
  const field = engine.field(teams);
  numericPairs(field);
  assert.equal(field.selected[62].team_id, 'al-42');
  assert.equal(field.selected[63].team_id, 'al-43');
  assert.equal(field.selected[64].team_id, 'aq-20');
  assert.deepEqual(field.aqSeedAdjustments.map(({teamId, from, to}) => [teamId, from, to]),
                   [['al-43', 65, 64], ['aq-20', 64, 65]]);
  assert.deepEqual(new Set(field.aqSeedAdjustments.map(row => row.reason)),
                   new Set(['Opening Round AQ cutoff']));
  assert.equal(field.firstWeekendReview.sitesLegal, true);
  assert.equal(field.firstWeekendReview.openingLegal, true);
});

test('women’s same-line scrub avoids a real rematch with one adjacent seed swap', {timeout: 30000}, () => {
  const teams = fixture();
  const saved = structuredClone(teams);
  const games = [final('aq-20', 'aq-21')];
  const field = engine.field(teams, games, {women: true});
  numericPairs(field);
  const adjustments = field.aqSeedAdjustments;
  assert.equal(adjustments.length, 2);
  assert.deepEqual(adjustments.map(({from,to}) => [from,to]), [[67,66], [66,67]]);
  assert.ok(adjustments.every(({reason}) => /Avoid known Opening Round rematch/.test(reason)));
  assert.ok(!aqGames(field).some(o => identities(o.teams).sort().join('/') === 'aq-20/aq-21'));
  assert.deepEqual(teams, saved, 'selected team inputs and RETRO are never rewritten');
  assert.equal(new Set(field.opening.map(game => game.site.hostId)).size, 12);
  assert.ok(field.audit.find(check => check.label.includes('top-four seed lines follow true-seed order')).pass);
});

test('when every same-line AQ opponent is a rematch, retain numeric pairs and flag review', {timeout: 30000}, () => {
  const teams = fixture();
  const games = [];
  for (let i=20;i<32;i++) for (let j=i+1;j<32;j++)
    games.push(final('aq-' + i,'aq-' + j, '2026-12-' + String(j - 19).padStart(2,'0')));
  const field = engine.field(teams, games, {women: true});
  numericPairs(field);
  assert.equal(field.aqSeedAdjustments.length, 0);
  assert.equal(field.violations.filter(flag => flag.startsWith('Opening Round rematch: ')).length, 6);
  assert.ok(!field.audit.find(check => check.label.startsWith('No detected conference separation')).pass);
});
