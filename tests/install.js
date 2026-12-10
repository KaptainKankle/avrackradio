// "Get the app" hint: Android (Chrome install prompt), iPhone (instructions), and when it must NOT show.
const { chromium, devices } = require('playwright-core');
const base = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
const card = p => p.evaluate(() => { const c = document.querySelector('.install-hint'); return c ? { text: c.innerText.replace(/\s+/g, ' ').trim(), install: !!c.querySelector('.ih-install') } : null; });
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--mute-audio'] });
  const errs = [];
  async function page(dev, init) {
    const ctx = await b.newContext({ ...dev });
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); return p;
  }
  // Chrome fires beforeinstallprompt once the page has loaded
  const fakePrompt = () => { window.__prompted = 0; window.addEventListener('load', () => setTimeout(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__prompted++; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); }, 100)); };

  // A: Android, Chrome offers install → card with Install; Install → Chrome's prompt, card gone, never again
  let p = await page(devices['Pixel 7'], fakePrompt);
  await p.goto(base + '?installhint&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
  let c = await card(p);
  check('A1 Android: "Get the AvRack app" card with an Install button', c && /Get the AvRack app/.test(c.text) && c.install, JSON.stringify(c));
  await p.screenshot({ path: __dirname + '/out/install-android.png' });
  await p.tap('.ih-install'); await p.waitForTimeout(300);
  check('A2 Install opens Chrome\'s install dialog and hides the card', (await p.evaluate(() => window.__prompted)) === 1 && !(await card(p)));
  check('A3 installed: remembered (never again)', (await p.evaluate(() => localStorage.getItem('avrack.installHint'))) === '-1');
  await p.context().close();

  // B: Android, Chrome does NOT offer install → no card
  p = await page(devices['Pixel 7']);
  await p.goto(base + '?installhint&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
  check('B1 Android without Chrome\'s offer: no card', !(await card(p)));
  await p.context().close();

  // C: iPhone → instructions card, no Install button; ✕ hides for 30 days
  p = await page(devices['iPhone 15 Pro'] || devices['iPhone 14 Pro']);
  await p.goto(base + '?installhint&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
  c = await card(p);
  check('C1 iPhone: "Add AvRack to your Home Screen" with Share instructions, no Install button', c && /Add AvRack to your Home Screen/.test(c.text) && /Add to Home Screen/.test(c.text) && !c.install, JSON.stringify(c));
  await p.screenshot({ path: __dirname + '/out/install-iphone.png' });
  await p.tap('.ih-close'); await p.waitForTimeout(200);
  const t = +(await p.evaluate(() => localStorage.getItem('avrack.installHint')));
  check('C2 ✕ hides it and remembers when', !(await card(p)) && Date.now() - t < 60000);
  await p.goto(base + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(21500);
  check('C3 after ✕: not shown again (waited past 20 s)', !(await card(p)));
  await p.context().close();

  // D: the installed app (standalone) → never
  p = await page(devices['iPhone 15 Pro'] || devices['iPhone 14 Pro'], () => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
  await p.goto(base + '?installhint&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
  check('D1 inside the installed app: no card', !(await card(p)));
  await p.context().close();

  // E: computer → never
  p = await page({ viewport: { width: 1280, height: 800 } }, fakePrompt);
  await p.goto(base + '?installhint&n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
  check('E1 computer: no card', !(await card(p)));
  await p.context().close();

  // F: not on top of the full-screen player; appears after it closes
  p = await page(devices['Pixel 7'], fakePrompt);
  await p.goto(base + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p.tap('[data-cover]'); await p.waitForTimeout(21000);
  check('F1 full screen open after 20 s: no card yet', !(await card(p)) || (await p.evaluate(() => getComputedStyle(document.querySelector('.install-hint')).display === 'none')));
  await p.tap('[data-np-close]'); await p.waitForTimeout(5500);
  check('F2 after closing full screen: card appears', !!(await card(p)));
  await p.context().close();

  check('G no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
