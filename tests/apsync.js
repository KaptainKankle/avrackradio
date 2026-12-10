// AirPlay title sync (v50): the page should show the song the TV is at (getStartDate + currentTime),
// and fall back to the live title when that reading is missing or absurd.
const { chromium } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const hist = await (await fetch('https://stream.avrackradio.com/history.json?n=' + Date.now())).json();
  const songAt = w => { for (const e of hist) if (e.t * 1000 - 1000 <= w) return e.title; return null; };
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const ctx = await b.newContext();
  await ctx.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
    window.WebKitPlaybackTargetAvailabilityEvent = function () {};
    window.__wireless = false; window.__behind = null;   // seconds the fake TV is behind live
    HTMLMediaElement.prototype.webkitShowPlaybackTargetPicker = function () {};
    Object.defineProperty(HTMLMediaElement.prototype, 'webkitCurrentPlaybackTargetIsWireless', { get() { return this.tagName === 'VIDEO' && window.__wireless; }, configurable: true });
    const realPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.tagName === 'VIDEO') { const v = this; setTimeout(() => v.dispatchEvent(new Event('playing')), 200); return Promise.resolve(); }
      return realPlay.call(this);
    };
    HTMLVideoElement.prototype.getStartDate = function () {   // start date such that start + currentTime = now - behind
      if (window.__behind === null) return new Date(NaN);
      return new Date(Date.now() - (window.__behind - 11) * 1000 - (this.currentTime || 0) * 1000);   // reports 12 s less than the real delay (v52)
    };
    document.addEventListener('error', e => { if (e.target && e.target.tagName === 'VIDEO') e.stopImmediatePropagation(); }, true);
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?art&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  const shown = () => p.evaluate(() => { const a = document.querySelector('[data-np-artist]'), t = document.querySelector('[data-np-title]');
    return (a ? a.textContent.trim() + ' - ' : '') + (t ? t.textContent.trim() : ''); });
  await p.click('.hero [data-play]');
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if (await p.evaluate(() => document.body.classList.contains('is-playing'))) break; }
  await p.evaluate(() => document.querySelector('[data-airplay]').click());
  await p.evaluate(() => { window.__wireless = true; document.querySelector('[data-tv]').dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged')); });
  // pick a "behind" that lands in the PREVIOUS song, so synced and live titles differ
  const now = Date.now(), cur = hist[0], prev = hist[1];
  // within the 2-minute limit: just before the current song if it started < 100 s ago, else 45 s
  const age = Math.round((now - cur.t * 1000) / 1000);
  const behind = age + 20 <= 110 ? age + 20 : 45;
  await p.evaluate(b => { window.__behind = b; }, behind);
  await p.waitForTimeout(3500);
  let s = await shown();
  const artLine = await p.evaluate(() => [...document.querySelectorAll('p')].map(x => x.textContent).filter(x => /Site v/.test(x)).join(''));
  check('1b ?art says it follows the TV (hearing N s behind live)', new RegExp('hearing ' + behind + ' s behind|hearing ' + (behind + 1) + ' s behind|hearing ' + (behind - 1) + ' s behind').test(artLine), artLine.slice(0, 120));
  const want = songAt(Date.now() - behind * 1000);
  check('1 TV ' + behind + ' s behind: page shows the song the TV plays' + (age + 20 <= 110 ? ' (previous one)' : ' (same as live now; also checks the synced timing line)'), s && want && s.toLowerCase() === want.toLowerCase(), 'shown "' + s + '", TV at "' + want + '", live "' + cur.title + '"');
  await p.evaluate(() => { window.__behind = 500; }); await p.waitForTimeout(16500);   // absurd: 500 s
  s = await shown();
  check('2 absurd reading (500 s): back to the live title', s.toLowerCase() === hist[0].title.toLowerCase() || s.toLowerCase() === cur.title.toLowerCase(), 'shown "' + s + '"');
  await p.evaluate(() => { window.__behind = null; }); await p.waitForTimeout(1500);    // no reading at all
  s = await shown();
  check('3 no reading: live title', s.toLowerCase() === cur.title.toLowerCase(), 'shown "' + s + '"');
  check('4 no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
