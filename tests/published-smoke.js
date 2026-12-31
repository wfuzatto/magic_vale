import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const executablePath=process.env.CHROME_PATH || (process.platform==='win32'
  ?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'/usr/bin/google-chrome');
const browser=await chromium.launch({executablePath,headless:true,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[],images=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
  page.on('response',r=>{if(/\/assets\/tour\/panoramas\//.test(r.url())) images.push(r.status());});
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8765/');
  await page.locator('#loading').waitFor({state:'hidden'});
  assert.ok(await page.locator('body.published-tour').count(),'Instale uma exportação de produção antes deste teste.');
  assert.equal(await page.locator('#reviewOpen').isVisible(),false);
  await page.locator('#showSections').check();
  assert.ok(await page.locator('#sectionInspector').isVisible());
  await page.locator('#sectionNext').click();
  await page.locator('#showSections').uncheck();
  const first=page.waitForResponse(r=>/\/assets\/tour\/panoramas\//.test(r.url()));
  await page.locator('#startWalk').click();assert.equal((await first).status(),200);
  const canvas=page.locator('#scene canvas');await canvas.waitFor();await page.waitForTimeout(400);
  const before=await canvas.screenshot();await canvas.focus();
  for(let i=0;i<8;i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);const after=await canvas.screenshot();
  assert.notDeepEqual(before,after,'A vista deve mudar ao girar a câmera.');
  const station=await page.locator('#pointDetails').textContent();
  const next=page.waitForResponse(r=>/\/assets\/tour\/panoramas\//.test(r.url()));
  await page.locator('#routeButtons button').first().click();assert.equal((await next).status(),200);
  assert.notEqual(await page.locator('#pointDetails').textContent(),station);
  await page.locator('#backMap').click();assert.ok(await page.locator('#mapCanvas').isVisible());
  await page.setViewportSize({width:390,height:844});await page.locator('#startWalk').click();
  assert.ok(await canvas.isVisible());assert.ok(images.every(s=>s===200));assert.deepEqual(errors,[]);
  // A known equirectangular chart verifies heading and vertical orientation.
  const chart=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=400;c.height=200;const g=c.getContext('2d');
    g.fillStyle='#0000ff';g.fillRect(0,0,400,200);g.fillStyle='#ff0000';g.fillRect(150,0,100,200);
    g.fillStyle='#00ff00';g.fillRect(250,0,100,200);g.fillStyle='#ffffff';g.fillRect(0,0,400,50);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.route('**/panoramas/estacao-9999.png',r=>r.fulfill({contentType:'image/png',body:Buffer.from(chart,'base64')}));
  const colors=await page.evaluate(async()=>{
    const {createPublishedScene}=await import('./assets/js/published-tour.js');
    const host=document.createElement('div');host.style.cssText='position:fixed;width:320px;height:200px;top:0;left:0';document.body.append(host);
    const s=createPublishedScene(host,{mapData:{coordinateSystem:{width:100,height:100,metersPerPixel:1,cameraHeight:1.6}},
      stations:[{id:1,pixel:[50,50],z:1.6,file:'panoramas/estacao-9999.png',visibleMarkers:[]}]});
    const pixel=()=>new Promise(resolve=>{s.look(0,0);requestAnimationFrame(()=>{
      const gl=s.canvas.getContext('webgl2'),p=new Uint8Array(4);gl.readPixels(160,100,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);resolve([...p]);
    });});
    try {s.move([50,50],0);await new Promise(r=>setTimeout(r,500));const red=await pixel();
      s.look(Math.PI/2,0);const green=await pixel();s.look(0,Math.PI/3);const white=await pixel();return {red,green,white};
    } finally {s.dispose();host.remove();}
  });
  assert.ok(colors.red[0]>220 && colors.red[1]<30,JSON.stringify(colors));
  assert.ok(colors.green[1]>220 && colors.green[0]<30,JSON.stringify(colors));
  assert.ok(colors.white.slice(0,3).every(c=>c>220),JSON.stringify(colors));
  // The production cube export must agree with the viewer's heading convention.
  const exported=await page.evaluate(async()=>{
    const {createScene}=await import('./assets/js/technical-scene.js');
    const quad=(vertices,color)=>({approved:true,mesh:{vertices,triangles:[[0,1,2],[0,2,3]],color}});
    const host=document.createElement('div');host.style.cssText='width:320px;height:200px';document.body.append(host);
    const data={coordinateSystem:{width:100,height:100,metersPerPixel:1,cameraHeight:1.6,northYawDegrees:-180},structures:[],rides:[],
      reviewItems:{'BASE-001':quad([[0,0,0],[99,0,0],[99,99,0],[0,99,0]],'#222222'),
        FRONT:quad([[45,60,0],[55,60,0],[55,60,5],[45,60,5]],'#ff0000'),
        RIGHT:quad([[60,45,0],[60,55,0],[60,55,5],[60,45,5]],'#00ff00')}};
    const scene=createScene(host,data);
    try {
      scene.move([50,50],0,0,0);const blob=await scene.panoramaBlob(false),bitmap=await createImageBitmap(blob);
      const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const g=c.getContext('2d');g.drawImage(bitmap,0,0);bitmap.close();
      return [1024,1536,0,2047].map(x=>[...g.getImageData(x,512,1,1).data]);
    } finally {scene.dispose();host.remove();}
  });
  assert.ok(exported[0][0]>exported[0][1]+50 && exported[1][1]>exported[1][0]+50,JSON.stringify(exported));
  assert.ok(exported[2].slice(0,3).every((c,i)=>Math.abs(c-exported[3][i])<15),JSON.stringify(exported));
  console.log('Passeio publicado validado em desktop e celular.');
} finally {await browser.close();}
