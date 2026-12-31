import { boundary, earthMetersPerPixel, projectPlan, fitNorth, defaultRegistration, assessOutline,inspectPlacement } from './registration.js';
import {captureDiagnostics} from './capture-calibration.js';
import {referenceCalibration} from './reference-calibration.js';
import {fitViewport,screenToWorld} from './map-viewport.js';
import {mountSurvey} from './survey-ui.js';
import {registrationNorth,readRegistration} from './overlay.js';

const $=id=>document.getElementById(id), dialog=$('registrationDialog');
const canvas=$('registrationCanvas'), ctx=canvas.getContext('2d'), sourceCanvas=$('sourceCanvas');
let images,outline,access=[],cuts=[],initial,transform,viewport,drag,matching=false,pairs=[],pending=null,northDegrees=15;
let fitWorker=null,fitResult=null,alternatives=[],referenceReport=null;
const survey=mountSurvey(()=>fitView());
function showReferenceMetrics() {
  if(!referenceReport) return;
  const r=referenceReport;
  $('referenceMetrics').textContent='Referência medida por correspondências visuais: '+r.plan.inliers+
    ' pontos consistentes, desvio RMS '+r.plan.errors.rmse.toFixed(2)+' px da captura no ajuste de 15°. Rotação visual livre '+
    r.plan.unconstrainedRotationDegrees.toFixed(2)+'°. Rotação atual com norte alinhado '+northDegrees.toFixed(2)+
    '°. A escala física ainda precisa de medida real.';
}
function showCaptureDiagnostics() {
  const d=captureDiagnostics(),root=$('captureDiagnostics'),table=document.createElement('table');
  const row=values=>{const tr=document.createElement('tr');for(const v of values){const td=document.createElement('td');td.textContent=v;tr.append(td);}table.append(tr);};
  row(['Referência','m/px','Perímetro (m)','Área (m²)','Dif. perímetro','Dif. área']);
  for(const r of d.rows) row([r.method,r.scale.toFixed(6),r.perimeter.toFixed(2),r.area.toFixed(2),
    r.perimeterDifferencePercent.toFixed(2)+'%',r.areaDifferencePercent.toFixed(2)+'%']);
  const p=document.createElement('p');p.textContent='Contorno traçado '+d.perimeterPixels.toFixed(2)+' px e '+d.areaPixels.toFixed(1)+
    ' px². Valores informados '+d.reportedPerimeter+' m e '+d.reportedArea+' m². Na linha v=500, intervalos u '+
    d.section500.map(([a,b])=>'['+a.toFixed(1)+', '+b.toFixed(1)+']').join(' e ')+
    '. A barra e os vértices são leituras aproximadas. A divergência pode refletir a leitura da imagem ou a projeção. Confirme com KML ou levantamento.';
  root.replaceChildren(p,table);
}
showCaptureDiagnostics();
function image(url) {
  return new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url;
  });
}
function coords(e,element) {
  const r=element.getBoundingClientRect();
  return [(e.clientX-r.left)*element.width/r.width,(e.clientY-r.top)*element.height/r.height];
}
function fitView() {
  if(!outline || !transform) return;
  viewport=fitViewport([...boundary,...outline.map(p=>projectPlan(p,transform)),...(survey.overlay()?.points || [])],canvas.width,canvas.height,32);
  draw();
}
function worldCoords(e) {return screenToWorld(coords(e,canvas),viewport);}
function layers(g,base) {
  if(base==='earth') g.drawImage(images.earth,0,0);
  else {
    const {referenceScale:s,referenceOffset:[x,y]}=referenceCalibration;
    g.save();g.scale(1/s,1/s);g.translate(-x,-y);g.drawImage(images.reference,0,0);g.restore();
  }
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
  if(!images || !transform || !viewport) return;
  if(fitResult && JSON.stringify(fitResult.transform)!==JSON.stringify(transform)) {
    fitResult=null;$('fitBoundsStatus').textContent='';
  }
  if(alternatives.length && (alternatives[0].scale!==transform.scale || alternatives[0].northDegrees!==transform.northDegrees)) {
    alternatives=[];$('placementOptions').hidden=true;$('placementOptionsStatus').textContent='';
  }
  ctx.fillStyle='#203c30';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.save();ctx.translate(viewport.ox,viewport.oy);ctx.scale(viewport.scale,viewport.scale);
  layers(ctx,$('registrationBase').value);
  const surveyLayer=survey.overlay();
  if(surveyLayer && $('registrationBase').value==='earth') {
    ctx.save();ctx.strokeStyle='#35eaff';ctx.lineWidth=3;ctx.setLineDash([8,4]);ctx.beginPath();
    surveyLayer.points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.stroke();ctx.setLineDash([]);
    for(const [a,b] of surveyLayer.anchors) {ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();}
    ctx.restore();
  }
  for(const [i,t] of alternatives.entries()) {
    ctx.save();ctx.strokeStyle=['#55e6ff','#ffb64e','#c9a4ff','#79ff94'][i];ctx.lineWidth=3;ctx.setLineDash([7,5]);ctx.beginPath();
    outline.forEach((p,j)=>{const q=projectPlan(p,t);j?ctx.lineTo(...q):ctx.moveTo(...q);});ctx.closePath();ctx.stroke();ctx.restore();
  }
  if($('registrationGrid').checked) {
    const step=20/earthMetersPerPixel;
    ctx.save();ctx.rotate(-transform.northDegrees*Math.PI/180);
    ctx.strokeStyle='#ffffff44';ctx.lineWidth=1;
    for(let t=-4000;t<=4000;t+=step) {
      ctx.beginPath();ctx.moveTo(t,-4000);ctx.lineTo(t,4000);ctx.moveTo(-4000,t);ctx.lineTo(4000,t);ctx.stroke();
    }
    ctx.restore();
  }
  for(const [i,p] of boundary.entries()) {
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(...p,3,0,Math.PI*2);ctx.fill();
    ctx.font='bold 15px sans-serif';ctx.lineWidth=3;ctx.strokeStyle='#172f28';
    const label=String.fromCharCode(65+i);ctx.strokeText(label,p[0]+5,p[1]-5);ctx.fillText(label,p[0]+5,p[1]-5);
  }
  if(matching) for(const pair of pairs) {
    ctx.fillStyle='#ff4770';ctx.beginPath();ctx.arc(...pair.target,6,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
  if($('registrationGrid').checked) {
    const bar=20/earthMetersPerPixel*viewport.scale;
    ctx.fillStyle='#fff';ctx.fillRect(18,canvas.height-25,bar,4);ctx.font='15px sans-serif';ctx.fillText('20 m',18,canvas.height-33);
    ctx.save();ctx.translate(canvas.width-35,40);ctx.rotate(-transform.northDegrees*Math.PI/180);
    ctx.fillText('N',-5,-14);ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(-5,7);ctx.lineTo(5,7);ctx.closePath();ctx.fill();ctx.restore();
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
  if(images) {
    const north=registrationNorth();
    if(Math.abs(north-northDegrees)>0.01) {
      northDegrees=north;initial=defaultRegistration(northDegrees);transform=readRegistration();showReferenceMetrics();syncScale();fitView();
    } else draw();
    return;
  }
  $('registrationResult').textContent='Carregando imagens…';
  try {
    const [earth,reference,plan,original,response,accessResponse,cutResponse,registrationResponse]=await Promise.all([
      image('assets/images/terreno-google-earth.png'),image('assets/images/referencia-implantacao.png'),
      image('assets/images/planta-sobreposicao.png'),image('assets/images/planta-original.jpeg'),
      fetch('assets/data/plan-outline.json'),fetch('assets/data/access-original.json'),fetch('assets/data/plan-cuts.json'),
      fetch('assets/data/reference-registration.json')
    ]);
    if(!response.ok) throw new Error();
    if(!accessResponse.ok || !cutResponse.ok) throw new Error();
    outline=await response.json();access=await accessResponse.json();cuts=await cutResponse.json();images={earth,reference,plan,original};
    northDegrees=registrationNorth();
    if(registrationResponse.ok) {
      const r=await registrationResponse.json();
      referenceReport=r;showReferenceMetrics();
      $('referenceRegions').textContent=r.plan.regions.map(v=>'Coluna '+v.column+', faixa '+v.row+' · '+v.matches+
        ' pontos · RMS '+v.rmse.toFixed(2)+' px · P95 '+v.p95.toFixed(2)+' px').join('\n')+
        '\nDesvios em pixels da captura original, apenas para correspondências consistentes.';
    }
    for(const f of access) {
      const option=document.createElement('option');option.value=f.id;option.textContent=f.id+' · '+f.name;
      $('registrationFocus').append(option);
    }
    initial=defaultRegistration(northDegrees);transform=readRegistration();
    syncScale();fitView();
  } catch { $('registrationResult').textContent='Não foi possível carregar a sobreposição.'; }
};
$('closeRegistration').onclick=()=>dialog.close();
$('registrationBase').onchange=()=>{
  if($('registrationBase').value!=='earth') $('surveyOverlay').checked=false;
  fitView();
};
$('planOpacity').oninput=draw;$('registrationGrid').onchange=draw;
$('registrationFocus').onchange=draw;
$('fitRegistrationView').onclick=fitView;
$('testRegistration').onclick=()=>{
  if(!transform) return;
  transform={x:219,y:191,scale:0.43,northDegrees};syncScale();remember();fitView();
};
$('referenceRegistration').onclick=()=>{
  if(!initial) return;
  $('registrationBase').value='earth';transform={...initial};syncScale();remember();fitView();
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
  const p=worldCoords(e);
  if(matching) {
    if(pending) {pairs.push({source:pending,target:p});pending=null;hint();}
    return;
  }
  drag={p,x:transform.x,y:transform.y,id:e.pointerId};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!drag || drag.id!==e.pointerId) return;
  const p=worldCoords(e);transform.x=drag.x+p[0]-drag.p[0];transform.y=drag.y+p[1]-drag.p[1];draw();
};
canvas.onpointerup=canvas.onpointercancel=()=>{if(drag) remember();drag=null;};
$('matchPoints').onclick=()=>{
  if(!images) return;
  if(matching) {endMatching();return;}
  matching=true;pairs=[];pending=null;
  sourceCanvas.hidden=false;$('matchHint').hidden=false;$('finishMatch').hidden=false;
  $('matchPoints').textContent='Cancelar ajuste';$('registrationBase').value='reference';$('surveyOverlay').checked=false;hint();
};
sourceCanvas.onpointerdown=e=>{if(matching) {pending=coords(e,sourceCanvas);hint();}};
$('finishMatch').onclick=()=>{
  if(pairs.length<2 || pending) return;
  try {
    transform=fitNorth(pairs.map(p=>p.source),pairs.map(p=>p.target),northDegrees);
    const residual=Math.sqrt(pairs.reduce((s,p)=>{
      const q=projectPlan(p.source,transform);return s+(q[0]-p.target[0])**2+(q[1]-p.target[1])**2;
    },0)/pairs.length)*earthMetersPerPixel;
    endMatching();syncScale();remember();fitView();
    $('registrationResult').textContent+=' Erro médio quadrático dos pontos: '+residual.toFixed(1)+' m.';
  } catch { $('matchHint').textContent='Escolha pontos distintos e bem distribuídos.'; }
};
$('resetRegistration').onclick=()=>{
  if(!initial) return;
  transform={...initial};endMatching();syncScale();remember();fitView();
};
$('fitBoundary').onclick=()=>{
  if(!transform || fitWorker) return;
  if(matching) endMatching();
  const snapshot=JSON.stringify(transform);
  $('fitBoundary').disabled=true;$('fitBoundsStatus').textContent='Calculando os limites da escala…';
  const finish=()=>{fitWorker?.terminate();fitWorker=null;$('fitBoundary').disabled=false;};
  try {
    fitWorker=new Worker(new URL('./fit-worker.js',import.meta.url),{type:'module'});
    fitWorker.onmessage=({data})=>{
      finish();
      if(data.error || !data.result) {$('fitBoundsStatus').textContent='Não foi possível calcular o encaixe. '+(data.error || '');return;}
      if(JSON.stringify(transform)!==snapshot) {$('fitBoundsStatus').textContent='O encaixe mudou durante o cálculo. Execute novamente.';return;}
      fitResult=data.result;transform={...fitResult.transform};syncScale();remember();fitView();
      const low=transform.scale*earthMetersPerPixel,high=fitResult.upperScale*earthMetersPerPixel;
      $('fitBoundsStatus').textContent='Escala viável '+low.toFixed(6)+' m/px · limite superior numérico '+high.toFixed(6)+
        ' m/px · diferença '+(high-low).toFixed(7)+' m/px. '+(fitResult.withinTolerance?'Dentro da tolerância numérica.':'Limite de busca atingido.')+
        ' Referência baseada nos contornos traçados.';
    };
    fitWorker.onerror=()=>{finish();$('fitBoundsStatus').textContent='Falha ao executar o cálculo de encaixe.';};
    fitWorker.postMessage({outline,northDegrees,preferred:initial});
  } catch {finish();$('fitBoundsStatus').textContent='O navegador não conseguiu iniciar o cálculo de encaixe.';}
};
$('proposePlacements').onclick=()=>{
  if(!transform || fitWorker) return;
  if(matching) endMatching();
  const snapshot=JSON.stringify(transform);
  $('placementOptionsStatus').textContent='Buscando posições válidas nesta escala…';
  const finish=()=>{fitWorker?.terminate();fitWorker=null;$('proposePlacements').disabled=false;};
  $('proposePlacements').disabled=true;
  try {
    fitWorker=new Worker(new URL('./fit-worker.js',import.meta.url),{type:'module'});
    fitWorker.onmessage=({data})=>{
      finish();
      if(data.error || JSON.stringify(transform)!==snapshot) {
        $('placementOptionsStatus').textContent=data.error || 'O encaixe mudou durante a busca. Execute novamente.';return;
      }
      alternatives=data.alternatives || [];
      const list=$('placementChoice');list.replaceChildren();
      alternatives.forEach((p,i)=>list.append(new Option('Posição '+(i+1)+' · origem '+p.x.toFixed(1)+', '+p.y.toFixed(1)+' px',String(i))));
      $('placementOptions').hidden=!alternatives.length;
      $('placementOptionsStatus').textContent=alternatives.length?alternatives.length+' posição(ões) válida(s) na amostra. Contornos tracejados mostram as opções.':
        'Nenhuma posição válida encontrada na grade de amostragem.';
      draw();
    };
    fitWorker.onerror=()=>{finish();$('placementOptionsStatus').textContent='Falha na busca de posições.';};
    fitWorker.postMessage({mode:'alternatives',outline,transform});
  } catch {finish();$('placementOptionsStatus').textContent='O navegador não conseguiu iniciar a busca.';}
};
$('placementChoice').onchange=()=>{
  const t=alternatives[Number($('placementChoice').value)];if(!t) return;
  transform={...t};syncScale();remember();fitView();
};
$('exportRegistration').onclick=()=>{
  if(!transform) return;
  const blob=new Blob([JSON.stringify({coordinateSystem:'Google Earth capture pixels',...transform,
    earthMetersPerPixel,assessment:assessOutline(outline,transform),fitBounds:fitResult},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='magic-vale-encaixe.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
dialog.addEventListener('close',()=>{
  if(matching) endMatching();
  if(fitWorker) {fitWorker.terminate();fitWorker=null;$('fitBoundary').disabled=false;$('proposePlacements').disabled=false;
    $('fitBoundsStatus').textContent='';$('placementOptionsStatus').textContent='';}
});
