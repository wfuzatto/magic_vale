import { boundary, earthMetersPerPixel, projectPlan, fitNorth, defaultRegistration, assessOutline, fitWithinBoundary,inspectPlacement } from './registration.js';

const $=id=>document.getElementById(id), dialog=$('registrationDialog');
const canvas=$('registrationCanvas'), ctx=canvas.getContext('2d'), sourceCanvas=$('sourceCanvas');
let images,outline,access=[],cuts=[],initial,transform,drag,matching=false,pairs=[],pending=null,northDegrees=15;
const refRatio=1090/1612;
function image(url) {
  return new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url;
  });
}
function coords(e,element) {
  const r=element.getBoundingClientRect();
  return [(e.clientX-r.left)*element.width/r.width,(e.clientY-r.top)*element.height/r.height];
}
function layers(g,base) {
  if(base==='earth') g.drawImage(images.earth,0,0);
  else {g.save();g.scale(1/refRatio,1/refRatio);g.drawImage(images.reference,0,0);g.restore();}
  g.save();g.globalAlpha=Number($('planOpacity').value)/100;
  g.translate(transform.x,transform.y);g.rotate(-transform.northDegrees*Math.PI/180);
  g.scale(transform.scale,transform.scale);g.drawImage(images.plan,0,0);g.restore();
  g.strokeStyle='#ffd22e';g.lineWidth=2;g.beginPath();
  boundary.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.stroke();
  g.strokeStyle='#ff4fc6';g.fillStyle='#ff4fc6';g.lineWidth=3;g.font='13px sans-serif';
  for(const cut of cuts) {
    const [a,b]=cut.line.map(p=>projectPlan(p,transform));
    g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();g.fillText(cut.id,a[0]+4,a[1]-4);
  }
}
function detail(result) {
  const focus=access.find(x=>x.id===$('registrationFocus').value);
  if(focus) {
    try {result=inspectPlacement(focus.polygon,transform);}
    catch {$('focusMetrics').textContent='Contorno da região precisa de revisão.';return;}
  }
  $('focusMetrics').textContent=(focus?focus.name:'Contorno completo')+' · fora '+result.outsideArea.toFixed(1)+
    ' m² · menor distância entre bordas '+result.minimumClearance.toFixed(2)+' m.';
  const c=$('criticalCrop'),g=c.getContext('2d'),p=result.worstPoint || result.critical?.point;
  g.clearRect(0,0,c.width,c.height);if(!p) return;
  g.save();g.translate(c.width/2,c.height/2);g.scale(3,3);g.translate(-p[0],-p[1]);
  layers(g,'earth');
  if(focus) {
    g.strokeStyle='#ff4fc6';g.lineWidth=2;g.beginPath();
    focus.polygon.map(q=>projectPlan(q,transform)).forEach((q,i)=>i?g.lineTo(...q):g.moveTo(...q));g.closePath();g.stroke();
  }
  g.restore();
  g.strokeStyle='#ff4770';g.lineWidth=2;g.beginPath();g.arc(c.width/2,c.height/2,10,0,Math.PI*2);g.stroke();
}
function draw() {
  if(!images || !transform) return;
  ctx.clearRect(0,0,1040,780);
  layers(ctx,$('registrationBase').value);
  if($('registrationGrid').checked) {
    const step=20/earthMetersPerPixel;
    ctx.save();ctx.rotate(-transform.northDegrees*Math.PI/180);
    ctx.strokeStyle='#ffffff44';ctx.lineWidth=1;
    for(let t=-4000;t<=4000;t+=step) {
      ctx.beginPath();ctx.moveTo(t,-4000);ctx.lineTo(t,4000);ctx.moveTo(-4000,t);ctx.lineTo(4000,t);ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle='#fff';ctx.fillRect(18,750,step,4);ctx.font='15px sans-serif';ctx.fillText('20 m',18,742);
    ctx.save();ctx.translate(1000,40);ctx.rotate(-transform.northDegrees*Math.PI/180);
    ctx.fillText('N',-5,-14);ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(-5,7);ctx.lineTo(5,7);ctx.closePath();ctx.fill();ctx.restore();
  }
  for(const p of boundary) {ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(...p,3,0,Math.PI*2);ctx.fill();}
  if(matching) for(const pair of pairs) {
    ctx.fillStyle='#ff4770';ctx.beginPath();ctx.arc(...pair.target,6,0,Math.PI*2);ctx.fill();
  }
  const result=inspectPlacement(outline,transform);
  $('registrationResult').textContent='Escala estimada da planta: '+(transform.scale*earthMetersPerPixel).toFixed(3)+
    ' m/px. Contorno fora do limite: '+result.outside+' de '+result.samples+
    ' amostras. Maior afastamento: '+result.maxOutsideMeters.toFixed(1)+' m. Valores aproximados.';
  $('placementMetrics').textContent='Implantação traçada: '+result.footprintArea.toFixed(1)+' m² · Dentro: '+
    result.insideArea.toFixed(1)+' m² · Fora: '+result.outsideArea.toFixed(1)+' m² · Terreno livre: '+
    result.freeArea.toFixed(1)+' m² · Menor distância entre bordas: '+result.minimumClearance.toFixed(2)+' m.';
  detail(result);
}
function drawSource() {
  const g=sourceCanvas.getContext('2d');
  g.clearRect(0,0,1206,898);g.drawImage(images.original,0,0);
  for(const p of [...pairs.map(x=>x.source),...(pending?[pending]:[])]) {
    g.fillStyle='#ff4770';g.beginPath();g.arc(...p,8,0,Math.PI*2);g.fill();
  }
}
function syncScale() {
  $('planScale').value=String(transform.scale/initial.scale);
}
function endMatching() {
  matching=false;pending=null;pairs=[];
  sourceCanvas.hidden=true;$('matchHint').hidden=true;$('finishMatch').hidden=true;
  $('matchPoints').textContent='Ajustar por pontos';draw();
}
function hint() {
  $('matchHint').textContent=pending ? 'Agora marque o mesmo ponto no mapa da esquerda.' :
    'Marque um ponto na planta e depois o correspondente no mapa. Pares completos: '+pairs.length+'.';
  $('finishMatch').disabled=pairs.length<2 || !!pending;
  drawSource();draw();
}
$('registration').onclick=async()=>{
  dialog.showModal();
  if(images) {draw();return;}
  $('registrationResult').textContent='Carregando imagens…';
  try {
    const [earth,reference,plan,original,response,accessResponse,cutResponse]=await Promise.all([
      image('assets/images/terreno-google-earth.png'),image('assets/images/referencia-implantacao.png'),
      image('assets/images/planta-sobreposicao.png'),image('assets/images/planta-original.jpeg'),
      fetch('assets/data/plan-outline.json'),fetch('assets/data/access-original.json'),fetch('assets/data/plan-cuts.json')
    ]);
    if(!response.ok) throw new Error();
    if(!accessResponse.ok || !cutResponse.ok) throw new Error();
    outline=await response.json();access=await accessResponse.json();cuts=await cutResponse.json();images={earth,reference,plan,original};
    for(const f of access) {
      const option=document.createElement('option');option.value=f.id;option.textContent=f.id+' · '+f.name;
      $('registrationFocus').append(option);
    }
    try {
      const saved=JSON.parse(localStorage.getItem('magic-vale-calibration-v1'));
      if(Number.isFinite(saved?.northYawDegrees)) northDegrees=180+saved.northYawDegrees;
    } catch {}
    initial=defaultRegistration(northDegrees);transform={...initial};
    try {
      const saved=JSON.parse(localStorage.getItem('magic-vale-registration-v1'));
      if(saved && [saved.x,saved.y,saved.scale,saved.northDegrees].every(Number.isFinite) &&
        saved.scale>0 && Math.abs(saved.northDegrees-northDegrees)<0.01) transform=saved;
    } catch {}
    syncScale();draw();
  } catch { $('registrationResult').textContent='Não foi possível carregar a sobreposição.'; }
};
$('closeRegistration').onclick=()=>dialog.close();
$('registrationBase').onchange=draw;$('planOpacity').oninput=draw;$('registrationGrid').onchange=draw;
$('registrationFocus').onchange=draw;
$('testRegistration').onclick=()=>{
  if(!transform) return;
  transform={x:219,y:191,scale:0.43,northDegrees};syncScale();remember();draw();
};
function remember() {
  try {localStorage.setItem('magic-vale-registration-v1',JSON.stringify(transform));} catch {}
}
$('planScale').oninput=()=>{
  if(!transform) return;
  const anchor=projectPlan([500,400],transform);
  transform.scale=initial.scale*Number($('planScale').value);
  const after=projectPlan([500,400],transform);
  transform.x+=anchor[0]-after[0];transform.y+=anchor[1]-after[1];draw();remember();
};
canvas.onpointerdown=e=>{
  if(!transform) return;
  const p=coords(e,canvas);
  if(matching) {
    if(pending) {pairs.push({source:pending,target:p});pending=null;hint();}
    return;
  }
  drag={p,x:transform.x,y:transform.y,id:e.pointerId};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!drag || drag.id!==e.pointerId) return;
  const p=coords(e,canvas);transform.x=drag.x+p[0]-drag.p[0];transform.y=drag.y+p[1]-drag.p[1];draw();
};
canvas.onpointerup=canvas.onpointercancel=()=>{if(drag) remember();drag=null;};
$('matchPoints').onclick=()=>{
  if(!images) return;
  if(matching) {endMatching();return;}
  matching=true;pairs=[];pending=null;
  sourceCanvas.hidden=false;$('matchHint').hidden=false;$('finishMatch').hidden=false;
  $('matchPoints').textContent='Cancelar ajuste';$('registrationBase').value='reference';hint();
};
sourceCanvas.onpointerdown=e=>{if(matching) {pending=coords(e,sourceCanvas);hint();}};
$('finishMatch').onclick=()=>{
  if(pairs.length<2 || pending) return;
  try {
    transform=fitNorth(pairs.map(p=>p.source),pairs.map(p=>p.target),northDegrees);
    const residual=Math.sqrt(pairs.reduce((s,p)=>{
      const q=projectPlan(p.source,transform);return s+(q[0]-p.target[0])**2+(q[1]-p.target[1])**2;
    },0)/pairs.length)*earthMetersPerPixel;
    endMatching();syncScale();remember();
    $('registrationResult').textContent+=' Erro médio quadrático dos pontos: '+residual.toFixed(1)+' m.';
  } catch { $('matchHint').textContent='Escolha pontos distintos e bem distribuídos.'; }
};
$('resetRegistration').onclick=()=>{
  if(!initial) return;
  transform={...initial};endMatching();syncScale();remember();
};
$('fitBoundary').onclick=()=>{
  if(!transform) return;
  try {
    if(matching) endMatching();
    transform=fitWithinBoundary(outline,northDegrees,initial);
    syncScale();remember();draw();
    $('registrationResult').textContent+=' Encaixe máximo aproximado com norte fixo. Confira a escala real.';
  } catch { $('registrationResult').textContent='Não foi possível encaixar o contorno.'; }
};
$('exportRegistration').onclick=()=>{
  if(!transform) return;
  const blob=new Blob([JSON.stringify({coordinateSystem:'Google Earth capture pixels',...transform,
    earthMetersPerPixel,assessment:assessOutline(outline,transform)},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='magic-vale-encaixe.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
dialog.addEventListener('close',()=>{if(matching) endMatching();});
