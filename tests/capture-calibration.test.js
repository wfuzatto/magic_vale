import test from 'node:test';
import assert from 'node:assert/strict';
import {captureDiagnostics} from '../assets/js/capture-calibration.js';

test('capture diagnostics retain independent scale estimates and the inlet',()=>{
  const d=captureDiagnostics(),[bar,perimeter,area]=d.rows;
  assert.ok(Math.abs(d.perimeterPixels-2920.4)<0.02);
  assert.equal(d.areaPixels,346128.5);
  assert.ok(Math.abs(bar.scale-60/191)<1e-10 && bar.areaDifferencePercent>4);
  assert.ok(Math.abs(perimeter.perimeter-892.95)<1e-7);
  assert.ok(Math.abs(area.area-32691.45)<1e-7);
  assert.equal(d.section500.length,2);assert.ok(d.section500[0][1]<d.section500[1][0]);
});
