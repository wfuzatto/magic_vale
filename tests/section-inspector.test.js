import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionAtNorth,sectionRange} from '../assets/js/section-inspector.js';
const system={width:100,height:100,metersPerPixel:1,northYawDegrees:-180,originPixels:[0,0]};
test('corte preserva intervalos separados e vazios',()=>{
  const f={id:'A',name:'Água',kind:'água',shape:'polygon',rings:[
    [[0,0],[20,0],[20,20],[0,20]],[[5,5],[15,5],[15,15],[5,15]]]};
  const [cut]=sectionAtNorth([f],system,-10);
  assert.deepEqual(cut.intervals.map(r=>r.map(v=>Math.round(v*1e6)/1e6 || 0)),[[0,5],[15,20]]);
  assert.deepEqual(sectionAtNorth([f],system,-30),[]);
  assert.equal(sectionRange(system,2).min,-100);
});
test('corte identifica cruzamento de caminho e círculo aproximado',()=>{
  const features=[{id:'C',name:'Caminho',kind:'caminho',shape:'line',points:[[0,0],[10,20]]},
    {id:'R',name:'Atração',kind:'atração',shape:'symbol',bounds:{minU:20,maxU:30,minV:5,maxV:15}}];
  const cut=sectionAtNorth(features,system,-10);
  assert.deepEqual(cut.map(f=>f.intervals.map(r=>r.map(v=>Math.round(v*1e6)/1e6))),[[[5,5]],[[20,30]]]);
});
