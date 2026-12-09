// Captura las maquetas en ordenador y móvil.
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:8765/';
const out = process.argv[2] || require('path').join(__dirname, '..', 'capturas');
const pages = (process.argv[3] || 'led,cartel,canon').split(',');
(async () => {
  const b = await chromium.launch();
  for (const [kind, opts] of [
    ['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
    ['mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ]) {
    const ctx = await b.newContext({ ...opts, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    for (const name of pages) {
      const p = await ctx.newPage();
      const logs = [];
      p.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
      p.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
      p.on('requestfailed', (r) => logs.push('FAILED: ' + r.url()));
      await p.goto(base + name + '.html', { waitUntil: 'networkidle' });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(2600);
      const info = await p.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth > innerWidth,
        sw: document.documentElement.scrollWidth,
        h: document.documentElement.scrollHeight,
        broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src),
        fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight).slice(0, 6),
      }));
      await p.screenshot({ path: `${out}/${name}-${kind}.png` });
      console.log(name, kind, JSON.stringify(info), logs.join(' | '));
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
})();
