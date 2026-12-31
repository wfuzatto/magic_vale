import { buildGraph, nearestNode, bearing, distance, horizontalSections, calibrate } from './graph.js';
import { createScene } from './scene.js';
import {createEditor} from './editor.js';
import {geometryOf,geometryKeys,validateGeometry} from './editor-data.js';
import {ZipArchive,localCoordinates} from './archive.js';
import {readRegistration,registrationScale,drawOverlay,loadOverlay} from './overlay.js';
import {boundary,unprojectPlan} from './registration.js';

const $ = id => document.getElementById(id);
const canvas = $('mapCanvas'), ctx = canvas.getContext('2d');
let data, graph, image, selected, activePlace = 0, mode = 'map', scene, transform, zoom = 1;
let pan = { x: 0, y: 0 }, drag = null, lookDrag = null;
let measuring = false, measurePoints = [], defaults;
let overlayImages=null, overlayTransform=null, overlayVisible=false;
const originalLayout = document.body.dataset.layout === 'original';
const suffix = originalLayout ? '-original' : '';
const calibrationKey = 'magic-vale-calibration-v1' + suffix;
const geometryKey = 'magic-vale-geometry-v1' + suffix;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function mapBounds() {
  const {width,height}=data.coordinateSystem;
  if(!overlayVisible || !overlayImages) return {x:0,y:0,width,height};
  const points=[[0,0],[width,height],...boundary.map(p=>unprojectPlan(p,overlayTransform))];
  const x=Math.min(...points.map(p=>p[0])),y=Math.min(...points.map(p=>p[1]));
  return {x,y,width:Math.max(...points.map(p=>p[0]))-x,height:Math.max(...points.map(p=>p[1]))-y};
}
function refreshOverlay() {
  if(!originalLayout || !data) return;
  overlayTransform=readRegistration();
  const scale=registrationScale(overlayTransform);
  $('overlayStatus').textContent='Escala do encaixe estimada em '+scale.toFixed(3)+
    ' m/px. Escala do passeio em '+data.coordinateSystem.metersPerPixel.toFixed(3)+' m/px.';
  $('useOverlayScale').disabled=scale<0.01 || scale>10;
}
function fail(message) {
  $('loading').hidden = true;
  $('error').textContent = message;
  $('error').hidden = false;
}
function drawMap() {
  if (!image || !data || mode !== 'map') return;
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  if (!rect.width || !rect.height) return;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#203c30'; ctx.fillRect(0, 0, rect.width, rect.height);
  const { width, height, metersPerPixel } = data.coordinateSystem;
  const bounds=mapBounds();
  const scale = Math.min(rect.width / bounds.width, rect.height / bounds.height) * zoom;
  const x = (rect.width - bounds.width * scale) / 2 - bounds.x*scale + pan.x;
  const y = (rect.height - bounds.height * scale) / 2 - bounds.y*scale + pan.y;
  transform = { scale, x, y };
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  if(overlayVisible && overlayImages) drawOverlay(ctx,overlayImages.earth,overlayImages.cutout,overlayTransform);
  else ctx.drawImage(image, 0, 0, width, height);
  if ($('showSections').checked) {
    ctx.lineWidth = 1 / scale;
    for (let y = 10 / metersPerPixel; y < height; y += 10 / metersPerPixel) {
      ctx.strokeStyle = '#f5ce61aa';
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
      ctx.strokeStyle = '#ff8c3c';
      for (const item of data.structures) {
        for (const [left, right] of horizontalSections(item.polygon, y)) {
          ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
        }
      }
    }
  }
  if ($('showPaths').checked) {
    ctx.lineWidth = 2 / scale; ctx.strokeStyle = '#72f2b0'; ctx.lineJoin = 'round';
    for (const path of data.paths) {
      ctx.beginPath(); path.points.forEach(([u,v], i) => i ? ctx.lineTo(u,v) : ctx.moveTo(u,v)); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    for (const node of graph.nodes) {
      ctx.beginPath(); ctx.arc(...node.point, 2.2 / scale, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (measurePoints.length) {
    ctx.strokeStyle='#ffd052'; ctx.fillStyle='#ffd052'; ctx.lineWidth=3/scale;
    ctx.beginPath(); ctx.moveTo(...measurePoints[0]);
    if(measurePoints[1]) ctx.lineTo(...measurePoints[1]);
    ctx.stroke();
    for(const p of measurePoints) {ctx.beginPath();ctx.arc(...p,5/scale,0,Math.PI*2);ctx.fill();}
  }
  if (selected) {
    ctx.beginPath(); ctx.arc(...selected.point, 9 / scale, 0, Math.PI * 2);
    ctx.fillStyle = '#176344'; ctx.fill(); ctx.lineWidth = 3 / scale; ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  ctx.restore();
  const length = 20 / metersPerPixel * scale;
  $('mapScale').replaceChildren(document.createTextNode('20 m'));
  const bar = document.createElement('span'); bar.className = 'scale-bar';
  bar.style.width = length + 'px'; $('mapScale').append(bar);
}
function mapPoint(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return [(clientX - r.left - transform.x) / transform.scale, (clientY - r.top - transform.y) / transform.scale];
}
function updatePanel() {
  const place = data.places[activePlace];
  $('pointName').textContent = place ? place.name : 'Ponto do percurso';
  $('pointDetails').textContent = selected ? 'Estação ' + (selected.id + 1) + ' · câmera a 1,60 m' : '';
  document.querySelectorAll('#places button').forEach((b,i) => b.classList.toggle('active', i === activePlace));
}
function choose(node, placeIndex = -1) {
  selected = node; activePlace = placeIndex; updatePanel(); drawMap();
}
function listPlaces() {
  $('places').replaceChildren();
  data.places.forEach((p,i)=>{
    const b=document.createElement('button');b.textContent=p.name;
    b.onclick=()=>{
      choose(nearestNode(graph.nodes,p.point),i);
      if(mode==='walk') changeMode('walk');
    };
    $('places').append(b);
  });
}
function applyGeometry(geometry) {
  if(mode==='walk') changeMode('map');
  if(scene) {scene.dispose();scene=null;$('scene').replaceChildren();}
  for(const key of geometryKeys) data[key]=structuredClone(geometry[key]);
  graph=buildGraph(data.paths,data.coordinateSystem.metersPerPixel,data.coordinateSystem.stationSpacing);
  try {localStorage.setItem(geometryKey,JSON.stringify(geometry));} catch {}
  listPlaces();choose(nearestNode(graph.nodes,data.places[0].point),0);
}
function setZoom(next, cx, cy) {
  if (!transform) return;
  const r = canvas.getBoundingClientRect();
  cx ??= r.width / 2; cy ??= r.height / 2;
  const u = (cx - transform.x) / transform.scale, v = (cy - transform.y) / transform.scale;
  zoom = clamp(next, 1, 12);
  const bounds=mapBounds();
  const scale = Math.min(r.width / bounds.width, r.height / bounds.height) * zoom;
  pan.x = cx - u * scale - (r.width - bounds.width * scale) / 2 + bounds.x*scale;
  pan.y = cy - v * scale - (r.height - bounds.height * scale) / 2 + bounds.y*scale;
  if (zoom === 1) pan = { x: 0, y: 0 };
  drawMap();
}
function changeMode(next) {
  if (!data) return;
  if(next==='walk' && measuring) {measuring=false;measurePoints=[];updateMeasureHint();}
  if (next === 'walk' && !scene) {
    try {
      $('walkView').hidden = false;
      scene = createScene($('scene'), data, (yaw) => { updateHotspots(); updateCompass(yaw); });
      bindLook();
    } catch (e) {
      $('walkView').hidden = true;
      fail('O passeio 3D requer WebGL 2. Verifique a aceleração gráfica do navegador.');
      return;
    }
  }
  mode = next;
  $('error').hidden = true;
  $('mapView').hidden = next !== 'map'; $('walkView').hidden = next !== 'walk';
  $('mapMode').classList.toggle('selected', next === 'map');
  $('walkMode').classList.toggle('selected', next === 'walk');
  $('mapMode').setAttribute('aria-pressed', String(next === 'map'));
  $('walkMode').setAttribute('aria-pressed', String(next === 'walk'));
  $('startWalk').hidden = next === 'walk'; $('backMap').hidden = next !== 'walk';
  $('savePanorama').hidden = next !== 'walk';
  $('batchPanoramas').hidden = next !== 'walk';
  if (next === 'map') drawMap();
  else {
    scene.resize();
    const neighbor = graph.nodes[selected.neighbors[0]];
    scene.move(selected.point, neighbor ? bearing(selected.point, neighbor.point) : 0);
  }
}
function goTo(id) {
  if (!selected.neighbors.includes(id)) return;
  const previous = selected;
  selected = graph.nodes[id]; activePlace = -1; updatePanel();
  scene.move(selected.point, bearing(previous.point, selected.point));
}
function updateHotspots() {
  if (!scene || mode !== 'walk' || !selected) return;
  const root = $('hotspots'); root.replaceChildren();
  selected.neighbors.forEach(id => {
    const n = graph.nodes[id], p = scene.project(n.point);
    if (!p.visible) return;
    const b = document.createElement('button'); b.className = 'hotspot'; b.textContent = '➜';
    b.style.left = p.x + 'px'; b.style.top = p.y + 'px'; b.style.transform = 'translate(-50%,-50%) rotate(-90deg)';
    b.setAttribute('aria-label', 'Avançar para estação ' + (id + 1));
    b.addEventListener('click', () => goTo(id)); root.append(b);
  });
}
function updateCompass(yaw) {
  // North in the supplied screenshot is approximate and requires survey confirmation.
  const north = data.coordinateSystem.northYawDegrees * Math.PI / 180;
  const heading = ((north - yaw) * 180 / Math.PI % 360 + 360) % 360;
  $('compass').textContent = 'N · ' + Math.round(heading) + '°';
  if (!selected || !image) return;
  const mini = $('miniCanvas'), g = mini.getContext('2d');
  const sx = mini.width / data.coordinateSystem.width, sy = mini.height / data.coordinateSystem.height;
  g.setTransform(sx, 0, 0, sy, 0, 0);
  g.drawImage(image, 0, 0, data.coordinateSystem.width, data.coordinateSystem.height);
  const [x,y] = selected.point, angle = Math.atan2(Math.cos(yaw), Math.sin(yaw));
  g.fillStyle = '#4df1a588'; g.beginPath(); g.moveTo(x,y);
  g.arc(x,y,44,angle-0.55,angle+0.55); g.closePath(); g.fill();
  g.fillStyle = '#176344'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); g.arc(x,y,8,0,Math.PI*2); g.fill(); g.stroke();
}
$('miniToggle').onclick = () => {
  const hidden = !$('miniCanvas').hidden;
  $('miniCanvas').hidden = hidden; $('miniToggle').setAttribute('aria-expanded', String(!hidden));
};
$('miniCanvas').addEventListener('click', e => {
  if (!scene || mode !== 'walk') return;
  const r = $('miniCanvas').getBoundingClientRect();
  const p = [(e.clientX-r.left)/r.width*data.coordinateSystem.width,
    (e.clientY-r.top)/r.height*data.coordinateSystem.height];
  const n = nearestNode(graph.nodes, p);
  if (distance(n.point,p)*data.coordinateSystem.metersPerPixel > 12) return;
  choose(n);
  const other = graph.nodes[n.neighbors[0]];
  scene.move(n.point, other ? bearing(n.point,other.point) : 0);
});
function bindLook() {
  const c = scene.canvas;
  c.setAttribute('aria-label', 'Vista panorâmica 360 graus. Arraste para olhar ao redor.');
  c.tabIndex = 0;
  c.addEventListener('pointerdown', e => {
    lookDrag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', e => {
    if (!lookDrag || lookDrag.id !== e.pointerId) return;
    scene.look((lookDrag.x - e.clientX) * 0.004, (e.clientY - lookDrag.y) * 0.004);
    lookDrag.x = e.clientX; lookDrag.y = e.clientY;
  });
  const end = () => { lookDrag = null; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('keydown', e => {
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      scene.look(e.key === 'ArrowLeft' ? -0.15 : e.key === 'ArrowRight' ? 0.15 : 0,
        e.key === 'ArrowUp' ? 0.12 : e.key === 'ArrowDown' ? -0.12 : 0);
    }
  });
}
canvas.addEventListener('pointerdown', e => {
  if (!transform) return;
  drag = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx,dy) > 4) drag.moved = true;
  if (drag.moved) { canvas.classList.add('dragging'); pan = { x: drag.px + dx, y: drag.py + dy }; drawMap(); }
});
canvas.addEventListener('pointerup', e => {
  if (!drag) return;
  if (!drag.moved && transform) {
    const p = mapPoint(e.clientX, e.clientY);
    if(measuring) {
      const {width,height}=data.coordinateSystem;
      if(p[0]>=0 && p[0]<=width && p[1]>=0 && p[1]<=height) {
        measurePoints.push(p);
        if(measurePoints.length===2) {
          if(distance(...measurePoints)<1) measurePoints.pop();
          else openCalibration();
        }
        updateMeasureHint(); drawMap();
      }
    } else {
      const n = nearestNode(graph.nodes, p);
      if (distance(n.point, p) * transform.scale < 28) choose(n);
    }
  }
  drag = null; canvas.classList.remove('dragging');
});
canvas.addEventListener('pointercancel', () => { drag = null; canvas.classList.remove('dragging'); });
canvas.addEventListener('wheel', e => {
  e.preventDefault(); const r = canvas.getBoundingClientRect();
  setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
canvas.addEventListener('keydown', e => {
  const delta = { ArrowLeft: [30,0], ArrowRight: [-30,0], ArrowUp: [0,30], ArrowDown: [0,-30] }[e.key];
  if (delta) { e.preventDefault(); pan.x += delta[0]; pan.y += delta[1]; drawMap(); }
  if (e.key === '+' || e.key === '=') setZoom(zoom * 1.2);
  if (e.key === '-') setZoom(zoom / 1.2);
  if (e.key === 'Enter') changeMode('walk');
});
$('zoomIn').onclick = () => setZoom(zoom * 1.3);
$('zoomOut').onclick = () => setZoom(zoom / 1.3);
$('resetMap').onclick = () => { zoom = 1; pan = { x: 0, y: 0 }; drawMap(); };
$('showPaths').onchange = drawMap;
$('showSections').onchange = drawMap;
if(originalLayout) {
  $('showOverlay').onchange=async()=>{
    const checked=$('showOverlay').checked;
    if(checked) {
      try {
        overlayImages ||= await loadOverlay();
        refreshOverlay();
      } catch {
        $('showOverlay').checked=false;
        $('overlayStatus').textContent='Não foi possível carregar o terreno.';
        return;
      }
    }
    overlayVisible=$('showOverlay').checked && !!overlayImages;
    $('overlayTools').hidden=!overlayVisible;
    zoom=1;pan={x:0,y:0};drawMap();
  };
  $('useOverlayScale').onclick=()=>{
    if(!overlayTransform) return;
    const scale=registrationScale(overlayTransform);
    if(scale<0.01 || scale>10) return;
    applyCalibration({metersPerPixel:scale,northYawDegrees:-180});
    refreshOverlay();drawMap();
  };
  $('registrationDialog').addEventListener('close',()=>{
    if(!data || !overlayImages) return;
    refreshOverlay();zoom=1;pan={x:0,y:0};drawMap();
  });
}
$('measure').onclick = () => {
  if(!data) return;
  changeMode('map'); measuring=true; measurePoints=[]; updateMeasureHint(); drawMap();
};
function updateMeasureHint() {
  const hint=$('measureHint');
  hint.hidden=!measuring;
  if(!measuring) return;
  hint.replaceChildren(document.createTextNode(measurePoints.length ? 'Selecione o ponto B. ' : 'Selecione o ponto A. '));
  const cancel=document.createElement('button');cancel.textContent='Cancelar';
  cancel.onclick=()=>{measuring=false;measurePoints=[];updateMeasureHint();drawMap();};hint.append(cancel);
}
function openCalibration() {
  const pixels=distance(...measurePoints);
  $('measuredDistance').textContent='A–B mede '+(pixels*data.coordinateSystem.metersPerPixel).toFixed(2)+' m na escala atual.';
  $('realDistance').value=''; $('trueHeading').value='';
  $('calibrationDialog').showModal();
}
function applyCalibration(settings, persist=true) {
  const oldPoint=selected?.point;
  Object.assign(data.coordinateSystem,settings);
  graph=buildGraph(data.paths,data.coordinateSystem.metersPerPixel,data.coordinateSystem.stationSpacing);
  if(scene) {scene.dispose();scene=null;$('scene').replaceChildren();}
  try {
    if(persist) localStorage.setItem(calibrationKey,JSON.stringify(settings));
    else localStorage.removeItem(calibrationKey);
  } catch {}
  measuring=false;measurePoints=[];updateMeasureHint();
  $('calibrationStatus').textContent=persist ? 'Escala calibrada neste navegador.' : 'Escala estimada.';
  if(originalLayout && overlayTransform) refreshOverlay();
  if(oldPoint) choose(nearestNode(graph.nodes,oldPoint),activePlace);
  drawMap();
}
$('calibrationForm').onsubmit=e=>{
  e.preventDefault();
  try {
    const heading=$('trueHeading').value==='' ? null : Number($('trueHeading').value);
    const settings=calibrate(...measurePoints,Number($('realDistance').value),heading,data.coordinateSystem.northYawDegrees);
    applyCalibration(settings);$('calibrationDialog').close();
  } catch { $('measuredDistance').textContent='Informe uma distância e um rumo válidos.'; }
};
$('cancelCalibration').onclick=()=>{$('calibrationDialog').close();measuring=false;measurePoints=[];updateMeasureHint();drawMap();};
$('calibrationDialog').addEventListener('cancel',()=>{measuring=false;measurePoints=[];updateMeasureHint();drawMap();});
$('resetCalibration').onclick=()=>{applyCalibration(defaults,false);$('calibrationDialog').close();};
$('exportCalibration').onclick=()=>{
  const {metersPerPixel,northYawDegrees}=data.coordinateSystem;
  const url=URL.createObjectURL(new Blob([JSON.stringify({metersPerPixel,northYawDegrees},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='magic-vale-calibracao.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
$('mapMode').onclick = $('backMap').onclick = () => changeMode('map');
$('walkMode').onclick = $('startWalk').onclick = () => changeMode('walk');
$('savePanorama').onclick = async () => {
  if (!scene || mode !== 'walk') return;
  const button = $('savePanorama'), id = selected.id + 1;
  button.disabled = true; button.textContent = 'Gerando panorama…';
  try {
    const blob = await scene.panoramaBlob(), url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'magic-vale-estacao-' + id + '.png';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (e) { fail('Não foi possível exportar o panorama.'); }
  finally { button.disabled = false; button.textContent = 'Salvar panorama 360°'; }
};
$('batchPanoramas').onclick=async()=>{
  if(!scene || mode!=='walk') return;
  const dialog=$('batchDialog'),progress=$('batchProgress'),status=$('batchStatus');
  const originalYaw=scene.yaw,originalPitch=scene.pitch, archive=new ZipArchive(), origin=data.places[0].point;
  let cancelled=false;
  const cancel=e=>{e?.preventDefault();cancelled=true;status.textContent='Finalizando cancelamento…';};
  $('cancelBatch').onclick=cancel;dialog.oncancel=cancel;
  progress.max=graph.nodes.length;progress.value=0;status.textContent='Preparando exportação…';dialog.showModal();
  try {
    const manifest={version:1,estimated:true,coordinateSystem:'Local ENU em metros',
      panoramaCenterHeading:(data.coordinateSystem.northYawDegrees+360)%360,
      originPixels:origin,...data.coordinateSystem,stations:[]};
    for(const node of graph.nodes) {
      if(cancelled) break;
      scene.move(node.point,0);
      const blob=await scene.panoramaBlob();
      const name='panoramas/estacao-'+String(node.id+1).padStart(4,'0')+'.png';
      await archive.add(name,blob);
      const en=localCoordinates(node.point,origin,data.coordinateSystem.metersPerPixel,data.coordinateSystem.northYawDegrees);
      manifest.stations.push({id:node.id+1,file:name,pixel:node.point,east:en.east,north:en.north,
        height:data.coordinateSystem.cameraHeight,neighbors:node.neighbors.map(n=>n+1)});
      progress.value=manifest.stations.length;
      status.textContent=progress.value+' de '+graph.nodes.length+' panoramas';
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(!cancelled) {
      await archive.add('manifest.json',new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));
      const url=URL.createObjectURL(archive.finish()),a=document.createElement('a');
      a.href=url;a.download='magic-vale-panoramas.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
  } catch(e) {fail('Falha na exportação dos panoramas: '+e.message);}
  finally {
    scene.move(selected.point,originalYaw,originalPitch);dialog.oncancel=null;dialog.close();
  }
};
$('original').onclick = () => $('planDialog').showModal();
$('closeDialog').onclick = () => $('planDialog').close();
$('planDialog').addEventListener('click', e => { if (e.target === $('planDialog')) $('planDialog').close(); });
new ResizeObserver(drawMap).observe(canvas.parentElement);

async function init() {
  try {
    const response = await fetch('assets/data/park' + suffix + '.json');
    if (!response.ok) throw new Error('Dados indisponíveis');
    data = await response.json();
    defaults={metersPerPixel:data.coordinateSystem.metersPerPixel,northYawDegrees:data.coordinateSystem.northYawDegrees};
    try {
      const saved=JSON.parse(localStorage.getItem(calibrationKey));
      if(saved && Number.isFinite(saved.metersPerPixel) && saved.metersPerPixel>0 &&
        Number.isFinite(saved.northYawDegrees) && Math.abs(saved.northYawDegrees)<=180) {
        Object.assign(data.coordinateSystem,{metersPerPixel:saved.metersPerPixel,northYawDegrees:saved.northYawDegrees});
        $('calibrationStatus').textContent='Escala calibrada neste navegador.';
      }
    } catch {}
    const trees = await fetch('assets/data/trees' + suffix + '.json');
    if (!trees.ok) throw new Error('Vegetação indisponível');
    data.trees = await trees.json();
    const original=geometryOf(data);
    try {
      const saved=JSON.parse(localStorage.getItem(geometryKey));
      if(saved && !validateGeometry(saved,data.coordinateSystem).length) {
        for(const key of geometryKeys) data[key]=saved[key];
      }
    } catch {}
    graph = buildGraph(data.paths, data.coordinateSystem.metersPerPixel, data.coordinateSystem.stationSpacing);
    image = new Image();
    image.src = 'assets/images/' + (data.assets?.map || 'implantacao-mapa.png');
    await image.decode();
    $('miniCanvas').height = Math.round(410 * data.coordinateSystem.height / data.coordinateSystem.width);
    listPlaces();
    createEditor(data,original,applyGeometry);
    choose(nearestNode(graph.nodes, data.places[0].point), 0);
    $('loading').hidden = true; drawMap();
  } catch (e) { fail('Não foi possível carregar o mapa. Confira os arquivos e tente novamente.'); }
}
init();
