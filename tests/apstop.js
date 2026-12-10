// AirPlay card: Stop then Play while still connected must stay on the card player (<video>),
// never fall back to the plain <audio> player. Safari's AirPlay is simulated in Chrome.
const { chromium } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const ctx = await b.newContext();
  await ctx.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
    window.WebKitPlaybackTargetAvailabilityEvent = function () {};
    window.__wireless = false;
    HTMLMediaElement.prototype.webkitShowPlaybackTargetPicker = function () { window.__pickerOn = this.tagName; };
    Object.defineProperty(HTMLMediaElement.prototype, 'webkitCurrentPlaybackTargetIsWireless', { get() { return this.tagName === 'VIDEO' && window.__wireless; }, configurable: true });
    // Chrome can't play HLS video: make the card <video> behave as if it does
    const realPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.tagName === 'VIDEO') { const v = this; v.__playing = true; setTimeout(() => v.dispatchEvent(new Event('playing')), 200); return Promise.resolve(); }
      return realPlay.call(this);
    };
    const realPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () { if (this.tagName === 'VIDEO') this.__playing = false; return realPause.call(this); };
    document.addEventListener('error', e => { if (e.target && e.target.tagName === 'VIDEO') e.stopImmediatePropagation(); }, true);
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  const snap = () => p.evaluate(() => {
    const a = document.querySelector('[data-audio]'), v = document.querySelector('[data-tv]');
    return { state: document.body.classList.contains('is-playing') ? 'playing' : document.body.classList.contains('is-loading') ? 'loading' : 'idle',
      audio: (a.getAttribute('src') || '').replace(/^.*\/|\?.*$/g, ''), video: (v.getAttribute('src') || '').replace(/^.*\/|\?.*$/g, ''),
      videoT: (v.getAttribute('src') || '').replace(/^.*t=/, ''), videoPlaying: !!v.__playing,
      status: document.querySelector('[data-status]').textContent };
  });
  const wireless = on => p.evaluate(on => { window.__wireless = on; document.querySelector('[data-tv]').dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged')); }, on);

  await p.click('.hero [data-play]');
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if ((await snap()).state === 'playing') break; }
  await p.evaluate(() => document.querySelector('[data-airplay]').click());   // AirPlay button
  await wireless(true); await p.waitForTimeout(600);
  let s = await snap();
  check('1 AirPlay with the card: video playing tv.m3u8, audio off', s.video === 'tv.m3u8' && s.videoPlaying && !s.audio && s.state === 'playing', JSON.stringify(s));
  const t1 = s.videoT;
  await p.click('.hero [data-play]'); await p.waitForTimeout(300);       // Stop
  await wireless(false);                                                  // iOS: "not wireless" while paused
  await p.waitForTimeout(8000);
  s = await snap();
  check('2 Stop: paused, stays on the card player even when iOS says off, audio off', s.state === 'idle' && s.video === 'tv.m3u8' && !s.videoPlaying && !s.audio, JSON.stringify(s));
  await p.click('.hero [data-play]'); await p.waitForTimeout(600);       // Play
  s = await snap();
  check('3 Play: the CARD player restarts at live (new link)', s.video === 'tv.m3u8' && s.videoT !== t1 && s.videoPlaying && !s.audio, JSON.stringify(s));
  await p.waitForTimeout(12000);                                          // TV slow to take it back (still "off")
  s = await snap();
  check('4 still on the card 12 s later while the TV takes it back (the v47 bug fell back here)', s.video === 'tv.m3u8' && !s.audio, JSON.stringify(s));
  await wireless(true); await p.waitForTimeout(10000);                    // TV picked it up (~23 s)
  s = await snap();
  check('5 TV picked it up: stays on the card', s.video === 'tv.m3u8' && s.videoPlaying && !s.audio && s.state === 'playing', JSON.stringify(s));
  await p.waitForTimeout(3000);
  await wireless(false); await p.waitForTimeout(7000);                    // AirPlay really ended while playing (>25 s in)
  s = await snap();
  check('6 AirPlay really ended while playing: back to the normal player on the iPad', /high/.test(s.audio) && !s.video, JSON.stringify(s));
  await p.click('.hero [data-play]'); await p.waitForTimeout(500);       // stop normal playback
  // AirPlay menu opened but not connected yet: Stop = plain stop, as before
  await p.evaluate(() => document.querySelector('[data-airplay]').click()); await p.waitForTimeout(400);
  await p.click('.hero [data-play]'); await p.waitForTimeout(400);
  s = await snap();
  check('7a Stop before AirPlay connects: plain stop', s.state === 'idle' && !s.video && !s.audio, JSON.stringify(s));
  check('7 no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
