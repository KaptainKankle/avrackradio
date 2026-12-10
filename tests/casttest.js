// Cast scenarios against a fake Cast library (fakecast.js), on the local dev copy.
const { chromium } = require('playwright-core');
const fs = require('fs');
const FAKE = fs.readFileSync(__dirname + '/fakecast.js', 'utf8');
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  async function openPage() {
    const ctx = await b.newContext();
    await ctx.route(/gstatic\.com\/cv\/js\/sender/, r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
    const p = await ctx.newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.goto('http://localhost:8080/?art&n=' + Date.now(), { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__fake && window.__fake.options, null, { timeout: 10000 });
    await p.evaluate(() => window.__fake.devicesAppear());
    return p;
  }
  const st = p => p.evaluate(() => ({
    state: document.body.classList.contains('is-playing') ? 'playing' : document.body.classList.contains('is-loading') ? 'loading' : 'idle',
    casting: document.body.classList.contains('is-casting'), loads: __fake.loads, stops: __fake.stops,
    localAudio: !!document.querySelector('[data-audio]').getAttribute('src'),
    castBtnOn: document.querySelector('[data-cast]').classList.contains('on'),
    status: document.querySelector('[data-status]').textContent, receiver: __fake.options.receiverApplicationId }));

  // A: start a cast from this page
  let p = await openPage();
  check('A0 uses the AvRack receiver', (await st(p)).receiver === '6BF25C5E', (await st(p)).receiver);
  await p.click('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice());
  await p.waitForTimeout(800);
  let s = await st(p);
  check('A1 cast started: one load, shows playing', s.loads === 1 && s.state === 'playing' && s.casting, JSON.stringify(s));
  // device reports nothing (missed update), state should still be right from the load result
  // B: Stop button stops the cast
  await p.click('.hero [data-play]'); await p.waitForTimeout(300);
  s = await st(p);
  check('B1 Stop stops the device', s.stops >= 1 && s.state === 'idle' && s.casting, JSON.stringify(s));
  await p.waitForTimeout(5000);   // a periodic sync must not flip it back
  s = await st(p);
  check('B1b after a normal Stop: stays stopped, cast kept (no end)', s.state === 'idle' && s.casting && !(await p.evaluate(() => __fake.ended)), JSON.stringify(s));
  await p.click('.hero [data-play]'); await p.waitForTimeout(800);
  s = await st(p);
  check('B2 Play while casting loads on the device again', s.loads === 2 && s.state === 'playing' && !s.localAudio, JSON.stringify(s));
  // E: cast ended
  await p.evaluate(() => __fake.end()); await p.waitForTimeout(300);
  s = await st(p);
  check('E1 cast ended: idle, not casting', s.state === 'idle' && !s.casting, JSON.stringify(s));
  check('E2 no page errors', p.errs.length === 0, p.errs.join('; '));
  await p.context().close();

  // C: second tab / reload joins a running cast: must NOT load again
  p = await openPage();
  await p.evaluate(() => __fake.joinRunning('PLAYING')); await p.waitForTimeout(500);
  s = await st(p);
  check('C1 joining a running cast does not restart it', s.loads === 0, JSON.stringify(s));
  check('C2 joined tab shows playing + casting', s.state === 'playing' && s.casting && s.castBtnOn, JSON.stringify(s));
  await p.click('.hero [data-play]'); await p.waitForTimeout(300);
  s = await st(p);
  check('C3 Stop from the joined tab stops the device', s.stops >= 1 && s.state === 'idle', JSON.stringify(s));
  await p.context().close();

  // C': a tab that was playing locally when another tab started casting
  p = await openPage();
  await p.click('.hero [data-play]');
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if ((await st(p)).state === 'playing') break; }
  await p.evaluate(() => __fake.joinRunning('PLAYING')); await p.waitForTimeout(500);
  s = await st(p);
  check("C4 local player stops and follows the cast, no load, no error", s.loads === 0 && !s.localAudio && s.casting && s.state === 'playing' && !/Couldn/.test(s.status), JSON.stringify(s));
  await p.context().close();

  // D: the page missed the session events entirely (phone locked etc.): it should catch up
  p = await openPage();
  await p.evaluate(() => __fake.joinRunning('PLAYING', true)); // session exists, no events fired
  await p.waitForTimeout(5000);                                   // periodic check (4 s)
  s = await st(p);
  check('D1 missed events: page catches up within ~4 s', s.casting && s.state === 'playing' && s.loads === 0, JSON.stringify(s));
  await p.context().close();
  p = await openPage();
  await p.evaluate(() => __fake.joinRunning('PLAYING', true));
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(300);
  s = await st(p);
  check('D2 missed events: page catches up when shown again', s.casting && s.state === 'playing' && s.loads === 0, JSON.stringify(s));
  await p.context().close();

  // F: joined a cast the device reports as stopped: idle, and Play starts it once
  p = await openPage();
  await p.evaluate(() => __fake.joinRunning('IDLE')); await p.waitForTimeout(300);
  s = await st(p);
  check('F1 joined a stopped cast: idle, no load', s.state === 'idle' && s.casting && s.loads === 0, JSON.stringify(s));
  await p.click('.hero [data-play]'); await p.waitForTimeout(800);
  s = await st(p);
  check('F2 Play starts it on the device once', s.loads === 1 && s.state === 'playing', JSON.stringify(s));
  check('F3 no page errors', p.errs.length === 0, p.errs.join('; '));
  await p.context().close();

  // G: the owner's case: after a reload, connected but no handle on what plays ("device -")
  p = await openPage();
  await p.evaluate(() => __fake.joinRunning('NOHANDLE')); await p.waitForTimeout(300);
  s = await st(p);
  check('G1 reload, no handle: shows Stop (assumed playing), no load', s.state === 'playing' && s.casting && s.loads === 0, JSON.stringify(s));
  await p.click('.hero [data-play]'); await p.waitForTimeout(500);
  s = await st(p);
  check('G2 Stop with no handle ends the cast', s.state === 'idle' && !s.casting && (await p.evaluate(() => __fake.ended)) === 1, JSON.stringify(s));
  await p.context().close();

  // H: after unlock the handle is stale: Stop goes nowhere → ends the cast after ~2.5 s
  p = await openPage();
  await p.click('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice()); await p.waitForTimeout(800);
  await p.evaluate(() => { __fake.deadHandle = true; });
  await p.click('.hero [data-play]'); await p.waitForTimeout(500);
  s = await st(p);
  check('H1 dead handle: button shows stopped right away', s.state === 'idle', JSON.stringify(s));
  await p.waitForTimeout(2800);
  s = await st(p);
  check('H2 dead handle: cast ended so the TV really stops', !s.casting && (await p.evaluate(() => __fake.ended)) === 1, JSON.stringify(s));
  check('H3 no page errors', p.errs.length === 0, p.errs.join('; '));
  await p.context().close();

  // I: long lock → Android drops the page's cast connection (TV keeps playing) → back on screen: reload once
  const hide = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  p = await openPage();
  await p.click('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice()); await p.waitForTimeout(800);
  await hide(p, true);
  await p.evaluate(() => __fake.end());            // connection dropped while locked
  let reloaded = false; p.on('framenavigated', f => { if (f === p.mainFrame()) reloaded = true; });
  await hide(p, false);
  await p.waitForTimeout(3000);
  check('I1 dropped while locked: page reloads to re-join', reloaded);
  await p.waitForFunction(() => window.__fake && window.__fake.options, null, { timeout: 10000 }).catch(() => {});
  // a second drop within a minute must not reload again (no loops)
  await p.evaluate(() => __fake.joinRunning('NOHANDLE')); await p.waitForTimeout(300);
  s = await st(p);
  check('I2 after the re-join: shows Stop, no load', s.state === 'playing' && s.casting && s.loads === 0, JSON.stringify(s));
  await hide(p, true); await p.evaluate(() => __fake.end());
  reloaded = false; await hide(p, false); await p.waitForTimeout(3000);
  check('I3 no second reload within a minute', !reloaded);
  await p.context().close();

  // K: long lock, library still CLAIMS connected (stale) → back after 30+ s: reload anyway
  p = await openPage();
  await p.click('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice()); await p.waitForTimeout(800);
  await hide(p, true);
  await p.waitForTimeout(31000);                    // locked for over 30 s; fake still says CONNECTED
  reloaded = false; p.on('framenavigated', f => { if (f === p.mainFrame()) reloaded = true; });
  await hide(p, false); await p.waitForTimeout(1500);
  check('K1 locked 30+ s while casting, library claims connected: reloads anyway', reloaded);
  await p.context().close();
  // K2: short lock (5 s), still connected → no reload
  p = await openPage();
  await p.click('[data-cast]'); await p.evaluate(() => __fake.userPicksDevice()); await p.waitForTimeout(800);
  await hide(p, true); await p.waitForTimeout(5000);
  reloaded = false; p.on('framenavigated', f => { if (f === p.mainFrame()) reloaded = true; });
  await hide(p, false); await p.waitForTimeout(3000);
  s = await st(p);
  check('K2 short lock, still connected: no reload, still shows playing', !reloaded && s.state === 'playing' && s.casting, JSON.stringify(s));
  await p.context().close();

  // J: not casting when the phone locked → never reloads
  p = await openPage();
  await hide(p, true); reloaded = false; p.on('framenavigated', f => { if (f === p.mainFrame()) reloaded = true; });
  await hide(p, false); await p.waitForTimeout(3000);
  check('J1 not casting before the lock: no reload', !reloaded);
  check('J2 no page errors', p.errs.length === 0, p.errs.join('; '));
  await p.context().close();

  console.log(results.join('\n'));
  await b.close();
})().catch(e => { console.log(results.join('\n')); console.error('TEST CRASH', e.message); process.exit(1); });
