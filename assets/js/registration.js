import {referenceCalibration} from './reference-calibration.js';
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
  // Sufficient statistics from the matched reference features. The supplied
  // geographic north remains fixed while fitting one scale and translation.
  const {sourceMean:[u,v],targetMean:[x,y],dot,cross,denominator}=referenceCalibration;
  const a=northDegrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  // Keep the reference's estimated size when a measured north changes the
  // rotation. A disagreement must remain visible instead of shrinking the plan.
  const ref=15*Math.PI/180,scale=(Math.cos(ref)*dot+Math.sin(ref)*cross)/denominator;
  if(!(scale>0)) throw new Error('Referência sem escala válida.');
  return {scale,northDegrees,x:x-scale*(c*u+s*v),y:y-scale*(-s*u+c*v)};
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
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function trianglesOf(poly) {
  const p=[...poly],result=[];
  if(p.length<3) return result;
  const signed=p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0);
  if(signed<0) p.reverse();
  let guard=0;
  while(p.length>3 && guard++<poly.length**2) {
    let found=false;
    for(let i=0;i<p.length;i++) {
      const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];
      if(cross(a,b,c)<=1e-8) continue;
      const occupied=p.some(q=>q!==a && q!==b && q!==c &&
        cross(a,b,q)>=-1e-8 && cross(b,c,q)>=-1e-8 && cross(c,a,q)>=-1e-8);
      if(!occupied) {result.push([a,b,c]);p.splice(i,1);found=true;break;}
    }
    if(!found) throw new Error('Contorno inválido para cálculo de área.');
  }
  if(p.length===3) result.push(p);
  return result;
}
function clipTriangle(subject,clip) {
  let out=subject;
  if(cross(...clip)<0) clip=[...clip].reverse();
  for(let i=0;i<3;i++) {
    const a=clip[i],b=clip[(i+1)%3],input=out;out=[];
    for(let j=0;j<input.length;j++) {
      const p=input[j],q=input[(j+1)%input.length],cp=cross(a,b,p),cq=cross(a,b,q);
      if(cp>=-1e-8) out.push(p);
      if((cp>=0)!==(cq>=0)) {
        const t=cp/(cp-cq);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);
      }
    }
  }
  return out;
}
export function intersectionArea(a,b) {
  let area=0;
  const ta=trianglesOf(a),tb=trianglesOf(b);
  for(const x of ta) for(const y of tb) {
    const cut=clipTriangle(x,y);if(cut.length>=3) area+=polygonArea(cut);
  }
  return area;
}
export function inspectPlacement(outline,transform) {
  const p=outline.map(q=>projectPlan(q,transform)),inside=intersectionArea(p,boundary);
  const assessment=assessOutline(outline,transform);
  let clearance=Infinity,critical=null;
  const nearest=(q,a,b)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy || 1)));
    return [a[0]+t*dx,a[1]+t*dy];
  };
  for(let i=0;i<p.length;i++) for(let j=0;j<boundary.length;j++) {
    const a=p[i],b=p[(i+1)%p.length],c=boundary[j],d=boundary[(j+1)%boundary.length];
    const intersects=cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0 &&
      Math.max(a[0],b[0])>=Math.min(c[0],d[0]) && Math.max(c[0],d[0])>=Math.min(a[0],b[0]) &&
      Math.max(a[1],b[1])>=Math.min(c[1],d[1]) && Math.max(c[1],d[1])>=Math.min(a[1],b[1]);
    const pairs=[[a,nearest(a,c,d)],[b,nearest(b,c,d)],[nearest(c,a,b),c],[nearest(d,a,b),d]];
    if(intersects) {
      const den=(b[0]-a[0])*(d[1]-c[1])-(b[1]-a[1])*(d[0]-c[0]);
      if(Math.abs(den)>1e-9) {
        const t=((c[0]-a[0])*(d[1]-c[1])-(c[1]-a[1])*(d[0]-c[0]))/den;
        const q=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];pairs.push([q,q]);
      }
    }
    for(const [u,v] of pairs) {
      const dist=Math.hypot(u[0]-v[0],u[1]-v[1]);
      if(dist<clearance) {clearance=dist;critical={outlineEdge:i,boundaryEdge:j,point:u};}
    }
  }
  const unit=earthMetersPerPixel,area=polygonArea(p)*unit**2,overlap=inside*unit**2;
  return {...assessment,footprintArea:area,insideArea:overlap,outsideArea:Math.max(0,area-overlap),
    freeArea:Math.max(0,earthArea-overlap),minimumClearance:clearance*unit,critical};
}
export function assessOutline(outline, transform) {
  let outside=0, samples=0, maxOutside=0,worstPoint=null;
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
      if(nearest>maxOutside) {maxOutside=nearest;worstPoint=p;}
    }
  }
  return {outside,samples,maxOutsideMeters:maxOutside*earthMetersPerPixel,worstPoint};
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
