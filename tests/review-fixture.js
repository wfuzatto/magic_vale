// Browser-only synthetic review for exercising the approval workflow in QA.
// These meshes and approvals are never included in the production package.
export async function seedReview() {
  const base=new URL('./',location.href);
  const asset=p=>new URL(p,base).href;
  const {featuresOf,contextKey,stationPlan,sourceFingerprint}=await import(asset('assets/js/review-data.js'));
  const {fitWithinBoundary,defaultRegistration,earthMetersPerPixel}=await import(asset('assets/js/registration.js'));
  const {readRegistration}=await import(asset('assets/js/overlay.js'));
  const THREE=await import(asset('assets/vendor/three.module.js'));
  const get=async p=>(await fetch(asset('assets/data/'+p))).json();
  const data=await get('park-original.json');
  data.surfaces=await get('surfaces-original.json');data.roadOutline=await get('access-original.json');
  const outline=await get('plan-outline.json');
  const transform=fitWithinBoundary(outline,15,defaultRegistration());
  localStorage.setItem('magic-vale-registration-v1',JSON.stringify(transform));
  const scale=transform.scale*earthMetersPerPixel;
  localStorage.setItem('magic-vale-calibration-v1-original',JSON.stringify({metersPerPixel:scale,northYawDegrees:-180}));
  data.coordinateSystem.metersPerPixel=scale;
  const features=featuresOf(data),items={};
  for(const f of features) {
    const r={approved:true,notes:'Dados sintéticos de teste automatizado.'};
    if(f.kind==='ambiente') {
      const c=document.createElement('canvas');c.width=2;c.height=1;r.image=c.toDataURL('image/png');r.imageWidth=2;r.imageHeight=1;
    } else if(f.kind==='caminho') {
      r.width=2;r.elevations=f.points.map(()=>0);
      const b=f.bounds;r.outline=[[b.minU-1,b.minV-1],[b.maxU+1,b.minV-1],[b.maxU+1,b.maxV+1],[b.minU-1,b.maxV+1]];
      r.mesh={vertices:r.outline.map(p=>[...p,0]),triangles:[[0,1,2],[0,2,3]],color:'#777777'};
    } else {
      let vertices=[[1,1,0],[2,1,0],[1,2,0]],triangles=[[0,1,2]];
      if(f.shape==='polygon' || f.shape==='symbol' || f.shape==='line') {
        let source=f.rings || [f.points];
        if(f.shape!=='polygon') {
          const b=f.bounds,rect=[[b.minU,b.minV],[b.maxU,b.minV],[b.maxU,b.maxV],[b.minU,b.maxV]];
          r.outline=rect;source=[rect];
        }
        const rings=source.map(ring=>ring.map(([x,y])=>new THREE.Vector2(x,y)));
        triangles=THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1));
        vertices=rings.flat().map(p=>[p.x,p.y,0]);
      }
      r.mesh={vertices,triangles,color:'#777777'};
    }
    items[f.id]=r;
  }
  const settings={bandMeters:1,toleranceMeters:2,scaleEvidence:'Referência sintética de QA',
    lighting:{azimuth:90,altitude:45},registration:readRegistration()};
  const key=contextKey(data,features,{...settings,outline,cuts:await get('plan-cuts.json'),sources:await sourceFingerprint()});
  const state={version:1,...settings,items,itemContext:key,
    approvals:{overlap:key,sections:key,flat:key,coverage:key,lighting:key,exceptions:stationPlan(key,features,items,data.coordinateSystem,settings.toleranceMeters).key}};
  delete state.registration;
  await new Promise((resolve,reject)=>{
    const r=indexedDB.open('magic-vale-review',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('reviews');
    r.onerror=()=>reject(r.error);
    r.onsuccess=()=>{
      const db=r.result,tx=db.transaction('reviews','readwrite');
      tx.objectStore('reviews').put(state,'review-original');
      tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
    };
  });
}
