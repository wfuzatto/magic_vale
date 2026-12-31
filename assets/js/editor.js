import {geometryOf,geometryKeys,validateGeometry} from './editor-data.js';

export function createEditor(data, original, onApply) {
  const $=id=>document.getElementById(id), dialog=$('editorDialog'), canvas=$('editorCanvas');
  const ctx=canvas.getContext('2d'), select=$('editorItem');
  const {width,height}=data.coordinateSystem;
  canvas.width=width;canvas.height=height;
  const image=new Image();image.src='assets/images/'+(data.assets?.map || 'implantacao-mapa.png');image.onload=()=>draw();
  let draft,items=[],itemIndex=0,vertex=0,drag=null,undo=[];
  function list() {
    items=[];
    for(const key of ['paths','structures','rides','coasters','places']) {
      draft[key].forEach((value,index)=>items.push({key,index,name:value.name}));
    }
    items.push({key:'road',index:0,name:'Via de contorno'});
    select.replaceChildren();
    for(let i=0;i<items.length;i++) {
      const option=document.createElement('option');option.value=String(i);option.textContent=items[i].name;
      select.append(option);
    }
    itemIndex=Math.min(itemIndex,items.length-1);select.value=String(itemIndex);
  }
  function item() {
    const entry=items[itemIndex];
    return {entry,value:entry.key==='road'?draft.road:draft[entry.key][entry.index]};
  }
  function points() {
    const {entry,value}=item();
    if(entry.key==='structures') return value.polygon;
    if(entry.key==='rides') return [value.center];
    if(entry.key==='places') return [value.point];
    return value.points;
  }
  function snapshot() {undo.push(structuredClone(draft));if(undo.length>50) undo.shift();}
  function draw() {
    if(!draft || !items.length) return;
    ctx.clearRect(0,0,width,height);if(image.complete && image.naturalWidth) ctx.drawImage(image,0,0);
    const {entry,value}=item(), pts=points();
    ctx.strokeStyle='#ffdf45';ctx.fillStyle='#ffdf45';ctx.lineWidth=2;
    if(entry.key==='rides') {
      ctx.beginPath();ctx.arc(...value.center,value.radius,0,Math.PI*2);ctx.stroke();
    } else {
      ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      if(['structures','road','coasters'].includes(entry.key)) ctx.closePath();
      ctx.stroke();
    }
    pts.forEach(([x,y],i)=>{
      ctx.fillStyle=i===vertex?'#ff4165':'#ffdf45';ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
    });
    $('editorHeightLabel').hidden=!['structures','rides','coasters'].includes(entry.key);
    $('editorHeight').value=entry.key==='coasters'?pts[vertex]?.[2]:(value.height||'');
    $('editorRoofLabel').hidden=entry.key!=='structures';
    if(entry.key==='structures') $('editorRoof').value=value.open?'open':value.roofType==='tile'?'tile':'flat';
    $('editorRadiusLabel').hidden=entry.key!=='rides';$('editorRadius').value=value.radius||'';
    const min=['structures','road','coasters'].includes(entry.key)?3:2;
    const canEdit=['paths','structures','road','coasters'].includes(entry.key);
    $('addVertex').disabled=!canEdit;$('removeVertex').disabled=!canEdit || pts.length<=min;
    $('undoEdit').disabled=!undo.length;
  }
  function position(e) {
    const r=canvas.getBoundingClientRect();
    return [Math.max(0,Math.min(width-1,(e.clientX-r.left)*width/r.width)),
      Math.max(0,Math.min(height-1,(e.clientY-r.top)*height/r.height))];
  }
  function moveVertex(index,p) {
    const pts=points(), old=pts[index], {entry}=item();
    if(entry.key==='paths') {
      // Shared path vertices move together to preserve junctions.
      const [ox,oy]=old;
      for(const path of draft.paths) for(const q of path.points)
        if(Math.abs(q[0]-ox)<1e-6 && Math.abs(q[1]-oy)<1e-6) {q[0]=p[0];q[1]=p[1];}
    } else {old[0]=p[0];old[1]=p[1];}
  }
  $('editGeometry').onclick=()=>{
    draft=geometryOf(data);undo=[];vertex=0;itemIndex=0;list();draw();
    $('editorStatus').textContent='Selecione um ponto para editá-lo.';dialog.showModal();
  };
  $('closeEditor').onclick=()=>dialog.close();
  select.onchange=()=>{itemIndex=Number(select.value);vertex=0;draw();};
  canvas.onpointerdown=e=>{
    const p=position(e),pts=points();let nearest=-1,best=16;
    pts.forEach((q,i)=>{const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<best){best=d;nearest=i;}});
    if(nearest<0) return;
    vertex=nearest;snapshot();drag=e.pointerId;canvas.setPointerCapture(e.pointerId);draw();
  };
  canvas.onpointermove=e=>{if(drag===e.pointerId){moveVertex(vertex,position(e));draw();}};
  canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
  $('editorHeight').onchange=()=>{
    const n=Number($('editorHeight').value), {entry,value}=item();
    if(!(n>=0.1 && n<150)) {draw();return;}
    snapshot();if(entry.key==='coasters') points()[vertex][2]=n;else value.height=n;draw();
  };
  $('editorRoof').onchange=()=>{
    const {entry,value}=item();
    if(entry.key!=='structures') return;
    snapshot();
    const type=$('editorRoof').value;
    value.open=type==='open';
    value.roofType=type==='tile'?'tile':'flat';
    draw();
  };
  $('editorRadius').onchange=()=>{
    const n=Number($('editorRadius').value);if(!(n>=1 && n<=300)){draw();return;}
    snapshot();item().value.radius=n;draw();
  };
  $('addVertex').onclick=()=>{
    const pts=points(),{entry}=item();snapshot();
    const at=entry.key==='paths' && vertex===pts.length-1 ? vertex-1 : vertex;
    const a=pts[at], b=pts[(at+1)%pts.length];
    const p=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    if(entry.key==='coasters') p.push((a[2]+b[2])/2);
    pts.splice(at+1,0,p);vertex=at+1;draw();
  };
  $('removeVertex').onclick=()=>{snapshot();points().splice(vertex,1);vertex=Math.max(0,vertex-1);draw();};
  $('undoEdit').onclick=()=>{
    if(!undo.length) return;
    draft=undo.pop();vertex=0;list();draw();
  };
  function valid() {
    const errors=validateGeometry(draft,data.coordinateSystem);
    $('editorStatus').textContent=errors.length?errors.join(' '):'Geometria válida.';
    return !errors.length;
  }
  $('applyEdit').onclick=()=>{
    if(!valid()) return;
    onApply(draft);dialog.close();
  };
  $('exportEdit').onclick=()=>{
    if(!valid()) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='magic-vale-geometria.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  $('importEdit').onchange=async()=>{
    const file=$('importEdit').files[0];if(!file) return;
    try {
      const incoming=JSON.parse(await file.text()), errors=validateGeometry(incoming,data.coordinateSystem);
      if(errors.length) throw new Error(errors.join(' '));
      snapshot();draft=Object.fromEntries(geometryKeys.map(k=>[k,incoming[k]]));vertex=0;itemIndex=0;list();draw();valid();
    } catch(e) {$('editorStatus').textContent='Importação recusada. '+e.message;}
    $('importEdit').value='';
  };
  $('resetEdit').onclick=()=>{snapshot();draft=structuredClone(original);vertex=0;itemIndex=0;list();draw();valid();};
}
