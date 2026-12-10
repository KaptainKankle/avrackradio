// Share button: phone share sheet gets the song + link; computer copies the link.
const { chromium, devices } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--mute-audio'] });
  const errs = [];
  // phone: navigator.share
  let ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => { window.__shared = null; navigator.share = d => { window.__shared = d; return Promise.resolve(); }; });
  let p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(2500);   // let the now-playing title load
  await p.screenshot({ path: __dirname + '/out/share-phone.png' });
  await p.tap('[data-share]'); await p.waitForTimeout(300);
  let d = await p.evaluate(() => window.__shared);
  const np = await p.evaluate(() => document.querySelector('[data-np-artist]').textContent + ' \u2013 ' + document.querySelector('[data-np-title]').textContent);
  check('1 phone: share sheet opens with the current song and the link', d && d.url === 'https://avrackradio.com/' && d.text.indexOf(np) !== -1, JSON.stringify(d));
  const vis = await p.evaluate(() => { const r = document.querySelector('[data-share]').getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth && r.left >= 0; });
  check('2 phone: Share button visible and on screen', vis);
  await p.tap('[data-cover]'); await p.waitForTimeout(500);
  await p.screenshot({ path: __dirname + '/out/share-phone-full.png' });
  check('3 phone full-screen: Share button there too', await p.evaluate(() => document.querySelector('[data-share]').getBoundingClientRect().width > 0));
  await ctx.close();
  // computer: no navigator.share → copies the link
  ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { delete Navigator.prototype.share; } catch (e) {} });
  p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(2000);
  await p.click('[data-share]'); await p.waitForTimeout(400);
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(e => 'ERR ' + e.message);
  const st = await p.evaluate(() => document.querySelector('[data-status]').textContent);
  check('4 computer: link copied to the clipboard, with a "Link copied" note', /avrackradio\.com/.test(clip) && /Link copied/.test(st), clip + ' | ' + st);
  await p.screenshot({ path: __dirname + '/out/share-desktop.png' });
  await ctx.close();
  check('5 no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
