import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {seedReview} from './review-fixture.js';
if(!process.env.BATCH_OUTPUT) throw new Error('Informe BATCH_OUTPUT para salvar o ZIP de teste.');
const executablePath=process.env.CHROME_PATH || (process.platform==='win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const browser=await chromium.launch({executablePath,headless:true,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.setDefaultTimeout(60000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const url=new URL(process.env.BASE_URL || 'http://127.0.0.1:8765/');
  url.searchParams.set('layout','original');
  await page.goto(url.href);
  assert.match(await page.title(),/Magic Vale.*Mapa e passeio/);
  await page.locator('#loading').waitFor({state:'hidden'});
  await page.evaluate(seedReview);
  await page.reload();
  await page.locator('#loading').waitFor({state:'hidden'});
  await page.locator('#startWalk').click();
  await page.locator('#scene canvas').waitFor();
  const pilot=page.waitForEvent('download',{timeout:900000});
  await page.locator('#pilotPanoramas').click();
  await page.locator('#confirmPilot').click();
  assert.match((await pilot).suggestedFilename(),/piloto/);
  await page.locator('#batchDialog').waitFor({state:'hidden'});
  await page.locator('#reviewOpen').click();
  await page.locator('#approve-pilot').check();
  await page.locator('#reviewClose').click();
  await page.locator('#startWalk').click();
  await page.locator('#scene canvas').waitFor();
  const download=page.waitForEvent('download',{timeout:900000});
  await page.locator('#batchPanoramas').click();
  await (await download).saveAs(process.env.BATCH_OUTPUT);
  assert.deepEqual(errors,[]);console.log('ZIP completo salvo em '+process.env.BATCH_OUTPUT);
} finally {await browser.close();}
