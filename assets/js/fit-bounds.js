import {boundary,projectPlan,pointInside} from './registration.js';

const EPS=1e-8;
function bounds(points) {
  return [Math.min(...points.map(p=>p[0])),Math.max(...points.map(p=>p[0])),
    Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[1]))];
}
function edgeDistance(p,a,b) {
  const x=b[0]-a[0],y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y || 1)));
  return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y);
}
function signedDistance(p,poly) {
  let d=Infinity;
  for(let i=0;i<poly.length;i++) d=Math.min(d,edgeDistance(p,poly[i],poly[(i+1)%poly.length]));
  return pointInside(p,poly)?d:-d;
}
// Check each interval between boundary intersections, including concave corners.
export function containsOutline(points,container) {
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  for(let i=0;i<points.length;i++) {
    const a=points[i],b=points[(i+1)%points.length],r=sub(b,a),ts=[0,1],rr=r[0]**2+r[1]**2;
    if(signedDistance(a,container)<-EPS) return false;
    for(let j=0;j<container.length;j++) {
      const c=container[j],d=container[(j+1)%container.length],s=sub(d,c),q=sub(c,a),den=cross(r,s);
      if(Math.abs(den)>EPS) {
        const t=cross(q,s)/den,u=cross(q,r)/den;
        if(t>0 && t<1 && u>=-EPS && u<=1+EPS) ts.push(t);
      } else if(rr && Math.abs(cross(q,r))<EPS) {
        for(const p of [c,d]) {const t=((p[0]-a[0])*r[0]+(p[1]-a[1])*r[1])/rr;if(t>0 && t<1) ts.push(t);}
      }
    }
    ts.sort((x,y)=>x-y);
    for(let j=1;j<ts.length;j++) {
      const t=(ts[j-1]+ts[j])/2;
      if(signedDistance([a[0]+t*r[0],a[1]+t*r[1]],container)<-EPS) return false;
    }
  }
  return true;
}
class Heap {
  constructor(){this.a=[];}
  better(a,b){return a.hi>b.hi || a.hi===b.hi && a.size<b.size;}
  push(v){const a=this.a;let i=a.length;a.push(v);while(i){const p=(i-1)>>1;if(!this.better(v,a[p])) break;a[i]=a[p];i=p;}a[i]=v;}
  pop(){const a=this.a,top=a[0],v=a.pop();if(a.length){let i=0;while(2*i+1<a.length){let c=2*i+1;if(c+1<a.length && this.better(a[c+1],a[c])) c++;if(!this.better(a[c],v)) break;a[i]=a[c];i=c;}a[i]=v;}return top;}
  get top(){return this.a[0];}
}
// Branch-and-bound over translation and uniform scale. Signed distance is
// 1-Lipschitz, so a sample farther outside than its possible movement rules
// out the entire box. No monotonicity assumption about concave shapes is used.
export function boundUniformFit(outline,northDegrees,seed,{container=boundary,tolerance=0.00001,maxNodes=30000}={}) {
  if(!(tolerance>0 && maxNodes>0 && seed.scale>0)) throw new Error('Parâmetros inválidos.');
  const rotated=outline.map(p=>projectPlan(p,{x:0,y:0,scale:1,northDegrees}));
  const rb=bounds(rotated),cx=(rb[0]+rb[1])/2,cy=(rb[2]+rb[3])/2;
  const shape=rotated.map(([x,y])=>[x-cx,y-cy]),a=bounds(shape),b=bounds(container);
  const placed=t=>shape.map(([x,y])=>[t.x+t.scale*x,t.y+t.scale*y]);
  let best={x:seed.x+seed.scale*cx,y:seed.y+seed.scale*cy,scale:seed.scale};
  if(!containsOutline(placed(best),container)) throw new Error('Encaixe inicial inválido.');
  const upper=Math.min((b[1]-b[0])/(a[1]-a[0]),(b[3]-b[2])/(a[3]-a[2]));
  if(!Number.isFinite(upper) || upper+EPS<best.scale) throw new Error('Limites inválidos.');
  const samples=[];
  for(let i=0;i<shape.length;i++) {
    const p=shape[i],q=shape[(i+1)%shape.length],n=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/8));
    for(let j=0;j<n;j++) {const x=p[0]+(q[0]-p[0])*j/n,y=p[1]+(q[1]-p[1])*j/n;samples.push([x,y,Math.hypot(x,y)]);}
  }
  const radius=Math.max(...samples.map(p=>p[2])),heap=new Heap();let visited=0,closed=best.scale;
  function enqueue(lo,hi,x0,x1,y0,y1) {
    x0=Math.max(x0,Math.min(b[0]-lo*a[0],b[0]-hi*a[0]));x1=Math.min(x1,Math.max(b[1]-lo*a[1],b[1]-hi*a[1]));
    y0=Math.max(y0,Math.min(b[2]-lo*a[2],b[2]-hi*a[2]));y1=Math.min(y1,Math.max(b[3]-lo*a[3],b[3]-hi*a[3]));
    if(x0>x1 || y0>y1 || hi<best.scale) return;
    const size=Math.max(x1-x0,y1-y0,(hi-lo)*radius);
    heap.push({lo,hi,x0,x1,y0,y1,size});
  }
  enqueue(best.scale,upper,-Infinity,Infinity,-Infinity,Infinity);
  while(heap.top && heap.top.hi>best.scale+tolerance && visited<maxNodes) {
    const box=heap.pop();visited++;
    const {lo,hi,x0,x1,y0,y1}=box,x=(x0+x1)/2,y=(y0+y1)/2,s=(lo+hi)/2;
    const hx=(x1-x0)/2,hy=(y1-y0)/2,hs=(hi-lo)/2,move=Math.hypot(hx,hy);
    let impossible=false,centerInside=true;
    for(const [u,v,r] of samples) {
      const d=signedDistance([x+s*u,y+s*v],container);
      if(d< -EPS) centerInside=false;
      if(d< -(move+r*hs+EPS)) {impossible=true;break;}
    }
    if(impossible) continue;
    if(centerInside && s>best.scale && containsOutline(placed({x,y,scale:s}),container)) best={x,y,scale:s};
    if(hi<=best.scale+tolerance || box.size<1e-9) {closed=Math.max(closed,hi);continue;}
    if((hi-lo)*radius>=Math.max(x1-x0,y1-y0)) {
      enqueue(lo,s,x0,x1,y0,y1);enqueue(s,hi,x0,x1,y0,y1);
    } else if(x1-x0>=y1-y0) {
      enqueue(lo,hi,x0,x,y0,y1);enqueue(lo,hi,x,x1,y0,y1);
    } else {enqueue(lo,hi,x0,x1,y0,y);enqueue(lo,hi,x0,x1,y,y1);}
  }
  const upperScale=Math.max(best.scale,closed,heap.top?.hi || 0);
  return {transform:{x:best.x-best.scale*cx,y:best.y-best.scale*cy,scale:best.scale,northDegrees},
    upperScale,gap:upperScale-best.scale,tolerance,visited,withinTolerance:upperScale-best.scale<=tolerance+EPS};
}

