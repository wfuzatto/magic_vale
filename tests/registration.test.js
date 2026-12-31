import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {boundary,polygonArea,earthMetersPerPixel,projectPlan,fitNorth,pointInside,defaultRegistration,
  assessOutline,outlineFits,fitWithinBoundary} from '../assets/js/registration.js';
import {referenceCalibration} from '../assets/js/reference-calibration.js';
import {createHash} from 'node:crypto';

const outline=JSON.parse(await readFile(new URL('../assets/data/plan-outline.json',import.meta.url)));
test('escala do terreno corresponde à área informada',()=>{
  assert.ok(Math.abs(polygonArea(boundary)*earthMetersPerPixel**2-32691.45)<1e-7);
  assert.equal(pointInside([639,500],boundary),false);
});
test('ajuste conserva escala uniforme e norte',()=>{
  const t={x:25,y:50,scale:0.8,northDegrees:15}, p=[[0,0],[100,0],[0,100]];
  const fit=fitNorth(p,p.map(v=>projectPlan(v,t)),15);
  for(const key of Object.keys(t)) assert.ok(Math.abs(fit[key]-t[key])<1e-8);
  assert.throws(()=>fitNorth([[1,1],[1,1]],[[0,0],[1,1]]));
});
test('referência corrigida usa registro da captura e norte fixo',async()=>{
  const report=JSON.parse(await readFile(new URL('../assets/data/reference-registration.json',import.meta.url)));
  const t=defaultRegistration();
  for(const k of ['x','y','scale','northDegrees']) assert.ok(Math.abs(t[k]-report.transform[k])<1e-8);
  assert.ok(report.plan.inliers>100 && report.plan.errors.rmse<3);
  assert.ok(Math.abs(referenceCalibration.referenceScale-2/3)<0.001);
  assert.equal(defaultRegistration(12).northDegrees,12);
  for(const [name,hash] of Object.entries(report.sha256)) {
    const bytes=await readFile(new URL('../assets/images/'+name,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  }
});
test('encaixe preserva contorno completo dentro da concavidade',()=>{
  const preferred=fitNorth([[370,435],[638,467],[941,613]],[[198,279],[382,255],[613,303]],15);
  assert.equal(outlineFits(outline,preferred),false);
  const fit=fitWithinBoundary(outline,15,preferred);
  assert.equal(fit.northDegrees,15);
  assert.equal(outlineFits(outline,fit),true);
  assert.equal(assessOutline(outline,fit).outside,0);
  assert.ok(fit.scale>0);
});
