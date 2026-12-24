import { chromium } from '/Users/ronit/Documents/Hackathons/syntax-hacks/app/node_modules/playwright/index.mjs';
const exe = process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const out = process.argv[2] || new URL('../docs', import.meta.url).pathname;
const b = await chromium.launch({ executablePath: exe });
const errors = []; const external = [];
for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390'], [1200, 750, '1200']]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(tag + ' console ' + m.text()));
  p.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) external.push(r.url()); });
  await p.goto('http://127.0.0.1:8742/', { waitUntil: 'networkidle' });
  await p.screenshot({ path: `${out}/hero-${tag}.png` });
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (sw > 0) errors.push(`${tag} horizontal overflow ${sw}px`);
  if (tag === '1440') {
    console.log('net:', await p.textContent('#net-status'));
    await p.click('#run-demo');
    await p.waitForFunction(() => /Done|Stopped/.test(document.querySelector('#desk-status').textContent), null, { timeout: 30000 });
    console.log('status:', await p.textContent('#desk-status'));
    console.log('summary:', await p.textContent('#summary'));
    console.log('rows:', await p.locator('.row').count(), 'trace:', await p.locator('#trace li').count());
    await p.click('#verify'); await p.waitForTimeout(300);
    console.log('verify:', await p.textContent('#desk-status'));
    await p.locator('#desk').screenshot({ path: `${out}/desk-1440.png` });
    await p.screenshot({ path: `${out}/full-1440.png`, fullPage: true });
  }
  if (tag === '390') await p.screenshot({ path: `${out}/full-390.png`, fullPage: true });
  await p.close();
}
console.log('errors:', errors); console.log('external requests:', external);
await b.close();
