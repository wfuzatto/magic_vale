import {toSection} from './review-data.js';

// Clip triangles against north/south bands. Interpolated vertices preserve the
// original surface, UVs and normals across band boundaries.
export function sectionMesh(mesh,system,bandMeters,normals) {
  if(!(Number.isFinite(bandMeters) && bandMeters>0)) throw new Error('Faixa inválida.');
  const out={vertices:[],triangles:[]},ns=[];
  const depths=mesh.vertices.map(p=>toSection(p,system)[1]);
  if(mesh.uv) out.uv=[];
  if(mesh.materials) {out.materials=mesh.materials;out.materialIndices=[];}
  else {if(mesh.color) out.color=mesh.color;if(mesh.texture) out.texture=mesh.texture;}
  const lerp=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
  const interpolate=(a,b,t)=>({p:lerp(a.p,b.p,t),d:a.d+t*(b.d-a.d),
    ...(a.uv?{uv:lerp(a.uv,b.uv,t)}:{}),...(a.n?{n:lerp(a.n,b.n,t)}:{})});
  function clip(poly,limit,above) {
    const result=[];
    for(let i=0;i<poly.length;i++) {
      const a=poly[i],b=poly[(i+1)%poly.length],ia=above?a.d>=limit:a.d<=limit,ib=above?b.d>=limit:b.d<=limit;
      if(ia) result.push(a);
      if(ia!==ib) result.push(interpolate(a,b,(limit-a.d)/(b.d-a.d)));
    }
    return result;
  }
  function area(a,b,c) {
    const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
    return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
  }
  for(let k=0;k<mesh.triangles.length;k++) {
    const tri=mesh.triangles[k].map(i=>({p:mesh.vertices[i],d:depths[i],
      ...(mesh.uv?{uv:mesh.uv[i]}:{}),...(normals?{n:Array.from(normals.slice(i*3,i*3+3))}:{})}));
    const min=Math.min(...tri.map(v=>v.d)),max=Math.max(...tri.map(v=>v.d));
    const first=Math.floor(min/bandMeters),last=Math.max(first,Math.ceil(max/bandMeters)-1);
    if(last-first>10000) throw new Error('Faixas demais para uma face.');
    for(let band=first;band<=last;band++) {
      const poly=clip(clip(tri,band*bandMeters,true),(band+1)*bandMeters,false);
      for(let j=1;j+1<poly.length;j++) {
        const face=[poly[0],poly[j],poly[j+1]];if(area(...face.map(v=>v.p))<1e-10) continue;
        const start=out.vertices.length;
        for(const v of face) {out.vertices.push(v.p);if(out.uv) out.uv.push(v.uv);if(normals) ns.push(...v.n);}
        out.triangles.push([start,start+1,start+2]);if(out.materialIndices) out.materialIndices.push(mesh.materialIndices[k]);
        if(out.triangles.length>1000000) throw new Error('A malha excede o limite de faces após os cortes.');
      }
    }
  }
  return {mesh:out,normals:normals?new Float32Array(ns):null};
}
