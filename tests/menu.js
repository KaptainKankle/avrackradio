// Phone menu (☰): all sections in a drop-down on phones; the normal bar on computers.
const { chromium, devices } = require('playwright-core');
const url = process.argv[2] || 'http://localhost:8080/';
const results = [];
function check(name, ok, detail) { results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--mute-audio'] });
  const errs = [];
  const shown = (p) => p.evaluate(() => [...document.querySelectorAll('nav a')].filter(a => { const r = a.getBoundingClientRect(); return r.height > 0 && r.right <= innerWidth + 1 && r.left >= -1; }).map(a => a.textContent.trim()));
  const open = (p) => p.evaluate(() => document.querySelector('.site-header').classList.contains('menu-open') + '/' + document.querySelector('[data-menu-btn]').getAttribute('aria-expanded'));
  for (const dev of ['Pixel 7', 'iPhone 13']) {
    const ctx = await b.newContext({ ...devices[dev] });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(1000);
    const all = await p.evaluate(() => [...document.querySelectorAll('nav a')].filter(a => !a.hidden).map(a => a.textContent.trim()));
    const btn = await p.evaluate(() => { const r = document.querySelector('[data-menu-btn]').getBoundingClientRect(); return r.width >= 40 && r.right <= innerWidth; });
    check(dev + ' 1: ☰ button on screen, links tucked away', btn && (await shown(p)).length === 0, JSON.stringify(await shown(p)));
    await p.tap('[data-menu-btn]'); await p.waitForTimeout(250);
    const s1 = await shown(p);
    check(dev + ' 2: ☰ opens ALL sections, none cut off', s1.length === all.length && s1.length >= 4 && (await open(p)) === 'true/true', s1.join(', '));
    await p.screenshot({ path: __dirname + '/out/menu-' + dev.replace(/\W/g, '') + '.png' });
    await p.tap('nav a[href="#about"]'); await p.waitForTimeout(700);
    const about = await p.evaluate(() => { const r = document.getElementById('about').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
    check(dev + ' 3: picking a section closes the menu and goes there', (await open(p)) === 'false/false' && about && (await p.evaluate(() => location.hash)) === '#about');
    await p.tap('[data-menu-btn]'); await p.waitForTimeout(200);
    await p.tap('[data-menu-btn]'); await p.waitForTimeout(200);
    check(dev + ' 4: ✕ closes it', (await open(p)) === 'false/false');
    await p.tap('[data-menu-btn]'); await p.waitForTimeout(200);
    await p.mouse.click(200, 600); await p.waitForTimeout(200);
    check(dev + ' 5: a tap outside closes it', (await open(p)) === 'false/false');
    await p.tap('[data-menu-btn]'); await p.waitForTimeout(200);
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    check(dev + ' 6: Escape closes it', (await open(p)) === 'false/false');
    await p.tap('[data-menu-btn]'); await p.waitForTimeout(200);
    await p.tap('nav a[href="#stats"]'); await p.waitForTimeout(600);
    check(dev + ' 7: Stats from the menu opens the Stats view', (await open(p)) === 'false/false' && await p.evaluate(() => document.body.classList.contains('view-stats')));
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url + '?n=' + Date.now(), { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(800);
  const d = await shown(p);
  const btnHidden = await p.evaluate(() => document.querySelector('[data-menu-btn]').getBoundingClientRect().width === 0);
  check('computer: no ☰ button, the full menu bar', btnHidden && d.length >= 4, d.join(', '));
  await ctx.close();
  check('no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  await b.close();
})();
