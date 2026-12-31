import {boundary,earthArea,polygonArea,earthMetersPerPixel} from './registration.js';
import {horizontalSections} from './graph.js';

// Measurements refer to the unrotated 1612 × 831 capture. The graphic bar
// length is the approximate reading supplied with the project specification.
export function captureDiagnostics() {
  const perimeter=boundary.reduce((s,p,i)=>{const q=boundary[(i+1)%boundary.length];return s+Math.hypot(p[0]-q[0],p[1]-q[1]);},0);
  const area=polygonArea(boundary),reportedPerimeter=892.95,barScale=60/191;
  const rows=[['Barra gráfica',barScale],['Perímetro',reportedPerimeter/perimeter],['Área',earthMetersPerPixel]]
    .map(([method,scale])=>({method,scale,perimeter:perimeter*scale,area:area*scale**2,
      perimeterDifferencePercent:100*(perimeter*scale/reportedPerimeter-1),areaDifferencePercent:100*(area*scale**2/earthArea-1)}));
  return {perimeterPixels:perimeter,areaPixels:area,reportedPerimeter,reportedArea:earthArea,rows,
    section500:horizontalSections(boundary,500)};
}
