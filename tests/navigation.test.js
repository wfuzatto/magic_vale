import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraph,routeMarker,arrivalBearing} from '../assets/js/graph.js';
import {blockedMarker} from '../assets/js/navigation.js';

test('crossings between vertices connect only at the same floor level',()=>{
  const a={id:'a',points:[[0,5],[20,5]],elevations:[0,0]};
  const b={id:'b',points:[[7,0],[7,10]],elevations:[0,0]};
  const g=buildGraph([a,b],1,10),junction=g.nodes.find(n=>Math.abs(n.point[0]-7)<1e-6 && Math.abs(n.point[1]-5)<1e-6);
  assert.equal(junction.neighbors.length,4);
  assert.ok(junction.visits.every(v=>v.kind==='junction'));
  const elevated=buildGraph([a,{...b,elevations:[4,4]}],1,10);
  assert.ok(!elevated.nodes.some(n=>n.neighbors.length===4));
});

test('markers follow the first walked segment and arrival uses the last segment',()=>{
  const g=buildGraph([{id:'a',points:[[0,0],[3,0],[3,4]]}],1,10);
  assert.deepEqual(g.routes['0:1'],[[0,0,0],[3,0,0],[3,4,0]]);
  assert.deepEqual(routeMarker(g,0,1,1,2).point,[2,0]);
  assert.deepEqual(routeMarker(g,1,0,1,2).point,[3,2]);
  assert.equal(arrivalBearing(g,0,1),0);
});

test('navigation markers are suppressed across structures and rides',()=>{
  const buildings=[{polygon:[[4,-1],[6,-1],[6,1],[4,1]]}];
  assert.equal(blockedMarker([0,0],[10,0],buildings),true);
  assert.equal(blockedMarker([0,3],[10,3],buildings),false);
  assert.equal(blockedMarker([0,0],[10,0],[],[{center:[5,1],radius:1}]),true);
});
