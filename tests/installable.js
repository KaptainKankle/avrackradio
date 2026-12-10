const { chromium } = require('playwright-core');
const path = require('path'), fs = require('fs'), os = require('os');
(async () => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'prof-'));
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await ctx.newPage();
  await p.goto('https://avrackradio.com/?n=' + Date.now(), { waitUntil: 'networkidle' });
  await p.waitForTimeout(2000);
  const s = await ctx.newCDPSession(p);
  const r = await s.send('Page.getInstallabilityErrors');
  console.log('installability errors:', JSON.stringify(r.installabilityErrors));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
})();
