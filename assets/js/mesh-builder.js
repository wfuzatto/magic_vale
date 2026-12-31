import {ShapeUtils,Vector2} from '../vendor/three.module.js';
import {validImage,validMesh,validOutline,outlineFeature} from './review-data.js';

function material(m) {
  if(!m || !(validImage(m.texture) || /^#[0-9a-f]{6}$/i.test(m.color || '')))
    throw new Error('Informe cor ou textura de referência para cada face.');
  return m.texture?{texture:m.texture}:{color:m.color};
}
function xyz(p,system) {
  return Array.isArray(p) && p.length===3 && p.every(Number.isFinite) &&
    p[0]>=0 && p[0]<system.width && p[1]>=0 && p[1]<system.height;
}
export function meshTemplate(feature,outline) {
  const rings=feature.shape==='polygon'?(feature.rings || [feature.points]):
    Array.isArray(outline) && outline.length?outlineFeature(outline).rings:null;
  if(['construção','atração','ponte'].includes(feature.kind)) {
    const n=rings?.[0]?.length || 0;
    return {mode:'volume',base:Array.from({length:n},()=>[null,null,null]),roofZ:Array(n).fill(null),
      roofMaterial:null,walls:Array(n).fill(null)};
  }
  return feature.kind==='base' || !rings?{mode:'surface',rings:[],material:null}:
    {mode:'surface',elevations:rings.map(r=>r.map(()=>null)),material:null};
}
// All heights, roof form, materials and wall correspondence come from the
// supplied specification. No default height or facade is inferred.
export function buildReviewedMesh(feature,spec,system,outline) {
  if(!spec || !['surface','volume'].includes(spec.mode)) throw new Error('Modo de geração inválido.');
  const mesh={vertices:[],triangles:[],uv:[],materials:[],materialIndices:[]};
  const addMaterial=m=>{mesh.materials.push(material(m));return mesh.materials.length-1;};
  const vertex=(p,uv)=>{mesh.vertices.push(p);mesh.uv.push(uv);return mesh.vertices.length-1;};
  const face=(t,m)=>{mesh.triangles.push(t);mesh.materialIndices.push(m);};
  function cap(rings,mat) {
    if(rings.some(r=>r.length>1 && r[0][0]===r.at(-1)[0] && r[0][1]===r.at(-1)[1]))
      throw new Error('Informe anéis sem repetir o primeiro vértice no final.');
    const vectors=rings.map(r=>r.map(p=>new Vector2(p[0],p[1])));
    const faces=ShapeUtils.triangulateShape(vectors[0],vectors.slice(1));
    const flat=rings.flat(),us=flat.map(p=>p[0]),vs=flat.map(p=>p[1]);
    const u0=Math.min(...us),v0=Math.min(...vs),du=Math.max(...us)-u0,dv=Math.max(...vs)-v0;
    const ids=flat.map(p=>vertex(p,[(p[0]-u0)/(du || 1),1-(p[1]-v0)/(dv || 1)]));
    for(const t of faces) face(t.map(i=>ids[i]),mat);
  }
  const sourceRings=feature.shape==='polygon'?(feature.rings || [feature.points]):
    validOutline(outline,system)?outlineFeature(outline).rings:null;
  if(spec.mode==='surface') {
    if(['construção','atração','trilho','vegetação','ponte'].includes(feature.kind))
      throw new Error('Este elemento exige volume ou malha detalhada.');
    // The user supplies elevations for every source vertex, including holes.
    const rings=spec.rings || (sourceRings && Array.isArray(spec.elevations) ?
      sourceRings.map((r,i)=>r.map((p,j)=>[...p.slice(0,2),spec.elevations[i]?.[j]])):null);
    if(!Array.isArray(rings) || !rings.length || !rings.every(r=>Array.isArray(r) && r.length>=3 && r.every(p=>xyz(p,system))))
      throw new Error('Informe anéis com coordenadas u,v,z para a superfície.');
    cap(rings,addMaterial(spec.material));
  } else {
    if(feature.kind!=='construção' && feature.kind!=='atração' && feature.kind!=='ponte')
      throw new Error('Use volume para construções, atrações ou pontes.');
    const roofXY=sourceRings?.[0];
    if(!roofXY || sourceRings.length!==1 || !Array.isArray(spec.base) || !Array.isArray(spec.roofZ) ||
      spec.base.length!==roofXY.length || spec.roofZ.length!==roofXY.length ||
      !spec.base.every(p=>xyz(p,system)) || !spec.roofZ.every(Number.isFinite) ||
      !Array.isArray(spec.walls) || spec.walls.length!==spec.base.length)
      throw new Error('Informe base, cobertura e um material por face lateral, na mesma ordem.');
    const roof=roofXY.map(([u,v],i)=>[u,v,spec.roofZ[i]]);
    cap([roof],addMaterial(spec.roofMaterial));
    for(let i=0;i<spec.base.length;i++) {
      const j=(i+1)%spec.base.length,m=addMaterial(spec.walls[i]);
      const a=vertex(spec.base[i],[0,0]),b=vertex(spec.base[j],[1,0]);
      const c=vertex(roof[j],[1,1]),d=vertex(roof[i],[0,1]);
      face([a,b,c],m);face([a,c,d],m);
    }
  }
  if(!validMesh(mesh,system)) throw new Error('A geometria gerada é inválida.');
  return mesh;
}

