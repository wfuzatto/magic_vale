import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionMesh} from '../assets/js/section-mesh.js';
import {toSection} from '../assets/js/review-data.js';

const system={metersPerPixel:1,northYawDegrees:-180,originPixels:[0,0]};
function area([a,b,c]) {
  const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
  return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
}
test('band cuts preserve sloping surface, UV, normals and face materials',()=>{
  const mesh={vertices:[[0,0,0],[8,0,0],[0,8,4]],triangles:[[0,1,2]],uv:[[0,0],[1,0],[0,1]],
    materials:[{color:'#abcdef'}],materialIndices:[0]};
  const result=sectionMesh(mesh,system,2,new Float32Array([0,1,0,0,1,0,0,1,0])),m=result.mesh;
  assert.ok(m.triangles.length>1);assert.equal(result.normals.length,m.vertices.length*3);
  const total=m.triangles.reduce((s,t)=>s+area(t.map(i=>m.vertices[i])),0);
  assert.ok(Math.abs(total-area(mesh.vertices))<1e-8);
  assert.ok(m.vertices.some(p=>p[1]===2));
  m.vertices.forEach(([u,v,z],i)=>{assert.ok(Math.abs(z-v/2)<1e-8);assert.ok(Math.abs(m.uv[i][1]-v/8)<1e-8);});
  assert.ok(m.materialIndices.every(i=>i===0));
  for(const t of m.triangles) {
    const d=t.map(i=>toSection(m.vertices[i],system)[1]);
    assert.ok(Math.max(...d)-Math.min(...d)<=2+1e-8);
  }
});
test('vertical faces on a band boundary are retained once',()=>{
  const mesh={vertices:[[0,2,0],[4,2,0],[4,2,3]],triangles:[[0,1,2]],color:'#ffffff'};
  const m=sectionMesh(mesh,system,2).mesh;
  assert.equal(m.triangles.length,1);assert.equal(area(m.vertices),area(mesh.vertices));
  assert.throws(()=>sectionMesh(mesh,system,0));
});
