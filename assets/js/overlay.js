import {boundary, defaultRegistration, earthMetersPerPixel, unprojectPlan} from './registration.js';

export function readRegistration() {
  let north=15;
  try {
    const calibration=JSON.parse(localStorage.getItem('magic-vale-calibration-v1'));
    if(Number.isFinite(calibration?.northYawDegrees)) north=180+calibration.northYawDegrees;
  } catch {}
  let result=defaultRegistration(north);
  try {
    const saved=JSON.parse(localStorage.getItem('magic-vale-registration-v1'));
    if(saved && [saved.x,saved.y,saved.scale,saved.northDegrees].every(Number.isFinite) &&
      saved.scale>0 && Math.abs(saved.northDegrees-north)<0.01) result=saved;
  } catch {}
  return result;
}
export function registrationScale(transform) {
  return transform.scale*earthMetersPerPixel;
}
export function drawOverlay(ctx,earth,cutout,transform) {
  const angle=transform.northDegrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const {x,y,scale}=transform;
  ctx.save();
  // Inverse of the plan-to-Earth transform keeps the plan north-up.
  ctx.save();ctx.transform(c/scale,s/scale,-s/scale,c/scale,(-c*x+s*y)/scale,(-s*x-c*y)/scale);
  // Exclude the Google Earth side panel and bottom toolbar from the map.
  ctx.beginPath();ctx.moveTo(55,10);ctx.lineTo(1235,10);ctx.lineTo(1235,805);
  ctx.lineTo(0,805);ctx.lineTo(0,100);ctx.lineTo(55,100);ctx.closePath();ctx.clip();
  ctx.drawImage(earth,0,0);ctx.restore();
  ctx.globalAlpha=0.68;ctx.drawImage(cutout,0,0);ctx.globalAlpha=1;
  ctx.strokeStyle='#ffd22e';ctx.lineWidth=3;
  ctx.beginPath();boundary.map(p=>unprojectPlan(p,transform)).forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v));
  ctx.closePath();ctx.stroke();
  ctx.restore();
}
export async function loadOverlay() {
  const load=url=>new Promise((resolve,reject)=>{
    const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=url;
  });
  const [earth,cutout]=await Promise.all([load('assets/images/terreno-google-earth.png'),
    load('assets/images/planta-sobreposicao.png')]);
  return {earth,cutout};
}
