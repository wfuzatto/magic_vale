import * as THREE from '../vendor/three.module.js';
import {validMesh,validLighting} from './review-data.js';
import {sectionMesh} from './section-mesh.js';

export function sunDirection(northYawDegrees,lighting) {
  const theta=(northYawDegrees-lighting.azimuth)*Math.PI/180,alt=lighting.altitude*Math.PI/180;
  return [Math.sin(theta)*Math.cos(alt),Math.sin(alt),Math.cos(theta)*Math.cos(alt)];
}

// The technical view never synthesizes facades, rides, trees or heights.
// Only meshes supplied and approved in the review are rendered above the plan.
export function createScene(container,data,onMove) {
  const {width,height,metersPerPixel:scale,cameraHeight}=data.coordinateSystem;
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  renderer.outputColorSpace=THREE.SRGBColorSpace;container.append(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x89989c);
  const manager=new THREE.LoadingManager(),errors=[];
  const ready=new Promise(resolve=>{manager.onLoad=()=>resolve(errors.length===0);});
  manager.onError=url=>errors.push(url);manager.itemStart('scene');
  const camera=new THREE.PerspectiveCamera(72,1,0.08,1000);
  const world=([u,v],z=0)=>new THREE.Vector3((u-width/2)*scale,z,(v-height/2)*scale);
  const plan=document.createElement('canvas');plan.width=width;plan.height=height;
  const ctx=plan.getContext('2d'),texture=new THREE.CanvasTexture(plan);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  ctx.fillStyle='#777';ctx.fillRect(0,0,width,height);
  let disposed=false,frame=0,yaw=Math.PI,pitch=0;
  const baseApproved=data.reviewItems?.['BASE-001']?.approved &&
    validMesh(data.reviewItems['BASE-001'].mesh,data.coordinateSystem);
  const image=new Image();
  image.onload=()=>{
    if(disposed) {manager.itemEnd('plan');return;}
    ctx.drawImage(image,0,0,width,height);
    // Obscure aerial objects in the technical floor projection. Their bases
    // and heights remain unknown until a supplied mesh is approved.
    ctx.fillStyle='#777b7b';ctx.strokeStyle='#b9c5c3';ctx.lineWidth=1;
    for(const item of data.structures) {
      ctx.beginPath();item.polygon.forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v));
      ctx.closePath();ctx.fill();ctx.stroke();
    }
    for(const item of data.rides) {
      ctx.beginPath();ctx.arc(...item.center,item.radius,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    texture.needsUpdate=true;render();manager.itemEnd('plan');
  };
  image.onerror=()=>{manager.itemError('plan');manager.itemEnd('plan');};
  if(!baseApproved) {manager.itemStart('plan');image.src='assets/images/'+(data.assets?.map || 'implantacao-mapa.png');}
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(width*scale,height*scale),
    new THREE.MeshStandardMaterial({map:texture,roughness:1}));
  ground.rotation.x=-Math.PI/2;if(!baseApproved) scene.add(ground);
  ground.receiveShadow=true;
  scene.add(new THREE.HemisphereLight(0xffffff,0x999999,2));
  const light=new THREE.DirectionalLight(0xffffff,2),extent=Math.hypot(width,height)*scale/2+20,range=extent*3;
  if(validLighting(data.lighting)) {
    const d=sunDirection(data.coordinateSystem.northYawDegrees,data.lighting);light.position.set(...d).multiplyScalar(range);
  } else light.position.set(-50,100,40).normalize().multiplyScalar(range);
  light.castShadow=true;light.shadow.mapSize.set(2048,2048);
  Object.assign(light.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:0.5,far:range+extent*2});
  light.shadow.camera.updateProjectionMatrix();light.shadow.bias=-0.00015;light.shadow.normalBias=0.03;
  scene.add(light);scene.add(light.target);
  const loader=new THREE.TextureLoader(manager);
  const environment=data.reviewItems?.['FUN-001'];
  if(environment?.approved && /^data:image\/(png|jpeg|webp);base64,/.test(environment.image || '')) {
    const sky=loader.load(environment.image,render);sky.colorSpace=THREE.SRGBColorSpace;
    sky.mapping=THREE.EquirectangularReflectionMapping;scene.background=sky;
  }
  const surfaceIds=new Set([...(data.paths || []),...(data.surfaces || []),...(data.roadOutline || []),...(data.road?[data.road]:[])].map(f=>f.id));
  for(const [id,item] of Object.entries(data.reviewItems || {})) {
    if(!item.approved || !validMesh(item.mesh,data.coordinateSystem)) continue;
    let m=item.mesh;const positions=[];
    for(const [u,v,z] of m.vertices) {const p=world([u,v],z);positions.push(p.x,p.y,p.z);}
    let g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setIndex(m.triangles.flat());
    if(m.uv) g.setAttribute('uv',new THREE.Float32BufferAttribute(m.uv.flat(),2));
    g.computeVertexNormals();
    const sliced=sectionMesh(m,data.coordinateSystem,data.sectionBandMeters || 1,g.getAttribute('normal').array);
    g.dispose();m=sliced.mesh;g=new THREE.BufferGeometry();
    const cutPositions=[];
    for(const [u,v,z] of m.vertices) {const p=world([u,v],z);cutPositions.push(p.x,p.y,p.z);}
    g.setAttribute('position',new THREE.Float32BufferAttribute(cutPositions,3));
    g.setAttribute('normal',new THREE.BufferAttribute(sliced.normals,3));g.setIndex(m.triangles.flat());
    if(m.uv) g.setAttribute('uv',new THREE.Float32BufferAttribute(m.uv.flat(),2));
    const makeMaterial=source=>{
      const material=new THREE.MeshStandardMaterial({color:source.texture?0xffffff:(/^#[0-9a-f]{6}$/i.test(source.color || '')?source.color:0x888888),side:THREE.DoubleSide});
      // Surface layers can share the surveyed elevation with the base terrain.
      if(surfaceIds.has(id)) {material.polygonOffset=true;material.polygonOffsetFactor=-1;material.polygonOffsetUnits=-1;}
      if(source.texture) {material.map=loader.load(source.texture,render);material.map.colorSpace=THREE.SRGBColorSpace;}
      return material;
    };
    if(m.materials) {
      let start=0;
      for(let i=1;i<=m.materialIndices.length;i++) if(i===m.materialIndices.length || m.materialIndices[i]!==m.materialIndices[start]) {
        g.addGroup(start*3,(i-start)*3,m.materialIndices[start]);start=i;
      }
      const object=new THREE.Mesh(g,m.materials.map(makeMaterial));object.castShadow=object.receiveShadow=true;scene.add(object);
    } else {const object=new THREE.Mesh(g,makeMaterial(m));object.castShadow=object.receiveShadow=true;scene.add(object);}
  }
  manager.itemEnd('scene');
  function render() {
    if(disposed || frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;camera.rotation.order='YXZ';camera.rotation.y=yaw-Math.PI;camera.rotation.x=pitch;
      renderer.render(scene,camera);onMove?.(yaw,pitch);
    });
  }
  function resize() {
    const w=container.clientWidth,h=container.clientHeight;if(!w || !h) return;
    renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();render();
  }
  function move(point,direction=yaw,tilt=0,floorZ=0) {
    camera.position.copy(world(point,floorZ+cameraHeight));yaw=direction;
    pitch=Math.max(-Math.PI/2+0.001,Math.min(Math.PI/2-0.001,tilt));render();
  }
  function look(dx,dy) {
    yaw+=dx;pitch=Math.max(-Math.PI/2+0.001,Math.min(Math.PI/2-0.001,pitch+dy));render();
  }
  function project(point,y=0.45) {
    const v=world(point,y).project(camera);
    return {x:(v.x+1)/2*container.clientWidth,y:(1-v.y)/2*container.clientHeight,
      visible:v.z>-1 && v.z<1 && Math.abs(v.x)<0.95 && Math.abs(v.y)<0.9};
  }
  function canSee(point,z) {
    const target=world(point,z),direction=target.clone().sub(camera.position),length=direction.length();
    if(length<0.1) return false;
    scene.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(camera.position,direction.normalize(),0.08,Math.max(0.08,length-0.08));
    return ray.intersectObjects(scene.children,true).length===0;
  }
  async function panoramaBlob(technical=true) {
    if(!await ready) throw new Error('Falha ao carregar referências da cena.');
    const cubeTarget=new THREE.WebGLCubeRenderTarget(512,{generateMipmaps:false});
    const cube=new THREE.CubeCamera(0.08,1000,cubeTarget);cube.position.copy(camera.position);
    const target=new THREE.WebGLRenderTarget(2048,1024);
    const material=new THREE.ShaderMaterial({
      uniforms:{env:{value:cubeTarget.texture}},
      vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader:`uniform samplerCube env; varying vec2 vUv;
        void main(){
          float phi=(vUv.x-0.5)*6.28318530718;
          float theta=(vUv.y-0.5)*3.14159265359;
          vec3 d=vec3(sin(phi)*cos(theta),sin(theta),cos(phi)*cos(theta));
          gl_FragColor=textureCube(env,d);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const quad=new THREE.PlaneGeometry(2,2),output=new THREE.Scene();output.add(new THREE.Mesh(quad,material));
    const previous=renderer.getRenderTarget();
    try {
      cube.update(renderer,scene);renderer.setRenderTarget(target);renderer.render(output,new THREE.Camera());
      const pixels=new Uint8Array(2048*1024*4);renderer.readRenderTargetPixels(target,0,0,2048,1024,pixels);
      const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
      const g=canvas.getContext('2d'),img=g.createImageData(2048,1024),stride=2048*4;
      for(let row=0;row<1024;row++) img.data.set(pixels.subarray((1023-row)*stride,(1024-row)*stride),row*stride);
      g.putImageData(img,0,0);
      if(technical) {
        g.fillStyle='rgba(30,35,35,.78)';g.fillRect(0,0,2048,44);
        g.fillStyle='white';g.font='24px sans-serif';g.fillText('PRÉVIA TÉCNICA · elementos pendentes',20,30);
      }
      return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Falha ao exportar')),'image/png'));
    } finally {
      renderer.setRenderTarget(previous);cubeTarget.dispose();target.dispose();material.dispose();quad.dispose();render();
    }
  }
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  return {move,look,resize,project,canSee,panoramaBlob,canvas:renderer.domElement,get yaw(){return yaw;},get pitch(){return pitch;},
    dispose() {
      disposed=true;observer.disconnect();cancelAnimationFrame(frame);
      const geometries=new Set(),materials=new Set(),textures=new Set();
      scene.traverse(o=>{if(o.geometry) geometries.add(o.geometry);if(o.material) for(const m of Array.isArray(o.material)?o.material:[o.material]) materials.add(m);});
      for(const m of materials) {for(const v of Object.values(m)) if(v?.isTexture) textures.add(v);m.dispose();}
      if(scene.background?.isTexture) textures.add(scene.background);
      for(const g of geometries) g.dispose();for(const t of textures) t.dispose();
      light.shadow.map?.dispose();renderer.dispose();renderer.domElement.remove();
    }};
}
