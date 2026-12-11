// Iconos y splash de las apps y el apple-touch-icon, a partir de design/logo/escuchas.svg (las letras ya van en trazos).
// Uso: NODE_PATH=$(npm root -g) node design/logo/generar.cjs  (Playwright + Chromium)
const fs = require('fs'); const path = require('path'); const { chromium } = require('playwright');
const R = path.join(__dirname, '..', '..');
const AZUL = '#17154A';
const svg = fs.readFileSync(path.join(__dirname, 'escuchas.svg'), 'utf8');
const marca = svg.replace(/<rect width="1024" height="1024" fill="[^"]+"\/>/, ''); // sin el fondo
const uri = 'data:image/svg+xml;base64,' + Buffer.from(marca).toString('base64');
const res = (...p) => path.join(R, 'android/app/src/main/res', ...p);

(async () => {
  const br = await chromium.launch(); const p = await br.newPage();
  // escala: lado de la marca respecto al lado corto; redondo: fondo en círculo; transparente: sin fondo
  async function png(file, w, h, { escala = 1, redondo = false, transparente = false } = {}) {
    await p.setViewportSize({ width: w, height: h });
    const lado = Math.round(Math.min(w, h) * escala);
    const fondo = transparente ? '' : `background:${AZUL};${redondo ? 'border-radius:50%;' : ''}`;
    await p.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${w}px;height:${h}px;display:grid;place-items:center;${fondo}">
      <img src="${uri}" style="width:${lado}px;height:${lado}px;display:block"></div></body></html>`);
    await p.screenshot({ path: file, omitBackground: transparente || redondo });
  }
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    await png(res(`mipmap-${d}`, 'ic_launcher.png'), 48 * k, 48 * k);
    await png(res(`mipmap-${d}`, 'ic_launcher_round.png'), 48 * k, 48 * k, { redondo: true, escala: 0.86 });
    // icono adaptable: lo visible seguro es el círculo central de 66/108
    await png(res(`mipmap-${d}`, 'ic_launcher_foreground.png'), 108 * k, 108 * k, { transparente: true, escala: 0.74 });
  }
  for (const f of fs.readdirSync(res()).filter((f) => f.startsWith('drawable'))) {
    const file = res(f, 'splash.png'); if (!fs.existsSync(file)) continue;
    const b = fs.readFileSync(file); await png(file, b.readUInt32BE(16), b.readUInt32BE(20), { escala: 0.5 });
  }
  const ios = path.join(R, 'ios/App/App/Assets.xcassets');
  await png(path.join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, 1024);
  for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'])
    await png(path.join(ios, 'Splash.imageset', f), 2732, 2732, { escala: 0.32 });
  await png(path.join(R, 'public/apple-touch-icon.png'), 180, 180);
  await br.close();
})();
