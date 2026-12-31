// View coordinates are canvas pixels. World coordinates are Earth capture pixels.
export function fitViewport(points,width,height,padding=24) {
  if(!points.length || width<=2*padding || height<=2*padding) throw new Error('Vista inválida.');
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const scale=Math.min((width-2*padding)/Math.max(right-left,1),(height-2*padding)/Math.max(bottom-top,1));
  return {scale,ox:(width-scale*(left+right))/2,oy:(height-scale*(top+bottom))/2};
}
export const screenToWorld=([x,y],v)=>[(x-v.ox)/v.scale,(y-v.oy)/v.scale];
export const worldToScreen=([x,y],v)=>[x*v.scale+v.ox,y*v.scale+v.oy];
