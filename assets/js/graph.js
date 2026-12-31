export function distance(a, b, scale = 1) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]) * scale;
}

export function samplePath(points, scale, spacing) {
  if (!(scale > 0 && spacing > 0) || points.length < 2) throw new Error('Percurso inválido');
  const out = [{ point: [...points[0]], offset: 0 }];
  let walked = 0, next = spacing;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = distance(a, b, scale);
    if (!length) continue;
    while (next <= walked + length + 1e-8) {
      const t = Math.min(1, (next - walked) / length);
      out.push({ point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], offset: next });
      next += spacing;
    }
    walked += length;
  }
  const end = points[points.length - 1];
  if (distance(out[out.length - 1].point, end, scale) > 1e-6) out.push({ point: [...end], offset: walked });
  return out;
}

export function buildGraph(paths, scale, spacing) {
  const nodes = [], edges = [], index = new Map();
  function nodeAt(point) {
    const key = point.map(v => v.toFixed(5)).join(',');
    if (!index.has(key)) {
      index.set(key, nodes.length);
      nodes.push({ id: nodes.length, point, neighbors: [] });
    }
    return index.get(key);
  }
  for (const path of paths) {
    // Split at shared original vertices so every junction remains reachable.
    const cuts = new Set([0, path.points.length - 1]);
    path.points.forEach((p, i) => {
      if (paths.some(other => other !== path && other.points.some(q => distance(p, q) < 1e-6))) cuts.add(i);
    });
    const stops = [...cuts].sort((a, b) => a - b);
    for (let s = 1; s < stops.length; s++) {
      const samples = samplePath(path.points.slice(stops[s - 1], stops[s] + 1), scale, spacing);
      let previous = nodeAt(samples[0].point);
      for (const sample of samples.slice(1)) {
        const id = nodeAt(sample.point);
        if (id !== previous && !nodes[previous].neighbors.includes(id)) {
          nodes[previous].neighbors.push(id);
          nodes[id].neighbors.push(previous);
          edges.push([previous, id]);
        }
        previous = id;
      }
    }
  }
  return { nodes, edges };
}

export function nearestNode(nodes, point) {
  return nodes.reduce((best, n) => distance(n.point, point) < distance(best.point, point) ? n : best);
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
