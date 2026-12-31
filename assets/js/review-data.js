import {horizontalSections,buildGraph} from './graph.js';
import {pointInside} from './registration.js';

const finite = n=>typeof n==='number' && Number.isFinite(n);
export function bounds(points) {
  return {minU:Math.min(...points.map(p=>p[0])),minV:Math.min(...points.map(p=>p[1])),
    maxU:Math.max(...points.map(p=>p[0])),maxV:Math.max(...points.map(p=>p[1]))};
}
export function featuresOf(data) {
  const features=[];
  const add=(item,kind,points,shape,question)=>{
    item.id ||= (kind+'-'+(item.name || 'contorno')).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
      .toUpperCase().replace(/[^A-Z0-9]+/g,'-');
    features.push({id:item.id,name:item.name || 'Via de contorno',kind,points,shape,question,bounds:bounds(points)});
  };
  for(const x of data.structures) add(x,'construção',x.polygon,'polygon',
    'Confirmar base, altura, fachadas, portas, cobertura e materiais.');
  for(const x of data.rides) {
    const [u,v]=x.center,r=x.radius;
    add(x,'atração',[[u-r,v-r],[u+r,v+r]],'symbol',
      'Confirmar contorno real, altura, estrutura e referências visuais. O círculo cadastrado é uma marcação aproximada.');
  }
  for(const x of data.coasters) add(x,'trilho',x.points,'line','Confirmar eixo, cotas do trilho e apoios.');
  for(const x of data.paths) add(x,'caminho',x.points,'line','Confirmar passagem, largura, bordas e cotas do piso.');
  if(data.road) add(data.road,'via',data.road.points,'line','Confirmar bordas, largura e continuidade da via.');
  for(const x of data.surfaces || []) {
    add(x,x.kind,x.rings[0],'polygon','Conferir a região visível, seus vazios e os limites com a planta.');
    features[features.length-1].rings=x.rings;
  }
  if(data.roadOutline) for(const x of data.roadOutline) add(x,x.kind,x.polygon,'polygon',
    'Confirmar o contorno completo, largura e pontos de corte com as estradas externas.');
  const extent=[[0,0],[data.coordinateSystem.width-1,data.coordinateSystem.height-1]];
  for(const [id,name,kind,question] of [
    ['BASE-001','Piso e terreno','base','Fornecer levantamento, superfície e materiais do piso.'],
    ['FUN-001','Ambiente ao fundo','ambiente','Fornecer panorama equiretangular aprovado do ambiente.']
  ]) features.push({id,name,kind,points:extent,shape:'base',bounds:bounds(extent),question});
  return features;
}
// Scan at every vertex event inside each band. Separate intervals preserve
// concavities. Lines are clipped segment by segment and never treated as areas.
export function sectionBands(features,height,metersPerPixel,bandMeters) {
  if(!(finite(bandMeters) && bandMeters>0 && finite(metersPerPixel) && metersPerPixel>0)) throw new Error('Faixa inválida.');
  const step=bandMeters/metersPerPixel,bands=[];
  if(height/step>10000) throw new Error('Faixas demais.');
  for(let top=0;top<height-1e-8;top+=step) {
    const bottom=Math.min(height,top+step),items=[];
    for(const f of features) {
      if(f.shape==='base') continue;
      if(f.bounds.maxV<top || f.bounds.minV>=bottom) continue;
      if(f.shape==='polygon') {
        const rings=f.rings || [f.points];
        const ys=[...new Set([top,bottom,...rings.flat().map(p=>p[1]).filter(y=>y>top && y<bottom)])].sort((a,b)=>a-b);
        const at=v=>{
          const hits=rings.flatMap(r=>horizontalSections(r,v).flat()).sort((a,b)=>a-b),intervals=[];
          for(let j=0;j+1<hits.length;j+=2) intervals.push([hits[j],hits[j+1]]);
          return intervals;
        };
        for(let i=1;i<ys.length;i++) {
          const v=(ys[i-1]+ys[i])/2,epsilon=Math.min(1e-7,(ys[i]-ys[i-1])*1e-5),intervals=at(v);
          if(intervals.length) items.push({id:f.id,shape:f.shape,top:ys[i-1],bottom:ys[i],sampleV:v,intervals,
            intervalsTop:at(ys[i-1]+epsilon),intervalsBottom:at(ys[i]-epsilon)});
        }
      } else if(f.shape==='symbol') {
        items.push({id:f.id,shape:f.shape,intervals:[[f.bounds.minU,f.bounds.maxU]],approximate:true});
      } else {
        for(let i=1;i<f.points.length;i++) {
          const a=f.points[i-1],b=f.points[i],dv=b[1]-a[1];
          let t0=0,t1=1;
          if(Math.abs(dv)<1e-9) {if(a[1]<top || a[1]>=bottom) continue;}
          else {
            const p=(top-a[1])/dv,q=(bottom-a[1])/dv;
            t0=Math.max(0,Math.min(p,q));t1=Math.min(1,Math.max(p,q));
            if(t1<=t0) continue;
          }
          const at=t=>[a[0]+t*(b[0]-a[0]),a[1]+t*dv];
          items.push({id:f.id,shape:f.shape,segment:[at(t0),at(t1)]});
        }
      }
    }
    bands.push({top,bottom,items});
  }
  return bands;
}
export function toSection(point,system) {
  const origin=system.originPixels || [0,0];
  const a=system.northYawDegrees*Math.PI/180,dx=(point[0]-origin[0])*system.metersPerPixel,dy=(point[1]-origin[1])*system.metersPerPixel;
  return [-dx*Math.cos(a)+dy*Math.sin(a),-(dx*Math.sin(a)+dy*Math.cos(a))];
}
export function fromSection([east,down],system) {
  const a=system.northYawDegrees*Math.PI/180,north=-down,s=system.metersPerPixel;
  const origin=system.originPixels || [0,0];
  return [origin[0]+(-east*Math.cos(a)+north*Math.sin(a))/s,origin[1]+(east*Math.sin(a)+north*Math.cos(a))/s];
}
export function metricSections(features,system,bandMeters) {
  const projected=features.filter(f=>f.shape!=='base').map(f=>{
    const rings=f.rings?.map(r=>r.map(p=>toSection(p,system)));
    const points=f.shape==='symbol'?[[f.bounds.minU,f.bounds.minV],[f.bounds.maxU,f.bounds.minV],
      [f.bounds.maxU,f.bounds.maxV],[f.bounds.minU,f.bounds.maxV]].map(p=>toSection(p,system)):
      f.points.map(p=>toSection(p,system));
    return {...f,points,rings,bounds:bounds(points)};
  });
  const corners=[[0,0],[system.width,0],[0,system.height],[system.width,system.height]].map(p=>toSection(p,system));
  const b=bounds(corners);
  // Shift the north-down coordinate to reuse the band slicer, then restore it.
  const offset=b.minV;
  const shifted=projected.map(f=>{
    const shift=p=>[p[0],p[1]-offset],points=f.points.map(shift);
    return {...f,points,rings:f.rings?.map(r=>r.map(shift)),bounds:bounds(points)};
  });
  return sectionBands(shifted,b.maxV-offset,1,bandMeters).map(band=>({
    northMax:-(band.top+offset),northMin:-(band.bottom+offset),
    items:band.items.map(item=>({...item,
      ...(item.top!==undefined?{northMax:-(item.top+offset),northMin:-(item.bottom+offset),northSample:-(item.sampleV+offset)}:{}),
      ...(item.segment?{segment:item.segment.map(([e,v])=>[e,-(v+offset)])}:{})}))
  }));
}
export function featureSummary(f,scale) {
  const b=f.bounds,points=f.points;
  let length=0,longest=-1,angle=0;
  const count=f.shape==='polygon'?points.length:points.length-1;
  for(let i=0;i<count;i++) {
    const a=points[i],c=points[(i+1)%points.length],d=Math.hypot(c[0]-a[0],c[1]-a[1]);
    length+=d*scale;
    if(d>longest) {longest=d;angle=(Math.atan2(c[0]-a[0],a[1]-c[1])*180/Math.PI+360)%360;}
  }
  return {center:[(b.minU+b.maxU)/2,(b.minV+b.maxV)/2],
    width:(b.maxU-b.minU)*scale,depth:(b.maxV-b.minV)*scale,
    length,heading:angle};
}
export function contextKey(data,features,settings={}) {
  const input=JSON.stringify([data.coordinateSystem,features,settings]);
  let h=2166136261;
  for(let i=0;i<input.length;i++) h=Math.imul(h^input.charCodeAt(i),16777619);
  return (h>>>0).toString(16);
}
export async function sourceFingerprint() {
  const names=['planta-original.jpeg','terreno-google-earth.png','referencia-implantacao.png','implantacao-mapa.png'];
  const hashes=await Promise.all(names.map(async name=>{
    const response=await fetch(new URL('../images/'+name,import.meta.url));
    if(!response.ok) throw new Error('Referência visual indisponível.');
    const bytes=new Uint8Array(await response.arrayBuffer());let h=2166136261;
    for(const b of bytes) h=Math.imul(h^b,16777619);
    return name+':'+(h>>>0).toString(16);
  }));
  return hashes.join('|');
}
// Mesh coordinates are source-image u,v and local height in metres.
export function validMesh(mesh,system) {
  if(!mesh || !Array.isArray(mesh.vertices) || mesh.vertices.length<3 || mesh.vertices.length>100000 ||
    !mesh.vertices.every(p=>Array.isArray(p) && p.length===3 && p.every(finite) &&
      p[0]>=0 && p[0]<system.width && p[1]>=0 && p[1]<system.height && Math.abs(p[2])<10000) ||
    !Array.isArray(mesh.triangles) || !mesh.triangles.length || mesh.triangles.length>200000 ||
    !mesh.triangles.every(t=>Array.isArray(t) && t.length===3 &&
      t.every(i=>Number.isInteger(i) && i>=0 && i<mesh.vertices.length) && new Set(t).size===3 &&
      nondegenerate(t.map(i=>mesh.vertices[i])))) return false;
  if(mesh.texture && !validImage(mesh.texture)) return false;
  if(mesh.materials!==undefined && (!Array.isArray(mesh.materials) || !mesh.materials.length ||
    !mesh.materials.every(m=>m && (m.texture?validImage(m.texture):/^#[0-9a-f]{6}$/i.test(m.color || ''))) ||
    !Array.isArray(mesh.materialIndices) || mesh.materialIndices.length!==mesh.triangles.length ||
    !mesh.materialIndices.every(i=>Number.isInteger(i) && i>=0 && i<mesh.materials.length))) return false;
  if((mesh.texture || mesh.materials?.some(m=>m.texture) || mesh.uv) && (!Array.isArray(mesh.uv) || mesh.uv.length!==mesh.vertices.length ||
    !mesh.uv.every(p=>Array.isArray(p) && p.length===2 && p.every(n=>finite(n) && n>=0 && n<=1)))) return false;
  return true;
}
export function hasMeshMaterials(mesh) {
  return !!mesh && (Array.isArray(mesh.materials)?mesh.materials.length>0:
    validImage(mesh.texture) || /^#[0-9a-f]{6}$/i.test(mesh.color || ''));
}
function nondegenerate([a,b,c]) {
  const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
  return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-9;
}
export function productionReady(review,key,features,system) {
  const plan=stationPlan(key,features,review.items || {},system,review.toleranceMeters);
  return validLighting(review.lighting) && ['overlap','sections','flat','coverage','lighting'].every(k=>review.approvals?.[k]===key) &&
    plan.measured && plan.connected && review.pilotComplete===true && review.approvals?.exceptions===plan.key &&
    review.approvals?.pilot===pilotKey(key,review.items || {}) && features.every(f=>itemReady(f,review.items?.[f.id],system,review.toleranceMeters));
}
export function validLighting(value) {
  return !!value && finite(value.azimuth) && value.azimuth>=0 && value.azimuth<360 &&
    finite(value.altitude) && value.altitude>0 && value.altitude<90;
}
export function stationPlan(key,features,items,system,tolerance=Infinity) {
  const paths=features.filter(f=>f.kind==='caminho').map(f=>({id:f.id,points:f.points,
    ...(itemReady(f,items[f.id],system,tolerance)?{elevations:items[f.id].elevations}:{})}));
  const graph=paths.length?buildGraph(paths,system.metersPerPixel,system.stationSpacing):{nodes:[]};
  const seen=new Set(graph.nodes.length?[0]:[]),queue=[...seen];
  while(queue.length) for(const id of graph.nodes[queue.shift()].neighbors) if(!seen.has(id)) {seen.add(id);queue.push(id);}
  const exceptions=graph.nodes.filter(n=>n.visits.some(v=>v.kind!=='regular')).map(n=>({
    station:n.id+1,point:n.point,floorZ:n.floorZ,visits:n.visits.filter(v=>v.kind!=='regular')
  }));
  return {key:contextKey({coordinateSystem:key},exceptions),exceptions,
    connected:seen.size===graph.nodes.length && graph.nodes.length>0,
    measured:features.filter(f=>f.kind==='caminho').every(f=>itemReady(f,items[f.id],system,tolerance))};
}
export function pilotKey(key,items) {
  return contextKey({coordinateSystem:key},items);
}
export function itemReady(feature,item,system,tolerance=Infinity) {
  if(!item?.approved || !item.notes?.trim()) return false;
  if(feature.kind==='ambiente') return validImage(item.image) && item.imageWidth===2*item.imageHeight && item.imageHeight>0;
  if(feature.kind==='caminho') {
    if(!(Number.isFinite(item.width) && item.width>0 && validOutline(item.outline,system) &&
      Array.isArray(item.elevations) && item.elevations.length===feature.points.length && item.elevations.every(finite) &&
      validMesh(item.mesh,system) && hasMeshMaterials(item.mesh))) return false;
    const reference=outlineFeature(item.outline);
    return pathInOutline(feature.points,reference.rings) && projectionDeviation(reference,item.mesh,system.metersPerPixel)<=tolerance &&
      pathOnMesh(feature.points,item.elevations,item.mesh,tolerance);
  }
  const needsOutline=feature.shape==='symbol' || feature.shape==='line';
  if(needsOutline && !validOutline(item.outline,system)) return false;
  const reference=needsOutline?outlineFeature(item.outline):feature;
  return validMesh(item.mesh,system) && hasMeshMaterials(item.mesh) &&
    (feature.shape==='base' || projectionDeviation(reference,item.mesh,system.metersPerPixel)<=tolerance);
}
// Clip each walking segment to triangles and to the allowed elevation range.
// The union must cover the entire segment, including between source vertices.
const pathMeshCache=new WeakMap();
export function pathOnMesh(points,elevations,mesh,tolerance) {
  const signature=JSON.stringify([points,elevations,Number.isFinite(tolerance)?tolerance:'unbounded']);
  const cached=pathMeshCache.get(mesh);if(cached?.signature===signature) return cached.value;
  const triangles=mesh.triangles.map(t=>t.map(i=>mesh.vertices[i]));
  function covered(start,end,z0,z1) {
    const intervals=[];
    for(const [a,b,c] of triangles) {
      const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(den)<1e-9) continue;
      const at=([x,y],z)=>{
        const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/den;
        const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/den,w=1-u-v;
        return [u,v,w,u*a[2]+v*b[2]+w*c[2]-z];
      };
      const p=at(start,z0),q=at(end,z1);let lo=0,hi=1;
      const clip=(x,y)=>{
        if(x<0 && y<0) {hi=-1;return;}
        if(x<0) lo=Math.max(lo,x/(x-y));
        if(y<0) hi=Math.min(hi,x/(x-y));
      };
      for(let k=0;k<3;k++) clip(p[k]+1e-8,q[k]+1e-8);
      if(Number.isFinite(tolerance)) {
        clip(tolerance+1e-7-p[3],tolerance+1e-7-q[3]);
        clip(tolerance+1e-7+p[3],tolerance+1e-7+q[3]);
      }
      if(lo<=hi) intervals.push([lo,hi]);
    }
    intervals.sort((a,b)=>a[0]-b[0]);let reached=0;
    for(const [lo,hi] of intervals) {if(lo>reached+1e-7) return false;reached=Math.max(reached,hi);if(reached>=1-1e-7) return true;}
    return false;
  }
  let value=true;
  for(let i=1;i<points.length;i++) {
    if(!covered(points[i-1],points[i],elevations[i-1],elevations[i])) {value=false;break;}
  }
  pathMeshCache.set(mesh,{signature,value});return value;
}
function pathInOutline(points,rings) {
  const inside=p=>rings.reduce((hit,r)=>hit!==pointInside(p,r),false) ||
    rings.some(r=>r.some((a,i)=>segmentDistance(p,a,r[(i+1)%r.length])<1e-5));
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])));
    for(let j=0;j<=n;j++) if(!inside([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n])) return false;
  }
  return true;
}
export function validOutline(points,system) {
  if(!Array.isArray(points) || !points.length) return false;
  const rings=Array.isArray(points[0]?.[0])?points:[points];
  return rings.length<10000 && rings.every(r=>Array.isArray(r) && r.length>=3 && r.length<10000 &&
    r.every(p=>Array.isArray(p) && p.length===2 && p.every(finite) &&
      p[0]>=0 && p[0]<system.width && p[1]>=0 && p[1]<system.height));
}
export function outlineFeature(points) {
  const rings=Array.isArray(points[0]?.[0])?points:[points];
  return {points:rings[0],rings};
}
function segmentDistance(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
const projectionCache=new WeakMap();
// Sample both projected mesh edges and source boundaries. This is a
// resolution-limited diagnostic, not a survey or a solid intersection test.
export function projectionDeviation(feature,mesh,scale) {
  const signature=JSON.stringify([feature.rings || feature.points,scale]);
  const cached=projectionCache.get(mesh);
  if(cached?.signature===signature) return cached.value;
  const rings=feature.rings || [feature.points],triangles=mesh.triangles.map(t=>t.map(i=>mesh.vertices[i]));
  const ringDistance=p=>{
    if(rings.reduce((inside,r)=>inside!==pointInside(p,r),false)) return 0;
    return Math.min(...rings.flatMap(r=>r.map((a,i)=>segmentDistance(p,a,r[(i+1)%r.length]))));
  };
  const meshDistance=p=>{
    let best=Infinity;
    for(const t of triangles) {
      if(pointInside(p,t)) return 0;
      for(let i=0;i<3;i++) best=Math.min(best,segmentDistance(p,t[i],t[(i+1)%3]));
    }
    return best;
  };
  let max=0;
  const sample=(a,b,measure)=>{
    const n=Math.min(500,Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2)));
    for(let i=0;i<=n;i++) max=Math.max(max,measure([a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]));
  };
  for(const r of rings) r.forEach((a,i)=>sample(a,r[(i+1)%r.length],meshDistance));
  for(const t of triangles) t.forEach((a,i)=>sample(a,t[(i+1)%3],ringDistance));
  const value=max*scale;projectionCache.set(mesh,{signature,value});return value;
}
export function validImage(value) {
  return typeof value==='string' && /^data:image\/(png|jpeg|webp);base64,/.test(value);
}
