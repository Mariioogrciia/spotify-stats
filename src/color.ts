// Color de «Sonando ahora» sacado de la portada (lo permite la guía de Spotify), con contraste AA asegurado.
// Manda el tono que más pesa entre los píxeles con color de verdad. Si la portada apenas tiene color
// (oscura, gris, en blanco y negro), el fondo es oscuro y solo teñido: no se inventa un color vivo.
// Si la portada no deja leerse (sin CORS), se usa #191414, el que pide Spotify.

export interface Colores { bg: string; tint: string; line: string }
type RGB = [number, number, number];

export const FONDO_SPOTIFY: Colores = { bg: 'rgb(25 20 20)', tint: 'rgb(206 200 200)', line: 'rgb(255 255 255 / .26)' };

const cache = new Map<string, Promise<Colores>>();

export function coloresDe(url: string): Promise<Colores> {
  if (!url) return Promise.resolve(FONDO_SPOTIFY);
  if (!cache.has(url)) cache.set(url, pixeles(url).then((d) => barColors(tonoDe(d))).catch(() => FONDO_SPOTIFY));
  return cache.get(url)!;
}

const LADO = 32;

async function pixeles(src: string): Promise<Uint8ClampedArray> {
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.src = src;
  await im.decode();
  const c = document.createElement('canvas');
  c.width = c.height = LADO;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(im, 0, 0, LADO, LADO);
  return x.getImageData(0, 0, LADO, LADO).data;
}

/** El tono de una portada. `vivo`: tiene bastante color de verdad como para teñir el fondo con él;
 *  si no, `h`, `s` y `l` son los del color medio de toda la portada. */
export interface Tono { h: number; s: number; l: number; vivo: boolean }

const CASILLAS = 24;                 // de 15° en 15°
const CROMA_VIVO = 0.22;             // un píxel «con color»: su croma (máx − mín) llega a esto
const PARTE_VIVA = 0.1;              // y la portada «tiene color» si al menos el 10 % de sus píxeles lo tiene
const RAD = Math.PI / 180;

/** Histograma de tonos de los píxeles con color, cada uno con el peso de su croma²; manda la casilla
 *  más pesada junto con sus vecinas. Sin bastante color, el color medio de la portada y `vivo: false`. */
export function tonoDe(d: ArrayLike<number>): Tono {
  const n = d.length / 4;
  const peso = new Float64Array(CASILLAS), sat = new Float64Array(CASILLAS);
  const cx = new Float64Array(CASILLAS), cy = new Float64Array(CASILLAS);
  let vivos = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) {
    const rgb: RGB = [d[i], d[i + 1], d[i + 2]];
    r += rgb[0]; g += rgb[1]; b += rgb[2];
    const croma = (Math.max(...rgb) - Math.min(...rgb)) / 255;
    if (croma < CROMA_VIVO) continue;
    vivos++;
    const [h, s] = rgbToHsl(rgb);
    const w = croma * croma, k = Math.floor(h / (360 / CASILLAS)) % CASILLAS;
    peso[k] += w; sat[k] += s * w; cx[k] += Math.cos(h * RAD) * w; cy[k] += Math.sin(h * RAD) * w;
  }
  if (!n || vivos / n < PARTE_VIVA) {
    const [h, s, l] = rgbToHsl([r / (n || 1), g / (n || 1), b / (n || 1)]);
    return { h, s, l, vivo: false };
  }
  const veci = (k: number) => [(k + CASILLAS - 1) % CASILLAS, k, (k + 1) % CASILLAS];
  let mejor = 0, pesoMejor = -1;
  for (let k = 0; k < CASILLAS; k++) {
    const p = veci(k).reduce((a, j) => a + peso[j], 0);
    if (p > pesoMejor) { pesoMejor = p; mejor = k; }
  }
  let x = 0, y = 0, s = 0;
  for (const j of veci(mejor)) { x += cx[j]; y += cy[j]; s += sat[j]; }
  return { h: angulo(x, y), s: s / pesoMejor, l: 0.46, vivo: true };
}

const angulo = (x: number, y: number) => ((Math.atan2(y, x) / RAD) + 360) % 360;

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

/** Fondo del tono de la portada con texto blanco a 6:1 o más, y un secundario teñido que cumple AA sobre él.
 *  Con color: la saturación de la propia portada (entre 0,45 y 0,85). Sin color: su color medio, oscurecido
 *  hasta un 22 % de luz como mucho. En blanco y negro (o casi), el #191414 de Spotify. */
export function barColors(t: Tono): Colores {
  if (!t.vivo && t.s < 0.05) return FONDO_SPOTIFY;
  const sat = t.vivo ? Math.min(Math.max(t.s, 0.45), 0.85) : Math.min(t.s, 0.5);
  let l = t.vivo ? 0.46 : Math.min(t.l, 0.22), bg = hslToRgb(t.h, sat, l);
  while (contraste(bg, BLANCO) < 6 && l > 0.06) { l -= 0.01; bg = hslToRgb(t.h, sat, l); }
  const ts = t.vivo ? 0.9 : 0.35;
  let tl = 0.8, tint = hslToRgb(t.h, ts, tl);
  while (contraste(tint, bg) < 4.6 && tl < 0.97) { tl += 0.01; tint = hslToRgb(t.h, ts, tl); }
  return { bg: css(bg), tint: css(tint), line: 'rgb(255 255 255 / .26)' };
}
