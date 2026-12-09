// Las tres versiones de «El resto de tu cartel» dentro del panel de festival.
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:8765/mix3.html?resto=';
const out = require('path').join(__dirname, '..', 'capturas');
(async () => {
  const b = await chromium.launch();
  for (const [kind, opts, offset] of [
    ['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, 78],
    ['mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 70],
  ]) {
    const ctx = await b.newContext({ ...opts, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    for (const v of ['fotos', 'lista', 'cartel']) {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => console.log('PAGEERROR', v, e.message));
      await p.goto(base + v, { waitUntil: 'networkidle' });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(1600);
      await p.evaluate((off) => { const r = document.getElementById('rest'); scrollTo(0, r.getBoundingClientRect().top + scrollY - off); }, offset);
      await p.waitForTimeout(700);
      const info = await p.evaluate(() => {
        const r = document.getElementById('rest').getBoundingClientRect();
        const cut = [...document.querySelectorAll('#rest .nm')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
        return { restH: Math.round(r.height), overflowX: document.documentElement.scrollWidth > innerWidth, truncated: cut,
          broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length };
      });
      console.log(v, kind, JSON.stringify(info));
      await p.screenshot({ path: `${out}/resto-${v}-${kind}.png` });
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
})();
