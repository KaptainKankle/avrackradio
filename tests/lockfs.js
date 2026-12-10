// The owner's case (v57): casting, full-screen player open, phone locked 30+ s, unlocked → Android leaves
// full screen at the same moment. The page must still reload to re-join the cast.
const { chromium, devices } = require('playwright-core');
const FAKE = require('fs').readFileSync(__dirname + '/fakecast.js', 'utf8');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--mute-audio'] });
  for (const order of ['fullscreen-exit AFTER unlock', 'fullscreen-exit BEFORE unlock', 'fullscreen-exit WHILE locked']) {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    await ctx.route(/gstatic\.com\/cv\/js\/sender/, r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(url + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__fake && window.__fake.options);
    await p.evaluate(() => __fake.devicesAppear());
    await p.tap('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice()); await p.waitForTimeout(800);
    await p.tap('[data-cover]'); await p.waitForTimeout(500);
    const fsOn = await p.evaluate(() => !!document.fullscreenElement && document.body.classList.contains('np-full'));
    const hide = h => p.evaluate(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    const exitFs = () => p.evaluate(() => document.exitFullscreen && document.fullscreenElement && document.exitFullscreen());
    await hide(true);
    if (order.includes('WHILE')) { await p.waitForTimeout(1000); await exitFs(); }
    await p.waitForTimeout(31000);
    let reloaded = false; p.on('framenavigated', f => { if (f === p.mainFrame()) reloaded = true; });
    // the loaded document gets replaced on a real reload: mark the old one
    await p.evaluate(() => { window.__old = true; });
    if (order.includes('BEFORE')) await exitFs();
    await hide(false);
    if (order.includes('AFTER')) { await p.waitForTimeout(30); await exitFs(); }
    await p.waitForTimeout(2500);
    const fresh = await p.evaluate(() => !window.__old).catch(() => false);
    check(order + ': full screen was on before the lock', fsOn);
    check(order + ': page reloaded to re-join the cast', reloaded && fresh, 'navigated=' + reloaded + ' fresh=' + fresh);
    check(order + ': no page errors', errs.length === 0, errs.join('; '));
    await ctx.close();
  }
  console.log(results.join('\n'));
  await b.close();
})();
