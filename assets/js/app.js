import { buildGraph, nearestNode, bearing, distance, horizontalSections } from './graph.js';
import { createScene } from './scene.js';

const $ = id => document.getElementById(id);
const canvas = $('mapCanvas'), ctx = canvas.getContext('2d');
let data, graph, image, selected, activePlace = 0, mode = 'map', scene, transform, zoom = 1;
let pan = { x: 0, y: 0 }, drag = null, lookDrag = null;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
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
  const scale = Math.min(rect.width / width, rect.height / height) * zoom;
  const x = (rect.width - width * scale) / 2 + pan.x;
  const y = (rect.height - height * scale) / 2 + pan.y;
  transform = { scale, x, y };
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.drawImage(image, 0, 0, width, height);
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
function setZoom(next, cx, cy) {
  if (!transform) return;
  const r = canvas.getBoundingClientRect();
  cx ??= r.width / 2; cy ??= r.height / 2;
  const u = (cx - transform.x) / transform.scale, v = (cy - transform.y) / transform.scale;
  zoom = clamp(next, 1, 12);
  const scale = Math.min(r.width / data.coordinateSystem.width, r.height / data.coordinateSystem.height) * zoom;
  pan.x = cx - u * scale - (r.width - data.coordinateSystem.width * scale) / 2;
  pan.y = cy - v * scale - (r.height - data.coordinateSystem.height * scale) / 2;
  if (zoom === 1) pan = { x: 0, y: 0 };
  drawMap();
}
function changeMode(next) {
  if (!data) return;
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
  const north = -165 * Math.PI / 180;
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
    const p = mapPoint(e.clientX, e.clientY), n = nearestNode(graph.nodes, p);
    if (distance(n.point, p) * transform.scale < 28) choose(n);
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
$('original').onclick = () => $('planDialog').showModal();
$('closeDialog').onclick = () => $('planDialog').close();
$('planDialog').addEventListener('click', e => { if (e.target === $('planDialog')) $('planDialog').close(); });
new ResizeObserver(drawMap).observe(canvas.parentElement);

async function init() {
  try {
    const response = await fetch('assets/data/park.json');
    if (!response.ok) throw new Error('Dados indisponíveis');
    data = await response.json();
    const trees = await fetch('assets/data/trees.json');
    if (!trees.ok) throw new Error('Vegetação indisponível');
    data.trees = await trees.json();
    graph = buildGraph(data.paths, data.coordinateSystem.metersPerPixel, data.coordinateSystem.stationSpacing);
    image = new Image();
    image.src = 'assets/images/implantacao-mapa.png';
    await image.decode();
    data.places.forEach((p, i) => {
      const b = document.createElement('button'); b.textContent = p.name;
      b.onclick = () => {
        choose(nearestNode(graph.nodes, p.point), i);
        if (mode === 'walk') changeMode('walk');
      };
      $('places').append(b);
    });
    choose(nearestNode(graph.nodes, data.places[0].point), 0);
    $('loading').hidden = true; drawMap();
  } catch (e) { fail('Não foi possível carregar o mapa. Confira os arquivos e tente novamente.'); }
}
init();
