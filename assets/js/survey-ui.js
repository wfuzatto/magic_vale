import {boundary,polygonArea} from './registration.js';
import {localSurvey,validateSurveyRing,parseCoordinates,parseKml,readSurveyFile,fitSurvey} from './survey.js';

export function mountSurvey(onChange) {
  const $=id=>document.getElementById(id);
  let polygons=[],fit=null,points=null,report=null;
  function clear() {
    fit=null;points=null;report=null;$('surveyOverlay').checked=false;
    $('surveyOverlay').disabled=true;$('surveyExport').disabled=true;$('surveyReport').textContent='';onChange();
  }
  function selectPolygon() {
    clear();const p=polygons[Number($('surveyPolygon').value)];
    const root=$('surveyMappings');root.replaceChildren();$('surveyFit').disabled=!p;
    if(!p) return;
    boundary.forEach((_,i)=>{
      const label=document.createElement('label'),select=document.createElement('select');
      label.textContent='Captura '+String.fromCharCode(65+i)+' ';
      select.append(new Option('Sem correspondência',''));
      p.points.forEach((q,j)=>select.append(new Option((j+1)+' · '+q[0].toFixed(6)+', '+q[1].toFixed(6),String(j))));
      select.onchange=clear;label.append(select);root.append(label);
    });
    $('surveyStatus').textContent=p.points.length+' vértices. Associe pelo menos três pontos distribuídos no contorno.';
  }
  function install(ps) {
    polygons=ps;const select=$('surveyPolygon');select.replaceChildren();
    ps.forEach((p,i)=>select.append(new Option(p.name,String(i))));select.disabled=!ps.length;selectPolygon();
  }
  function failure(e) {$('surveyStatus').textContent=e.message || 'Falha ao ler levantamento.';}
  $('surveyFile').onchange=async e=>{
    clear();install([]);const file=e.target.files[0];if(!file) return;
    try {const docs=await readSurveyFile(file);install(docs.flatMap(parseKml));} catch(err) {failure(err);}
  };
  $('surveyPaste').onclick=()=>{
    clear();install([]);
    try {install([{name:'Coordenadas informadas',points:parseCoordinates($('surveyCoordinates').value)}]);} catch(err) {failure(err);}
  };
  $('surveyPolygon').onchange=selectPolygon;
  $('surveyFit').onclick=()=>{
    clear();
    try {
      const p=polygons[Number($('surveyPolygon').value)];if(!p) throw new Error('Selecione um polígono.');
      const pairs=[...$('surveyMappings').querySelectorAll('select')].map((s,i)=>({i,j:s.value})).filter(p=>p.j!=='').map(p=>({...p,j:Number(p.j)}));
      if(new Set(pairs.map(p=>p.j)).size!==pairs.length) throw new Error('Um vértice do levantamento foi associado mais de uma vez.');
      const enu=localSurvey(p.points);validateSurveyRing(enu);
      const f=fitSurvey(pairs.map(p=>boundary[p.i]),pairs.map(p=>enu[p.j]));
      const perimeter=enu.reduce((s,p,i)=>{const q=enu[(i+1)%enu.length];return s+Math.hypot(p[0]-q[0],p[1]-q[1]);},0);
      report={name:p.name,projection:'WGS84 ECEF to local ENU, ellipsoid height 0',origin:p.points[0],
        coordinates:p.points,associations:pairs,scaleMetersPerPixel:f.scale,northDegrees:f.northDegrees,
        coefficients:f.coefficients,rmsMeters:f.rms,maxMeters:f.max,residualsMeters:f.residuals,
        areaSquareMeters:polygonArea(enu),perimeterMeters:perimeter};
      points=enu.map(f.inverse);fit=f;
      $('surveyReport').textContent='Área ENU '+report.areaSquareMeters.toFixed(2)+' m² · perímetro '+perimeter.toFixed(2)+
        ' m · escala '+f.scale.toFixed(6)+' m/px · norte '+f.northDegrees.toFixed(2)+'° · RMS '+f.rms.toFixed(2)+
        ' m · máximo '+f.max.toFixed(2)+' m.\n'+pairs.map((p,i)=>String.fromCharCode(65+p.i)+' → '+(p.j+1)+
          ' · '+f.residuals[i].toFixed(2)+' m').join('\n')+'\nEstimativa por similaridade. Confira as associações e os resíduos antes de usar.';
      report.imageResiduals=pairs.map(p=>[boundary[p.i],points[p.j]]);
      $('surveyOverlay').disabled=false;$('surveyOverlay').checked=true;$('surveyExport').disabled=false;
      $('registrationBase').value='earth';onChange();
    } catch(err) {failure(err);}
  };
  $('surveyOverlay').onchange=()=>{if($('surveyOverlay').checked) $('registrationBase').value='earth';onChange();};
  $('surveyExport').onclick=()=>{
    if(!report) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='magic-vale-levantamento.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  return {overlay:()=> $('surveyOverlay').checked && fit?{points,anchors:report.imageResiduals}:null};
}
