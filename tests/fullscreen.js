// Full-screen player on a phone-sized screen: open (cover, mini player), close (button, back, swipe, Escape),
// playback untouched, and nothing happens on a wide screen.
const { chromium, devices } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-gpu'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  const full = () => p.evaluate(() => document.body.classList.contains('np-full'));
  const playing = () => p.evaluate(() => document.body.classList.contains('is-playing'));
  await p.screenshot({ path: __dirname + '/out/fs-0-page.png' });
  await p.tap('.hero [data-play]');
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if (await playing()) break; }
  await p.tap('[data-cover]'); await p.waitForTimeout(600);
  check('1 tap the cover: full-screen opens', await full());
  check('2 still playing', await playing());
  check('2b Android: real full screen requested (browser bars hidden)', await p.evaluate(() => !!document.fullscreenElement));
  await p.screenshot({ path: __dirname + '/out/fs-1-full.png' });
  const vis = await p.evaluate(() => { const r = s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.width > 0; };
    return { cover: r('.cover'), title: r('[data-np-title]'), play: r('.hero [data-play]'), close: r('[data-np-close]') }; });
  check('3 cover, title, play and close all on screen without scrolling', vis.cover && vis.title && vis.play && vis.close, JSON.stringify(vis));
  await p.tap('.hero [data-play]'); await p.waitForTimeout(400);
  check('4 Stop works inside full-screen (and it stays open)', !(await playing()) && await full());
  await p.tap('.hero [data-play]'); for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if (await playing()) break; }
  await p.tap('[data-np-close]'); await p.waitForTimeout(500);
  check('5 ⌄ button closes it, still playing', !(await full()) && await playing());
  check('5b ...and leaves real full screen', await p.evaluate(() => !document.fullscreenElement));
  await p.tap('[data-cover]'); await p.waitForTimeout(500);
  await p.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(500);   // like Android's own back/edge swipe
  check('5c leaving full screen the phone way also closes the player', !(await full()));
  await p.tap('[data-cover]'); await p.waitForTimeout(400);
  await p.goBack(); await p.waitForTimeout(500);
  check('6 back gesture closes it and stays on the site', !(await full()) && /localhost|avrackradio/.test(p.url()) && await playing(), p.url());
  await p.tap('[data-cover]'); await p.waitForTimeout(400);
  await p.evaluate(() => { const h = document.querySelector('#listen');
    const t = (type, y) => h.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: h, clientY: y })], changedTouches: [new Touch({ identifier: 1, target: h, clientY: y })] }));
    t('touchstart', 200); t('touchend', 400); });
  await p.waitForTimeout(400);
  check('7 swipe down closes it', !(await full()));
  // mini player opens it too
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(800);
  await p.tap('.mini-text'); await p.waitForTimeout(400);
  check('8 tapping the mini player title opens it', await full());
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  check('9 Escape closes it', !(await full()));
  check('10 no page errors (phone)', errs.length === 0, errs.join('; '));
  await ctx.close();
  // wide screen: nothing happens
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx2.newPage(); const errs2 = []; p2.on('pageerror', e => errs2.push(e.message));
  await p2.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p2.click('[data-cover]'); await p2.waitForTimeout(400);
  check('11 computer: clicking the cover does nothing', !(await p2.evaluate(() => document.body.classList.contains('np-full'))));
  check('12 computer: no expand icon shown', await p2.evaluate(() => getComputedStyle(document.querySelector('.np-expand')).display === 'none'));
  check('13 no page errors (computer)', errs2.length === 0, errs2.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
