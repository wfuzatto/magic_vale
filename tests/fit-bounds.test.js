import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {boundUniformFit,containsOutline,placementAlternatives} from '../assets/js/fit-bounds.js';
import {fitWithinBoundary,defaultRegistration,projectPlan} from '../assets/js/registration.js';

test('known square optimum is bracketed, including a search cap',()=>{
  const p=[[0,0],[10,0],[10,10],[0,10]],seed={x:2.5,y:2.5,scale:0.5};
  for(const maxNodes of [1,50000]) {
    const r=boundUniformFit(p,0,seed,{container:p,tolerance:0.0001,maxNodes});
    assert.ok(r.transform.scale<=1+1e-8 && r.upperScale>=1-1e-8);
    assert.ok(containsOutline(p.map(q=>projectPlan(q,r.transform)),p));
    if(maxNodes>1) assert.ok(r.withinTolerance);
  }
});
test('containment checks edges across a concave inlet',()=>{
  const c=[[0,0],[10,0],[10,10],[6,10],[6,4],[4,4],[4,10],[0,10]];
  assert.equal(containsOutline([[1,6],[9,6],[9,8],[1,8]],c),false);
  assert.equal(containsOutline([[0,0],[10,0],[10,3],[0,3]],c),true);
});
test('actual traced outline has a feasible lower bound and a tight numerical upper bound',async()=>{
  const p=JSON.parse(await readFile(new URL('../assets/data/plan-outline.json',import.meta.url)));
  const seed=fitWithinBoundary(p,15,defaultRegistration()),r=boundUniformFit(p,15,seed);
  assert.ok(r.transform.scale>=seed.scale && r.upperScale>=r.transform.scale);
  assert.ok(r.withinTolerance && containsOutline(p.map(q=>projectPlan(q,r.transform)),
    (await import('../assets/js/registration.js')).boundary));
});
test('alternatives preserve scale and north and fit the entire outline',()=>{
  const p=[[0,0],[2,0],[2,2],[0,2]],c=[[0,0],[10,0],[10,10],[0,10]];
  const options=placementAlternatives(p,{x:2,y:2,scale:1,northDegrees:0},{container:c,steps:8});
  assert.equal(options.length,4);
  for(const t of options) {
    assert.equal(t.scale,1);assert.equal(t.northDegrees,0);
    assert.ok(containsOutline(p.map(q=>projectPlan(q,t)),c));
  }
  assert.deepEqual(placementAlternatives(p,{x:0,y:0,scale:10,northDegrees:0},{container:c}),[]);
});
