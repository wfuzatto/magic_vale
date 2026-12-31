import * as THREE from '../vendor/three.module.js';
import { sliceTriangle } from './graph.js';

export function createScene(container, data, onMove) {
  const { width, height, metersPerPixel: scale, cameraHeight } = data.coordinateSystem;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbcd9e5);
  scene.fog = new THREE.FogExp2(0xbcd9e5, 0.0025);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 650);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        direction = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec3 direction;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        vec3 d=normalize(direction);
        vec3 col=mix(vec3(0.56,0.71,0.77),vec3(0.16,0.40,0.69),smoothstep(0.0,0.75,d.y));
        vec2 p=d.xz/max(d.y,0.08)*1.8;
        float n=noise(p)*0.65+noise(p*2.1)*0.25+noise(p*4.3)*0.10;
        float cloud=smoothstep(0.57,0.82,n)*smoothstep(0.08,0.3,d.y)*0.65;
        gl_FragColor=vec4(mix(col,vec3(0.93,0.94,0.91),cloud),1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  scene.add(sky);
  const world = (p, y = 0) => new THREE.Vector3((p[0] - width / 2) * scale, y, (p[1] - height / 2) * scale);
  const textureLoader = new THREE.TextureLoader();
  const asset = name => new URL('../images/' + name, import.meta.url).href;
  const groundTexture = textureLoader.load(asset(data.assets?.ground || 'piso-preview.jpg'), render);
  const roofTexture = textureLoader.load(asset(data.assets?.roof || 'implantacao-mapa.png'), render);
  for (const texture of [groundTexture, roofTexture]) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  scene.add(new THREE.HemisphereLight(0xd8edff, 0xaaa187, 2.1));
  const sun = new THREE.DirectionalLight(0xffedcf, 2.3);
  sun.position.set(-65, 115, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 100, bottom: -100, near: 1, far: 350 });
  sun.shadow.bias = -0.0003;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(width * scale, height * scale),
    new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const surround = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({ color: 0x496440, roughness: 1 }));
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.08;
  scene.add(surround);
  function mesh(geometry, material, position) {
    const m = new THREE.Mesh(geometry, material);
    if (position) m.position.copy(position);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }
  function surfaceTexture(base, kind) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0,0,256,256);
    let seed = 31;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 12000; i++) {
      g.fillStyle = random() > 0.5 ? 'rgba(255,255,255,.08)' : 'rgba(40,25,15,.07)';
      g.fillRect(random()*256,random()*256,2,2);
    }
    if (kind === 'tile') {
      g.strokeStyle = 'rgba(68,30,15,.42)'; g.lineWidth = 2;
      for (let y=0; y<256; y+=16) {
        g.beginPath(); g.moveTo(0,y); g.lineTo(256,y); g.stroke();
        for (let x=(y%32 ? 8 : 0); x<256; x+=16) {
          g.beginPath(); g.moveTo(x,y); g.lineTo(x,y+16); g.stroke();
        }
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  const wallMat = new THREE.MeshStandardMaterial({ map: surfaceTexture('#d2b58d','plaster'), side: THREE.DoubleSide });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTexture, side: THREE.DoubleSide });
  const tileMat = new THREE.MeshStandardMaterial({ map: surfaceTexture('#a75b35','tile'), side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ color: 0x34545a, roughness: 0.3 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x765539 });
  // Separate repeating ground materials keep aerial details out of the
  // eye-level view while retaining the reference's vegetation distribution.
  const grassCanvas=document.createElement('canvas');grassCanvas.width=grassCanvas.height=512;
  const grassCtx=grassCanvas.getContext('2d');grassCtx.fillStyle='#808080';grassCtx.fillRect(0,0,512,512);
  let groundSeed=23;
  const groundRandom=()=>{groundSeed=(groundSeed*16807)%2147483647;return groundSeed/2147483647;};
  for(let i=0;i<75000;i++) {
    const v=85+Math.floor(groundRandom()*85);
    grassCtx.strokeStyle='rgb('+v+','+v+','+v+')';grassCtx.lineWidth=0.6+groundRandom();
    const x=groundRandom()*512,y=groundRandom()*512;
    grassCtx.beginPath();grassCtx.moveTo(x,y);grassCtx.lineTo(x+groundRandom()*4-2,y-1-groundRandom()*5);grassCtx.stroke();
  }
  const detail=new THREE.CanvasTexture(grassCanvas);detail.wrapS=detail.wrapT=THREE.RepeatWrapping;
  const soilDetail=surfaceTexture('#929292','plaster');
  soilDetail.colorSpace=THREE.NoColorSpace;
  const vegetationMask=textureLoader.load(asset(data.assets?.vegetation || 'vegetacao-mask.png'),render);
  ground.material.onBeforeCompile = shader => {
    shader.uniforms.detailMap = { value: detail };
    shader.uniforms.soilMap = {value:soilDetail};
    shader.uniforms.vegetationMap = {value:vegetationMask};
    shader.fragmentShader = 'uniform sampler2D detailMap; uniform sampler2D soilMap; uniform sampler2D vegetationMap;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       vec2 detailUv=vMapUv*vec2(${width*scale/3.0},${height*scale/3.0});
       float grass=texture2D(vegetationMap,vMapUv).r;
       float grain=mix(texture2D(soilMap,detailUv).r,texture2D(detailMap,detailUv).r,grass);
       diffuseColor.rgb *= 0.65+grain*0.7;`
    );
  };
  function pavingTexture() {
    const c=document.createElement('canvas'); c.width=c.height=512;
    const g=c.getContext('2d'); g.fillStyle='#8d7966'; g.fillRect(0,0,512,512);
    let seed=87;
    const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    for(let y=0;y<512;y+=32) for(let x=-32;x<512;x+=64) {
      const v=Math.floor(rand()*15)-7, xx=x+((y/32)%2)*32;
      g.fillStyle='rgb('+(195+v)+','+(165+v)+','+(137+v)+')';
      g.fillRect(xx+1,y+1,62,30);
    }
    for(let i=0;i<70000;i++) {
      g.fillStyle=rand()>.5?'rgba(255,255,255,.09)':'rgba(30,20,10,.08)';
      g.fillRect(rand()*512,rand()*512,1,1);
    }
    const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
    t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  const paving=pavingTexture();
  // The paving texture includes joints and grain. Avoid screen-space bump
  // derivatives on grazing-angle WebGL views, which can produce black faces.
  const pavingMat=new THREE.MeshStandardMaterial({map:paving,roughness:0.94,side:THREE.DoubleSide});
  const waterMask=textureLoader.load(asset(data.assets?.water || 'agua-mask.png'),render);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(width*scale,height*scale),new THREE.ShaderMaterial({
    uniforms:{mask:{value:waterMask}},
    vertexShader:`
      varying vec2 tex; varying vec3 pos;
      void main(){tex=uv;vec4 w=modelMatrix*vec4(position,1.0);pos=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`
      uniform sampler2D mask; varying vec2 tex; varying vec3 pos;
      void main(){
        float region=texture2D(mask,tex).r;
        if(region < 0.25) discard;
        float ripple=sin(pos.x*7.0+sin(pos.z*2.1))*0.12+sin(pos.z*9.0+pos.x*1.8)*0.08;
        vec3 normal=normalize(vec3(ripple*0.22,1.0,ripple*0.16));
        vec3 eye=normalize(cameraPosition-pos);
        float fres=pow(1.0-max(dot(normal,eye),0.0),4.0);
        vec3 base=mix(vec3(0.025,0.075,0.06),vec3(0.018,0.22,0.25),step(0.75,region));
        vec3 col=mix(base*(1.0+ripple*0.25),vec3(0.48,0.67,0.75),fres*0.72);
        gl_FragColor=vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  water.rotation.x=-Math.PI/2; water.position.y=0.012; scene.add(water);
  if(data.road) {
    const curve=new THREE.CatmullRomCurve3(data.road.points.map(p=>world(p)),true,'centripetal');
    const count=Math.ceil(curve.getLength()), asphalt=surfaceTexture('#53585a','plaster');
    const roadMat=new THREE.MeshStandardMaterial({map:asphalt,roughness:0.96,side:THREE.DoubleSide});
    const edgeMat=new THREE.MeshStandardMaterial({color:0xbab7a6,roughness:1,side:THREE.DoubleSide});
    function strip(left,right,y,material) {
      const v=[], uv=[], idx=[];
      for(let i=0;i<=count;i++) {
        const t=i/count,p=curve.getPointAt(t),d=curve.getTangentAt(t);
        const side=new THREE.Vector3(-d.z,0,d.x).normalize();
        for(const offset of [left,right]) {
          const q=p.clone().addScaledVector(side,offset);
          v.push(q.x,y,q.z); uv.push(t*curve.getLength()/3,offset/3);
        }
        if(i) {const k=i*2;idx.push(k-2,k-1,k,k-1,k+1,k);}
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
      const m=new THREE.Mesh(g,material);m.receiveShadow=true;scene.add(m);
    }
    const half=data.road.width/2;
    strip(-half,half,0.016,roadMat);
    strip(-half-0.22,-half,0.025,edgeMat);strip(half,half+0.22,0.025,edgeMat);
    strip(-half+0.18,-half+0.25,0.019,edgeMat);strip(half-0.25,half-0.18,0.019,edgeMat);
    const length=curve.getLength(), n=Math.floor(length/4);
    const marks=new THREE.InstancedMesh(new THREE.BoxGeometry(0.09,0.012,1.8),edgeMat,n);
    const obj=new THREE.Object3D();
    for(let i=0;i<n;i++) {
      const p=curve.getPointAt(i/n),d=curve.getTangentAt(i/n);
      obj.position.set(p.x,0.028,p.z);obj.rotation.y=Math.atan2(d.x,d.z);obj.updateMatrix();
      marks.setMatrixAt(i,obj.matrix);
    }
    scene.add(marks);
  }
  data.paths.forEach((path,pathIndex) => {
    const vertices=[], uvs=[], indices=[];
    const points=path.points.map(p=>world(p));
    let length=0;
    points.forEach((p,i)=>{
      const prev=points[Math.max(0,i-1)], next=points[Math.min(points.length-1,i+1)];
      const dir=next.clone().sub(prev).normalize(), side=new THREE.Vector3(-dir.z,0,dir.x);
      if(i) length+=p.distanceTo(points[i-1]);
      const half=pathIndex===0 ? 2.25 : 1.35;
      for(const sign of [-1,1]) {
        const v=p.clone().addScaledVector(side,sign*half);
        vertices.push(v.x,0.025+pathIndex*0.001,v.z); uvs.push(length/4,(sign+1)*half/4);
      }
      if(i) { const k=i*2; indices.push(k-2,k-1,k,k-1,k+1,k); }
    });
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geo.setIndex(indices); geo.computeVertexNormals();
    const pathMesh=new THREE.Mesh(geo,pavingMat); pathMesh.receiveShadow=true; scene.add(pathMesh);
    for(const endpoint of [path.points[0],path.points[path.points.length-1]]) {
      const shared=data.paths.some(other=>other!==path && other.points.some(p=>p[0]===endpoint[0] && p[1]===endpoint[1]));
      if(shared) continue;
      const half=pathIndex===0?2.25:1.35;
      const cap=new THREE.CircleGeometry(half,24),uv=cap.attributes.uv;
      for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*half/2,uv.getY(i)*half/2);
      const m=new THREE.Mesh(cap,pavingMat);m.rotation.x=-Math.PI/2;
      m.position.copy(world(endpoint,0.027+pathIndex*0.001));m.receiveShadow=true;scene.add(m);
    }
  });
  function structure(item) {
    const pts = item.polygon;
    const shape = pts.map(p => new THREE.Vector2(p[0], p[1]));
    const faces = THREE.ShapeUtils.triangulateShape(shape, []);
    const verts = [], uv = [], triangles = [];
    for (const face of faces) {
      const bands = sliceTriangle(face.map(i => pts[i]), data.coordinateSystem.stationSpacing / scale);
      for (const band of bands) {
        const start = verts.length / 3;
        for (const p of band) {
          const v=world(p,item.height); verts.push(v.x,v.y,v.z); uv.push(p[0]/width,1-p[1]/height);
        }
        for(let i=1;i<band.length-1;i++) triangles.push(start,start+i,start+i+1);
      }
    }
    const roof = new THREE.BufferGeometry();
    roof.setIndex(triangles);
    roof.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    roof.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    roof.computeVertexNormals();
    mesh(roof, roofMat);
    // A pitched roof preview follows the footprint. Heights are editable estimates.
    if (item.roofType === 'tile') {
      const position = [], tex = [];
      function edgeDistance(p) {
        let best = Infinity;
        for (let i=0;i<pts.length;i++) {
          const a=pts[i], b=pts[(i+1)%pts.length], dx=b[0]-a[0], dy=b[1]-a[1];
          const t=THREE.MathUtils.clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy || 1),0,1);
          best=Math.min(best,Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)*scale);
        }
        return best;
      }
      function vertex(p) {
        const v=world(p,item.height + Math.min(2.2,edgeDistance(p)*0.38) + 0.03);
        position.push(v.x,v.y,v.z); tex.push(v.x/4,v.z/4);
      }
      for (const face of faces) {
        const [a,b,c]=face.map(i=>pts[i]), n=8;
        const at=(i,j)=>[a[0]+(b[0]-a[0])*i/n+(c[0]-a[0])*j/n,
          a[1]+(b[1]-a[1])*i/n+(c[1]-a[1])*j/n];
        for(let i=0;i<n;i++) for(let j=0;j<n-i;j++) {
          vertex(at(i,j)); vertex(at(i+1,j)); vertex(at(i,j+1));
          if(i+j<n-1) { vertex(at(i+1,j)); vertex(at(i+1,j+1)); vertex(at(i,j+1)); }
        }
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2)); g.computeVertexNormals();
      mesh(g,tileMat);
    }
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], a = world(p), b = world(q);
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      if (item.open) {
        const count = Math.max(1, Math.ceil(length / 3));
        for (let k=0;k<count;k++) {
          const p = a.clone().lerp(b,k/count);
          mesh(new THREE.CylinderGeometry(0.13,0.16,item.height,8), frameMat, p.setY(item.height/2));
        }
      }
      if (!item.open) {
      const wall = mesh(new THREE.BoxGeometry(length, item.height, 0.15), wallMat, mid.clone().setY(item.height / 2));
      wall.rotation.y = -Math.atan2(dz, dx);
      const fascia = mesh(new THREE.BoxGeometry(length + 0.12, 0.24, 0.32), frameMat, mid.clone().setY(item.height));
      fascia.rotation.y = wall.rotation.y;
      if (item.height >= 6 && length > 4) {
        const count = Math.floor(length / 3);
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count;
          const frame = mesh(new THREE.BoxGeometry(1.55, 1.75, 0.19), frameMat,
            a.clone().lerp(b, t).setY(item.height * 0.58));
          frame.rotation.y = wall.rotation.y;
          const win = mesh(new THREE.BoxGeometry(1.3, 1.5, 0.23), glass,
            a.clone().lerp(b, t).setY(item.height * 0.58));
          win.rotation.y = wall.rotation.y;
        }
      }
      }
    });
  }
  data.structures.forEach(structure);
  const red = new THREE.MeshStandardMaterial({ color: 0xb83b29, side: THREE.DoubleSide });
  const cream = new THREE.MeshStandardMaterial({ color: 0xffdf9b, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ color: 0xd4a743, metalness: 0.25 });
  function rod(a, b, radius, mat) {
    const delta = b.clone().sub(a);
    const m = mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 8), mat, a.clone().lerp(b, 0.5));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return m;
  }
  for(const coaster of data.coasters || []) {
    const curve=new THREE.CatmullRomCurve3(coaster.points.map(([u,v,h])=>world([u,v],h)),true,'centripetal');
    const length=curve.getLength(), segments=Math.max(80,Math.ceil(length*2));
    for(const offset of [-0.42,0.42]) {
      const rail=[];
      for(let i=0;i<segments;i++) {
        const t=i/segments,p=curve.getPointAt(t),d=curve.getTangentAt(t);
        rail.push(p.addScaledVector(new THREE.Vector3(-d.z,0,d.x).normalize(),offset));
      }
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail,true),segments,0.085,6,true),metal);
    }
    const ties=Math.ceil(length/0.9);
    const sleepers=new THREE.InstancedMesh(new THREE.BoxGeometry(1.2,0.12,0.14),metal,ties);
    const o=new THREE.Object3D();
    for(let i=0;i<ties;i++) {
      const t=i/ties,p=curve.getPointAt(t),d=curve.getTangentAt(t);
      o.position.copy(p);o.rotation.y=Math.atan2(d.x,d.z);o.updateMatrix();sleepers.setMatrixAt(i,o.matrix);
    }
    sleepers.castShadow=true;scene.add(sleepers);
    const supports=Math.ceil(length/4);
    for(let i=0;i<supports;i++) {
      const p=curve.getPointAt(i/supports);
      rod(p.clone().setY(0),p.clone().setY(p.y-0.12),0.12,frameMat);
    }
  }
  for (const ride of data.rides) {
    const base = world(ride.center), radius = ride.radius * scale;
    if (ride.type === 'tent') {
      mesh(new THREE.CylinderGeometry(radius, radius, 0.4, 48), cream, base.clone().setY(0.2));
      for (let i = 0; i < 24; i++) {
        mesh(new THREE.CylinderGeometry(radius, radius, 2, 2, 1, true, i*Math.PI/12, Math.PI/12),
          i%2 ? cream : red, base.clone().setY(1.4));
        mesh(new THREE.ConeGeometry(radius * 1.03, ride.height - 2.4, 2, 1, true, i * Math.PI / 12, Math.PI / 12),
          i % 2 ? cream : red, base.clone().setY((ride.height + 2.4) / 2));
      }
    } else if (ride.type === 'wheel') {
      const r = ride.height * 0.39, cy = r + 1.4;
      const center = base.clone().setY(cy);
      mesh(new THREE.TorusGeometry(r, 0.13, 8, 48), metal, center);
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const tip = center.clone().add(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0));
        rod(center, tip, 0.045, metal);
        mesh(new THREE.BoxGeometry(0.7, 0.65, 0.7), i % 2 ? red : cream, tip.clone().setY(tip.y - 0.35));
      }
      rod(base.clone().add(new THREE.Vector3(-2, 0, 0)), center, 0.17, metal);
      rod(base.clone().add(new THREE.Vector3(2, 0, 0)), center, 0.17, metal);
    } else {
      const palette=(ride.colors||['#b83b29','#ffdf9b']).map(color=>new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide}));
      mesh(new THREE.CylinderGeometry(radius * 0.88, radius, 0.4, 32), frameMat, base.clone().setY(0.2));
      mesh(new THREE.TorusGeometry(radius*0.83,0.13,6,40),palette[1],base.clone().setY(0.43)).rotation.x=Math.PI/2;
      rod(base, base.clone().setY(ride.height), 0.2, metal);
      if(ride.type==='carousel') {
        for(let i=0;i<16;i++) {
          mesh(new THREE.ConeGeometry(radius*0.88,0.85,2,1,true,i*Math.PI/8,Math.PI/8),
            palette[i%2],base.clone().setY(ride.height));
        }
      }
      const arms=ride.type==='spinner'?8:10;
      for(let i=0;i<arms;i++) {
        const a=i*Math.PI*2/arms;
        const end=base.clone().add(new THREE.Vector3(Math.cos(a)*radius*0.67,1.05,Math.sin(a)*radius*0.67));
        rod(base.clone().setY(ride.height*0.65),end,0.08,metal);
        const seat=mesh(new THREE.BoxGeometry(0.72,0.62,0.8),palette[i%2],end);
        seat.rotation.y=-a;
        if(ride.type==='carousel') rod(end,end.clone().setY(ride.height-0.25),0.045,metal);
      }
    }
  }
  // Approximate crowns only at locations identified from the supplied reference.
  function floweringTexture() {
    const c=document.createElement('canvas');c.width=c.height=256;
    const g=c.getContext('2d');g.fillStyle='#63733b';g.fillRect(0,0,256,256);
    let seed=63;
    const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    const colors=['#657a3b','#52652f','#81934a','#a95886','#c472a1','#dd91b4','#e2a1c0'];
    for(let i=0;i<18000;i++) {
      const k=Math.floor(rand()*colors.length);
      g.fillStyle=colors[k];g.beginPath();
      g.ellipse(rand()*256,rand()*256,0.7+rand()*2.5,0.5+rand()*1.8,rand()*Math.PI,0,Math.PI*2);g.fill();
    }
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
  }
  const leaf = new THREE.MeshStandardMaterial({ color: 0x507638 });
  const pink = new THREE.MeshStandardMaterial({map:floweringTexture(),roughness:1});
  const bark = new THREE.MeshStandardMaterial({ color: 0x74543b });
  const crowns = data.flowers || [[275,27,1],[217,53,1],[76,153,1],[96,225,0],[157,376,1],[208,396,1],[293,181,1],[334,195,1],[305,60,0],[404,111,0],[470,160,0],[515,190,0],[570,225,0],[636,261,0],[552,383,0]];
  const clumpGeometry=new THREE.IcosahedronGeometry(1,2);
  const clumpMeshes=[leaf,pink].map(material=>new THREE.InstancedMesh(clumpGeometry,material,crowns.length*13));
  const clumpCounts=[0,0],clumpTransform=new THREE.Object3D();
  for (const [u, v, flowering] of crowns) {
    const p = world([u, v]);
    rod(p, p.clone().setY(2.7), 0.13, bark);
    for(let k=0;k<13;k++) {
      const angle=k*2.39996, spread=k===0?0:1.25*Math.sqrt(k/12);
      const q=p.clone().add(new THREE.Vector3(Math.cos(angle)*spread,3.2+0.5*Math.cos(k*1.7),Math.sin(angle)*spread));
      const radius=0.65+(k%3)*0.08,group=flowering?1:0;
      clumpTransform.position.copy(q);clumpTransform.scale.set(radius,radius*0.85,radius);
      clumpTransform.rotation.y=angle;clumpTransform.updateMatrix();
      clumpMeshes[group].setMatrixAt(clumpCounts[group]++,clumpTransform.matrix);
    }
  }
  clumpMeshes.forEach((m,i)=>{
    m.count=clumpCounts[i];m.castShadow=true;m.receiveShadow=true;scene.add(m);
  });
  if (data.trees?.length) {
    const count = data.trees.length;
    const foliageCanvas=document.createElement('canvas');foliageCanvas.width=foliageCanvas.height=256;
    const fg=foliageCanvas.getContext('2d');fg.fillStyle='#658442';fg.fillRect(0,0,256,256);
    let seed=113;
    const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    for(let i=0;i<14000;i++) {
      fg.fillStyle=['#587435','#77964d','#47632b','#829c55'][Math.floor(random()*4)];
      fg.beginPath();fg.ellipse(random()*256,random()*256,0.5+random()*2.2,0.4+random()*1.2,random()*Math.PI,0,Math.PI*2);fg.fill();
    }
    const foliageTexture=new THREE.CanvasTexture(foliageCanvas);foliageTexture.colorSpace=THREE.SRGBColorSpace;
    const foliage=new THREE.MeshStandardMaterial({map:foliageTexture,roughness:1});
    const crownGeometry=new THREE.IcosahedronGeometry(1,2);
    const pos=crownGeometry.attributes.position;
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      const r=1+0.13*Math.sin(x*13+y*7)*Math.cos(z*11-y*5);
      pos.setXYZ(i,x*r,y*r,z*r);
    }
    crownGeometry.computeVertexNormals();
    const crowns = new THREE.InstancedMesh(crownGeometry, foliage, count*5);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12,0.18,1,7), bark, count);
    const dummy = new THREE.Object3D();
    data.trees.forEach(([u,v,h],i) => {
      const p=world([u,v]);
      dummy.position.copy(p).setY(h*0.37); dummy.scale.set(1,h*0.74,1); dummy.updateMatrix();
      trunks.setMatrixAt(i,dummy.matrix);
      for(let k=0;k<5;k++) {
        const a=k*Math.PI*2/5 + i*0.7;
        dummy.position.copy(p).add(new THREE.Vector3(Math.cos(a)*0.55,h*(0.82+k*0.06),Math.sin(a)*0.55));
        dummy.rotation.y=i*0.7+k;dummy.scale.set(0.95,0.78,0.95); dummy.updateMatrix(); crowns.setMatrixAt(i*5+k,dummy.matrix);
        crowns.setColorAt(i*5+k,new THREE.Color().setHSL(0.20+(i%5)*0.008,0.18,0.76));
      }
    });
    crowns.castShadow = trunks.castShadow = true;
    crowns.receiveShadow = trunks.receiveShadow = true;
    scene.add(crowns,trunks);
  }
  let yaw = Math.PI, pitch = 0, current = null, frame = 0, disposed = false;
  function render() {
    if (disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw - Math.PI;
      camera.rotation.x = pitch;
      renderer.render(scene, camera);
      onMove?.(yaw, pitch);
    });
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }
  function move(point, direction = yaw, tilt = 0) {
    current = point;
    camera.position.copy(world(point, cameraHeight));
    yaw = direction;
    pitch = Math.max(-Math.PI/2+0.001,Math.min(Math.PI/2-0.001,tilt));
    render();
  }
  function look(dx, dy) {
    yaw += dx;
    pitch = Math.max(-Math.PI/2 + 0.001, Math.min(Math.PI/2 - 0.001, pitch + dy));
    render();
  }
  function project(point, y = 0.45) {
    const v = world(point, y).project(camera);
    return { x: (v.x + 1) / 2 * container.clientWidth, y: (1 - v.y) / 2 * container.clientHeight,
      visible: v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.9 };
  }
  async function panoramaBlob() {
    const cubeTarget = new THREE.WebGLCubeRenderTarget(512, { generateMipmaps: false });
    const cube = new THREE.CubeCamera(0.08, 650, cubeTarget);
    cube.position.copy(camera.position);
    const target = new THREE.WebGLRenderTarget(2048, 1024);
    const material = new THREE.ShaderMaterial({
      uniforms: { env: { value: cubeTarget.texture } },
      vertexShader: `varying vec2 vUv;
        void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
      fragmentShader: `uniform samplerCube env; varying vec2 vUv;
        void main(){
          float phi=(vUv.x-0.5)*6.28318530718;
          float theta=(vUv.y-0.5)*3.14159265359;
          vec3 d=vec3(sin(phi)*cos(theta),sin(theta),cos(phi)*cos(theta));
          gl_FragColor=textureCube(env,d);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const quad = new THREE.PlaneGeometry(2,2);
    const output = new THREE.Scene();
    output.add(new THREE.Mesh(quad, material));
    const previous = renderer.getRenderTarget();
    try {
      cube.update(renderer, scene);
      renderer.setRenderTarget(target);
      renderer.render(output, new THREE.Camera());
      const pixels = new Uint8Array(2048*1024*4);
      renderer.readRenderTargetPixels(target,0,0,2048,1024,pixels);
      const canvas = document.createElement('canvas'); canvas.width=2048; canvas.height=1024;
      const ctx=canvas.getContext('2d'), image=ctx.createImageData(2048,1024);
      const stride=2048*4;
      for(let row=0;row<1024;row++) {
        image.data.set(pixels.subarray((1023-row)*stride,(1024-row)*stride),row*stride);
      }
      ctx.putImageData(image,0,0);
      return await new Promise((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Falha ao exportar')), 'image/png'));
    } finally {
      renderer.setRenderTarget(previous);
      cubeTarget.dispose(); target.dispose(); material.dispose(); quad.dispose(); render();
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  return { move, look, resize, project, panoramaBlob, canvas: renderer.domElement, get yaw() { return yaw; }, get pitch() {return pitch;},
    dispose() {
      disposed=true;observer.disconnect();cancelAnimationFrame(frame);
      const geometries=new Set(),materials=new Set(),textures=new Set();
      scene.traverse(o=>{
        if(o.geometry) geometries.add(o.geometry);
        if(o.material) for(const m of Array.isArray(o.material)?o.material:[o.material]) materials.add(m);
      });
      for(const m of materials) {
        for(const v of Object.values(m)) if(v?.isTexture) textures.add(v);
        for(const u of Object.values(m.uniforms||{})) if(u.value?.isTexture) textures.add(u.value);
        m.dispose();
      }
      for(const g of geometries) g.dispose();
      for(const t of textures) t.dispose();
      renderer.dispose();renderer.domElement.remove();
    } };
}
