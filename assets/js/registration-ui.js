import { boundary, earthMetersPerPixel, projectPlan, fitNorth, assessOutline, fitWithinBoundary } from './registration.js';

const $=id=>document.getElementById(id), dialog=$('registrationDialog');
const canvas=$('registrationCanvas'), ctx=canvas.getContext('2d'), sourceCanvas=$('sourceCanvas');
let images,outline,initial,transform,drag,matching=false,pairs=[],pending=null,northDegrees=15;
const refRatio=1090/1612;
// Landmarks read from the supplied corrected reference, expressed in Earth pixels.
const sourceMarks=[[370,435],[638,467],[941,613]];
const targetMarks=[[198,279],[382,255],[613,303]].map(([x,y])=>[x/refRatio,y/refRatio]);
function image(url) {
  return new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url;
  });
}
function coords(e,element) {
  const r=element.getBoundingClientRect();
  return [(e.clientX-r.left)*element.width/r.width,(e.clientY-r.top)*element.height/r.height];
}
function draw() {
  if(!images || !transform) return;
  ctx.clearRect(0,0,1040,780);
  if($('registrationBase').value==='earth') ctx.drawImage(images.earth,0,0);
  else {ctx.save();ctx.scale(1/refRatio,1/refRatio);ctx.drawImage(images.reference,0,0);ctx.restore();}
  ctx.save();ctx.globalAlpha=Number($('planOpacity').value)/100;
  ctx.translate(transform.x,transform.y);ctx.rotate(-transform.northDegrees*Math.PI/180);
  ctx.scale(transform.scale,transform.scale);ctx.drawImage(images.plan,0,0);ctx.restore();
  ctx.strokeStyle='#ffd22e';ctx.lineWidth=2;ctx.beginPath();
  boundary.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.stroke();
  for(const p of boundary) {ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(...p,3,0,Math.PI*2);ctx.fill();}
  if(matching) for(const pair of pairs) {
    ctx.fillStyle='#ff4770';ctx.beginPath();ctx.arc(...pair.target,6,0,Math.PI*2);ctx.fill();
  }
  const result=assessOutline(outline,transform);
  $('registrationResult').textContent='Escala estimada da planta: '+(transform.scale*earthMetersPerPixel).toFixed(3)+
    ' m/px. Contorno fora do limite: '+result.outside+' de '+result.samples+
    ' amostras. Maior afastamento: '+result.maxOutsideMeters.toFixed(1)+' m. Valores aproximados.';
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
    const [earth,reference,plan,original,response]=await Promise.all([
      image('assets/images/terreno-google-earth.png'),image('assets/images/referencia-implantacao.png'),
      image('assets/images/planta-sobreposicao.png'),image('assets/images/planta-original.jpeg'),
      fetch('assets/data/plan-outline.json')
    ]);
    if(!response.ok) throw new Error();
    outline=await response.json();images={earth,reference,plan,original};
    try {
      const saved=JSON.parse(localStorage.getItem('magic-vale-calibration-v1'));
      if(Number.isFinite(saved?.northYawDegrees)) northDegrees=180+saved.northYawDegrees;
    } catch {}
    initial=fitNorth(sourceMarks,targetMarks,northDegrees);transform={...initial};
    try {
      const saved=JSON.parse(localStorage.getItem('magic-vale-registration-v1'));
      if(saved && [saved.x,saved.y,saved.scale,saved.northDegrees].every(Number.isFinite) &&
        saved.scale>0 && Math.abs(saved.northDegrees-northDegrees)<0.01) transform=saved;
    } catch {}
    syncScale();draw();
  } catch { $('registrationResult').textContent='Não foi possível carregar a sobreposição.'; }
};
$('closeRegistration').onclick=()=>dialog.close();
$('registrationBase').onchange=draw;$('planOpacity').oninput=draw;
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
