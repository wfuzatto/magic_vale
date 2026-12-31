const table=new Uint32Array(256);
for(let i=0;i<256;i++) {
  let c=i;for(let k=0;k<8;k++) c=(c&1)?0xedb88320^(c>>>1):c>>>1;table[i]=c>>>0;
}
export function crc32(bytes) {
  let c=0xffffffff;
  for(const b of bytes) c=table[(c^b)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
// Stored ZIP entries are suitable for PNG files, which are already compressed.
export class ZipArchive {
  constructor() {this.parts=[];this.directory=[];this.offset=0;this.count=0;}
  async add(name,blob) {
    const filename=new TextEncoder().encode(name), bytes=new Uint8Array(await blob.arrayBuffer());
    if(this.offset+bytes.length>0xffffffff || this.count>=65535) throw new Error('Limite ZIP atingido');
    const crc=crc32(bytes), local=new Uint8Array(30+filename.length), l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);
    l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,bytes.length,true);
    l.setUint32(22,bytes.length,true);l.setUint16(26,filename.length,true);local.set(filename,30);
    const central=new Uint8Array(46+filename.length), d=new DataView(central.buffer);
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);
    d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,bytes.length,true);
    d.setUint32(24,bytes.length,true);d.setUint16(28,filename.length,true);d.setUint32(42,this.offset,true);
    central.set(filename,46);this.parts.push(local,bytes);this.directory.push(central);
    this.offset+=local.length+bytes.length;this.count++;
  }
  finish() {
    const size=this.directory.reduce((n,p)=>n+p.length,0), end=new Uint8Array(22), d=new DataView(end.buffer);
    if(this.offset+size>0xffffffff) throw new Error('Limite ZIP atingido');
    d.setUint32(0,0x06054b50,true);d.setUint16(8,this.count,true);d.setUint16(10,this.count,true);
    d.setUint32(12,size,true);d.setUint32(16,this.offset,true);
    return new Blob([...this.parts,...this.directory,end],{type:'application/zip'});
  }
}
export function localCoordinates(point,origin,scale,northYawDegrees) {
  const dx=(point[0]-origin[0])*scale,dy=(point[1]-origin[1])*scale,a=northYawDegrees*Math.PI/180;
  return {east:dx*(-Math.cos(a))+dy*Math.sin(a),north:dx*Math.sin(a)+dy*Math.cos(a)};
}
