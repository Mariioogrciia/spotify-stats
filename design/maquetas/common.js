// Utilidades compartidas por las tres maquetas (solo para enseñar las direcciones).
const D = window.DEMO;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtDay = (d) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
function periodDates(days = 28) {
  const to = new Date(), from = new Date(Date.now() - days * 864e5);
  return `${fmtDay(from)} — ${fmtDay(to)} ${to.getFullYear()}`;
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  out: '<path d="M7 17 17 7M8 7h9v9"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  dn: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  same: '<path d="M5 12h14"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
};
const icon = (n, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const NAV = [['home', 'Inicio'], ['mic', 'Artistas'], ['note', 'Canciones'], ['clock', 'Recientes'], ['chart', 'Historial']];

// ---- Color sacado de la portada (lo recomienda la guía de Spotify) con contraste AA asegurado ----
async function artColor(src) {
  const im = new Image(); im.src = src; await im.decode();
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data;
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    const wt = Math.pow((mx - mn) / 255, 2) + 0.02;
    r += d[i] * wt; g += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
  }
  return [r / w, g / w, b / w];
}
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Fondo saturado del tono de la portada en el que el blanco cumple AA (4.5:1). */
function groundUnderWhite(rgb, sat = 0.78) {
  const [h, s] = rgbToHsl(rgb);
  let l = 0.52;
  let c = hslToRgb(h, Math.max(s, sat), l);
  while (contrast(c, [255, 255, 255]) < 4.6 && l > 0.15) { l -= 0.01; c = hslToRgb(h, Math.max(s, sat), l); }
  return { css: `rgb(${c.map(Math.round).join(' ')})`, h, l };
}
/** Tono de la portada oscurecido para usarlo como texto/acento sobre blanco con AA. */
function inkOnWhite(rgb) {
  const [h, s] = rgbToHsl(rgb);
  let l = 0.5, c = hslToRgb(h, Math.min(Math.max(s, 0.45), 0.7), l);
  while (contrast(c, [255, 255, 255]) < 5 && l > 0.1) { l -= 0.01; c = hslToRgb(h, Math.min(Math.max(s, 0.45), 0.7), l); }
  return `rgb(${c.map(Math.round).join(' ')})`;
}

/** Colores de la barra «Sonando ahora»: fondo del tono de la portada con texto blanco AA (7:1) y secundario teñido AA. */
function barColors(rgb) {
  const css = (c) => `rgb(${c.map(Math.round).join(' ')})`;
  const [h, s] = rgbToHsl(rgb);
  if (s < 0.12) return { bg: 'rgb(25 20 20)', tint: 'rgb(206 200 200)', line: 'rgb(255 255 255 / .26)', h }; // portada en blanco y negro: #191414, el color que pide Spotify
  const sat = Math.min(Math.max(s, 0.72), 0.9);
  let l = 0.46, bg = hslToRgb(h, sat, l);
  while (contrast(bg, [255, 255, 255]) < 6 && l > 0.06) { l -= 0.01; bg = hslToRgb(h, sat, l); }
  let tl = 0.8, tint = hslToRgb(h, 0.9, tl);
  while (contrast(tint, bg) < 4.6 && tl < 0.97) { tl += 0.01; tint = hslToRgb(h, 0.9, tl); }
  return { bg: css(bg), tint: css(tint), line: 'rgb(255 255 255 / .26)', h };
}
// Un punto separador nunca se queda colgando al final de una línea del cartel.
function fixDots(root = document) {
  const dots = [...root.querySelectorAll('.tier .dot')];
  dots.forEach((d) => d.classList.remove('eol'));
  const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  for (const d of dots) if (Math.abs(mid(d.previousElementSibling) - mid(d.nextElementSibling)) > 4) d.classList.add('eol');
}
function lineupRow(list, cls, withImg) {
  const link = (x) => `<a href="${x.url}">${withImg ? `<img src="${x.img320}" alt="">` : ''}${esc(x.name)}</a>`;
  return `<div class="tier ${cls}">${list.map(link).join('<span class="dot" aria-hidden="true"></span>')}</div>`;
}
function tabsHtml(bottom) {
  return NAV.map(([k, l], i) => `<a href="#" ${i ? '' : 'aria-current="page"'}>${bottom ? icon(k) + `<span>${l}</span>` : l}</a>`).join('');
}
