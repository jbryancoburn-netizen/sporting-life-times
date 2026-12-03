import assert from 'node:assert/strict';
import test from 'node:test';
import standings from '../cbb-conference-standings.js';

const {sorted, parseRecord} = standings;
const rows = [
  {index:0, place:0, school:'State', conference:[2,0], overall:[5,3], retro:1535, offense:109, defense:95},
  {index:1, place:1, school:'Tech', conference:[1,0], overall:[7,1], retro:1620, offense:115, defense:99},
  {index:2, place:2, school:'Central', conference:[0,2], overall:[6,1], retro:1595, offense:112, defense:93},
  {index:3, place:3, school:'Adams', conference:[0,0], overall:[0,0], retro:null, offense:null, defense:null},
  {index:4, place:4, school:'Beacon', conference:[0,1], overall:[4,2], retro:1500, offense:109, defense:95}
];
const indices = (key, reversed = false) => sorted(rows, key, reversed).map(row => row.index);

test('keeps true standing order and place when switching to another sort', () => {
  assert.deepEqual(indices('place'), [0,1,2,3,4]);
  assert.deepEqual(indices('place',true), [4,3,2,1,0]);
  assert.deepEqual(indices('school'), [3,4,2,0,1]);
  assert.deepEqual(indices('retro'), [1,2,0,4,3]);
  assert.deepEqual(rows.map(row => row.place), [0,1,2,3,4]);
});

test('sorts exact win percentages with record tiebreaks and leaves unplayed teams last', () => {
  assert.deepEqual(parseRecord('12–3'), [12,3]);
  assert.deepEqual(indices('conference'), [0,1,4,2,3]);
  assert.deepEqual(indices('overall'), [1,2,4,0,3]);
  assert.deepEqual(indices('overall',true), [0,4,2,1,3]);
});

test('higher offense and lower defense sort first; unrated schools stay last', () => {
  assert.deepEqual(indices('offense'), [1,2,0,4,3]);
  assert.deepEqual(indices('defense'), [2,0,4,1,3]);
  assert.deepEqual(indices('offense',true), [0,4,2,1,3]);
  assert.deepEqual(indices('defense',true), [1,0,4,2,3]);
});
