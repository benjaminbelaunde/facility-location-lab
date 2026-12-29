const assert = require("node:assert/strict");
const fs = require("node:fs");
const parse = require("./dist/import.js");
const solve = require("./dist/solver.js");
const zones = [0,1].map(x=>({
  x:x+.5, y:.5, county:String(x), site:true,
  paths:[[[x,0],[x+1,0],[x+1,1],[x,1]]],
}));
const result = parse('\uFEFFLongitude,Lat,weight,name\r\n0.3,0.3,2,"a,b"\n.4,.5,3,a\n1.5,.5,15,b\n10,10,20,c',zones);
assert.deepEqual(result,{rows:4,weights:[5,15],counts:[2,1]});
assert.deepEqual(parse("lat,lng\n.2,.5",zones).weights,[1,0]);
for (const invalid of ["91,0,1","0,181,1","0,1,0","0,1,-1","0,,2","0,0,abc","0,0,1e999"])
  assert.throws(()=>parse("lat,lon,weight\n"+invalid,zones),/Line 2/);
assert.throws(()=>parse("lat,lat,lon\n0,0,0",zones),/Duplicate/);
assert.throws(()=>parse("id,weight\n1,10",zones),/latitude/);
zones.forEach((t,i)=>t.uploaded=result.weights[i]);
const cfg={measure:"uploaded",weights:{uploaded:1},area:["0","1"],sites:["0","1"],
  locks:[],metric:"km",threshold:5,objective:"median",method:"direct",count:2};
for (const method of ["direct","road"]) {
  const rows=solve(zones,[0,110,110,0],{...cfg,method});
  assert.deepEqual(rows[0].chosen,[1]);
  assert.equal(rows[0].coverage,.75);
  assert.equal(rows[1].coverage,1);
}
assert.equal(solve(zones,null,{...cfg,area:["0"]})[0].coverage,1);
const sample = parse(fs.readFileSync("dist/demand-example.csv","utf8"),require("./dist/bay.json"));
assert.equal(sample.counts.reduce((a,b)=>a+b),3);
assert.equal(sample.weights.reduce((a,b)=>a+b),100);
console.log("CSV parsing, aggregation, weighted layouts, exclusions and example passed");

const { importFacilities } = parse;
const facilities = "latitude,longitude\n.2,.1";
assert.deepEqual(importFacilities(facilities,zones,cfg.sites,[]),[0]);
assert.throws(()=>importFacilities(facilities,zones,cfg.sites,[0]),/already exists/);
assert.throws(()=>importFacilities(facilities+"\n.1,.2",zones,cfg.sites,[]),/repeats/);
assert.throws(()=>importFacilities(facilities+"\n20,10",zones,cfg.sites,[]),/outside/);
assert.throws(()=>importFacilities(facilities,zones,["1"],[]),/Ineligible/);
const bay = require("./dist/bay.json");
const siteAreas = [...new Set(bay.map(t=>t.county))];
const locks = importFacilities(fs.readFileSync("dist/facilities-example.csv","utf8"),bay,siteAreas,[]);
assert.equal(locks.length,2);
for (const objective of ["median","coverage"]) {
  for (const method of ["direct","road"]) {
    const fixed = {...cfg,locks:[0],method,objective};
    const roads = [0,110,110,0];
    const baseline = solve(zones,roads,{...fixed,count:1});
    const expansion = solve(zones,roads,fixed);
    assert.deepEqual(baseline,[expansion[0]]);
    assert.equal(baseline[0].coverage,.25);
    assert.equal(expansion[1].coverage,1);
    assert.deepEqual(expansion[1].chosen,[0,1]);
  }
}
const network = {...cfg,area:siteAreas,sites:siteAreas,locks,count:4,weights:{population:1},measure:"population",threshold:30};
const options = solve(bay,null,network);
assert.deepEqual(options.map(r=>r.chosen.length),[2,3,4]);
for (const r of options) assert.deepEqual(r.chosen.slice(0,2),locks);
const next = solve(bay,null,{...network,locks:options[1].chosen});
assert.deepEqual(next[0],options[1]);
assert.deepEqual(next[1].chosen.slice(0,3),options[1].chosen);
console.log("Existing facility import, baseline and expansion passed",options.map(r=>r.coverage));
