// v76: the music PC may still be looking a song up on MusicBrainz (cover.json says "pending": true).
// The site must wait for that answer before showing Apple/Deezer, so a compilation cover never flashes
// up before the original release's cover; and when there's no lookup going on, Apple shows as before.
// Everything from the station, Apple and Deezer is faked here.
const { chromium } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SONG = 'Test Artist - Test Song';
const CORS = { 'Access-Control-Allow-Origin': '*' };

async function run(b, name, coverAt, secs = 12) {   // coverAt(seconds since load) -> the cover.json body
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const t0 = Date.now(); const since = () => (Date.now() - t0) / 1000;
  await ctx.route('**/status-json.xsl*', r => r.fulfill({ contentType: 'application/json', headers: CORS,
    body: JSON.stringify({ icestats: { source: [{ listenurl: 'https://x/high', mount: '/high', title: SONG }, { listenurl: 'https://x/mobile', mount: '/mobile', title: SONG }] } }) }));
  await ctx.route('**/cover.json*', r => r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(coverAt(since())) }));
  await ctx.route('**/history.json*', r => r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify([{ t: Math.floor(Date.now() / 1000), title: SONG, v: null }]) }));
  await ctx.route('**/covers/*.jpg*', r => r.fulfill({ contentType: 'image/png', body: PNG }));
  await ctx.route('https://itunes.apple.com/**', r => r.fulfill({ contentType: 'application/json', headers: CORS,
    body: JSON.stringify({ results: [{ artistName: 'Test Artist', trackName: 'Test Song', artworkUrl100: 'https://fake-apple.test/img/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/x' }] }) }));
  await ctx.route('https://fake-apple.test/**', r => r.fulfill({ contentType: 'image/png', body: PNG }));
  await ctx.route('https://api.deezer.com/**', r => { const cb = /callback=([^&]+)/.exec(r.request().url()); r.fulfill({ contentType: 'text/javascript', body: (cb ? cb[1] : 'x') + '({"data":[]})' }); });
  // record every cover the page shows, with when (from the very start of the page)
  await ctx.addInitScript(() => { window.__covers = []; document.addEventListener('DOMContentLoaded', () => { const c = document.querySelector('[data-cover-img]');
    new MutationObserver(() => window.__covers.push({ src: c.src, at: performance.now() / 1000 })).observe(c, { attributes: true, attributeFilter: ['src'] }); }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?art&n=' + Date.now(), { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(secs * 1000);
  const shown = await p.evaluate(() => window.__covers.map(x => (/fake-apple/.test(x.src) ? 'apple' : /covers\//.test(x.src) ? 'station' : 'other') + '@' + x.at.toFixed(1)));
  const label = await p.evaluate(() => (document.querySelector('.art-source') || {}).textContent || '');
  await ctx.close();
  return { shown, label, errs };
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--mute-audio'] });

  // 1. pending for 5 s, then MusicBrainz found the cover
  let r = await run(b, 'found', s => s < 5 ? { title: SONG, v: null, src: null, pending: true } : { title: SONG, v: 'abc123m', src: 'musicbrainz' });
  check('1 pending, then a MusicBrainz cover: only the station cover shown, Apple never flashed', r.shown.length > 0 && r.shown.every(x => x.startsWith('station')), r.shown.join(' '));
  check('1b ?art label names MusicBrainz', /MusicBrainz/.test(r.label), r.label);
  check('1c no page errors', r.errs.length === 0, r.errs.join('; '));

  // 2. pending for 5 s, then nothing on MusicBrainz: Apple after that
  r = await run(b, 'none', s => s < 5 ? { title: SONG, v: null, src: null, pending: true } : { title: SONG, v: null, src: null });
  const firstApple = r.shown.filter(x => x.startsWith('apple'))[0];
  check('2 pending, then no cover: Apple shown, but only after the station answered', firstApple && parseFloat(firstApple.split('@')[1]) >= 4, r.shown.join(' '));

  // 3. no lookup going on: Apple at once, as before
  r = await run(b, 'plain', () => ({ title: SONG, v: null, src: null }));
  const a3 = r.shown.filter(x => x.startsWith('apple'))[0];
  check('3 no own cover and nothing pending: Apple shown right away', a3 && parseFloat(a3.split('@')[1]) < 4, r.shown.join(' '));

  // 4. stuck "pending" (music PC died mid-lookup): the site gives up waiting and shows Apple
  r = await run(b, 'stuck', () => ({ title: SONG, v: null, src: null, pending: true }), 24);
  check('4 stuck pending (music PC stopped mid-lookup): Apple shown anyway after the wait', r.shown.some(x => x.startsWith('apple')), r.shown.join(' '));
  console.log(results.join('\n'));
  await b.close();
})();
