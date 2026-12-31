export function distance(a, b, scale = 1) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]) * scale;
}

export function samplePath(points, scale, spacing, elevations=null) {
  if (!(scale > 0 && spacing > 0) || points.length < 2) throw new Error('Percurso inválido');
  const hasZ=Array.isArray(elevations) && elevations.length===points.length && elevations.every(Number.isFinite);
  const out = [{ point: [...points[0]], offset: 0, ...(hasZ?{z:elevations[0]}:{}) }];
  let walked = 0, next = spacing;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const length = Math.hypot(distance(a,b,scale),hasZ?elevations[i]-elevations[i-1]:0);
    if (!length) continue;
    while (next <= walked + length + 1e-8) {
      const t = Math.min(1, (next - walked) / length);
      out.push({ point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], offset: next,
        ...(hasZ?{z:elevations[i-1]+(elevations[i]-elevations[i-1])*t}:{}) });
      next += spacing;
    }
    walked += length;
  }
  const end = points[points.length - 1];
  if (walked-out[out.length-1].offset>1e-6) out.push({ point: [...end], offset: walked,
    ...(hasZ?{z:elevations.at(-1)}:{}) });
  return out;
}

export function buildGraph(paths, scale, spacing) {
  const nodes = [], edges = [], routes = {}, index = new Map();
  const metrics=paths.map(path=>{
    const z=Array.isArray(path.elevations) && path.elevations.length===path.points.length && path.elevations.every(Number.isFinite)
      ?path.elevations:path.points.map(()=>0);
    const offsets=[0];
    for(let i=1;i<path.points.length;i++) offsets.push(offsets[i-1]+Math.hypot(distance(path.points[i-1],path.points[i],scale),z[i]-z[i-1]));
    return {z,offsets,junctions:[]};
  });
  // Split crossings at their true position only when the two floor levels agree.
  // Collinear overlaps are split at their endpoints as well.
  const segments=paths.flatMap((path,k)=>path.points.slice(1).map((b,i)=>({k,i,a:path.points[i],b})));
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const add=(s,t,q,z)=>{
    const m=metrics[s.k],offset=m.offsets[s.i]+t*(m.offsets[s.i+1]-m.offsets[s.i]);
    m.junctions.push({point:q,z,offset,kind:'junction'});
  };
  const hit=(a,t,b,u)=>{
    if(!Number.isFinite(t) || !Number.isFinite(u) || t< -1e-8 || t>1+1e-8 || u< -1e-8 || u>1+1e-8) return;
    t=Math.max(0,Math.min(1,t));u=Math.max(0,Math.min(1,u));
    const za=metrics[a.k].z,zb=metrics[b.k].z;
    const z1=za[a.i]+t*(za[a.i+1]-za[a.i]),z2=zb[b.i]+u*(zb[b.i+1]-zb[b.i]);
    if(Math.abs(z1-z2)>1e-5) return;
    const q=[a.a[0]+t*(a.b[0]-a.a[0]),a.a[1]+t*(a.b[1]-a.a[1])],z=(z1+z2)/2;
    add(a,t,q,z);add(b,u,q,z);
  };
  for(let i=0;i<segments.length;i++) for(let j=i+1;j<segments.length;j++) {
    const a=segments[i],b=segments[j];if(a.k===b.k && Math.abs(a.i-b.i)<=1) continue;
    const r=sub(a.b,a.a),s=sub(b.b,b.a),d=sub(b.a,a.a),den=cross(r,s);
    if(Math.abs(den)>1e-9) hit(a,cross(d,s)/den,b,cross(d,r)/den);
    else if(Math.abs(cross(d,r))<1e-8) {
      const param=(p,x,v)=>{const n=v[0]**2+v[1]**2;return n?((p[0]-x[0])*v[0]+(p[1]-x[1])*v[1])/n:NaN;};
      for(const t of [0,1]) hit(a,t,b,param(t?a.b:a.a,b.a,s));
      for(const u of [0,1]) hit(a,param(u?b.b:b.a,a.a,r),b,u);
    }
  }
  function nodeAt(point,z=0) {
    const key = [...point,z].map(v => v.toFixed(5)).join(',');
    if (!index.has(key)) {
      index.set(key, nodes.length);
      nodes.push({ id: nodes.length, point, floorZ:z, neighbors: [], visits: [] });
    }
    return index.get(key);
  }
  for (const [pathIndex,path] of paths.entries()) {
    // Regular stations keep their distance from the start of the whole path.
    // Junctions are additional stations and never restart the 10 m sequence.
    const elevations=path.elevations;
    const hasZ=Array.isArray(elevations) && elevations.length===path.points.length && elevations.every(Number.isFinite);
    const samples=samplePath(path.points,scale,spacing,elevations).map(s=>({...s,
      kind:Math.abs(s.offset/spacing-Math.round(s.offset/spacing))<1e-6?'regular':'end'}));
    const metric=metrics[pathIndex];
    for(const junction of metric.junctions) {
      const existing=samples.find(s=>Math.abs(s.offset-junction.offset)<1e-6);
      if(existing) {existing.point=junction.point;existing.z=junction.z;}
      else samples.push({...junction});
    }
    samples.sort((a,b)=>a.offset-b.offset);
    let previous=null,previousSample=null;
    for(const sample of samples) {
      const id=nodeAt(sample.point,sample.z || 0);
      nodes[id].visits.push({pathId:path.id || 'P-'+(pathIndex+1),distance:sample.offset,kind:sample.kind});
      if(previous!==null && id!==previous && !nodes[previous].neighbors.includes(id)) {
        nodes[previous].neighbors.push(id);nodes[id].neighbors.push(previous);edges.push([previous,id]);
        const route=[[...previousSample.point,previousSample.z || 0]];
        for(let i=1;i<path.points.length-1;i++) if(metric.offsets[i]>previousSample.offset+1e-7 && metric.offsets[i]<sample.offset-1e-7)
          route.push([...path.points[i],metric.z[i]]);
        route.push([...sample.point,sample.z || 0]);
        routes[previous+':'+id]=route;routes[id+':'+previous]=[...route].reverse();
      }
      previous=id;previousSample=sample;
    }
  }
  return { nodes, edges, routes };
}

