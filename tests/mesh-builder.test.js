import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReviewedMesh,meshTemplate} from '../assets/js/mesh-builder.js';
import {validMesh,itemReady} from '../assets/js/review-data.js';

const system={width:100,height:100,metersPerPixel:1};
const points=[[10,10],[20,10],[20,20],[10,20]];
const color={color:'#887766'};

test('volume uses supplied base, roof heights and per-wall materials',()=>{
  const f={kind:'construção',shape:'polygon',points};
  const spec={mode:'volume',base:points.map(p=>[...p,0]),roofZ:[3,3,4,4],
    roofMaterial:color,walls:points.map(()=>color)};
  const mesh=buildReviewedMesh(f,spec,system);
  assert.ok(validMesh(mesh,system));
  assert.equal(mesh.triangles.length,10);
  assert.equal(mesh.materials.length,5);
  assert.ok(itemReady(f,{approved:true,notes:'Referência de teste',mesh},system,0.01));
  assert.throws(()=>buildReviewedMesh(f,{...spec,roofZ:[3]},system));
  assert.throws(()=>buildReviewedMesh(f,{...spec,walls:[]},system));
  assert.throws(()=>buildReviewedMesh(f,{...spec,roofMaterial:null},system));
});

test('surface preserves holes and requires an elevation at every vertex',()=>{
  const hole=[[13,13],[17,13],[17,17],[13,17]];
  const f={kind:'piso',shape:'polygon',points,rings:[points,hole]};
  const spec={mode:'surface',elevations:[[0,0,0,0],[0,0,0,0]],material:color};
  const mesh=buildReviewedMesh(f,spec,system);
  assert.equal(mesh.triangles.length,8);
  assert.ok(itemReady(f,{approved:true,notes:'Referência de teste',mesh},system,0.01));
  assert.throws(()=>buildReviewedMesh(f,{...spec,elevations:[[0,0,0,0]]},system));
  assert.deepEqual(meshTemplate(f).elevations,[[null,null,null,null],[null,null,null,null]]);
});

test('invalid material groups are rejected and no default heights are supplied',()=>{
  const f={kind:'via',shape:'polygon',points};
  const template=meshTemplate(f);
  assert.throws(()=>buildReviewedMesh(f,template,system));
  const mesh=buildReviewedMesh(f,{mode:'surface',elevations:[[0,0,0,0]],material:color},system);
  assert.equal(validMesh({...mesh,materialIndices:[999]},system),false);
  assert.equal(validMesh({...mesh,materials:[{texture:'https://example.com/x.png'}]},system),false);
});
