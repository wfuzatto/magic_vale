import test from 'node:test';
import assert from 'node:assert/strict';
import {validPublishedTour,publishedGraph} from '../assets/js/published-tour.js';

function fixture() {
  return {version:3,published:true,pilot:false,estimated:false,
    mapData:{coordinateSystem:{width:100,height:100,metersPerPixel:1,cameraHeight:1.6,northYawDegrees:-180},
      paths:[],structures:[],rides:[],places:[]},
    stations:[{id:1,pixel:[10,10],z:1.6,file:'panoramas/estacao-0001.png',neighbors:[2],visibleMarkers:[{id:2,point:[12,10],z:0}]},
      {id:2,pixel:[20,10],z:1.6,file:'panoramas/estacao-0002.png',neighbors:[1],visibleMarkers:[]}],
    routes:{'0:1':[[10,10,0],[20,10,0]],'1:0':[[20,10,0],[10,10,0]]}};
}
test('only complete local production tours can be published',()=>{
  const m=fixture();assert.equal(validPublishedTour(m),true);
  assert.deepEqual(publishedGraph(m).nodes[0].neighbors,[1]);
  for(const change of [x=>x.pilot=true,x=>x.estimated=true,x=>x.stations[0].file='../private.png',
    x=>x.stations[1].neighbors=[],x=>delete x.routes['0:1'],x=>x.stations[0].visibleMarkers[0].id=9]) {
    const x=fixture();change(x);assert.equal(validPublishedTour(x),false);
  }
});
