import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { distance, samplePath, buildGraph, nearestNode, bearing, horizontalSections, sliceTriangle, calibrate } from '../assets/js/graph.js';

const data = JSON.parse(await readFile(new URL('../assets/data/park.json', import.meta.url)));
const { metersPerPixel, stationSpacing, cameraHeight, width, height } = data.coordinateSystem;
const graph = buildGraph(data.paths, metersPerPixel, stationSpacing);

test('amostragem percorre curvas por distância acumulada e inclui o fim', () => {
  const samples = samplePath([[0,0],[3,0],[3,4]], 1, 5);
  assert.deepEqual(samples.map(s => s.offset), [0,5,7]);
  assert.deepEqual(samples[1].point, [3,2]);
  assert.throws(() => samplePath([[0,0],[1,1]], 0, 10));
});
test('configuração e coordenadas dentro da imagem', () => {
  assert.equal(cameraHeight, 1.6);
  assert.equal(stationSpacing, 10);
  for (const path of data.paths) for (const [x,y] of path.points) {
    assert.ok(x >= 0 && x < width && y >= 0 && y < height);
  }
});
test('grafo conectado, simétrico e sem saltos superiores a 10 m', () => {
  const seen = new Set([0]), queue = [0];
  while (queue.length) {
    const n = graph.nodes[queue.shift()];
    for (const id of n.neighbors) {
      assert.ok(graph.nodes[id].neighbors.includes(n.id));
      assert.ok(distance(n.point, graph.nodes[id].point, metersPerPixel) <= stationSpacing + 1e-6);
      if (!seen.has(id)) { seen.add(id); queue.push(id); }
    }
  }
  assert.equal(seen.size, graph.nodes.length);
  assert.ok(graph.nodes.length > 30);
});
test('locais acessíveis e orientação coerente', () => {
  for (const place of data.places) {
    const node = nearestNode(graph.nodes, place.point);
    assert.ok(node.neighbors.length > 0);
    assert.ok(distance(node.point, place.point, metersPerPixel) < 35);
  }
  assert.equal(bearing([0,0],[0,1]), 0);
  assert.equal(bearing([0,0],[1,0]), Math.PI / 2);
});
test('geometrias de prévia dentro do mapa', () => {
  for (const item of data.structures) {
    assert.ok(item.height > cameraHeight && item.polygon.length >= 3);
    for (const [x,y] of item.polygon) assert.ok(x >= 0 && x < width && y >= 0 && y < height);
  }
  for (const ride of data.rides) assert.ok(ride.radius > 0 && ride.height > 0);
});
test('cortes horizontais preservam intervalos separados', () => {
  const concave = [[0,0],[8,0],[8,8],[5,8],[5,3],[3,3],[3,8],[0,8]];
  assert.deepEqual(horizontalSections(concave, 5), [[0,3],[5,8]]);
  assert.deepEqual(horizontalSections(concave, 1), [[0,8]]);
  assert.deepEqual(horizontalSections(concave, 9), []);
});
test('faixas de triângulo preservam a área', () => {
  const area = p => Math.abs(p.reduce((s,a,i) => {
    const b=p[(i+1)%p.length]; return s+a[0]*b[1]-b[0]*a[1];
  },0))/2;
  const tri=[[0,0],[20,3],[4,28]], bands=sliceTriangle(tri, 5);
  assert.ok(bands.length > 4);
  assert.ok(Math.abs(bands.reduce((s,p)=>s+area(p),0)-area(tri)) < 1e-8);
  assert.throws(() => sliceTriangle(tri,0));
});
test('ligações evitam as estruturas e atrações da prévia', () => {
  function inside([x,y], polygon) {
    let hit=false;
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
      const [a,b]=polygon[i], [c,d]=polygon[j];
      if ((b>y)!==(d>y) && x < (c-a)*(y-b)/(d-b)+a) hit=!hit;
    }
    return hit;
  }
  for(const [a,b] of graph.edges) {
    const p=graph.nodes[a].point, q=graph.nodes[b].point;
    for(let i=0;i<=20;i++) {
      const t=i/20, v=[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])];
      for(const s of data.structures) assert.ok(!inside(v,s.polygon), s.name + ' cruza o percurso');
      for(const r of data.rides) assert.ok(distance(v,r.center) >= r.radius, r.name + ' cruza o percurso');
    }
  }
});
test('calibração usa distância e rumo medidos', () => {
  const c=calibrate([0,0],[100,0],50,90);
  assert.equal(c.metersPerPixel,0.5);
  assert.equal(c.northYawDegrees,-180);
  assert.equal(calibrate([0,0],[0,100],50,null,-165).northYawDegrees,-165);
  assert.throws(()=>calibrate([0,0],[0,0],50,null));
  assert.throws(()=>calibrate([0,0],[10,0],50,360));
});
test('vias e montanhas-russas mantêm coordenadas e alturas válidas', () => {
  assert.ok(data.road.width>0 && data.road.points.length>10);
  assert.equal(data.coasters.length,2);
  for(const p of [...data.road.points,...data.coasters.flatMap(c=>c.points)]) {
    assert.ok(p[0]>=0 && p[0]<width && p[1]>=0 && p[1]<height);
    if(p.length===3) assert.ok(p[2]>0);
  }
});
