// Stats view (#stats): top artists today / this week, from stats.json (faked here), without stopping the music.
const { chromium, devices } = require('playwright-core');
const fs = require('fs'), path = require('path');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
const pic = fs.readFileSync(path.join(__dirname, '..', 'assets', 'icons', 'icon-512.png'));
function artists(n, start) { return Array.from({ length: n }, (_, i) => ({ name: 'Artist <' + (i + 1) + '>', plays: start - i, songs: start - i, img: i === 2 ? '' : 'stats/a_' + i + '.jpg' })); }
const fake = { updated: 1, weekStarts: 'Sunday',
  today: { from: '2026-12-11', plays: 345, artists: 240, top: artists(10, 9) },
  week: { from: '2026-12-06', plays: 2250, artists: 767, top: artists(10, 40).map(a => Object.assign(a, { name: 'Week ' + a.name })) } };
async function fakeStats(ctx, body) {
  await ctx.route('**/stats.json*', r => body === null ? r.abort() : r.fulfill({ contentType: 'application/json', body: JSON.stringify(body), headers: { 'Access-Control-Allow-Origin': '*' } }));
  await ctx.route('**/stats/*.jpg', r => r.fulfill({ contentType: 'image/png', body: pic }));
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  let ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await fakeStats(ctx, fake);
  let p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(1200);
  const vis = sel => p.evaluate(s => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().height > 0; }, sel);
  check('1 main page: Stats hidden, player and Recently played shown', !(await vis('#stats')) && await vis('#listen') && await vis('#recent'));
  await p.evaluate(() => { window.__same = 'still here'; });   // proves the page never reloads
  await p.click('[data-play]'); await p.waitForTimeout(1500);
  const playingBefore = await p.evaluate(() => !document.querySelector('[data-audio]').paused);
  await p.click('nav a[href="#stats"]'); await p.waitForTimeout(800);
  check('2 Stats link: Stats shown, the other sections hidden', await vis('#stats') && !(await vis('#listen')) && !(await vis('#recent')) && !(await vis('#about')));
  const items = await p.$$eval('[data-stats-list] li', l => l.map(x => x.textContent));
  check('3 today: 10 artists, ranked, with plays', items.length === 10 && items[0].indexOf('Artist <1>') !== -1 && items[0].indexOf('9 plays') !== -1, items[0]);
  check('4 names are shown as text (no HTML injection)', await p.evaluate(() => document.querySelector('[data-stats-list] strong').textContent === 'Artist <1>'));
  const sum = await p.textContent('[data-stats-summary]');
  check('5 today summary', /345 songs from 240 artists today/.test(sum), sum);
  check('6 artist without a picture gets the logo', await p.evaluate(() => { const li = document.querySelectorAll('[data-stats-list] li')[2]; return li.classList.contains('no-img') && /logo\.svg/.test(li.querySelector('img').src); }));
  await p.screenshot({ path: __dirname + '/out/stats-desktop.png', fullPage: true });
  await p.click('[data-stats-tab="week"]'); await p.waitForTimeout(300);
  const wk = await p.textContent('[data-stats-list] li');
  const wsum = await p.textContent('[data-stats-summary]');
  check('7 This week tab: week list and "since Sun, Dec 6"', /Week Artist <1>/.test(wk) && /40 plays/.test(wk) && /2,250 songs from 767 artists since Sun, Dec 6/.test(wsum), wsum);
  const playingInStats = await p.evaluate(() => !document.querySelector('[data-audio]').paused);
  check('8 music keeps playing in Stats (page never reloaded), mini player there', playingBefore === playingInStats && await p.evaluate(() => window.__same === 'still here') && await p.evaluate(() => document.querySelector('[data-mini]').classList.contains('show')), 'playing before ' + playingBefore + ', in stats ' + playingInStats);
  await p.click('nav a[href="#recent"]'); await p.waitForTimeout(800);
  check('9 another link leaves Stats and shows that section', !(await vis('#stats')) && await vis('#recent') && await vis('#listen') && await p.evaluate(() => window.__same === 'still here'));
  await p.goBack(); await p.waitForTimeout(500);
  check('10 browser Back returns to Stats', await vis('#stats') && !(await vis('#listen')));
  await ctx.close();

  // straight to avrackradio.com/#stats on a phone
  ctx = await b.newContext({ ...devices['Pixel 7'] });
  await fakeStats(ctx, fake);
  p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now() + '#stats', { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(1200);
  await p.tap('[data-menu-btn]'); await p.waitForTimeout(300);   // phones: the links are in the ☰ menu
  const ph = await p.evaluate(() => {
    const link = document.querySelector('nav a[href="#stats"]').getBoundingClientRect();
    const lis = [...document.querySelectorAll('[data-stats-list] li')].map(l => l.getBoundingClientRect());
    return { link: link.width > 0 && link.right <= innerWidth, n: lis.length, twoCols: lis.length > 1 && Math.abs(lis[0].top - lis[1].top) < 2, fits: lis.every(r => r.right <= innerWidth + 1) };
  });
  check('11 phone: opened at /#stats, Stats link in the menu, 2 columns that fit', ph.link && ph.n === 10 && ph.twoCols && ph.fits, JSON.stringify(ph));
  await p.tap('[data-menu-btn]'); await p.waitForTimeout(200);
  // the mini player's art opens the full-screen player OVER Stats (the bug: it showed an empty screen); ⌄ returns to Stats
  await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(400);
  // wait until the play bar has slid fully onto the screen (it animates in), then tap its cover
  const miniIn = await p.waitForFunction(() => { const r = document.querySelector('[data-mini-art]').getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }, null, { timeout: 8000 }).then(() => true, () => false);
  const miniState = await p.evaluate(() => { const m = document.querySelector('[data-mini]'), r = document.querySelector('[data-mini-art]').getBoundingClientRect(); return 'show=' + m.classList.contains('show') + ' art top ' + Math.round(r.top) + '/' + innerHeight; });
  if (miniIn) { await p.tap('[data-mini-art]').catch(() => {}); await p.waitForTimeout(700); }
  const fs = miniIn && await p.evaluate(() => { const h = document.getElementById('listen').getBoundingClientRect(); const t = document.querySelector('[data-np-title]').getBoundingClientRect(); return document.body.classList.contains('np-full') && h.height >= innerHeight - 2 && t.height > 0 && t.top >= 0 && t.bottom <= innerHeight; });
  await p.screenshot({ path: __dirname + '/out/stats-phone-full.png' });
  if (fs) { await p.tap('[data-np-close]').catch(() => {}); await p.waitForTimeout(700); }
  const back = await p.evaluate(() => !document.body.classList.contains('np-full') && document.body.classList.contains('view-stats') && document.getElementById('stats').getBoundingClientRect().height > 0 && document.getElementById('listen').getBoundingClientRect().height === 0 && location.hash === '#stats');
  check('11b phone: mini player art in Stats opens the full-screen player; closing it returns to Stats', fs && back, 'full ' + fs + ', back ' + back + ', play bar ' + miniState);
  // (a full-page screenshot briefly resizes the window: taken last, so it can't disturb the taps above)
  await p.screenshot({ path: __dirname + '/out/stats-phone.png', fullPage: true });
  await ctx.close();

  // stats.json can't be loaded
  ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await fakeStats(ctx, null);
  p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now() + '#stats', { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(1200);
  const msg = await p.textContent('[data-stats-empty]');
  check('12 stats unavailable: a friendly message, no errors', /couldn't be loaded/.test(msg) && await vis('[data-stats-empty]'), msg);
  await ctx.close();

  ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await fakeStats(ctx, fake);
  p = await ctx.newPage();
  await p.goto(url + '?n=' + Date.now() + '#stats', { waitUntil: 'networkidle' }).catch(() => {});
  const lb = await p.evaluate(() => { const a = document.querySelector('.stats-more a'); return a && a.getBoundingClientRect().height > 0 ? a.href + ' ' + a.target : null; });
  check('13 ListenBrainz link to the station profile, opens in a new tab', lb === 'https://listenbrainz.org/user/avrackradio/ _blank', lb);
  await ctx.close();

  check('14 no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
