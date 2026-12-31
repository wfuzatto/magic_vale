import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {geometryOf,validateGeometry} from '../assets/js/editor-data.js';
const data=JSON.parse(await readFile(new URL('../assets/data/park.json',import.meta.url)));
test('geometria original passa na validação do editor',()=>{
  assert.deepEqual(validateGeometry(geometryOf(data),data.coordinateSystem),[]);
});
test('editor rejeita pontos fora do mapa e caminhos desconectados',()=>{
  const g=geometryOf(data);
  g.paths[0].points[0]=[-10,0];
  assert.ok(validateGeometry(g,data.coordinateSystem).length);
  const h=geometryOf(data);
  h.paths.push({name:'Isolado',points:[[10,10],[20,10]]});
  assert.ok(validateGeometry(h,data.coordinateSystem).some(e=>e.includes('desconectados')));
});