// Place navigation markers on the first walked segment, including around bends.
export function routeMarker(graph,from,to,scale,meters=2) {
  const route=graph.routes?.[from+':'+to];if(!route || route.length<2) return null;
  let remaining=meters;
  for(let i=1;i<route.length;i++) {
    const a=route[i-1],b=route[i],length=Math.hypot(distance(a,b,scale),b[2]-a[2]);
    if(!length) continue;
    // Never put a marker beyond the first change of direction.
    const t=Math.min(1,remaining/length);
    return {point:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],z:a[2]+t*(b[2]-a[2]),
      heading:bearing(a,b)};
  }
  return null;
}
export function arrivalBearing(graph,from,to) {
  const route=graph.routes?.[from+':'+to];
  return route?.length>=2?bearing(route.at(-2),route.at(-1)):bearing(graph.nodes[from].point,graph.nodes[to].point);
}

export function nearestNode(nodes, point) {
  return nodes.reduce((best, n) => distance(n.point, point) < distance(best.point, point) ? n : best);
}
export function pilotStations(graph,start,scale,limit=11) {
  const near=graph.nodes.filter(n=>n.neighbors.length>=3 && distance(n.point,start.point,scale)<=30)
    .sort((a,b)=>distance(a.point,start.point)-distance(b.point,start.point))[0] || start;
  const ids=[near.id],seen=new Set(ids);
  for(let i=0;i<ids.length && ids.length<limit;i++) {
    for(const id of graph.nodes[ids[i]].neighbors) if(!seen.has(id) && ids.length<limit) {seen.add(id);ids.push(id);}
  }
  const nodes=ids.map(id=>graph.nodes[id]);
  const branch=nodes.some(n=>n.neighbors.filter(id=>seen.has(id)).length>=3);
  const curve=nodes.some(n=>{
    const ns=n.neighbors.filter(id=>seen.has(id)).map(id=>graph.nodes[id]);
    for(let i=0;i<ns.length;i++) for(let j=i+1;j<ns.length;j++) {
      if(!n.visits.some(v=>ns[i].visits.some(w=>w.pathId===v.pathId) && ns[j].visits.some(w=>w.pathId===v.pathId))) continue;
      const a=ns[i].point,b=ns[j].point,p=n.point;
      const dot=(a[0]-p[0])*(b[0]-p[0])+(a[1]-p[1])*(b[1]-p[1]);
      const den=distance(a,p)*distance(b,p);
      if(den && dot/den>Math.cos(165*Math.PI/180)) return true;
    }
    return false;
  });
  return {nodes,branch,curve};
}

export function bearing(a, b) {
  return Math.atan2(b[0] - a[0], b[1] - a[1]);
}

export function calibrate(a, b, meters, heading, previousNorth = -165) {
  const pixels = distance(a,b);
  if (!(pixels > 0 && Number.isFinite(meters) && meters > 0)) throw new Error('Medida inválida');
  if (heading !== null && (!Number.isFinite(heading) || heading < 0 || heading >= 360)) {
    throw new Error('Rumo inválido');
  }
  const scale=meters/pixels;
  if(scale<0.01 || scale>10) throw new Error('Escala fora do intervalo suportado');
  const north = heading === null ? previousNorth : heading + bearing(a,b)*180/Math.PI;
  return { metersPerPixel: scale, northYawDegrees: ((north + 180) % 360 + 360) % 360 - 180 };
}

// Intersections of a horizontal section with a polygon, in image coordinates.
export function horizontalSections(polygon, y) {
  const hits = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
      hits.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
  }
  hits.sort((a, b) => a - b);
  const intervals = [];
  for (let i = 0; i + 1 < hits.length; i += 2) intervals.push([hits[i], hits[i + 1]]);
  return intervals;
}

// Clip a convex triangle to horizontal bands for mesh construction.
export function sliceTriangle(triangle, bandHeight) {
  if (!(bandHeight > 0)) throw new Error('Faixa inválida');
  const min = Math.min(...triangle.map(p => p[1]));
  const max = Math.max(...triangle.map(p => p[1]));
  function clip(poly, y, keepAbove) {
    const out = [];
    for (let i=0; i<poly.length; i++) {
      const a=poly[i], b=poly[(i+1)%poly.length];
      const insideA = keepAbove ? a[1] >= y : a[1] <= y;
      const insideB = keepAbove ? b[1] >= y : b[1] <= y;
      if (insideA) out.push(a);
      if (insideA !== insideB) {
        const t=(y-a[1])/(b[1]-a[1]);
        out.push([a[0]+t*(b[0]-a[0]),y]);
      }
    }
    return out;
  }
  const bands = [];
  for (let y=Math.floor(min/bandHeight)*bandHeight; y<max; y+=bandHeight) {
    const polygon=clip(clip(triangle,y,true),y+bandHeight,false);
    if (polygon.length >= 3) bands.push(polygon);
  }
  return bands;
}
