import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fitViewport,screenToWorld,worldToScreen} from '../assets/js/map-viewport.js';
import {boundary,defaultRegistration,projectPlan} from '../assets/js/registration.js';

test('vista mostra toda a implantação e o limite mesmo fora da captura',async()=>{
  const outline=JSON.parse(await readFile(new URL('../assets/data/plan-outline.json',import.meta.url)));
  const points=[...boundary,...outline.map(p=>projectPlan(p,defaultRegistration()))];
  const view=fitViewport(points,1040,780,32);
  for(const p of points) {
    const [x,y]=worldToScreen(p,view),q=screenToWorld([x,y],view);
    assert.ok(x>=31.999 && x<=1008.001 && y>=31.999 && y<=748.001);
    assert.ok(Math.hypot(q[0]-p[0],q[1]-p[1])<1e-8);
  }
  assert.throws(()=>fitViewport([],1040,780));
});
