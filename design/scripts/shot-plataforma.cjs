// Capturas de la plataforma: cada pestaña en escritorio (tres pantallas: arriba, bajando y al final, porque
// «Sonando ahora» se queda fijo), las cinco en el móvil, las hojas de paletas y el menú de la paleta abierto.
// Con el servidor de maquetas en marcha (python3 -m http.server 8765 dentro de design/maquetas):
//   node scripts/shot-plataforma.cjs [carpeta-de-salida]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = 'http://127.0.0.1:8765/';
const OUT = path.resolve(process.argv[2] || 'capturas/plataforma');
fs.mkdirSync(OUT, { recursive: true });

// [página, nombre, elemento que se ve arriba en la segunda pantalla del móvil]
const TABS = [
  ['inicio', 'Inicio', '#big'],
  ['artistas', 'Artistas', '#t1'],
  ['canciones', 'Canciones', '#t1'],
  ['recientes', 'Recientes', '#hoy'],
  ['historial', 'Historial', '#pico'],
];
const PALETAS = [
  ['cartel', 'Cartel', 'amarillo, azul noche y rojo'],
  ['riso', 'Riso', 'rosa, crema y azul'],
  ['cobalto', 'Cobalto', 'azul eléctrico y blanco'],
  ['noche', 'Noche', 'oscura, con amarillo y rosa'],
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Espera a las fuentes y a las imágenes que se ven en ese marco.
async function listo(frame) {
  await frame.evaluate(() => document.fonts.ready);
  await frame.waitForFunction(() => [...document.images]
    .filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; })
    .every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
}

