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
  const groundTexture = textureLoader.load(new URL('../images/piso-preview.jpg', import.meta.url).href, render);
  const roofTexture = textureLoader.load(new URL('../images/implantacao-mapa.png', import.meta.url).href, render);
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
  // Fine surface detail remains visible when the aerial texture is viewed at eye level.
  const detail = surfaceTexture('#929292','plaster');
  ground.material.onBeforeCompile = shader => {
    shader.uniforms.detailMap = { value: detail };
    shader.fragmentShader = 'uniform sampler2D detailMap;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       float grain = texture2D(detailMap, vMapUv * vec2(${width*scale/3.0},${height*scale/3.0})).r;
       diffuseColor.rgb *= 0.78 + grain * 0.65;`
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
  const pavingMat=new THREE.MeshStandardMaterial({map:paving,bumpMap:paving,bumpScale:0.035,roughness:0.94,side:THREE.DoubleSide});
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
    if (item.height >= 6) {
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
      mesh(new THREE.CylinderGeometry(radius * 0.85, radius, 0.45, 32), cream, base.clone().setY(0.225));
      rod(base, base.clone().setY(ride.height), 0.16, metal);
      mesh(new THREE.ConeGeometry(radius * 0.78, 0.9, 24), red, base.clone().setY(ride.height));
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        mesh(new THREE.BoxGeometry(0.7, 0.8, 0.7), i % 2 ? red : cream,
          base.clone().add(new THREE.Vector3(Math.cos(a) * radius * 0.62, 1.2, Math.sin(a) * radius * 0.62)));
      }
    }
  }
  // Approximate crowns only at locations identified from the supplied reference.
  const leaf = new THREE.MeshStandardMaterial({ color: 0x507638 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xb66b9e });
  const bark = new THREE.MeshStandardMaterial({ color: 0x74543b });
  for (const [u, v, flowering] of [[275,27,1],[217,53,1],[76,153,1],[96,225,0],[157,376,1],[208,396,1],[293,181,1],[334,195,1],[305,60,0],[404,111,0],[470,160,0],[515,190,0],[570,225,0],[636,261,0],[552,383,0]]) {
    const p = world([u, v]);
    rod(p, p.clone().setY(2.7), 0.13, bark);
    mesh(new THREE.IcosahedronGeometry(1.65, 1), flowering ? pink : leaf, p.clone().setY(3.2));
  }
  if (data.trees?.length) {
    const count = data.trees.length;
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1), leaf, count*3);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12,0.18,1,7), bark, count);
    const dummy = new THREE.Object3D();
    data.trees.forEach(([u,v,h],i) => {
      const p=world([u,v]);
      dummy.position.copy(p).setY(h*0.37); dummy.scale.set(1,h*0.74,1); dummy.updateMatrix();
      trunks.setMatrixAt(i,dummy.matrix);
      for(let k=0;k<3;k++) {
        const a=k*Math.PI*2/3 + i*0.7;
        dummy.position.copy(p).add(new THREE.Vector3(Math.cos(a)*0.55,h*(0.82+k*0.06),Math.sin(a)*0.55));
        dummy.scale.set(1.15,0.95,1.15); dummy.updateMatrix(); crowns.setMatrixAt(i*3+k,dummy.matrix);
        crowns.setColorAt(i*3+k,new THREE.Color().setHSL(0.24+(i%5)*0.008,0.31,0.48));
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
  function move(point, direction = yaw) {
    current = point;
    camera.position.copy(world(point, cameraHeight));
    yaw = direction;
    pitch = 0;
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
  return { move, look, resize, project, panoramaBlob, canvas: renderer.domElement, get yaw() { return yaw; },
    dispose() { disposed = true; observer.disconnect(); cancelAnimationFrame(frame); renderer.dispose(); } };
}
