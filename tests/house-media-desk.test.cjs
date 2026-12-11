const {test}=require('node:test');
const assert=require('node:assert/strict');
const {groups,localTime,safeURL,recordingID,recordingPosition}=require('../politics-house-media.js');
const now=new Date('2026-12-10T13:00:00Z');
const item={program:'On Air',name:'A. Smith',date:'2026-12-10',timezone:'America/Chicago'};
test('upcoming is chronological; past booking does not turn into an archived recording',()=>{
 const aired={...item, date:'2026-12-09',status:'aired'};
 const late={...item, status:'scheduled',start:'2026-12-10T12:30:00-06:00'};
 const early={...item,status:'scheduled',start:'2026-12-10T09:00:00-06:00'};
 const expired={...item,status:'scheduled',start:'2026-12-10T06:00:00-06:00'};
 const unknown={...item,status:'scheduled'};
 const unrelated={...item,status:'mentioned'};
 assert.deepEqual(groups([aired,late,early,expired,unknown,unrelated],now),{archive:[aired],coming:[early,late,unknown]});
 assert.match(localTime(early),/9:00 AM CST/);
 assert.equal(localTime(unknown),'Time not announced');
 assert.equal(safeURL('javascript:alert(1)'),'');
});

test("a verified media link has a safe stable anchor and an exact segment time",()=>{
 const key="be528cd002f4f154f0f8";
 assert.equal(recordingID("#onair-"+key),key);
 assert.equal(recordingID("#onair-<script>"),"");
 assert.equal(recordingID("#district-on-air"),"");
 assert.equal(recordingPosition(205),"3:25");
 assert.equal(recordingPosition("205"),"");
 assert.equal(recordingPosition(-1),"");
});