// Candidate translations at a fixed scale. The grid proposes alternatives,
// while full edge containment validates every returned placement.
export function placementAlternatives(outline,transform,{container=boundary,steps=40,limit=4}={}) {
  const {scale,northDegrees}=transform;
  if(!(scale>0 && Number.isFinite(northDegrees) && Number.isInteger(steps) && steps>=2 && steps<=100 && limit>=1))
    throw new Error('Parâmetros inválidos.');
  const shape=outline.map(p=>projectPlan(p,{x:0,y:0,scale,northDegrees}));
  const a=bounds(shape),b=bounds(container),x0=b[0]-a[0],x1=b[1]-a[1],y0=b[2]-a[2],y1=b[3]-a[3];
  if(x0>x1 || y0>y1) return [];
  const candidates=[];
  const add=(x,y)=>{
    if(!Number.isFinite(x) || !Number.isFinite(y) || candidates.some(p=>Math.hypot(p.x-x,p.y-y)<EPS)) return;
    const t={x,y,scale,northDegrees};
    if(containsOutline(shape.map(([u,v])=>[x+u,y+v]),container)) candidates.push(t);
  };
  add(transform.x,transform.y);
  for(let i=0;i<=steps;i++) for(let j=0;j<=steps;j++) add(x0+(x1-x0)*i/steps,y0+(y1-y0)*j/steps);
  const chosen=[];
  if(candidates.length) chosen.push(candidates.shift());
  while(chosen.length<limit && candidates.length) {
    let best=-1,score=-1;
    for(let i=0;i<candidates.length;i++) {
      const d=Math.min(...chosen.map(p=>Math.hypot(p.x-candidates[i].x,p.y-candidates[i].y)));
      if(d>score) {score=d;best=i;}
    }
    if(score<EPS) break;
    chosen.push(candidates.splice(best,1)[0]);
  }
  return chosen;
}
