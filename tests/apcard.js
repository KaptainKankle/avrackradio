const { chromium } = require('playwright-core');
// Simulate Safari's AirPlay hooks in Chrome to exercise the ?apcard flow: tap AirPlay → the hidden
// <video> plays tv.m3u8 and the picker opens on it; Stop stops it; normal play still works after.
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
    window.WebKitPlaybackTargetAvailabilityEvent = function () {};
    window.__pickerOn = null;
    HTMLMediaElement.prototype.webkitShowPlaybackTargetPicker = function () { window.__pickerOn = this.tagName; };
  });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8080/?art&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  const snap = () => page.evaluate(() => {
    const a = document.querySelector('[data-audio]'), v = document.querySelector('[data-tv]');
    return { state: document.body.classList.contains('is-playing') ? 'playing' : document.body.classList.contains('is-loading') ? 'loading' : 'idle',
      audioSrc: (a.getAttribute('src') || '').replace(/^.*\/|\?.*$/g, ''), videoSrc: (v.getAttribute('src') || '').replace(/^.*\/|\?.*$/g, ''),
      videoPlaying: !v.paused, picker: window.__pickerOn, status: document.querySelector('[data-status]').textContent };
  });
  await page.click('.hero [data-play]');
  for (let i = 0; i < 20; i++) { await page.waitForTimeout(500); if ((await snap()).state === 'playing') break; }
  console.log('1 playing normally   ', JSON.stringify(await snap()));
  await page.evaluate(() => document.querySelector('[data-airplay]').click());   // the AirPlay button
  for (let i = 0; i < 24; i++) { await page.waitForTimeout(500); const s = await snap(); if (s.state === 'playing' && s.videoPlaying) break; }
  console.log('2 tapped AirPlay     ', JSON.stringify(await snap()));
  await page.click('.hero [data-play]');   // Stop
  await page.waitForTimeout(1500);
  console.log('3 pressed Stop       ', JSON.stringify(await snap()));
  await page.click('.hero [data-play]');   // Play again
  for (let i = 0; i < 20; i++) { await page.waitForTimeout(500); if ((await snap()).state === 'playing') break; }
  console.log('4 play again         ', JSON.stringify(await snap()));
  console.log('errors', JSON.stringify(errs));
  await browser.close();
})();
