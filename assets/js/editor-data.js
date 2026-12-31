import {buildGraph,distance} from './graph.js';
import {pointInside} from './registration.js';

export const geometryKeys=['paths','structures','rides','road','coasters','places'];
export function geometryOf(data) {
  return Object.fromEntries(geometryKeys.map(k=>[k,structuredClone(data[k])]));
}
export function validateGeometry(geometry, system) {
  const errors=[], {width,height,metersPerPixel,stationSpacing}=system;
  const validPoint=p=>Array.isArray(p) && p.length>=2 && p.slice(0,2).every(Number.isFinite) &&
    p[0]>=0 && p[0]<width && p[1]>=0 && p[1]<height;
  for(const key of geometryKeys.filter(k=>k!=='road')) {
    if(!Array.isArray(geometry[key]) || !geometry[key].length) errors.push('Lista inválida: '+key);
  }
  if(!geometry.road || !Array.isArray(geometry.road.points) || geometry.road.points.length<3 ||
    !geometry.road.points.every(validPoint) || !(geometry.road.width>0)) errors.push('Via inválida.');
  if(errors.length) return errors;
  for(const p of geometry.paths) if(!Array.isArray(p.points) || p.points.length<2 || !p.points.every(validPoint)) errors.push('Percurso inválido.');
  for(const s of geometry.structures) if(!Array.isArray(s.polygon) || s.polygon.length<3 ||
    !s.polygon.every(validPoint) || !(s.height>0 && s.height<150) ||
    (s.roofType!=null && !['flat','tile'].includes(s.roofType))) errors.push('Estrutura inválida.');
  for(const r of geometry.rides) if(!validPoint(r.center) || !(r.radius>0 && r.height>0)) errors.push('Atração inválida.');
  for(const c of geometry.coasters) if(!Array.isArray(c.points) || c.points.length<3 ||
    !c.points.every(p=>validPoint(p) && Number.isFinite(p[2]) && p[2]>0 && p[2]<150)) errors.push('Montanha-russa inválida.');
  for(const p of geometry.places) if(!validPoint(p.point)) errors.push('Local inválido.');
  if(errors.length) return errors;
  const graph=buildGraph(geometry.paths,metersPerPixel,stationSpacing);
  const seen=new Set([0]), queue=[0];
  while(queue.length) for(const n of graph.nodes[queue.shift()].neighbors) if(!seen.has(n)) {seen.add(n);queue.push(n);}
  if(seen.size!==graph.nodes.length) errors.push('Existem percursos desconectados. Una os pontos de encontro.');
  for(const [a,b] of graph.edges) {
    const p=graph.nodes[a].point,q=graph.nodes[b].point;
    for(let i=0;i<=20;i++) {
      const t=i/20,v=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
      const hit=geometry.structures.find(s=>pointInside(v,s.polygon)) ||
        geometry.rides.find(r=>distance(v,r.center)<r.radius);
      if(hit) {errors.push('Percurso atravessa '+hit.name+'.');return [...new Set(errors)];}
    }
  }
  return [...new Set(errors)];
}
