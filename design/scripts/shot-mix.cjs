// Capturas y vídeo de las mezclas.
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:8765/';
const out = require('path').join(__dirname, '..', 'capturas');
const only = (process.argv[2] || 'shots,story,video').split(',');
const report = async (p, label) => {
  const info = await p.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > innerWidth, h: document.documentElement.scrollHeight,
    broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src.split('/').pop()),
    eol: document.querySelectorAll('.dot.eol').length,
  }));
  console.log(label, JSON.stringify(info));
};
(async () => {
  const b = await chromium.launch();
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' };
  const mobile = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid' };
  const open = async (ctx, url) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('PAGEERROR', url, e.message));
    p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', url, m.text()); });
    await p.goto(base + url, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(1800);
    return p;
  };
  if (only.includes('shots')) {
    for (const [kind, opts] of [['desktop', desktop], ['mobile', mobile]]) {
      const ctx = await b.newContext(opts);
      for (const name of ['mix1', 'mix2', 'mix3']) {
        const p = await open(ctx, name + '.html');
        await report(p, name + ' ' + kind);
        await p.screenshot({ path: `${out}/${name}-${kind}.png` });
        if (name === 'mix1' && kind === 'mobile') {
          await p.click('.np-toggle'); await p.waitForTimeout(700);
          await p.screenshot({ path: `${out}/sonando-abierto-mobile.png` });
        }
        if (name === 'mix1' && kind === 'desktop') {
          await p.mouse.wheel(0, 640); await p.waitForTimeout(700);
          await p.screenshot({ path: `${out}/${name}-desktop-scroll.png` });
          await p.click('.np-toggle'); await p.waitForTimeout(700);
          await p.screenshot({ path: `${out}/sonando-abierto-desktop.png` });
        }
        await p.close();
      }
      await ctx.close();
    }
  }
  if (only.includes('story')) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, locale: 'es-ES' });
    const p = await open(ctx, 'story.html');
    await report(p, 'story');
    await p.screenshot({ path: `${out}/cartel-para-stories.png` });
    await ctx.close();
  }
  if (only.includes('video')) {
    const ctx = await b.newContext({ ...mobile, recordVideo: { dir: out + '/vid', size: { width: 780, height: 1688 } } });
    const p = await ctx.newPage();
    await p.goto(base + 'mix1.html?t=174', { waitUntil: 'networkidle' });
    await p.waitForTimeout(2200);
    for (let k = 0; k < 12; k++) { await p.mouse.wheel(0, 45); await p.waitForTimeout(90); }   // se baja: la barra sigue ahí
    await p.waitForTimeout(6800);                                                                 // cambia la canción y el color
    await p.click('.np-toggle'); await p.waitForTimeout(3200);                                     // se abre en grande
    await p.click('.np-close'); await p.waitForTimeout(1200);
    await ctx.close();
    console.log('video', await p.video().path());
  }
  await b.close();
})();
