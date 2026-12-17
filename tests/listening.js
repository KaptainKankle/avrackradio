// The owner's listening-stats page (listening.html): not linked from the site, kept out of search engines, and
// shows listen-stats.json (made on the music PC). The data is faked here; nothing real is used.
const { chromium } = require('playwright-core');
const base = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
const CORS = { 'Access-Control-Allow-Origin': '*' };
const NAMES = { 'https-high': 'HQ 256k · https (website, app, Chromecast, radio apps)', 'https-mobile': 'Data saver 64k · https', hls: 'Apple devices & AirPlay (HLS)',
  'direct-high': 'HQ 256k · direct :15850', 'direct-mobile': 'Data saver 64k · direct :15850', sc128: 'SHOUTcast 256k · :8000', sc64: 'SHOUTcast 64k · :8010' };
const now = Math.floor(Date.now() / 1000);
function period(k, from) {   // stream i gets i+1 sessions × k, i hours × k
  const streams = Object.keys(NAMES).map((key, i) => ({ key, name: NAMES[key], sessions: (i + 1) * k, hours: i * k, unique: from ? i : null, longest: 3600 * i, avgMin: 30 }));
  return { from, streams, total: { sessions: 28 * k, hours: 21 * k, unique: 21, longest: 21600, avgMin: 45 }, outside: { sessions: 20 * k, hours: 15 * k }, home: { sessions: 8 * k, hours: 6 * k },
    peak: { n: 3 + k, at: now - 3600 }, how: [{ name: 'VLC', sessions: 5, hours: 9 }, { name: 'Winamp', sessions: 3, hours: 4 }], checks: 7 * k,
    robots: { visits: 100 * k, hours: 2, top: [{ name: 'SomeBot', visits: 60, hours: 1 }, { name: 'MPEG OVERRIDE', visits: 40, hours: 1 }] } };
}
const DATA = { updated: now - 120, since: { sc128: '2010-02-16' }, streamNames: NAMES,
  now: { streams: { 'https-high': 2, sc128: 1 }, total: 3 },
  periods: { today: period(1, '2026-12-16'), d7: period(2, '2026-12-10'), d30: period(3, '2026-11-17'), all: period(100, null) },
  allTime: { longest: { s: 50400, t: now - 86400 * 400, st: 'sc128' } },
  hourOfDay: Array.from({ length: 24 }, (_, i) => i === 20 ? 9 : i % 3), daily: Array.from({ length: 30 }, (_, i) => ({ date: '2026-11-' + String(17 + i).padStart(2, '0'), sessions: i, hours: i % 5, home: 0 })),
  radioBrowser: { at: now, clicks: 9, trend: 5, votes: 0, ok: 1, verified: true } };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
  // 1. the main site never links to it
  {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.goto(base + '?n=' + Date.now(), { waitUntil: 'domcontentloaded' });
    const links = await p.evaluate(() => [...document.querySelectorAll('a')].filter(a => /listening/.test(a.getAttribute('href') || '')).length);
    check('1 the main site has no link to the listening page', links === 0, links + ' links');
    await ctx.close();
  }
  for (const [dev, w, h, mob] of [['computer', 1280, 900, false], ['phone', 360, 740, true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob });
    let fetched = 0;
    await ctx.route('**/listen-stats.json*', r => { fetched++; r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(DATA) }); });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + 'listening.html?n=' + Date.now(), { waitUntil: 'networkidle' });
    if (dev === 'computer') {
      check('2 kept out of search engines (noindex)', /noindex/.test(await p.getAttribute('meta[name=robots]', 'content')));
      check('3 reads listen-stats.json from the stream server', fetched >= 1, fetched + ' fetches');
      check('4 listening at the last update: total, each stream, and when (not called live)', (await p.textContent('[data-ls-now]')) === '3' && (await p.$$('[data-ls-now-streams] li')).length === 7 &&
        /last update/.test(await p.textContent('#ls-now-h')) && /at \d/.test(await p.textContent('[data-ls-now-when]')) && !/right now/i.test(await p.textContent('body')));
      const rows = await p.$$eval('[data-ls-streams] tbody tr', t => t.map(r => r.children[1].textContent));
      check('5 one row per stream (Icecast https/direct, Apple, both SHOUTcast) + a total row', rows.join() === '1,2,3,4,5,6,7' && (await p.textContent('[data-ls-streams] tfoot')).includes('28'), rows.join());
      await p.click('[data-p=d7]');
      const r7 = await p.$$eval('[data-ls-streams] tbody tr', t => t.map(r => r.children[1].textContent));
      check('6 the 7-days tab switches every number', r7.join() === '2,4,6,8,10,12,14' && (await p.textContent('[data-ls-tiles]')).includes('56'), r7.join());
      await p.click('[data-p=all]');
      const tiles = await p.textContent('[data-ls-tiles]');
      check('7 all time: longest ever session (14 h) and unique listeners', /14 h/.test(tiles) && (await p.textContent('[data-ls-streams] tbody tr:nth-child(6)')).includes('since 2010-02-16'), tiles.slice(0, 120));
      await p.reload({ waitUntil: 'networkidle' });
      check('8 remembers the chosen tab on reload', (await p.getAttribute('[data-p=all]', 'aria-selected')) === 'true');
      const cols = await p.$$('[data-ls-hours] .c');
      await cols[20].hover(); await p.waitForTimeout(100);
      check('9 time-of-day chart: 24 columns, hover tells the hour and hours', cols.length === 24 && /8 pm.*9(\.0)? h/.test(await p.textContent('[data-ls-tip]')), await p.textContent('[data-ls-tip]'));
      check('10 radio-browser and robots sections filled', (await p.textContent('[data-ls-rb]')).includes('9') && (await p.$$('[data-ls-bots] li')).length === 2);
    } else {
      check('11 phone (360 px): nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: __dirname + '/out/listening-phone.png', fullPage: true });
    }
    check('12 ' + dev + ': no script errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // 13. the stats server is down: says so, no crash
  {
    const ctx = await b.newContext(); await ctx.route('**/listen-stats.json*', r => r.fulfill({ status: 503, body: '' }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + 'listening.html?n=' + Date.now(), { waitUntil: 'networkidle' });
    check('13 stats unreachable: a friendly message, no errors', /Couldn't load/.test(await p.textContent('[data-ls-updated]')) && !errs.length);
    await ctx.close();
  }
  console.log(results.join('\n'));
  await b.close();
})();
