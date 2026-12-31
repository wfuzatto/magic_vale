// Coordinates are pixels in the original Google Earth capture.
export const boundary = [[22,196],[175,119],[542,64],[996,458],[962,736],
  [639,423],[361,505],[236,674],[200,665],[61,427]];
export const earthArea = 32691.45;
export function polygonArea(points) {
  return Math.abs(points.reduce((sum,p,i)=>{
    const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];
  },0))/2;
}
export const earthMetersPerPixel = Math.sqrt(earthArea / polygonArea(boundary));
export function projectPlan([x,y], transform) {
  const a=transform.northDegrees*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  return [transform.x+transform.scale*(c*x+s*y),transform.y+transform.scale*(-s*x+c*y)];
}
export function unprojectPlan([x,y], transform) {
  const a=transform.northDegrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const u=(x-transform.x)/transform.scale,v=(y-transform.y)/transform.scale;
  return [c*u-s*v,s*u+c*v];
}
export function defaultRegistration(northDegrees=15) {
  const ratio=1090/1612;
  return fitNorth([[370,435],[638,467],[941,613]],
    [[198,279],[382,255],[613,303]].map(([x,y])=>[x/ratio,y/ratio]),northDegrees);
}
// Least squares with a fixed north direction and a uniform scale.
export function fitNorth(source, target, northDegrees=15) {
  if(source.length!==target.length || source.length<2) throw new Error('Pontos insuficientes');
  const centroid=points=>points.reduce((a,p)=>[a[0]+p[0]/points.length,a[1]+p[1]/points.length],[0,0]);
  const a=centroid(source), b=centroid(target), angle=northDegrees*Math.PI/180;
  const c=Math.cos(angle), s=Math.sin(angle);
  let numerator=0,denominator=0;
  source.forEach(([x,y],i)=>{
    const u=x-a[0],v=y-a[1], tx=target[i][0]-b[0],ty=target[i][1]-b[1];
    numerator+=(c*u+s*v)*tx+(-s*u+c*v)*ty;denominator+=u*u+v*v;
  });
  if(!denominator || numerator<=0) throw new Error('Ajuste inválido');
  const scale=numerator/denominator;
  return {scale,northDegrees,x:b[0]-scale*(c*a[0]+s*a[1]),y:b[1]-scale*(-s*a[0]+c*a[1])};
}
export function pointInside(point, polygon) {
  const [x,y]=point;let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i],b=polygon[j];
    if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  }
  return inside;
}
export function assessOutline(outline, transform) {
  let outside=0, samples=0, maxOutside=0;
  for(let i=0;i<outline.length;i++) {
    const a=projectPlan(outline[i],transform), b=projectPlan(outline[(i+1)%outline.length],transform);
    const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2));
    for(let j=0;j<steps;j++) {
      const p=[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps];
      samples++;
      if(pointInside(p,boundary)) continue;
      outside++;
      let nearest=Infinity;
      for(let k=0;k<boundary.length;k++) {
        const u=boundary[k],v=boundary[(k+1)%boundary.length],dx=v[0]-u[0],dy=v[1]-u[1];
        const t=Math.max(0,Math.min(1,((p[0]-u[0])*dx+(p[1]-u[1])*dy)/(dx*dx+dy*dy)));
        nearest=Math.min(nearest,Math.hypot(p[0]-u[0]-t*dx,p[1]-u[1]-t*dy));
      }
      maxOutside=Math.max(maxOutside,nearest);
    }
  }
  return {outside,samples,maxOutsideMeters:maxOutside*earthMetersPerPixel};
}

function crosses(a,b,c,d) {
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  return cross(a,b,c)*cross(a,b,d)<-1e-8 && cross(c,d,a)*cross(c,d,b)<-1e-8;
}
export function outlineFits(outline, transform) {
  const points=outline.map(p=>projectPlan(p,transform));
  if(!points.every(p=>pointInside(p,boundary))) return false;
  for(let i=0;i<points.length;i++) for(let j=0;j<boundary.length;j++) {
    if(crosses(points[i],points[(i+1)%points.length],boundary[j],boundary[(j+1)%boundary.length])) return false;
  }
  return true;
}
// Search for a large uniform placement with the north direction fixed.
// The result is a geometric estimate, bounded by the traced outlines.
export function fitWithinBoundary(outline, northDegrees, preferred) {
  const rotated=outline.map(p=>projectPlan(p,{x:0,y:0,scale:1,northDegrees}));
  const bounds=p=>({minX:Math.min(...p.map(q=>q[0])),maxX:Math.max(...p.map(q=>q[0])),
    minY:Math.min(...p.map(q=>q[1])),maxY:Math.max(...p.map(q=>q[1]))});
  const a=bounds(rotated), b=bounds(boundary);
  let lo=0,hi=Math.min((b.maxX-b.minX)/(a.maxX-a.minX),(b.maxY-b.minY)/(a.maxY-a.minY)),best=null;
  function search(scale,step,center=null,radius=0) {
    const xmin=Math.ceil(b.minX-a.minX*scale+0.01),xmax=Math.floor(b.maxX-a.maxX*scale-0.01);
    const ymin=Math.ceil(b.minY-a.minY*scale+0.01),ymax=Math.floor(b.maxY-a.maxY*scale-0.01);
    if(xmin>xmax || ymin>ymax) return null;
    let found=null, score=Infinity;
    const test=(x,y)=>{
      if(x<xmin || x>xmax || y<ymin || y>ymax) return;
      const s=(x-preferred.x)**2+(y-preferred.y)**2;
      if(s>=score) return;
      const t={x,y,scale,northDegrees};
      if(outlineFits(outline,t)) {found=t;score=s;}
    };
    if(center) {
      for(let y=center.y-radius;y<=center.y+radius;y+=step)
        for(let x=center.x-radius;x<=center.x+radius;x+=step) test(x,y);
    } else {
      for(let y=ymin;y<=ymax;y+=step) for(let x=xmin;x<=xmax;x+=step) test(x,y);
    }
    return found;
  }
  for(let i=0;i<12;i++) {
    const mid=(lo+hi)/2;
    let candidate=search(mid,16);
    if(!candidate) candidate=search(mid,4);
    if(candidate) {lo=mid;best=candidate;} else hi=mid;
  }
  if(!best) throw new Error('Não foi possível encaixar o contorno');
  for(let i=0;i<4;i++) {
    const mid=(lo+hi)/2, candidate=search(mid,1,best,12);
    if(candidate) {lo=mid;best=candidate;} else hi=mid;
  }
  return best;
}
