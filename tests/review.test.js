import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildGraph,samplePath,pilotStations} from '../assets/js/graph.js';
import {featuresOf,metricSections,toSection,fromSection,sectionBands,contextKey,pilotKey,
  validMesh,itemReady,productionReady,projectionDeviation,stationPlan,pathOnMesh} from '../assets/js/review-data.js';
import {intersectionArea,inspectPlacement,defaultRegistration} from '../assets/js/registration.js';
const system={width:100,height:100,metersPerPixel:1,stationSpacing:10,northYawDegrees:-180,originPixels:[10,20]};
test('piso cobre todo o eixo e reproduz cotas, inclusive entre vértices',()=>{
  const mesh={vertices:[[0,0,0],[10,0,10],[10,10,10],[0,10,0]],triangles:[[0,1,2],[0,2,3]],color:'#ffffff'};
  assert.equal(pathOnMesh([[0,5],[10,5]],[0,10],mesh,0.001),true);
  assert.equal(pathOnMesh([[0,5],[10,5]],[0,0],mesh,0.001),false);
  const gap={...mesh,vertices:[...mesh.vertices,[4,0,4],[4,10,4],[6,0,6],[6,10,6]],
    triangles:[[0,4,5],[0,5,3],[6,1,2],[6,2,7]]};
  assert.equal(pathOnMesh([[0,5],[10,5]],[0,10],gap,0.001),false);
  const path={id:'CAM',kind:'caminho',shape:'line',points:[[0,5],[10,5]]};
  assert.equal(itemReady(path,{approved:true,notes:'teste',width:10,elevations:[0,10],outline:[[0,0],[10,0],[10,10],[0,10]]},system,0.1),false);
});
test('distância acumulada não reinicia na bifurcação e cotas afetam o comprimento',()=>{
  const paths=[{id:'a',points:[[0,0],[13,0],[30,0]]},{id:'b',points:[[13,0],[13,10]]}];
  const g=buildGraph(paths,1,10);
  const a=g.nodes.flatMap(n=>n.visits.filter(v=>v.pathId==='a' && v.kind==='regular').map(v=>v.distance));
  assert.deepEqual(a,[0,10,20,30]);
  assert.ok(g.nodes.some(n=>n.visits.some(v=>v.kind==='junction')));
  const samples=samplePath([[0,0],[6,0]],1,5,[0,8]);
  assert.deepEqual(samples.map(s=>s.offset),[0,5,10]);
  assert.equal(samples[1].z,4);
});
test('seções seguem norte, origem e vazios de polígonos',()=>{
  const p=[43,17],q=fromSection(toSection(p,system),system);
  assert.ok(Math.hypot(q[0]-p[0],q[1]-p[1])<1e-8);
  const f={id:'x',shape:'polygon',points:[[0,0],[20,0],[20,20],[0,20]],
    bounds:{minU:0,minV:0,maxU:20,maxV:20},rings:[[[0,0],[20,0],[20,20],[0,20]],[[5,5],[15,5],[15,15],[5,15]]]};
  const bands=sectionBands([f],20,1,10);
  assert.ok(bands.flatMap(b=>b.items).some(i=>i.intervals?.length===2));
  assert.ok(metricSections([f],system,10).flatMap(b=>b.items).some(i=>i.intervals?.length===2));
});
test('piloto inclui ligações e bifurcação quando disponível',()=>{
  const paths=[{id:'a',points:[[0,0],[13,0],[13,20]]},{id:'b',points:[[13,0],[30,0]]}];
  const graph=buildGraph(paths,1,10),start=graph.nodes.find(n=>n.point[0]===13 && n.point[1]===0);
  const p=pilotStations(graph,start,1);
  assert.ok(p.branch && p.curve && p.nodes.length>3);
});
test('área de interseção respeita concavidade',()=>{
  const a=[[0,0],[10,0],[10,10],[6,10],[6,4],[4,4],[4,10],[0,10]];
  assert.ok(Math.abs(intersectionArea(a,[[3,5],[7,5],[7,9],[3,9]])-8)<1e-8);
});
test('projeção, dados de malha e bloqueio de produção',()=>{
  const feature={id:'CON',kind:'construção',shape:'polygon',points:[[0,0],[10,0],[10,10],[0,10]]};
  const mesh={vertices:[[0,0,0],[10,0,0],[10,10,0],[0,10,0]],triangles:[[0,1,2],[0,2,3]],color:'#ffffff'};
  assert.ok(validMesh(mesh,system));
  assert.ok(projectionDeviation(feature,mesh,1)<1e-8);
  assert.equal(itemReady(feature,{approved:true,notes:'confirmado',mesh},system,0.1),true);
  assert.equal(itemReady(feature,{approved:true,notes:'confirmado',mesh:{...mesh,vertices:[[0,0,0],[8,0,0],[8,8,0],[0,8,0]]}},system,0.1),false);
  const path={id:'CAM',kind:'caminho',shape:'line',points:[[20,20],[30,20]]},features=[feature,path];
  const key=contextKey({coordinateSystem:system},features),review={items:{CON:{approved:true,notes:'confirmado',mesh},
    CAM:{approved:true,notes:'confirmado',width:2,elevations:[0,0],outline:[[19,19],[31,19],[31,21],[19,21]],
      mesh:{vertices:[[19,19,0],[31,19,0],[31,21,0],[19,21,0]],triangles:[[0,1,2],[0,2,3]],color:'#777777'}}},
    lighting:{azimuth:90,altitude:45},approvals:{overlap:key,sections:key,flat:key,coverage:key,lighting:key}};
  assert.equal(productionReady(review,key,features,system),false);
  review.approvals.exceptions=stationPlan(key,features,review.items,system).key;
  review.approvals.pilot=pilotKey(key,review.items);
  review.pilotComplete=true;
  assert.equal(productionReady(review,key,features,system),true);
  review.lighting={azimuth:90,altitude:0};
  assert.equal(productionReady(review,key,features,system),false);
  review.lighting={azimuth:90,altitude:45};
  review.items.CON.notes='alterado';
  assert.equal(productionReady(review,key,features,system),false);
});
test('registros de ambas as plantas têm identificadores únicos',async()=>{
  for(const suffix of ['', '-original']) {
    const d=JSON.parse(await readFile(new URL('../assets/data/park'+suffix+'.json',import.meta.url)));
    d.surfaces=JSON.parse(await readFile(new URL('../assets/data/surfaces'+suffix+'.json',import.meta.url)));
    if(suffix) d.roadOutline=JSON.parse(await readFile(new URL('../assets/data/access-original.json',import.meta.url)));
    const fs=featuresOf(d);
    assert.ok(fs.every(f=>f.id));assert.equal(new Set(fs.map(f=>f.id)).size,fs.length);
  }
  const d=JSON.parse(await readFile(new URL('../assets/data/plan-outline.json',import.meta.url)));
  const result=inspectPlacement(d,defaultRegistration());
  assert.ok(result.outsideArea>0 && result.freeArea>0);
  assert.ok(Math.abs(result.insideArea+result.outsideArea-result.footprintArea)<1e-5);
});
