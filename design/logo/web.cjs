// Lo de la web que sale del logo: la imagen para compartir (public/og.png, 1200×630) y los iconos del manifiesto
// (public/icono-192.png y public/icono-512.png). Uso: NODE_PATH=$(npm root -g) node design/logo/web.cjs
const fs = require('fs'); const path = require('path'); const { chromium } = require('playwright');
const R = path.join(__dirname, '..', '..');
const AZUL = '#17154A', CREMA = '#FFF0C2';
const svg = fs.readFileSync(path.join(__dirname, 'escuchas.svg'), 'utf8');
const uri = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
const marca = svg.replace(/<rect width="1024" height="1024" fill="[^"]+"\/>/, '');
const uriSin = 'data:image/svg+xml;base64,' + Buffer.from(marca).toString('base64');
const fuente = fs.readFileSync(path.join(R, 'node_modules/@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-wght-normal.woff2')).toString('base64');

(async () => {
  const br = await chromium.launch(); const p = await br.newPage();
  for (const n of [192, 512]) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent(`<html><body style="margin:0"><img src="${uri}" style="width:${n}px;height:${n}px;display:block"></body></html>`);
    await p.screenshot({ path: path.join(R, `public/icono-${n}.png`) });
  }
  await p.setViewportSize({ width: 1200, height: 630 });
  await p.setContent(`<html><head><style>
    @font-face { font-family: BS; src: url(data:font/woff2;base64,${fuente}) format('woff2'); font-weight: 100 900; }
    body { margin: 0; width: 1200px; height: 630px; background: ${CREMA}; display: flex; align-items: center; gap: 56px; padding: 0 80px; box-sizing: border-box; font-family: BS, sans-serif; color: ${AZUL}; }
    .logo { width: 400px; height: 400px; flex: none; border-radius: 48px; background: ${AZUL}; display: grid; place-items: center; }
    h1 { font-size: 132px; font-weight: 900; line-height: .9; margin: 0 0 24px; text-transform: uppercase; }
    p { font: 600 40px/1.25 "Helvetica Neue", Arial, sans-serif; margin: 0; max-width: 560px; }
  </style></head><body><div class="logo"><img src="${uriSin}" width="360" height="360"></div>
    <div><h1>Escuchas</h1><p>Tus artistas y canciones de Spotify cuando tú quieras.</p></div></body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(R, 'public/og.png') });
  await br.close();
})();
