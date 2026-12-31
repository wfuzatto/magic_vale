import test from 'node:test';
import assert from 'node:assert/strict';
import {validLighting} from '../assets/js/review-data.js';
import {sunDirection} from '../assets/js/technical-scene.js';

test('sun azimuth follows geographic north and altitude',()=>{
  const close=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-8));
  const c=Math.SQRT1_2;
  close(sunDirection(-180,{azimuth:0,altitude:45}),[0,c,-c]);
  close(sunDirection(-180,{azimuth:90,altitude:45}),[c,c,0]);
  assert.equal(validLighting({azimuth:360,altitude:45}),false);
  assert.equal(validLighting({azimuth:0,altitude:0}),false);
  assert.equal(validLighting({azimuth:0,altitude:45}),true);
});
