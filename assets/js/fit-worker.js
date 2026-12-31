import {fitWithinBoundary} from './registration.js';
import {boundUniformFit,placementAlternatives} from './fit-bounds.js';

self.onmessage=({data})=>{
  try {
    if(data.mode==='alternatives') {self.postMessage({alternatives:placementAlternatives(data.outline,data.transform)});return;}
    const seed=fitWithinBoundary(data.outline,data.northDegrees,data.preferred);
    self.postMessage({result:boundUniformFit(data.outline,data.northDegrees,seed)});
  } catch(e) {self.postMessage({error:e.message});}
};
