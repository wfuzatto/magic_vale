import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, access} from 'node:fs/promises';
import {buildGraph, distance} from '../assets/js/graph.js';
import {geometryOf, validateGeometry} from '../assets/js/editor-data.js';
import {defaultRegistration,projectPlan,unprojectPlan} from '../assets/js/registration.js';
import {registrationScale,planRotationForNorth,registrationNorth,readRegistration} from '../assets/js/overlay.js';

const data=JSON.parse(await readFile(new URL('../assets/data/park-original.json',import.meta.url)));
test('planta original tem geometria válida e independente da implantação',()=>{
  assert.deepEqual(validateGeometry(geometryOf(data),data.coordinateSystem),[]);
  assert.equal(data.coordinateSystem.width,1206);
  assert.equal(data.coordinateSystem.height,898);
  assert.equal(data.coordinateSystem.cameraHeight,1.6);
  assert.equal(data.coordinateSystem.stationSpacing,10);
  assert.equal(data.coordinateSystem.northYawDegrees,-180);
});
test('estações da planta original conectadas em até dez metros',()=>{
  const {metersPerPixel,stationSpacing}=data.coordinateSystem;
  const {nodes}=buildGraph(data.paths,metersPerPixel,stationSpacing);
  assert.ok(nodes.length>30);
  for(const node of nodes) for(const next of node.neighbors) {
    assert.ok(nodes[next].neighbors.includes(node.id));
    assert.ok(distance(node.point,nodes[next].point,metersPerPixel)<=stationSpacing+1e-6);
  }
});
test('arquivos da planta original existem',async()=>{
  for(const file of Object.values(data.assets)) await access(new URL('../assets/images/'+file,import.meta.url));
  await access(new URL('../assets/data/surfaces-original.json',import.meta.url));
});
test('sobreposição preserva coordenadas e escala métrica',()=>{
  const t=defaultRegistration();
  for(const p of [[0,0],[370,435],[1206,898]]) {
    const q=unprojectPlan(projectPlan(p,t),t);
    assert.ok(distance(p,q)<1e-8);
  }
  assert.ok(Math.abs(registrationScale(t)-data.coordinateSystem.metersPerPixel)<1e-8);
});
test('norte calibrado da planta coincide com norte da captura sem alterar a escala',()=>{
  const capture=15*Math.PI/180,nominal=defaultRegistration().scale;
  for(const yaw of [-180,-150,-90,0,90,180]) {
    const rotation=planRotationForNorth(yaw),t=defaultRegistration(rotation),a=yaw*Math.PI/180;
    const origin=projectPlan([0,0],t),north=projectPlan([Math.sin(a),Math.cos(a)],t);
    assert.ok(Math.hypot((north[0]-origin[0])/t.scale+Math.sin(capture),
      (north[1]-origin[1])/t.scale+Math.cos(capture))<1e-8);
    assert.equal(t.scale,nominal);
  }
});
test('registro usa a calibração original e descarta transformação com norte antigo',()=>{
  const prior=globalThis.localStorage,values=new Map([
    ['magic-vale-calibration-v1-original',JSON.stringify({northYawDegrees:-150})],
    ['magic-vale-registration-v1',JSON.stringify({...defaultRegistration(),x:123})]
  ]);
  globalThis.localStorage={getItem:k=>values.get(k) ?? null};
  try {assert.equal(registrationNorth(),-15);assert.equal(readRegistration().northDegrees,-15);}
  finally {if(prior===undefined) delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
