import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {crc32,ZipArchive} from '../assets/js/archive.js';
import {localSurvey,validateSurveyRing,parseCoordinates,fitSurvey,readSurveyFile} from '../assets/js/survey.js';

test('coordenadas KML fechadas e projeção local WGS84',()=>{
  const p=parseCoordinates('-45,-22,950 -44.9999,-22,951 -45,-21.9999,952 -45,-22,950');
  assert.equal(p.length,3);const enu=localSurvey(p);
  assert.deepEqual(enu[0],[0,0]);assert.ok(enu[1][0]>10 && enu[1][0]<11);
  assert.ok(Math.abs(enu[1][1])<0.01 && enu[2][1]>11 && enu[2][1]<12);
  assert.doesNotThrow(()=>validateSurveyRing(enu));
  for(const bad of ['','181,0 0,1 1,0','0,0 0,0 1,1','0,0 nope 1,1']) assert.throws(()=>parseCoordinates(bad));
});
test('levantamento rejeita cruzamentos e dados fora da região local',()=>{
  assert.throws(()=>validateSurveyRing([[0,0],[10,10],[0,10],[10,0]]),/cruza/);
  assert.throws(()=>validateSurveyRing([[0,0],[30000,0],[0,1]]),/região/);
  assert.doesNotThrow(()=>validateSurveyRing([[0,0],[10,0],[10,10],[0,10]]));
});
test('similaridade conserva escala, norte e inversa e rejeita pontos colineares',()=>{
  const p=[[0,0],[100,0],[0,100],[80,30]],angle=15*Math.PI/180,s=0.3;
  const q=p.map(([x,y])=>[12+s*(Math.cos(angle)*x-Math.sin(angle)*y),
    34+s*(-Math.sin(angle)*x-Math.cos(angle)*y)]);
  const f=fitSurvey(p,q);assert.ok(Math.abs(f.scale-s)<1e-9 && Math.abs(f.northDegrees-15)<1e-9 && f.max<1e-9);
  p.forEach((v,i)=>assert.ok(Math.hypot(...f.inverse(q[i]).map((n,j)=>n-v[j]))<1e-9));
  assert.throws(()=>fitSurvey([[0,0],[1,1],[2,2]],[[0,0],[1,1],[2,2]]));
});
function compressedKmz(text) {
  const name=Buffer.from('doc.kml'),raw=Buffer.from(text),data=deflateRawSync(raw),crc=crc32(raw);
  const local=Buffer.alloc(30+name.length),central=Buffer.alloc(46+name.length),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);
  local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);name.copy(local,30);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(8,10);central.writeUInt32LE(crc,16);
  central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);name.copy(central,46);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length,12);end.writeUInt32LE(local.length+data.length,16);
  return Buffer.concat([local,data,central,end]);
}
test('KML e KMZ armazenados ou compactados são lidos com CRC',async()=>{
  const xml='<kml>teste</kml>',zip=new ZipArchive();await zip.add('doc.kml',new Blob([xml]));
  for(const file of [new File([xml],'a.kml'),new File([zip.finish()],'a.kmz'),new File([compressedKmz(xml)],'a.kmz')])
    assert.deepEqual(await readSurveyFile(file),[xml]);
  const broken=compressedKmz(xml);broken[40]^=1;
  await assert.rejects(()=>readSurveyFile(new File([broken],'a.kmz')));
  await assert.rejects(()=>readSurveyFile(new File(['not zip'],'a.kmz')));
});
