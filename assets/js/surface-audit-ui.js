const $=id=>document.getElementById(id);
function loadImage(url) {
  return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url;});
}
export function mountSurfaceAudit(data,layout,plan,outline) {
  const dialog=$('surfaceAuditDialog'),canvas=$('auditCanvas'),g=canvas.getContext('2d');
  $('openSurfaceAudit').hidden=layout!=='original';
  let assets=null,zoom=1,center=[603,449];
  function draw() {
    if(!assets) return;
    const kind=$('auditKind').value,w=canvas.width,h=canvas.height;
    g.clearRect(0,0,w,h);g.save();g.translate(w/2,h/2);g.scale(zoom,zoom);g.translate(-center[0],-center[1]);
    g.drawImage(plan,0,0,w,h);
    g.save();g.beginPath();outline.forEach(([u,v],i)=>i?g.lineTo(u,v):g.moveTo(u,v));g.closePath();g.clip();
    if($('auditMask').checked) g.drawImage(assets[kind].mask,0,0);
    if($('auditVectors').checked) {
      g.strokeStyle='#ffe340';g.lineWidth=1.1/zoom;
      const name=kind==='agua'?'água':'vegetação';
      for(const f of data.surfaces.filter(f=>f.kind===name)) for(const ring of f.rings) {
        g.beginPath();ring.forEach(([u,v],i)=>i?g.lineTo(u,v):g.moveTo(u,v));g.closePath();g.stroke();
      }
    }
    if($('auditDiff').checked) g.drawImage(assets[kind].diff,0,0);
    g.restore();g.restore();
    const r=assets.report.kinds[kind];
    $('auditStatus').textContent='Máscara provisória em azul/verde · contorno amarelo · faltantes vermelhos · extras cianos. '+
      r.sourcePixels+' pixels na máscara, '+r.missingPixels+' faltantes e '+r.extraPixels+' extras na auditoria salva. '+
      'Clique para ampliar. A máscara é uma estimativa por cor e exige conferência na planta.';
  }
  $('openSurfaceAudit').onclick=async()=>{
    dialog.showModal();
    if(!assets) {
      $('auditStatus').textContent='Carregando camadas…';
      try {
        await plan.decode();
        const report=await (await fetch('assets/data/surface-audit.json')).json(),layers={report};
        for(const kind of ['agua','vegetacao']) {
          const source=await loadImage('assets/images/'+kind+'-original.png');
          const mask=document.createElement('canvas');mask.width=canvas.width;mask.height=canvas.height;
          const c=mask.getContext('2d');c.drawImage(source,0,0);const pixels=c.getImageData(0,0,mask.width,mask.height);
          const color=kind==='agua'?[25,160,255]:[30,220,100];
          for(let i=0;i<pixels.data.length;i+=4) {
            const on=pixels.data[i]>=100;pixels.data[i]=color[0];pixels.data[i+1]=color[1];pixels.data[i+2]=color[2];pixels.data[i+3]=on?85:0;
          }
          c.putImageData(pixels,0,0);layers[kind]={mask,diff:await loadImage('assets/images/audit-'+kind+'.png')};
        }
        assets=layers;
      } catch {$('auditStatus').textContent='Não foi possível carregar as camadas de auditoria.';return;}
    }
    draw();
  };
  $('closeSurfaceAudit').onclick=()=>dialog.close();
  for(const id of ['auditKind','auditMask','auditVectors','auditDiff']) $(id).onchange=draw;
  $('auditReset').onclick=()=>{zoom=1;center=[canvas.width/2,canvas.height/2];draw();};
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height;
    const p=[center[0]+(x-canvas.width/2)/zoom,center[1]+(y-canvas.height/2)/zoom];
    zoom=zoom>=4?1:zoom*2;
    center=zoom===1?[canvas.width/2,canvas.height/2]:p.map((v,i)=>{
      const half=[canvas.width,canvas.height][i]/(2*zoom);return Math.max(half,Math.min([canvas.width,canvas.height][i]-half,v));
    });draw();
  };
}
