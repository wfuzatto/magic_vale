import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const executablePath = process.env.CHROME_PATH || (process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const browser = await chromium.launch({ executablePath, headless: true,
  args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
try {
  const url = process.env.BASE_URL || 'http://127.0.0.1:8765/';
  await page.goto(url);
  await page.locator('#loading').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#places button').count(), 6);
  await page.locator('#zoomIn').click();
  await page.locator('#resetMap').click();
  await page.locator('#showPaths').uncheck();
  await page.locator('#showPaths').check();
  await page.locator('#showSections').check();
  await page.locator('#showSections').uncheck();
  await page.locator('#original').click();
  assert.ok(await page.locator('#planDialog').isVisible());
  await page.locator('#closeDialog').click();
  await page.locator('#startWalk').click();
  await page.locator('#scene canvas').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('.hotspot').first().waitFor({ state: 'visible', timeout: 30000 });
  const before = await page.locator('#pointDetails').textContent();
  await page.locator('.hotspot').first().click();
  await page.waitForFunction(old => document.getElementById('pointDetails').textContent !== old, before);
  const downloadPromise = page.waitForEvent('download', { timeout: 60000 });
  await page.locator('#savePanorama').click();
  const download = await downloadPromise;
  assert.ok(download.suggestedFilename().endsWith('.png'));
  await page.locator('#scene canvas').focus();
  await page.keyboard.press('ArrowLeft');
  await page.locator('#backMap').click();
  await page.locator('#places button').nth(4).click();
  assert.equal(await page.locator('#pointName').textContent(), 'Circo e atrações');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#startWalk').click();
  assert.ok(await page.locator('#scene canvas').isVisible());
  assert.deepEqual(errors, []);
  console.log('Smoke web concluído em desktop e celular.');
} finally { await browser.close(); }
