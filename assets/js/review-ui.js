import {featuresOf,featureSummary,metricSections,contextKey,sourceFingerprint,pilotKey,stationPlan,itemReady,productionReady,validMesh,validImage,validOutline,outlineFeature,projectionDeviation,validLighting} from './review-data.js';
import {localCoordinates} from './archive.js';
import {inspectPlacement,earthMetersPerPixel} from './registration.js';
import {buildReviewedMesh,meshTemplate} from './mesh-builder.js';
import {mountSurfaceAudit} from './surface-audit-ui.js';

const $=id=>document.getElementById(id);
function database() {
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open('magic-vale-review',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('reviews');
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
async function stored(key,value) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('reviews',value===undefined?'readonly':'readwrite'),s=tx.objectStore('reviews');
    const r=value===undefined?s.get(key):s.put(value,key);
    tx.oncomplete=()=>{db.close();resolve(r.result);};tx.onerror=()=>{db.close();reject(tx.error);};
  });
}
function download(name,content) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(content)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function imageData(file) {
  return new Promise((resolve,reject)=>{
    const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);
  });
}
export async function mountReview(data,layout,onChange,registration) {
  let state={version:1,bandMeters:1,toleranceMeters:2*data.coordinateSystem.metersPerPixel,approvals:{},items:{}},features,key,selected=0,saveError=false;
  const storageKey='review-'+layout;
  try {state=await stored(storageKey) || state;} catch {saveError=true;}
  const outline=await fetch('assets/data/plan-outline.json').then(r=>r.json());
  const cuts=await fetch('assets/data/plan-cuts.json').then(r=>r.json());
  const sources=await sourceFingerprint();
  const dialog=$('reviewDialog'),select=$('reviewItem'),canvas=$('reviewCrop'),ctx=canvas.getContext('2d');
  const plan=new Image();plan.onload=()=>{if(dialog.open) crop();if($('orthoDialog').open) drawOrtho();};
  plan.src='assets/images/'+(data.assets?.map || 'implantacao-mapa.png');
  mountSurfaceAudit(data,layout,plan,outline);
  function refresh() {
    features=featuresOf(data);
    state.toleranceMeters ??= 2*data.coordinateSystem.metersPerPixel;
    key=contextKey(data,features,{bandMeters:state.bandMeters,toleranceMeters:state.toleranceMeters,
      scaleEvidence:state.scaleEvidence || '',lighting:state.lighting || null,registration:registration(),outline,cuts,sources});
    data.lighting=state.lighting || null;
    data.sectionBandMeters=state.bandMeters;
    if(state.itemContext!==key) {
      for(const r of Object.values(state.items)) r.approved=false;
      state.itemContext=key;delete state.pilotGenerated;delete state.pilotStations;delete state.pilotComplete;
    }
    if(state.approvals?.pilot!==pilotKey(key,state.items)) {
      // A changed drawing, scale, registration or review invalidates the pilot.
      if(state.approvals?.pilot) delete state.approvals.pilot;
    }
    if(state.pilotGenerated && state.pilotGenerated!==pilotKey(key,state.items)) {
      delete state.pilotGenerated;delete state.pilotStations;delete state.pilotComplete;
    }
    data.reviewItems=state.items;
  }
  function notify() {refresh();onChange(state,features);}
  async function save() {
    try {await stored(storageKey,state);saveError=false;}
    catch {saveError=true;}
    $('reviewStatus').textContent=saveError?'Não foi possível salvar neste navegador. Exporte a revisão.':'Revisão salva neste navegador.';
  }
  function current() {return features[selected];}
  function item() {return state.items[current().id] ||= {};}
  function crop() {
    const f=current(),b=f.bounds;ctx.clearRect(0,0,canvas.width,canvas.height);
    if(!plan.complete || !plan.naturalWidth) return;
    const w=data.coordinateSystem.width,h=data.coordinateSystem.height;
    const pad=Math.max(12,Math.max(b.maxU-b.minU,b.maxV-b.minV)*0.12);
    const x=Math.max(0,b.minU-pad),y=Math.max(0,b.minV-pad);
    const rw=Math.min(w,b.maxU+pad)-x,rh=Math.min(h,b.maxV+pad)-y;
    const s=Math.min(canvas.width/rw,canvas.height/rh),ox=(canvas.width-rw*s)/2,oy=(canvas.height-rh*s)/2;
    ctx.save();ctx.translate(ox,oy);ctx.scale(s,s);ctx.translate(-x,-y);
    ctx.drawImage(plan,0,0,w,h);ctx.strokeStyle='#ffdb36';ctx.lineWidth=2/s;
    if(f.shape!=='base') {
      if(f.shape==='symbol') {ctx.beginPath();ctx.rect(b.minU,b.minV,b.maxU-b.minU,b.maxV-b.minV);ctx.stroke();}
      else for(const ring of f.rings || [f.points]) {
        ctx.beginPath();ring.forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v));
        if(f.shape==='polygon') ctx.closePath();ctx.stroke();
      }
      const mesh=state.items[f.id]?.mesh;
      if(validMesh(mesh,data.coordinateSystem)) {
        ctx.strokeStyle='#ff52ce';ctx.lineWidth=1/s;
        for(const tri of mesh.triangles) {
          ctx.beginPath();tri.forEach((n,i)=>{const [u,v]=mesh.vertices[n];i?ctx.lineTo(u,v):ctx.moveTo(u,v);});
          ctx.closePath();ctx.stroke();
        }
      }
      const outline=state.items[f.id]?.outline;
      if(validOutline(outline,data.coordinateSystem)) {
        ctx.strokeStyle='#42ffbf';ctx.lineWidth=2/s;ctx.beginPath();
        for(const ring of outlineFeature(outline).rings) {
          ring.forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v));ctx.closePath();
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function showItem() {
    const f=current(),r=state.items[f.id] || {},s=featureSummary(f,data.coordinateSystem.metersPerPixel);
    $('reviewSummary').textContent=f.id+' · '+f.kind+' · centro visual u='+s.center[0].toFixed(1)+
      ', v='+s.center[1].toFixed(1)+' px. Caixa estimada '+s.width.toFixed(1)+' × '+s.depth.toFixed(1)+
      ' m. Direção da maior aresta '+s.heading.toFixed(0)+'° na imagem.';
    $('reviewQuestion').textContent=f.question;
    $('reviewNotes').value=r.notes || '';
    $('reviewWidth').value=r.width ?? '';
    $('reviewElevations').value=r.elevations ? JSON.stringify(r.elevations) : '';
    $('reviewPathFields').hidden=f.kind!=='caminho';
    $('reviewOutlineFields').hidden=!['symbol','line'].includes(f.shape);
    $('reviewOutline').value=r.outline?JSON.stringify(r.outline):'';
    $('reviewMeshFields').hidden=f.kind==='ambiente';
    $('reviewBuilderFields').hidden=f.kind==='ambiente';
    $('reviewBuildSpec').value=r.buildSpec?JSON.stringify(r.buildSpec,null,2):'';
    $('reviewImageField').hidden=f.kind!=='ambiente';
    $('reviewApproveItem').checked=!!r.approved;
    const reference=validOutline(r.outline,data.coordinateSystem)?outlineFeature(r.outline):f.shape==='polygon'?f:null;
    $('reviewAssetStatus').textContent=r.mesh && reference && validMesh(r.mesh,data.coordinateSystem)?
      'Desvio amostrado da projeção: '+projectionDeviation(reference,r.mesh,data.coordinateSystem.metersPerPixel).toFixed(2)+' m. Magenta indica a malha.':
      r.mesh?'Malha carregada.':r.image?'Panorama carregado.':'Sem arquivo de referência 3D.';
    crop();
  }
  function stages() {
    $('bandMeters').value=state.bandMeters;
    $('toleranceMeters').value=state.toleranceMeters;
    $('resolutionNote').textContent='Um pixel equivale a aproximadamente '+data.coordinateSystem.metersPerPixel.toFixed(3)+' m. A tolerância proposta deve ser aprovada.';
    const placement=inspectPlacement(outline,registration());
    const mismatch=Math.abs(registration().scale*earthMetersPerPixel-data.coordinateSystem.metersPerPixel)*
      Math.max(data.coordinateSystem.width,data.coordinateSystem.height);
    const overlapOK=layout==='original' && placement.outsideArea<1e-5 &&
      mismatch<=state.toleranceMeters && !!state.scaleEvidence?.trim();
    $('scaleEvidence').value=state.scaleEvidence || '';
    $('sunAzimuth').value=state.lighting?.azimuth ?? '';
    $('sunAltitude').value=state.lighting?.altitude ?? '';
    $('overlapStatus').textContent=layout!=='original'?'Use a planta original para aprovar a produção.':
      'Fora do limite: '+placement.outsideArea.toFixed(1)+' m². Divergência máxima de escala no mapa: '+
      mismatch.toFixed(2)+' m. Informe a medida real usada e resolva os conflitos.';
    const plan=stationPlan(key,features,state.items,data.coordinateSystem,state.toleranceMeters);
    $('exceptionList').textContent=(!plan.connected?'Percursos desconectados nas cotas informadas.\n':'')+plan.exceptions.map(e=>e.station+' · u='+e.point[0].toFixed(2)+
      ', v='+e.point[1].toFixed(2)+' · piso '+e.floorZ.toFixed(2)+' m · '+
      e.visits.map(v=>v.pathId+' '+v.distance.toFixed(2)+' m ('+v.kind+')').join(', ')).join('\n') || 'Nenhuma exceção.';
    for(const k of ['overlap','sections','flat','coverage','lighting','exceptions','pilot']) {
      const box=$('approve-'+k);
      const expected=k==='pilot'?pilotKey(key,state.items):k==='exceptions'?plan.key:key;
      box.checked=state.approvals[k]===expected;
      if(k==='overlap') {
        box.disabled=!overlapOK;
        if(!overlapOK) {box.checked=false;delete state.approvals.overlap;}
      }
      if(k==='pilot') box.disabled=!state.pilotComplete || state.pilotGenerated!==pilotKey(key,state.items);
      if(k==='lighting') {box.disabled=!validLighting(state.lighting);if(box.disabled) delete state.approvals.lighting;}
      if(k==='exceptions') {
        box.disabled=!plan.measured || !plan.connected;
        if(!plan.measured || !plan.connected || !box.checked) delete state.approvals.exceptions;
      }
    }
    $('reviewProgress').textContent=features.filter(f=>itemReady(f,state.items[f.id],data.coordinateSystem,state.toleranceMeters)).length+
      ' de '+features.length+' elementos completos. '+(ready()?'Produção liberada.':'Produção pendente.');
    $('pilotReviewStatus').textContent=state.pilotStations?'Último piloto exportado: '+state.pilotStations.join(', ')+
      (state.pilotComplete?'.':' · prévia incompleta, sem aprovação final.'):'Nenhum piloto exportado nesta revisão.';
  }
  function overlapAllowed() {
    if(layout!=='original' || !state.scaleEvidence?.trim()) return false;
    const placement=inspectPlacement(outline,registration());
    const mismatch=Math.abs(registration().scale*earthMetersPerPixel-data.coordinateSystem.metersPerPixel)*
      Math.max(data.coordinateSystem.width,data.coordinateSystem.height);
    return placement.outsideArea<1e-5 && mismatch<=state.toleranceMeters;
  }
  function ready() {return overlapAllowed() && productionReady(state,key,features,data.coordinateSystem);}
  function sceneComplete() {return features.every(f=>itemReady(f,state.items[f.id],data.coordinateSystem,state.toleranceMeters));}
  function pilotAllowed() {
    const plan=stationPlan(key,features,state.items,data.coordinateSystem,state.toleranceMeters);
    return overlapAllowed() && validLighting(state.lighting) && ['overlap','sections','flat','coverage','lighting'].every(k=>state.approvals[k]===key) &&
      plan.measured && plan.connected && plan.key===state.approvals.exceptions &&
      ['BASE-001','FUN-001'].every(id=>itemReady(features.find(f=>f.id===id),state.items[id],data.coordinateSystem));
  }
  function update() {notify();stages();save();}
  $('reviewOpen').onclick=()=>{
    refresh();select.replaceChildren();
    features.forEach((f,i)=>{const o=document.createElement('option');o.value=i;o.textContent=f.id+' · '+f.name;select.append(o);});
    select.value=String(selected);showItem();stages();dialog.showModal();
  };
  $('reviewClose').onclick=()=>dialog.close();
  select.onchange=()=>{selected=Number(select.value);showItem();};
  function edit() {
    const r=item();r.approved=false;$('reviewApproveItem').checked=false;
    r.notes=$('reviewNotes').value;
    if(current().kind==='caminho') {
      r.width=Number($('reviewWidth').value);
      try {r.elevations=JSON.parse($('reviewElevations').value);} catch {delete r.elevations;}
    }
    if(!$('reviewOutlineFields').hidden) {
      try {r.outline=JSON.parse($('reviewOutline').value);} catch {delete r.outline;}
    }
    update();
  }
  for(const id of ['reviewNotes','reviewWidth','reviewElevations','reviewOutline']) $(id).onchange=edit;
  $('reviewOutline').addEventListener('change',()=>{
    const r=item();if(r.buildSpec) {delete r.mesh;r.approved=false;$('reviewApproveItem').checked=false;update();}
  });
  $('meshTemplate').onclick=()=>{
    const r=item();r.buildSpec=meshTemplate(current(),r.outline);delete r.mesh;r.approved=false;
    $('reviewApproveItem').checked=false;$('reviewBuildSpec').value=JSON.stringify(r.buildSpec,null,2);update();crop();
    $('reviewAssetStatus').textContent='Preencha as cotas e materiais com dados confirmados.';
  };
  $('reviewBuildSpec').onchange=()=>{
    const r=item();delete r.mesh;r.approved=false;$('reviewApproveItem').checked=false;
    try {r.buildSpec=JSON.parse($('reviewBuildSpec').value);} catch {delete r.buildSpec;}
    update();crop();
  };
  $('generateMesh').onclick=()=>{
    const r=item();
    try {
      const spec=JSON.parse($('reviewBuildSpec').value);
      const mesh=buildReviewedMesh(current(),spec,data.coordinateSystem,r.outline);
      r.buildSpec=spec;r.mesh=mesh;r.approved=false;$('reviewApproveItem').checked=false;update();showItem();
    } catch(e) {$('reviewAssetStatus').textContent=e.message;}
  };
  $('reviewMesh').onchange=async()=>{
    const file=$('reviewMesh').files[0];if(!file) return;
    try {
      const mesh=JSON.parse(await file.text());
      if(!validMesh(mesh,data.coordinateSystem)) throw new Error('Malha inválida.');
      item().mesh=mesh;delete item().buildSpec;item().approved=false;update();showItem();
    } catch(e) {$('reviewAssetStatus').textContent=e.message;}
    $('reviewMesh').value='';
  };
  $('reviewImage').onchange=async()=>{
    const file=$('reviewImage').files[0];if(!file) return;
    try {
      const bitmap=await createImageBitmap(file),w=bitmap.width,h=bitmap.height;bitmap.close();
      if(w!==2*h) throw new Error('O panorama deve ter proporção 2:1.');
      const image=await imageData(file);if(!validImage(image)) throw new Error('Use PNG, JPEG ou WebP.');
      item().image=image;item().imageWidth=w;item().imageHeight=h;item().approved=false;update();showItem();
    } catch(e) {$('reviewAssetStatus').textContent=e.message;}
    $('reviewImage').value='';
  };
  $('reviewApproveItem').onchange=()=>{
    const r=item();r.notes=$('reviewNotes').value;
    if(current().kind==='caminho') {
      r.width=Number($('reviewWidth').value);
      try {r.elevations=JSON.parse($('reviewElevations').value);} catch {delete r.elevations;}
    }
    if(!$('reviewOutlineFields').hidden) {
      try {r.outline=JSON.parse($('reviewOutline').value);} catch {delete r.outline;}
    }
    r.approved=$('reviewApproveItem').checked;
    if(r.approved && !itemReady(current(),r,data.coordinateSystem,state.toleranceMeters)) {
      r.approved=false;$('reviewApproveItem').checked=false;
      $('reviewAssetStatus').textContent='Informe notas e os dados exigidos antes de aprovar.';
    }
    update();
  };
  $('bandMeters').onchange=()=>{
    const n=Number($('bandMeters').value);
    if(n>=0.1 && n<=20) {state.bandMeters=n;update();} else $('bandMeters').value=state.bandMeters;
  };
  $('toleranceMeters').onchange=()=>{
    const n=Number($('toleranceMeters').value);
    if(n>0 && Number.isFinite(n)) {state.toleranceMeters=n;update();} else $('toleranceMeters').value=state.toleranceMeters;
  };
  $('scaleEvidence').onchange=()=>{
    state.scaleEvidence=$('scaleEvidence').value.trim();delete state.approvals.overlap;update();
  };
  for(const id of ['sunAzimuth','sunAltitude']) $(id).onchange=()=>{
    const a=$('sunAzimuth').value,h=$('sunAltitude').value;
    state.lighting={azimuth:a===''?null:Number(a),altitude:h===''?null:Number(h)};
    delete state.approvals.lighting;update();
  };
  for(const k of ['overlap','sections','flat','coverage','lighting','exceptions','pilot']) $('approve-'+k).onchange=()=>{
    const box=$('approve-'+k);
    if(box.checked) state.approvals[k]=k==='pilot'?pilotKey(key,state.items):
      k==='exceptions'?stationPlan(key,features,state.items,data.coordinateSystem,state.toleranceMeters).key:key;
    else delete state.approvals[k];
    update();
  };
  $('reviewSections').onclick=()=>{
    const {height,metersPerPixel,northYawDegrees}=data.coordinateSystem;
    const origin=data.coordinateSystem.originPixels || [0,0];
    download('magic-vale-faixas.json',{version:1,estimated:true,bandMeters:state.bandMeters,toleranceMeters:state.toleranceMeters,originPixels:origin,
      metersPerPixel,northYawDegrees,coordinateSystem:'ENU local',bands:metricSections(features,data.coordinateSystem,state.bandMeters),
      origin:localCoordinates(origin,origin,metersPerPixel,northYawDegrees)});
  };
  const ortho=$('orthoDialog'),orthoCanvas=$('orthoCanvas'),og=orthoCanvas.getContext('2d');
  function referenceFor(f,r) {
    return f.shape==='base'?null:['symbol','line'].includes(f.shape)?
      (validOutline(r?.outline,data.coordinateSystem)?outlineFeature(r.outline):null):f;
  }
  function deviationRow(f) {
    const r=state.items[f.id],ref=referenceFor(f,r),mesh=r?.mesh;
    const deviation=ref && validMesh(mesh,data.coordinateSystem)?projectionDeviation(ref,mesh,data.coordinateSystem.metersPerPixel):null;
    return {id:f.id,name:f.name,kind:f.kind,approved:!!r?.approved,deviationMeters:deviation,
      status:deviation===null?'sem comparação':deviation<=state.toleranceMeters?'dentro da tolerância':'fora da tolerância'};
  }
  function drawOrtho() {
    const w=data.coordinateSystem.width,h=data.coordinateSystem.height;
    if(orthoCanvas.width!==w || orthoCanvas.height!==h) {orthoCanvas.width=w;orthoCanvas.height=h;}
    og.clearRect(0,0,w,h);if(plan.complete && plan.naturalWidth) og.drawImage(plan,0,0,w,h);
    const id=$('orthoItem').value,shown=id==='all'?features:features.filter(f=>f.id===id);
    const mask=document.createElement('canvas');mask.width=w;mask.height=h;const mg=mask.getContext('2d');mg.fillStyle='#ff20c6';
    for(const f of shown) {
      if(id==='all' && f.kind==='base') continue;
      const m=state.items[f.id]?.mesh;if(!validMesh(m,data.coordinateSystem)) continue;
      for(const tri of m.triangles) {
        const p=tri.map(i=>m.vertices[i]);mg.beginPath();mg.moveTo(p[0][0],p[0][1]);
        mg.lineTo(p[1][0],p[1][1]);mg.lineTo(p[2][0],p[2][1]);mg.closePath();mg.fill();
      }
    }
    og.save();og.globalAlpha=Number($('orthoOpacity').value)/100;og.drawImage(mask,0,0);og.restore();og.strokeStyle='#ffe342';og.lineWidth=2;
    if(id!=='all') {
      const f=shown[0],ref=f && referenceFor(f,state.items[f.id]);
      if(ref) for(const ring of ref.rings || [ref.points]) {
        og.beginPath();ring.forEach(([u,v],i)=>i?og.lineTo(u,v):og.moveTo(u,v));og.closePath();og.stroke();
      }
      const row=f && deviationRow(f);
      $('orthoStatus').textContent=row?row.id+' · '+row.status+(row.deviationMeters===null?'':' · '+row.deviationMeters.toFixed(3)+' m'):'Sem elemento.';
    } else $('orthoStatus').textContent='Magenta indica a projeção das malhas disponíveis. O terreno base fica oculto nesta visão geral.';
  }
  $('openOrthographic').onclick=()=>{
    const list=$('orthoItem');list.replaceChildren(new Option('Todos os elementos','all'));
    for(const f of features) list.append(new Option(f.id+' · '+f.name,f.id));
    list.value=current().id;drawOrtho();ortho.showModal();
  };
  $('closeOrtho').onclick=()=>ortho.close();
  $('orthoItem').onchange=$('orthoOpacity').oninput=drawOrtho;
  $('orthoReport').onclick=()=>download('magic-vale-desvios.json',{estimated:true,toleranceMeters:state.toleranceMeters,
    method:'Distância amostrada entre projeção das malhas e contornos de referência',elements:features.map(deviationRow)});
  $('orthoPng').onclick=()=>orthoCanvas.toBlob(blob=>{
    if(!blob) return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='magic-vale-projecao.png';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  },'image/png');
  $('reviewExport').onclick=()=>download('magic-vale-revisao.json',{...state,layout,key});
  $('reviewImport').onchange=async()=>{
    const file=$('reviewImport').files[0];if(!file) return;
    try {
      const incoming=JSON.parse(await file.text());
      if(incoming.version!==1 || incoming.layout!==layout || !incoming.items || !incoming.approvals ||
        !(incoming.bandMeters>=0.1 && incoming.bandMeters<=20)) throw new Error('Revisão incompatível.');
      state={version:1,bandMeters:incoming.bandMeters,toleranceMeters:incoming.toleranceMeters || 2*data.coordinateSystem.metersPerPixel,
        lighting:validLighting(incoming.lighting)?incoming.lighting:null,items:incoming.items,approvals:{}};
      for(const r of Object.values(state.items)) r.approved=false;
      // Imported approvals require a new local review.
      notify();showItem();stages();await save();
    } catch(e) {$('reviewStatus').textContent=e.message;}
    $('reviewImport').value='';
  };
  refresh();notify();
  return {ready,pilotAllowed,sceneComplete,canWalk:()=>state.approvals.flat===key,
    markPilot:async(nodes,complete)=>{
      state.pilotGenerated=pilotKey(key,state.items);state.pilotStations=nodes.map(n=>n.id+1);state.pilotComplete=complete;
      delete state.approvals.pilot;stages();await save();
    },
    refresh:()=>{refresh();stages();},state:()=>state,features:()=>features};
}
