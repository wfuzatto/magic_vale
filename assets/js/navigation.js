import {pointInside} from './registration.js';

function side(a,b,c) {return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function segmentDistance(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
// Conservative screen for a marker's short ground segment. A 3D ray test
// additionally checks the approved scene when it is available.
export function blockedMarker(a,b,structures=[],rides=[]) {
  for(const s of structures) {
    const ring=s.polygon;
    if(pointInside(a,ring) || pointInside(b,ring)) return true;
    for(let i=0;i<ring.length;i++) {
      const c=ring[i],d=ring[(i+1)%ring.length];
      if(side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0 ||
        Math.min(segmentDistance(c,a,b),segmentDistance(d,a,b),segmentDistance(a,c,d),segmentDistance(b,c,d))<1e-7) return true;
    }
  }
  return rides.some(r=>segmentDistance(r.center,a,b)<=r.radius);
}