// Hoja con marcos: cells = [{ src, label, sub, scrollTo }]
function hoja({ cols, cells, w, h, scale, phone }) {
  const fw = Math.round(w * scale), fh = Math.round(h * scale);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<link rel="stylesheet" href="${BASE}node_modules/@fontsource-variable/big-shoulders-display/index.css">
<style>
  * { box-sizing: content-box; }
  body { margin: 0; background: #E4E2EC; color: #17154A; font: 16px/1.4 "Helvetica Neue", Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
  .grid { display: grid; width: max-content; grid-template-columns: repeat(${cols}, ${fw + (phone ? 16 : 0)}px); gap: ${phone ? '28px 36px' : '36px 40px'}; padding: 44px 48px 52px; }
  .cell { display: grid; gap: 14px; align-content: start; }
  .lab { display: flex; align-items: baseline; gap: 12px; min-height: 30px; }
  .lab b { font: 900 32px/1 'Big Shoulders Display Variable', 'Arial Narrow', sans-serif; }
  .lab span { font-size: 15px; color: #57536F; }
  .lab:empty { display: none; }
  .frame { width: ${fw}px; height: ${fh}px; overflow: hidden; background: #fff;
    ${phone ? 'border: 8px solid #13122B; border-radius: 44px;' : 'border-radius: 14px;'}
    box-shadow: 0 18px 44px -18px rgb(20 18 60 / .45); }
  iframe { display: block; border: 0; width: ${w}px; height: ${h}px; transform: scale(${scale}); transform-origin: 0 0; }
</style></head><body><div class="grid">
${cells.map((c) => `<div class="cell"><div class="lab">${c.label ? `<b>${esc(c.label)}</b>${c.sub ? `<span>${esc(c.sub)}</span>` : ''}` : ''}</div><div class="frame"><iframe src="${esc(c.src)}" scrolling="no" title="${esc(c.label || c.src)}"></iframe></div></div>`).join('\n')}
</div></body></html>`;
}

async function hacerHoja(browser, nombre, opts) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  // La hoja se sirve desde el mismo origen que las maquetas, para que cargue sus fuentes.
  const url = `${BASE}__hoja-${nombre}.html`;
  await page.route(url, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: hoja(opts) }));
  await page.goto(url, { waitUntil: 'networkidle' });
  const frames = page.frames().slice(1);
  for (const [i, f] of frames.entries()) {
    await listo(f);
    const { scrollTo: sel, frac, menu } = opts.cells[i];
    if (frac !== undefined) {
      await f.evaluate((k) => scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) * k)), frac);
      await f.waitForTimeout(150);
      await listo(f);
    }
    if (menu) { await f.click('button.avatar'); await f.waitForTimeout(100); }
    if (sel) {
      await f.evaluate((s) => {
        const el = document.querySelector(s);
        const box = (el.closest('section') || el).getBoundingClientRect();
        scrollTo(0, box.top + scrollY - document.querySelector('header.top').offsetHeight - 12);
      }, sel);
      await f.waitForTimeout(150);
      await listo(f);
    }
  }
  const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  await page.setViewportSize({ width: size.w, height: size.h });
  await page.waitForTimeout(300);
  const file = path.join(OUT, nombre);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90, fullPage: true });
  console.log(nombre, size, errs.length ? 'ERRORES: ' + errs.join(' | ') : 'ok');
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();

  // 1. Cada pestaña en escritorio, en tres pantallas: arriba, bajando y al final.
  for (const [pg, nombre] of TABS) {
    await hacerHoja(browser, `pestana-${pg}-escritorio.jpg`, {
      cols: 1, w: 1440, h: 900, scale: 0.75,
      cells: [['Arriba', 0], ['Bajando', 0.5], ['Al final', 1]].map(([label, frac], k) => ({ src: `${BASE}${pg}.html`, label: k ? label : `${nombre} · ${label}`, sub: k ? '' : '«Sonando ahora» se queda fijo a la derecha', frac })),
    });
  }

  // 2. Las cinco pestañas en el móvil: arriba la primera pantalla y debajo una más abajo.
  await hacerHoja(browser, 'pestanas-movil.jpg', {
    cols: TABS.length, w: 390, h: 844, scale: 1, phone: true,
    cells: [
      ...TABS.map(([pg, label]) => ({ src: `${BASE}${pg}.html`, label })),
      ...TABS.map(([pg, , sel]) => ({ src: `${BASE}${pg}.html`, label: '', scrollTo: sel })),
    ],
  });

  // 3. Paletas: Inicio e Historial en escritorio y la primera pantalla de Inicio en el móvil.
  await hacerHoja(browser, 'paletas-inicio.jpg', {
    cols: 2, w: 1440, h: 900, scale: 0.5,
    cells: PALETAS.map(([p, label, sub]) => ({ src: `${BASE}inicio.html?paleta=${p}`, label, sub })),
  });
  await hacerHoja(browser, 'paletas-historial.jpg', {
    cols: 2, w: 1440, h: 900, scale: 0.5,
    cells: PALETAS.map(([p, label, sub]) => ({ src: `${BASE}historial.html?paleta=${p}`, label, sub, scrollTo: '#pico' })),
  });
  await hacerHoja(browser, 'paletas-movil.jpg', {
    cols: 4, w: 390, h: 844, scale: 1, phone: true,
    cells: [
      ...PALETAS.map(([p, label]) => ({ src: `${BASE}inicio.html?paleta=${p}`, label })),
      ...PALETAS.map(([p]) => ({ src: `${BASE}historial.html?paleta=${p}`, label: '', scrollTo: '#pico' })),
    ],
  });

  // 4. El menú de la cuenta con las paletas, abierto.
  await hacerHoja(browser, 'menu-paleta-escritorio.jpg', {
    cols: 1, w: 1440, h: 900, scale: 0.75,
    cells: [{ src: `${BASE}inicio.html`, label: 'Tu paleta', sub: 'Se elige en tu avatar y se guarda en tu dispositivo', menu: true }],
  });
  await hacerHoja(browser, 'menu-paleta-movil.jpg', {
    cols: 2, w: 390, h: 844, scale: 1, phone: true,
    cells: [{ src: `${BASE}inicio.html?paleta=cartel`, label: 'Cartel', menu: true }, { src: `${BASE}inicio.html?paleta=noche`, label: 'Noche', menu: true }],
  });

  await browser.close();
})();
