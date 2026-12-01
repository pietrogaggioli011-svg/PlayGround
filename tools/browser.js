// Headless browser helper for ELEMENTAL WARS dev tests (not shipped with the game).
// The container cannot reach the jsdelivr CDN, so three.js requests are served from tools/node_modules.
// Chromium runs with SwiftShader (software WebGL): expect ~2-10 fps. Test at small sizes.
//
// Usage (from any directory):
//   const { launch } = require('/home/user/PlayGround/tools/browser.js');
//   const { browser, page, errors } = await launch({ url: 'dev/vfx-test.html', width: 960, height: 540 });
//   await page.waitForTimeout(2000);
//   await page.screenshot({ path: '/path/in/scratchpad/shot.jpg', quality: 70 });
//   console.log(errors);          // page errors + console.error lines
//   await browser.close();
const { chromium } = require('playwright');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const THREE_DIR = path.join(__dirname, 'node_modules', 'three');

async function launch({ url = 'index.html', query = '', width = 960, height = 540, deviceScaleFactor = 1, logConsole = false } = {}) {
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR ' + (e.stack || e.message)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push('CONSOLE.ERROR ' + m.text());
    if (logConsole) console.log('[page:' + m.type() + '] ' + m.text());
  });
  await page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/**', r => {
    const rel = r.request().url().split('three@0.160.0/')[1].split('?')[0];
    r.fulfill({ path: path.join(THREE_DIR, rel), contentType: 'application/javascript' });
  });
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ body: '/* fonts blocked in tests */', contentType: 'text/css' }));
  await page.route('https://fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + path.join(ROOT, url) + query);
  return { browser, page, errors };
}

module.exports = { launch, ROOT, THREE_DIR };
