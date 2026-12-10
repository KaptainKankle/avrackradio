const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--force-color-profile=srgb'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8080/cast/receiver.html?preview&saver=6&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(4000); await p.screenshot({ path: __dirname + '/out/receiver-a.png' });
  await p.waitForTimeout(4500); await p.screenshot({ path: __dirname + '/out/receiver-b.png' });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
