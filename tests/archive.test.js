import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,ZipArchive,localCoordinates} from '../assets/js/archive.js';
test('CRC32 segue o padrão ZIP',()=>{
  assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
});
test('arquivo ZIP contém cabeçalhos e diretório',async()=>{
  const zip=new ZipArchive();await zip.add('dados.json',new Blob(['{}']));
  const bytes=new Uint8Array(await zip.finish().arrayBuffer()),v=new DataView(bytes.buffer);
  assert.equal(v.getUint32(0,true),0x04034b50);
  assert.equal(v.getUint32(bytes.length-22,true),0x06054b50);
  const offset=v.getUint32(bytes.length-6,true);
  assert.equal(v.getUint32(offset,true),0x02014b50);
  assert.equal(v.getUint16(bytes.length-12,true),1);
});
test('coordenadas locais seguem norte e leste',()=>{
  const east=localCoordinates([10,0],[0,0],1,180);
  const north=localCoordinates([0,-10],[0,0],1,180);
  assert.ok(Math.abs(east.east-10)<1e-8 && Math.abs(east.north)<1e-8);
  assert.ok(Math.abs(north.north-10)<1e-8 && Math.abs(north.east)<1e-8);
});
