// The bug the owner saw: cast, Recently played refreshes (~15 s), the TV reports "playing" →
// the page should still show playing. Usage: node castrefresh.js [url]
const { chromium } = require('playwright-core');
const FAKE = require('fs').readFileSync(__dirname + '/fakecast.js', 'utf8');
const url = process.argv[2] || 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const ctx = await b.newContext();
  await ctx.route(/gstatic\.com\/cv\/js\/sender/, r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__fake && window.__fake.options);
  await p.evaluate(() => __fake.devicesAppear());
  const state = () => p.evaluate(() => document.body.classList.contains('is-playing') ? 'playing' : document.body.classList.contains('is-loading') ? 'loading' : 'idle');
  await p.click('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice());
  await p.waitForTimeout(1000);
  console.log('after cast starts      :', await state());
  await p.waitForTimeout(18000);   // a Recently played refresh happens in here
  await p.evaluate(() => __fake.deviceReports('PLAYING'));
  await p.waitForTimeout(500);
  const s = await state();
  console.log('after refresh + report :', s, s === 'playing' ? 'PASS' : 'FAIL (the bug)');
  console.log('recently played rows   :', await p.evaluate(() => document.querySelectorAll('[data-recent] li, .recent li').length));
  console.log('page errors            :', JSON.stringify(errs));
  await b.close();
})();
