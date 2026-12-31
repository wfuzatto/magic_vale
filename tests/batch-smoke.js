import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
if(!process.env.BATCH_OUTPUT) throw new Error('Informe BATCH_OUTPUT para salvar o ZIP de teste.');
const executablePath=process.env.CHROME_PATH || (process.platform==='win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const browser=await chromium.launch({executablePath,headless:true,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.setDefaultTimeout(60000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8765/');
  assert.match(await page.title(),/Magic Vale.*Mapa e passeio/);
  await page.locator('#startWalk').click();
  await page.locator('#scene canvas').waitFor();
  const download=page.waitForEvent('download',{timeout:900000});
  await page.locator('#batchPanoramas').click();
  await (await download).saveAs(process.env.BATCH_OUTPUT);
  assert.deepEqual(errors,[]);console.log('ZIP completo salvo em '+process.env.BATCH_OUTPUT);
} finally {await browser.close();}
