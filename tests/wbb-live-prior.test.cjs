'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {indexWomenPregameArchive,womenArchivedPregame,liveEvents}=require('../ncaam-slate.js');
require('../cbb-retro-live.js');
const archive=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../data/ncaaw-retro-pregame-archive-2026-27.json')));
const saved=archive.predictions.find(x=>x.id==='espn:401906106'); // Elon at Wake Forest, Nov. 15.
const day='2026-11-15', date='2026-11-15T20:00Z';
const [game]=liveEvents({events:[{id:'401906106',date,status:{period:2,displayClock:'0:00',type:{state:'in',description:'Halftime'}},
 competitions:[{competitors:[{homeAway:'home',team:{id:'154',displayName:'Wake Forest'},score:'18'},
 {homeAway:'away',team:{id:'2210',displayName:'Elon'},score:'25'}]}]}]},day,null,true,[{team_id:'154',team:'Wake Forest'}]);
const lookup=(predictions,g=game)=>womenArchivedPregame(indexWomenPregameArchive({...archive,predictions}),g);
const prior=lookup(archive.predictions);
assert.equal(prior.probability,saved.home_win_probability);
assert.equal(prior.margin,23);
const estimate=(probability)=>globalThis.SLTRetroLive.estimate({status:game.status,home:game.home.score,away:game.away.score,prior:probability,women:true});
assert.equal(Math.round(100*estimate(prior.probability)),67);
assert.equal(Math.round(100*estimate(null)),20);
assert.equal(lookup([saved],{...game,home:game.away,away:game.home}),null);
assert.equal(lookup([saved],{...game,id:'401906107'}),null);
assert.equal(lookup([saved],{...game,day:'2026-11-16'}),null);
assert.equal(lookup([saved],{...game,date:'2026-11-14T21:00Z'}),null);
assert.equal(lookup([{...saved,captured_at_utc:saved.tipoff_at_utc}]),null);
assert.equal(lookup([{...saved,home_win_probability:null}]),null);
assert.equal(indexWomenPregameArchive({...archive,gender:'men'}),null);
const later={...saved,captured_at_utc:'2026-11-15T19:55:00Z',home_win_probability:.2};
assert.equal(lookup([later,saved]).probability,saved.home_win_probability);
console.log('Frozen women’s pregame forecast, identity, timing and neutral fallback checks passed.');
