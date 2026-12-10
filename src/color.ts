// Color de «Sonando ahora» sacado de la portada (lo permite la guía de Spotify), con contraste AA asegurado.
// Si la portada no deja leerse (sin CORS) o es en blanco y negro, se usa #191414, el que pide Spotify.

export interface Colores { bg: string; tint: string; line: string }
type RGB = [number, number, number];

export const FONDO_SPOTIFY: Colores = { bg: 'rgb(25 20 20)', tint: 'rgb(206 200 200)', line: 'rgb(255 255 255 / .26)' };

const cache = new Map<string, Promise<Colores>>();

export function coloresDe(url: string): Promise<Colores> {
  if (!url) return Promise.resolve(FONDO_SPOTIFY);
  if (!cache.has(url)) cache.set(url, colorMedio(url).then(barColors).catch(() => FONDO_SPOTIFY));
  return cache.get(url)!;
}

/** Media de la portada en la que pesan más los píxeles con color. */
async function colorMedio(src: string): Promise<RGB> {
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.src = src;
  await im.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(im, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data;
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    const wt = Math.pow((mx - mn) / 255, 2) + 0.02;
    r += d[i] * wt; g += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
  }
  return [r / w, g / w, b / w];
}

function rgbToHsl([r, g, b]: RGB): RGB {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const lum = (rgb: RGB) => {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const css = (c: RGB) => `rgb(${c.map(Math.round).join(' ')})`;
const BLANCO: RGB = [255, 255, 255];

/** Fondo del tono de la portada con texto blanco a 6:1 o más, y un secundario teñido que cumple AA sobre él. */
function barColors(rgb: RGB): Colores {
  const [h, s] = rgbToHsl(rgb);
  if (s < 0.12) return FONDO_SPOTIFY;
  const sat = Math.min(Math.max(s, 0.72), 0.9);
  let l = 0.46, bg = hslToRgb(h, sat, l);
  while (contraste(bg, BLANCO) < 6 && l > 0.06) { l -= 0.01; bg = hslToRgb(h, sat, l); }
  let tl = 0.8, tint = hslToRgb(h, 0.9, tl);
  while (contraste(tint, bg) < 4.6 && tl < 0.97) { tl += 0.01; tint = hslToRgb(h, 0.9, tl); }
  return { bg: css(bg), tint: css(tint), line: 'rgb(255 255 255 / .26)' };
}
