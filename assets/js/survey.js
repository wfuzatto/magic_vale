import {crc32} from './archive.js';
// WGS84 coordinates are [longitude, latitude]. Heights are deliberately excluded.
const rad=Math.PI/180, a=6378137, e2=6.6943799901413165e-3;
function ecef([lon,lat]) {
  const l=lon*rad,p=lat*rad,n=a/Math.sqrt(1-e2*Math.sin(p)**2);
  return [n*Math.cos(p)*Math.cos(l),n*Math.cos(p)*Math.sin(l),n*(1-e2)*Math.sin(p)];
}
export function localSurvey(points,origin=points[0]) {
  const [lon,lat]=origin.map(v=>v*rad),base=ecef(origin);
  return points.map(p=>{
    const [x,y,z]=ecef(p).map((v,i)=>v-base[i]);
    return [-Math.sin(lon)*x+Math.cos(lon)*y,
      -Math.sin(lat)*Math.cos(lon)*x-Math.sin(lat)*Math.sin(lon)*y+Math.cos(lat)*z];
  });
}
export function validateSurveyRing(points) {
  if(points.length<3 || points.some(p=>Math.hypot(...p)>20000))
    throw new Error('O levantamento deve estar na região local do parque (até 20 km da origem).');
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const overlap=(a,b,c,d)=>Math.max(Math.min(a,b),Math.min(c,d))<=Math.min(Math.max(a,b),Math.max(c,d))+1e-8;
  for(let i=0;i<points.length;i++) for(let j=i+1;j<points.length;j++) {
    if(j===i+1 || (i===0 && j===points.length-1)) continue;
    const a=points[i],b=points[(i+1)%points.length],c=points[j],d=points[(j+1)%points.length];
    if(!overlap(a[0],b[0],c[0],d[0]) || !overlap(a[1],b[1],c[1],d[1])) continue;
    const u=cross(a,b,c),v=cross(a,b,d),w=cross(c,d,a),x=cross(c,d,b);
    if(u*v<=1e-12 && w*x<=1e-12) throw new Error('O contorno cruza ou toca a si mesmo. Confira a ordem dos vértices.');
  }
  const area=points.reduce((s,p,i)=>{const q=points[(i+1)%points.length];return s+p[0]*q[1]-p[1]*q[0];},0);
  if(Math.abs(area)<1e-6) throw new Error('O contorno não possui área válida.');
}
export function parseCoordinates(text) {
  const points=text.trim().split(/\s+/).map(token=>{
    const parts=token.split(',');
    if(parts.length<2 || parts.length>3 || parts.some(v=>!v.trim() || !Number.isFinite(Number(v)))) throw new Error('Coordenada KML inválida.');
    const [lon,lat]=parts.map(Number);
    if(Math.abs(lon)>180 || Math.abs(lat)>90) throw new Error('Longitude ou latitude fora do intervalo.');
    return [lon,lat];
  });
  if(points.length>1 && points[0].every((v,i)=>v===points.at(-1)[i])) points.pop();
  if(points.length<3 || new Set(points.map(p=>p.join(','))).size!==points.length) throw new Error('O anel precisa de pelo menos três vértices distintos, sem repetições.');
  if(points.length>5000) throw new Error('O contorno excede 5.000 vértices.');
  return points;
}
export function parseKml(text) {
  if(/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Declarações XML externas não são aceitas.');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.getElementsByTagName('parsererror').length) throw new Error('XML KML inválido.');
  const elements=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
  const polygons=elements(doc,'Polygon').map((p,i)=>{
    if(elements(p,'innerBoundaryIs').length) throw new Error('Polígonos com vazios exigem revisão separada.');
    const outer=elements(p,'outerBoundaryIs'),coords=outer.length===1?elements(outer[0],'coordinates'):[];
    if(coords.length!==1) throw new Error('Contorno externo KML inválido.');
    let parent=p.parentElement;
    while(parent && parent.localName!=='Placemark') parent=parent.parentElement;
    const name=parent?[...parent.children].find(e=>e.localName==='name')?.textContent?.trim():'';
    return {name:name || 'Polígono '+(i+1),points:parseCoordinates(coords[0].textContent)};
  });
  if(!polygons.length) throw new Error('Nenhum Polygon encontrado no KML.');
  return polygons;
}
// Read KML members directly, without extracting files or following links.
export async function readSurveyFile(file) {
  if(file.size>20*1024*1024) throw new Error('Arquivo maior que 20 MB.');
  if(/\.kml$/i.test(file.name)) return [await file.text()];
  if(!/\.kmz$/i.test(file.name)) throw new Error('Selecione um arquivo KML ou KMZ.');
  const bytes=new Uint8Array(await file.arrayBuffer()),d=new DataView(bytes.buffer),len=bytes.length;
  let end=-1;
  for(let i=len-22;i>=Math.max(0,len-65557);i--) {
    if(d.getUint32(i,true)===0x06054b50 && i+22+d.getUint16(i+20,true)===len) {end=i;break;}
  }
  if(end<0 || d.getUint16(end+4,true)!==0 || d.getUint16(end+6,true)!==0) throw new Error('KMZ ZIP inválido ou dividido.');
  const count=d.getUint16(end+10,true),size=d.getUint32(end+12,true),offset=d.getUint32(end+16,true);
  if(count===65535 || offset+size>end) throw new Error('Diretório ZIP não suportado.');
  let pos=offset,total=0;const documents=[],decoder=new TextDecoder();
  for(let i=0;i<count;i++) {
    if(pos+46>offset+size || d.getUint32(pos,true)!==0x02014b50) throw new Error('Diretório ZIP inválido.');
    const flags=d.getUint16(pos+8,true),method=d.getUint16(pos+10,true),crc=d.getUint32(pos+16,true),
      packed=d.getUint32(pos+20,true),unpacked=d.getUint32(pos+24,true),nl=d.getUint16(pos+28,true),
      extra=d.getUint16(pos+30,true),comment=d.getUint16(pos+32,true),local=d.getUint32(pos+42,true);
    if(pos+46+nl+extra+comment>offset+size) throw new Error('Entrada ZIP inválida.');
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+nl));pos+=46+nl+extra+comment;
    if(!/\.kml$/i.test(name)) continue;
    total+=unpacked;
    if(flags&1 || ![0,8].includes(method) || total>16*1024*1024 || local+30>offset ||
      d.getUint32(local,true)!==0x04034b50) throw new Error('KML compactado inválido ou grande demais.');
    const start=local+30+d.getUint16(local+26,true)+d.getUint16(local+28,true);
    if(start+packed>offset) throw new Error('Dados ZIP incompletos.');
    const payload=bytes.slice(start,start+packed);let result=payload;
    if(method===8) {
      if(typeof DecompressionStream==='undefined') throw new Error('Este navegador não descompacta KMZ. Envie o KML.');
      const reader=new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let n=0;
      try {
        while(true) {const {value,done}=await reader.read();if(done) break;n+=value.length;
          if(n>unpacked) {await reader.cancel();throw new Error('Tamanho descompactado inválido.');} chunks.push(value);}
      } finally {reader.releaseLock();}
      result=new Uint8Array(n);let at=0;for(const chunk of chunks) {result.set(chunk,at);at+=chunk.length;}
    }
    if(result.length!==unpacked || crc32(result)!==crc) throw new Error('Falha na integridade do KML.');
    documents.push(decoder.decode(result));
  }
  if(!documents.length) throw new Error('Nenhum arquivo KML encontrado no KMZ.');
  return documents;
}
// Similarity with one axis reversal between image coordinates (down) and ENU (north).
export function fitSurvey(imagePoints,enuPoints) {
  if(imagePoints.length!==enuPoints.length || imagePoints.length<3) throw new Error('Associe pelo menos três vértices.');
  const mean=ps=>ps.reduce((s,p)=>[s[0]+p[0]/ps.length,s[1]+p[1]/ps.length],[0,0]);
  const [u,v]=mean(imagePoints),[east,north]=mean(enuPoints);
  let den=0,A=0,B=0,xx=0,yy=0,xy=0;
  imagePoints.forEach(([x,y],i)=>{
    x-=u;y-=v;const e=enuPoints[i][0]-east,n=enuPoints[i][1]-north;
    den+=x*x+y*y;A+=x*e-y*n;B+=y*e+x*n;xx+=x*x;yy+=y*y;xy+=x*y;
  });
  if(den<1e-9 || xx*yy-xy*xy<den*den*1e-10) throw new Error('Escolha vértices distribuídos em duas dimensões.');
  A/=den;B/=den;
  const scale=Math.hypot(A,B);
  if(!(scale>1e-9)) throw new Error('Escala inválida. Confira as associações.');
  const tx=east-A*u-B*v,ty=north-B*u+A*v;
  const forward=([x,y])=>[A*x+B*y+tx,B*x-A*y+ty];
  const inverse=([e,n])=>[(A*(e-tx)+B*(n-ty))/(scale*scale),(B*(e-tx)-A*(n-ty))/(scale*scale)];
  const residuals=imagePoints.map((p,i)=>Math.hypot(...forward(p).map((v,j)=>v-enuPoints[i][j])));
  return {scale,northDegrees:Math.atan2(-B,A)/rad,coefficients:{A,B,tx,ty},residuals,
    rms:Math.sqrt(residuals.reduce((s,v)=>s+v*v,0)/residuals.length),max:Math.max(...residuals),forward,inverse};
}
