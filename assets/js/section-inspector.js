import {toSection,fromSection} from './review-data.js';
import {horizontalSections} from './graph.js';

export function sectionRange(system,step=1) {
  const {width:w,height:h}=system;
  const p=[[0,0],[w,0],[0,h],[w,h]].map(q=>toSection(q,system));
  return {min:Math.ceil(-Math.max(...p.map(q=>q[1]))/step)*step,max:Math.floor(-Math.min(...p.map(q=>q[1]))/step)*step,
    left:Math.min(...p.map(q=>q[0])),right:Math.max(...p.map(q=>q[0]))};
}
// Intersect actual feature contours with a line of constant geographic north.
export function sectionAtNorth(features,system,north) {
  const y=-north,out=[];
  for(const f of features) {
    if(f.shape==='base') continue;
    let intervals=[];
    if(f.shape==='polygon') {
      const hits=(f.rings || [f.points]).flatMap(r=>horizontalSections(r.map(p=>toSection(p,system)),y).flat()).sort((a,b)=>a-b);
      for(let i=0;i+1<hits.length;i+=2) intervals.push([hits[i],hits[i+1]]);
    } else if(f.shape==='symbol') {
      const b=f.bounds,c=toSection([(b.minU+b.maxU)/2,(b.minV+b.maxV)/2],system);
      const radius=(b.maxU-b.minU)*system.metersPerPixel/2,dy=y-c[1];
      if(Math.abs(dy)<radius) {const dx=Math.sqrt(radius*radius-dy*dy);intervals.push([c[0]-dx,c[0]+dx]);}
    } else {
      const p=f.points.map(q=>toSection(q,system));
      for(let i=1;i<p.length;i++) {
        const [a,b]=[p[i-1],p[i]];
        if(Math.abs(a[1]-b[1])<1e-9) {if(Math.abs(y-a[1])<1e-8) intervals.push([Math.min(a[0],b[0]),Math.max(a[0],b[0])]);}
        else if((a[1]<=y && b[1]>y) || (b[1]<=y && a[1]>y)) {
          const x=a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]);intervals.push([x,x]);
        }
      }
    }
    if(intervals.length) out.push({id:f.id,name:f.name,kind:f.kind,intervals});
  }
  return out.sort((a,b)=>a.intervals[0][0]-b.intervals[0][0]);
}
const colors={'construção':'#ffb454','atração':'#ff64c8','água':'#32c8ff','vegetação':'#70df88',
  'caminho':'#ffffff','via':'#ffe171','trilho':'#ff64c8','ponte':'#bca2ff'};
export const sectionColor=kind=>colors[kind] || '#c8b9ff';

export function mountSectionInspector(redraw) {
  const $=id=>document.getElementById(id),slider=$('sectionPosition'),list=$('sectionFeature');
  let north=null,range=null,items=[],selected='all',signature='',step=1;
  const change=()=>{north=Number(slider.value);redraw();};
  slider.oninput=change;
  $('sectionPrev').onclick=()=>{slider.value=String(Math.max(Number(slider.min),north-step));change();};
  $('sectionNext').onclick=()=>{slider.value=String(Math.min(Number(slider.max),north+step));change();};
  list.onchange=()=>{selected=list.value;redraw();};
  function update(system,features,bandMeters=1) {
    step=Number.isFinite(bandMeters) && bandMeters>0?bandMeters:1;range=sectionRange(system,step);
    if(north===null || north<range.min || north>range.max) north=(Math.round((range.min+range.max)/(2*step)))*step;
    else north=Math.round(north/step)*step;
    slider.min=range.min;slider.max=range.max;slider.step=step;slider.value=north;
    const sig=JSON.stringify([north,system]);
    // Feature arrays are replaced when the edited geometry changes.
    if(sig!==signature || update.features!==features) {
      signature=sig;update.features=features;items=sectionAtNorth(features,system,north);
      list.replaceChildren(new Option('Todos os elementos','all'));
      for(const f of items) list.append(new Option(f.id+' · '+f.name,f.id));
      if(!items.some(f=>f.id===selected)) selected='all';list.value=selected;
    }
    $('sectionLabel').textContent='Norte '+north.toFixed(1)+' m · '+items.length+' elementos atravessados';
    const chart=$('sectionChart'),g=chart.getContext('2d'),w=chart.width,h=chart.height;
    g.fillStyle='#203c30';g.fillRect(0,0,w,h);
    const x=e=>(e-range.left)/(range.right-range.left)*w;
    for(const f of items) for(const [a,b] of f.intervals) {
      if(selected!=='all' && selected!==f.id) continue;
      g.fillStyle=sectionColor(f.kind);g.fillRect(x(a),8,Math.max(3,x(b)-x(a)),h-16);
    }
    $('sectionEnds').textContent='Oeste '+range.left.toFixed(1)+' m                                    Leste '+range.right.toFixed(1)+' m';
    const f=items.find(f=>f.id===selected);
    $('sectionIntervals').textContent=f?f.intervals.map(([a,b])=>Math.abs(b-a)<1e-6?a.toFixed(2)+' m':a.toFixed(2)+' a '+b.toFixed(2)+' m').join(' · '):
      'Selecione um elemento para ver seus intervalos no eixo leste.';
    return {north,range,items,selected};
  }
  return {update};
}
