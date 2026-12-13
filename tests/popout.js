// v77: "Pop out" on computers: the floating player (Document Picture-in-Picture, Chrome/Edge), the player
// window (?popout, plays by itself), and "one player at a time" between windows. Never on phones/iPads.
const { chromium, devices } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--disable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });

  // phones and iPads: no button
  for (const [name, dev] of [['Pixel 7', devices['Pixel 7']], ['iPhone 13', devices['iPhone 13']], ['iPad', devices['iPad Pro 11']]]) {
    const ctx = await b.newContext({ ...dev }); const p = await ctx.newPage();
    await p.goto(url + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1200);
    check('1 ' + name + ': no Pop out button', !(await p.isVisible('[data-popout]')));
    await ctx.close();
  }

  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500);
  check('2 computer: Pop out button shown', await p.isVisible('[data-popout]'));
  await p.click('[data-popout]'); await p.waitForTimeout(300);
  const items = await p.evaluate(() => [...document.querySelectorAll('[data-popout-menu] .po-item strong')].map(x => x.textContent));
  check('3 menu: Floating player and Player window', items.includes('Floating player') && items.includes('Player window'), items.join(' | '));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  check('4 Escape closes the menu', !(await p.isVisible('[data-popout-menu]')));
  await p.click('[data-popout]'); await p.waitForTimeout(200); await p.mouse.click(40, 820); await p.waitForTimeout(200);
  check('5 a click elsewhere closes the menu', !(await p.isVisible('[data-popout-menu]')));

  // floating player
  await p.click('[data-popout]'); await p.waitForTimeout(200); await p.click('.po-float'); await p.waitForTimeout(1500);
  const pip = await p.evaluate(() => { const w = window.documentPictureInPicture && documentPictureInPicture.window; if (!w) return null;
    const d = w.document; return { title: d.querySelector('[data-pip-title]').textContent, main: document.querySelector('[data-np-title]').textContent, art: !!d.querySelector('[data-pip-art]').src, css: d.querySelectorAll('link[rel=stylesheet]').length }; });
  check('6 floating player opens with the song and cover', pip && pip.title === pip.main && pip.art && pip.css > 0, JSON.stringify(pip));
  // its play button drives this page's player
  await p.evaluate(() => documentPictureInPicture.window.document.querySelector('[data-pip-play]').click());
  await p.waitForFunction(() => document.body.classList.contains('is-playing'), null, { timeout: 15000 }).catch(() => {});
  const pipPlaying = await p.evaluate(() => documentPictureInPicture.window.document.body.classList.contains('is-playing'));
  check('7 floating player Play starts the radio, and shows it playing', pipPlaying);
  await p.evaluate(() => { const d = documentPictureInPicture.window.document, v = d.querySelector('[data-pip-vol]'); v.value = 40; v.dispatchEvent(new Event('input')); });
  check('8 floating player volume moves the page volume', (await p.inputValue('[data-volume]')) === '40');
  await p.evaluate(() => documentPictureInPicture.window.close()); await p.waitForTimeout(500);
  check('9 closing the floating player: music keeps playing in the tab', await p.evaluate(() => document.body.classList.contains('is-playing') && !document.body.classList.contains('pip-open')));

  // player window, opened while playing: it starts, the tab stops (one player at a time)
  await p.click('[data-popout]'); await p.waitForTimeout(200);
  const [pop] = await Promise.all([ctx.waitForEvent('page'), p.click('.po-window')]);
  await pop.waitForURL(/[?&]popout\b/, { timeout: 15000 }).catch(() => {}); await pop.waitForLoadState('domcontentloaded');
  check('10 player window opens just the player', /[?&]popout\b/.test(pop.url()) && !(await pop.isVisible('.site-header')) && !(await pop.isVisible('#recent')), pop.url());
  await pop.waitForFunction(() => document.body.classList.contains('is-playing'), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1000);
  const popPlays = await pop.evaluate(() => document.body.classList.contains('is-playing'));
  const tabStopped = await p.evaluate(() => !document.body.classList.contains('is-playing') && !document.body.classList.contains('is-loading'));
  check('11 player window plays by itself; the tab stopped', popPlays && tabStopped, 'window ' + popPlays + ', tab stopped ' + tabStopped + ', tab says "' + (await p.textContent('[data-status]')) + '"');
  // closing the tab: the window keeps playing
  await p.close(); await pop.waitForTimeout(1500);
  check('12 closing the original tab: the player window keeps playing', await pop.evaluate(() => document.body.classList.contains('is-playing')));
  // the window's menu has no "Player window" (it is one), and the cover doesn't open the phone full screen
  await pop.click('[data-cover]').catch(() => {}); await pop.waitForTimeout(300);
  check('13 player window: no phone full-screen player', !(await pop.evaluate(() => document.body.classList.contains('np-full'))));
  if (await pop.isVisible('[data-popout]')) { await pop.click('[data-popout]'); await pop.waitForTimeout(200); }
  const popItems = await pop.evaluate(() => [...document.querySelectorAll('[data-popout-menu] .po-item strong')].map(x => x.textContent));
  check('14 player window menu: no "Player window" item', !popItems.includes('Player window'), popItems.join(' | ') || 'no menu');
  const menuIn = await pop.evaluate(() => { const m = document.querySelector('[data-popout-menu]'); if (!m) return 'no menu'; const r = m.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  check('14b player window menu fits inside the window (opens upward)', menuIn === true, String(menuIn));
  await pop.keyboard.press('Escape');
  // a second tab starting playback stops the window
  const p2 = await ctx.newPage(); await p2.goto(url + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' }); await p2.waitForTimeout(1200);
  await p2.click('[data-play]'); await p2.waitForFunction(() => document.body.classList.contains('is-playing'), null, { timeout: 15000 }).catch(() => {});
  await pop.waitForTimeout(1000);
  check('15 another tab starts: the player window stops', !(await pop.evaluate(() => document.body.classList.contains('is-playing'))));
  // fits small windows without scrolling
  // with a very long title too (it must stay on one line)
  await pop.evaluate(() => { const t = document.querySelector('[data-np-title]'); t.textContent = 'A Very Long Song Title That Would Wrap Onto Two Or Three Lines (Extended Live Version)'; });
  const fits = [];
  for (const h of [520, 640, 900]) { await pop.setViewportSize({ width: 380, height: h }); await pop.waitForTimeout(800);
    fits.push(h + ':' + (await pop.evaluate(() => document.documentElement.scrollHeight - innerHeight)));}
  check('16 player window fits 380 px wide, 520-900 tall, no scrolling', fits.every(x => x.endsWith(':0')), fits.join(' '));
  check('17 no page errors', errs.length === 0, errs.join('; '));
  await b.close();

  // Hand-off. Chrome (real autoplay rules, user-gesture-required): the window opened by the click may start
  // sound itself, so it takes over at once. Safari won't: simulated here by making the window's first play() fail
  // like Safari's does; the window must then show "Continue listening here" while the tab keeps playing.
  const b2 = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--disable-gpu', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
  async function handoff(block) {
    const c = await b2.newContext({ viewport: { width: 1280, height: 860 } });
    if (block) await c.addInitScript(() => {
      // Safari's rule, in the player window only: no sound until the window has been clicked
      const orig = HTMLMediaElement.prototype.play; let clicked = false;
      addEventListener('click', e => { if (e.isTrusted) clicked = true; }, true);
      HTMLMediaElement.prototype.play = function () {
        if (!/[?&]popout\b/.test(location.search) || clicked) return orig.call(this);
        return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      }; });
    const t = await c.newPage(); await t.goto(url + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' }); await t.waitForTimeout(1200);
    await t.click('[data-play]'); await t.waitForFunction(() => document.body.classList.contains('is-playing'), null, { timeout: 15000 }).catch(() => {});
    await t.click('[data-popout]'); await t.waitForTimeout(200);
    const [w] = await Promise.all([c.waitForEvent('page'), t.click('.po-window')]);
    await w.waitForURL(/[?&]popout\b/, { timeout: 15000 }).catch(() => {});
    return { c, t, w };
  }
  let h = await handoff(false);
  await h.w.waitForFunction(() => document.body.classList.contains('is-playing'), null, { timeout: 15000 }).catch(() => {}); await h.t.waitForTimeout(1000);
  const auto = await h.w.evaluate(() => document.body.classList.contains('is-playing') && !document.querySelector('[data-handoff]'));
  const autoTab = await h.t.evaluate(() => !document.body.classList.contains('is-playing'));
  check('18 Chrome rules: the player window takes over by itself, the tab stops', auto && autoTab, 'window ' + auto + ', tab stopped ' + autoTab);
  await h.c.close();
  h = await handoff(true);
  await h.w.waitForSelector('[data-handoff]', { timeout: 8000 }).catch(() => {});
  const shown = await h.w.isVisible('[data-handoff]');
  const tabStill = await h.t.evaluate(() => document.body.classList.contains('is-playing'));
  check('19 blocked (as Safari does): "Continue listening here" shown, the tab keeps playing', shown && tabStill, 'button ' + shown + ', tab playing ' + tabStill);
  if (shown) await h.w.click('.handoff-btn');
  await h.w.waitForFunction(() => document.body.classList.contains('is-playing'), null, { timeout: 15000 }).catch(() => {}); await h.t.waitForTimeout(1000);
  const took = await h.w.evaluate(() => document.body.classList.contains('is-playing') && !document.querySelector('[data-handoff]'));
  const tabOff = await h.t.evaluate(() => !document.body.classList.contains('is-playing'));
  check('20 one click on it: the window plays, the tab stopped', took && tabOff, 'window ' + took + ', tab stopped ' + tabOff);
  // opened while NOT playing: no hand-off button (nothing to take over)
  await h.w.close(); await h.t.click('[data-popout]'); await h.t.waitForTimeout(200);
  const [w2] = await Promise.all([h.c.waitForEvent('page'), h.t.click('.po-window')]);
  await w2.waitForURL(/[?&]popout\b/, { timeout: 15000 }).catch(() => {}); await w2.waitForTimeout(2000);
  check('21 opened while stopped: no "Continue" button, just the player', !(await w2.isVisible('[data-handoff]')));
  await b2.close();
  console.log(results.join('\n'));
})();
