const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname,"..");
const html = fs.readFileSync(path.join(root,"politics-house-district.html"),"utf8");
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes("const canonical"));
const atlas = JSON.parse(fs.readFileSync(path.join(root,"politics-house-atlas.json"),"utf8"));
function normalize(raw) {
  let u = new URL("https://example.org/politics-house-district.html?trace=keep#anchor");
  u.searchParams.set("district",raw);
  const state={test:true};
  vm.runInNewContext(code,{URL,location:{href:u.href},history:{state,replaceState(s, title, next){assert.equal(s,state);u=new URL(next);}}});
  assert.equal(u.searchParams.get("trace"),"keep");
  assert.equal(u.hash,"#anchor");
  return u.searchParams.get("district");
}
test("canonical and compact aliases resolve every atlas seat", () => {
  assert.equal(atlas.districts.length,435);
  for(const {id,at_large} of atlas.districts){
    const [state,seat]=id.split("-");
    assert.equal(normalize(id),id);
    assert.equal(normalize("  "+state.toLowerCase()+"_"+Number(seat)+"  "),id);
    assert.equal(normalize(state.toLowerCase()+seat),id);
    if(at_large){
      assert.equal(normalize(state+"-AL"),id);
      assert.equal(normalize(state+"-at-large"),id);
    }
  }
});
test("unrecognized input is not rewritten to a real district", () => {
  for(const x of ["IN-XXX","aK-111","not a seat","/AK/00"])assert.equal(normalize(x),x);
});
