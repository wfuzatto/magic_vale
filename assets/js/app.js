import { buildGraph, nearestNode, bearing, distance, horizontalSections, calibrate,pilotStations,routeMarker,arrivalBearing } from './graph.js';
import {blockedMarker} from './navigation.js';
import {validPublishedTour,publishedGraph,createPublishedScene} from './published-tour.js';
import { createScene } from './technical-scene.js';
import {createEditor} from './editor.js';
import {geometryOf,geometryKeys,validateGeometry} from './editor-data.js';
import {ZipArchive,localCoordinates} from './archive.js';
import {readRegistration,registrationScale,drawOverlay,loadOverlay} from './overlay.js';
import {boundary,unprojectPlan} from './registration.js';
import {mountReview} from './review-ui.js';
import {toSection,fromSection,featuresOf} from './review-data.js';
import {mountSectionInspector,sectionColor} from './section-inspector.js';

const $ = id => document.getElementById(id);
$('scene').addEventListener('tourerror',()=>fail('Não foi possível carregar o panorama desta estação. Escolha outro ponto ou avise o responsável pelo site.'));
const canvas = $('mapCanvas'), ctx = canvas.getContext('2d');
let data, graph, image, selected, activePlace = 0, mode = 'map', scene, transform, zoom = 1;
let pan = { x: 0, y: 0 }, drag = null, lookDrag = null;
let measuring = false, measurePoints = [], defaults;
let overlayImages=null, overlayTransform=null, overlayVisible=false;
let review=null,publishedTour=null;
let publishedFeatures=null;
const sectionInspector=mountSectionInspector(()=>drawMap());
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
    $('sectionInspector').hidden=false;
    const system=data.coordinateSystem,features=review?.features() || (publishedFeatures ||= featuresOf(data));
    const cut=sectionInspector.update(system,features,review?.state().bandMeters || data.sectionBandMeters || 1),y=-cut.north;
    ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
    ctx.strokeStyle='#302400';ctx.lineWidth=5/scale;
    ctx.beginPath();ctx.moveTo(...fromSection([cut.range.left,y],system));ctx.lineTo(...fromSection([cut.range.right,y],system));ctx.stroke();
    ctx.strokeStyle='#ffde38';ctx.lineWidth=3/scale;ctx.setLineDash([12/scale,5/scale]);
    ctx.stroke();ctx.setLineDash([]);
    for(const f of cut.items) {
      if(cut.selected!=='all' && cut.selected!==f.id) continue;
      ctx.strokeStyle=sectionColor(f.kind);ctx.fillStyle=sectionColor(f.kind);ctx.lineWidth=6/scale;
      for(const [a,b] of f.intervals) {
        const p=fromSection([a,y],system),q=fromSection([b,y],system);
        if(Math.abs(b-a)<1e-6) {ctx.beginPath();ctx.arc(...p,4/scale,0,Math.PI*2);ctx.fill();}
        else {ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.stroke();}
      }
    }
    ctx.restore();
  } else {
    $('sectionInspector').hidden=true;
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
  updateRoutes();
}
function updateRoutes() {
  const root=$('routeButtons');root.replaceChildren();$('routeChoices').hidden=mode!=='walk' || !selected;
  if(mode!=='walk' || !selected) return;
  for(const id of selected.neighbors) {
    const b=document.createElement('button');b.textContent='Seguir pelo percurso até a estação '+(id+1);
    b.onclick=()=>goTo(id);root.append(b);
  }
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
  if(review) {review.refresh();syncReview(review.state());}
  graph=buildGraph(data.paths,data.coordinateSystem.metersPerPixel,data.coordinateSystem.stationSpacing);
  try {localStorage.setItem(geometryKey,JSON.stringify(geometry));} catch {}
  listPlaces();choose(nearestNode(graph.nodes,data.places[0].point),0);
}
function syncReview(state) {
  if(mode==='walk') changeMode('map');
  if(scene) {scene.dispose();scene=null;$('scene').replaceChildren();}
  for(const path of data.paths) {
    const item=state.items[path.id];
    if(item?.approved && Array.isArray(item.elevations)) path.elevations=[...item.elevations];
    else delete path.elevations;
  }
  data.reviewItems=state.items;
  graph=buildGraph(data.paths,data.coordinateSystem.metersPerPixel,data.coordinateSystem.stationSpacing);
  if(selected) choose(nearestNode(graph.nodes,selected.point),activePlace);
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
  if(next==='walk' && !publishedTour && !review?.canWalk()) {
    $('reviewOpen').click();
    $('reviewStatus').textContent='Aprove a prévia plana para abrir a vista técnica.';
    return;
  }
  if(next==='walk' && measuring) {measuring=false;measurePoints=[];updateMeasureHint();}
  if (next === 'walk' && !scene) {
    try {
      $('walkView').hidden = false;
      const onMove=yaw=>{updateHotspots();updateCompass(yaw);};
      scene=publishedTour?createPublishedScene($('scene'),publishedTour,onMove):createScene($('scene'),data,onMove);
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
  $('savePanorama').hidden = next !== 'walk' || !!publishedTour;
  $('pilotPanoramas').hidden = next !== 'walk' || !!publishedTour;
  $('batchPanoramas').hidden = next !== 'walk' || !!publishedTour;
  if (next === 'map') drawMap();
  else {
    $('technicalLabel').textContent=publishedTour?'Passeio 360°':review?.ready()?'Cena aprovada':'Vista técnica · elementos pendentes sem volume';
    scene.resize();
    const neighbor = graph.nodes[selected.neighbors[0]];
    const marker=neighbor && routeMarker(graph,selected.id,neighbor.id,data.coordinateSystem.metersPerPixel);
    scene.move(selected.point, marker ? marker.heading : neighbor ? bearing(selected.point,neighbor.point) : 0,0,selected.floorZ);
  }
  updateRoutes();
}
function goTo(id) {
  if (!selected.neighbors.includes(id)) return;
  const previous = selected;
  selected = graph.nodes[id]; activePlace = -1; updatePanel();
  scene.move(selected.point, arrivalBearing(graph,previous.id,selected.id),0,selected.floorZ);
}
function updateHotspots() {
  if (!scene || mode !== 'walk' || !selected) return;
  const root = $('hotspots'); root.replaceChildren();
  selected.neighbors.forEach(id => {
    const marker=routeMarker(graph,selected.id,id,data.coordinateSystem.metersPerPixel);
    if(!marker || blockedMarker(selected.point,marker.point,data.structures,data.rides) ||
      !scene.canSee(marker.point,marker.z+0.45)) return;
    const p = scene.project(marker.point,marker.z+0.45);
    if (!p.visible) return;
    const view=$('scene').getBoundingClientRect(),x=view.left+p.x,y=view.top+p.y;
    if([...document.querySelectorAll('.mini-map,.walk-help,.compass,.technical-label')].some(el=>{
      const r=el.getBoundingClientRect();return x+22>r.left && x-22<r.right && y+22>r.top && y-22<r.bottom;
    })) return;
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
  scene.move(n.point, other ? bearing(n.point,other.point) : 0,0,n.floorZ);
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
    applyCalibration({metersPerPixel:scale,northYawDegrees:data.coordinateSystem.northYawDegrees});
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
  try {
    if(persist) localStorage.setItem(calibrationKey,JSON.stringify(settings));
    else localStorage.removeItem(calibrationKey);
  } catch {}
  if(review) {review.refresh();syncReview(review.state());}
  graph=buildGraph(data.paths,data.coordinateSystem.metersPerPixel,data.coordinateSystem.stationSpacing);
  if(scene) {scene.dispose();scene=null;$('scene').replaceChildren();}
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
    const blob = await scene.panoramaBlob(true), url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'previa-tecnica-estacao-' + id + '.png';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (e) { fail('Não foi possível exportar o panorama.'); }
  finally { button.disabled = false; button.textContent = 'Salvar prévia técnica 360°'; }
};
let plannedPilot=null;
async function exportPanoramas(pilot) {
  if(!scene || mode!=='walk') return;
  if(pilot ? !review?.pilotAllowed() : !review?.ready()) {
    fail(pilot?'Aprove as etapas, o piso e o ambiente antes do piloto.':'A produção aguarda as aprovações técnicas e do piloto.');
    return;
  }
  const dialog=$('batchDialog'),progress=$('batchProgress'),status=$('batchStatus');
  const originalYaw=scene.yaw,originalPitch=scene.pitch, archive=new ZipArchive(), origin=data.coordinateSystem.originPixels || [0,0];
  const technicalPilot=pilot && !review.sceneComplete();
  let cancelled=false;
  const cancel=e=>{e?.preventDefault();cancelled=true;status.textContent='Finalizando cancelamento…';};
  $('cancelBatch').onclick=cancel;dialog.oncancel=cancel;
  const stations=pilot?plannedPilot.nodes:graph.nodes,seen=new Set(stations.map(n=>n.id));
  progress.max=stations.length;progress.value=0;status.textContent='Preparando exportação…';dialog.showModal();
  try {
    const manifest={...data.coordinateSystem,version:3,published:!pilot,estimated:technicalPilot,pilot,coordinateSystem:'Local ENU em metros',
      panoramaCenterHeading:(data.coordinateSystem.northYawDegrees+360)%360,
      originPixels:origin,stations:[]};
    if(!pilot) {
      const {reviewItems,...mapData}=data;
      manifest.mapData=mapData;manifest.routes=graph.routes;
    }
    for(const node of stations) {
      if(cancelled) break;
      scene.move(node.point,0,0,node.floorZ);
      const blob=await scene.panoramaBlob(technicalPilot);
      const name='panoramas/estacao-'+String(node.id+1).padStart(4,'0')+'.png';
      await archive.add(name,blob);
      const en=localCoordinates(node.point,origin,data.coordinateSystem.metersPerPixel,data.coordinateSystem.northYawDegrees);
      const visibleMarkers=[];
      if(!pilot) for(const id of node.neighbors) {
        const marker=routeMarker(graph,node.id,id,data.coordinateSystem.metersPerPixel);
        if(marker && !blockedMarker(node.point,marker.point,data.structures,data.rides) && scene.canSee(marker.point,marker.z+0.45))
          visibleMarkers.push({id:id+1,point:marker.point,z:marker.z});
      }
      manifest.stations.push({id:node.id+1,file:name,pixel:node.point,east:en.east,north:en.north,
        z:node.floorZ+data.coordinateSystem.cameraHeight,height:data.coordinateSystem.cameraHeight,
        visits:node.visits,neighbors:node.neighbors.filter(n=>!pilot || seen.has(n)).map(n=>n+1),visibleMarkers});
      progress.value=manifest.stations.length;
      status.textContent=progress.value+' de '+stations.length+' panoramas';
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(!cancelled) {
      await archive.add('manifest.json',new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));
      const url=URL.createObjectURL(archive.finish()),a=document.createElement('a');
      a.href=url;a.download=pilot?'magic-vale-piloto-tecnico.zip':'magic-vale-producao.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      if(pilot) await review.markPilot(stations,!technicalPilot);
    }
  } catch(e) {fail('Falha na exportação dos panoramas: '+e.message);}
  finally {
    scene.move(selected.point,originalYaw,originalPitch,selected.floorZ);dialog.oncancel=null;dialog.close();
  }
}
$('pilotPanoramas').onclick=()=>{
  if(!scene || !review?.pilotAllowed()) {fail('Aprove as etapas, o piso e o ambiente antes do piloto.');return;}
  plannedPilot=pilotStations(graph,selected,data.coordinateSystem.metersPerPixel);
  $('pilotSummary').textContent=plannedPilot.nodes.length+' estações: '+
    plannedPilot.nodes.map(n=>n.id+1).join(', ')+'. '+(plannedPilot.curve?'Curva incluída. ':'Sem curva identificada. ')+
    (plannedPilot.branch?'Bifurcação incluída.':'Sem bifurcação identificada.');
  $('pilotDialog').showModal();
};
$('closePilot').onclick=()=>$('pilotDialog').close();
$('confirmPilot').onclick=()=>{$('pilotDialog').close();if(plannedPilot) exportPanoramas(true);};
$('batchPanoramas').onclick=()=>exportPanoramas(false);
$('original').onclick = () => $('planDialog').showModal();
$('closeDialog').onclick = () => $('planDialog').close();
$('planDialog').addEventListener('click', e => { if (e.target === $('planDialog')) $('planDialog').close(); });
new ResizeObserver(drawMap).observe(canvas.parentElement);

async function init() {
  try {
    if(new URLSearchParams(location.search).get('editor')!=='1') {
      const response=await fetch('assets/tour/manifest.json');
      if(response.ok) {
        const candidate=await response.json();
        if(candidate.published===true && !validPublishedTour(candidate)) throw new Error('Passeio publicado inválido');
        if(validPublishedTour(candidate)) publishedTour=candidate;
      }
    }
    if(publishedTour) {
      data=publishedTour.mapData;graph=publishedGraph(publishedTour);
      document.body.classList.add('published-tour');
      image=new Image();image.src='assets/images/'+(data.assets?.map || 'implantacao-mapa.png');await image.decode();
      $('miniCanvas').height=Math.round(410*data.coordinateSystem.height/data.coordinateSystem.width);
      listPlaces();choose(nearestNode(graph.nodes,data.places[0].point),0);
      $('loading').hidden=true;document.querySelector('main').inert=false;drawMap();return;
    }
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
    const surfaces=await fetch('assets/data/surfaces'+suffix+'.json');
    if(!surfaces.ok) throw new Error('Superfícies indisponíveis');
    data.surfaces=await surfaces.json();
    if(originalLayout) {
      const access=await fetch('assets/data/access-original.json');
      if(!access.ok) throw new Error('Acessos indisponíveis');
      data.roadOutline=await access.json();
    }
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
    review=await mountReview(data,originalLayout?'original':'implantation',syncReview,readRegistration);
    $('registrationDialog').addEventListener('close',()=>{
      review.refresh();syncReview(review.state());
    });
    $('miniCanvas').height = Math.round(410 * data.coordinateSystem.height / data.coordinateSystem.width);
    listPlaces();
    createEditor(data,original,applyGeometry);
    choose(nearestNode(graph.nodes, data.places[0].point), 0);
    $('loading').hidden = true;document.querySelector('main').inert=false;drawMap();
  } catch (e) { fail('Não foi possível carregar o mapa. Confira os arquivos e tente novamente.'); }
}
init();
