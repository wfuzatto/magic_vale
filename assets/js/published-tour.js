import * as THREE from '../vendor/three.module.js';

// Only production manifests and local, predictable image paths are accepted.
export function validPublishedTour(m) {
  const finite=Number.isFinite,point=p=>Array.isArray(p) && p.length===2 && p.every(finite);
  if(!m || m.version!==3 || m.published!==true || m.pilot!==false || m.estimated!==false ||
    !m.mapData?.coordinateSystem || !Array.isArray(m.stations) || !m.stations.length || !m.routes) return false;
  const s=m.mapData.coordinateSystem;
  if(!(s.width>0 && s.height>0 && s.metersPerPixel>0 && s.cameraHeight===1.6 && finite(s.northYawDegrees)) ||
    !Array.isArray(m.mapData.paths) || !Array.isArray(m.mapData.structures) || !Array.isArray(m.mapData.rides) ||
    !Array.isArray(m.mapData.places)) return false;
  const ids=new Set(m.stations.map(n=>n.id));
  if(ids.size!==m.stations.length || !Array.from({length:ids.size},(_,i)=>i+1).every(id=>ids.has(id))) return false;
  const byId=new Map(m.stations.map(n=>[n.id,n]));
  return m.stations.every(n=>Number.isInteger(n.id) && n.id>=1 && point(n.pixel) && finite(n.z) &&
    n.pixel[0]>=0 && n.pixel[0]<s.width && n.pixel[1]>=0 && n.pixel[1]<s.height &&
    typeof n.file==='string' && /^panoramas\/estacao-\d+\.png$/.test(n.file) &&
    Array.isArray(n.neighbors) && n.neighbors.every(id=>id!==n.id && ids.has(id) &&
      byId.get(id).neighbors?.includes(n.id) && validRoute(m.routes[(n.id-1)+':'+(id-1)],n,byId.get(id))) && Array.isArray(n.visibleMarkers) &&
    n.visibleMarkers.every(v=>point(v.point) && finite(v.z) && n.neighbors.includes(v.id)));
}
function validRoute(route,a,b) {
  if(!Array.isArray(route) || route.length<2 || !route.every(p=>Array.isArray(p) && p.length===3 && p.every(Number.isFinite))) return false;
  const matches=(p,n)=>Math.hypot(p[0]-n.pixel[0],p[1]-n.pixel[1])<1e-4;
  return matches(route[0],a) && matches(route.at(-1),b);
}
export function publishedGraph(manifest) {
  const nodes=manifest.stations.map(n=>({id:n.id-1,point:n.pixel,floorZ:n.z-manifest.mapData.coordinateSystem.cameraHeight,
    visits:n.visits || [],neighbors:n.neighbors.map(id=>id-1)}));
  // Exported production IDs are consecutive so that map and station indices agree.
  nodes.sort((a,b)=>a.id-b.id);
  return {nodes,routes:manifest.routes,edges:nodes.flatMap(n=>n.neighbors.filter(id=>id>n.id).map(id=>[n.id,id]))};
}

export function createPublishedScene(container,manifest,onMove) {
  const {width,height,metersPerPixel:scale,cameraHeight}=manifest.mapData.coordinateSystem;
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;
  container.append(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x263c38);
  const camera=new THREE.PerspectiveCamera(72,1,0.08,1000),mapCamera=camera.clone();
  const material=new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{panorama:{value:null}},
    vertexShader:`varying vec3 direction; void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`uniform sampler2D panorama; varying vec3 direction;
      void main(){vec3 d=normalize(direction);float u=atan(d.x,d.z)/6.28318530718+0.5;
        float v=asin(clamp(d.y,-1.0,1.0))/3.14159265359+0.5;
        gl_FragColor=texture2D(panorama,vec2(u,v));
        #include <colorspace_fragment>
      }`});
  const sphere=new THREE.SphereGeometry(500,48,24);scene.add(new THREE.Mesh(sphere,material));
  const loader=new THREE.TextureLoader(),stations=manifest.stations;
  let current=null,texture=null,request=0,disposed=false,frame=0,yaw=0,pitch=0,loaded=false;
  const world=([u,v],z)=>new THREE.Vector3((u-width/2)*scale,z,(v-height/2)*scale);
  function render() {
    if(disposed || frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;camera.rotation.order='YXZ';camera.rotation.y=yaw-Math.PI;camera.rotation.x=pitch;
      mapCamera.rotation.copy(camera.rotation);mapCamera.updateMatrixWorld(true);
      if(loaded) renderer.render(scene,camera);onMove?.(yaw,pitch);
    });
  }
  function resize() {
    const w=container.clientWidth,h=container.clientHeight;if(!w || !h) return;
    renderer.setSize(w,h);camera.aspect=mapCamera.aspect=w/h;
    camera.updateProjectionMatrix();mapCamera.updateProjectionMatrix();render();
  }
  function move(point,direction=yaw,tilt=0,floorZ=0) {
    const n=stations.find(s=>Math.hypot(s.pixel[0]-point[0],s.pixel[1]-point[1])<1e-4 && Math.abs(s.z-cameraHeight-floorZ)<1e-4);
    if(!n) return;
    yaw=direction;pitch=Math.max(-Math.PI/2+0.001,Math.min(Math.PI/2-0.001,tilt));
    mapCamera.position.copy(world(point,floorZ+cameraHeight));
    if(current?.id!==n.id) {
      current=n;loaded=false;const token=++request;
      if(texture) {texture.dispose();texture=null;material.uniforms.panorama.value=null;}
      loader.load(new URL(n.file,new URL('assets/tour/',document.baseURI)).href,t=>{
        if(disposed || token!==request) {t.dispose();return;}
        t.colorSpace=THREE.SRGBColorSpace;t.wrapS=THREE.RepeatWrapping;texture=t;
        material.uniforms.panorama.value=t;loaded=true;render();
      },undefined,()=>{
        if(!disposed && token===request) container.dispatchEvent(new CustomEvent('tourerror',{bubbles:true,detail:n.file}));
      });
    }
    render();
  }
  function look(dx,dy) {yaw+=dx;pitch=Math.max(-Math.PI/2+0.001,Math.min(Math.PI/2-0.001,pitch+dy));render();}
  function project(point,z=0.45) {
    const v=world(point,z).project(mapCamera);
    return {x:(v.x+1)/2*container.clientWidth,y:(1-v.y)/2*container.clientHeight,
      visible:loaded && v.z>-1 && v.z<1 && Math.abs(v.x)<0.95 && Math.abs(v.y)<0.9};
  }
  function canSee(point,z) {
    return loaded && !!current?.visibleMarkers.some(v=>Math.hypot(v.point[0]-point[0],v.point[1]-point[1])<1e-4 && Math.abs(v.z+0.45-z)<1e-4);
  }
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  return {move,look,resize,project,canSee,canvas:renderer.domElement,get yaw(){return yaw;},get pitch(){return pitch;},
    dispose(){disposed=true;request++;observer.disconnect();cancelAnimationFrame(frame);texture?.dispose();sphere.dispose();material.dispose();renderer.dispose();renderer.domElement.remove();}};
}
