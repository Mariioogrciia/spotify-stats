// Saca un color de acento de una portada para teñir el fondo (como hacen los reproductores).
const cache = new Map<string, string>();

export async function accentFrom(url: string): Promise<string | null> {
  if (!url) return null;
  if (cache.has(url)) return cache.get(url)!;
  try {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.src = url;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(im, 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0, w = 0;
    for (let i = 0; i < d.length; i += 4) {
      const max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]);
      const weight = (max - min) / 255 + 0.05; // los píxeles con más color pesan más
      r += d[i] * weight; g += d[i + 1] * weight; b += d[i + 2] * weight; w += weight;
    }
    const [h, s] = rgbToHsl(r / w, g / w, b / w);
    const color = `hsl(${Math.round(h)} ${Math.round(Math.max(s, 0.45) * 100)}% 62%)`;
    cache.set(url, color);
    return color;
  } catch {
    return null; // imagen sin CORS u otro fallo: se queda el acento por defecto
  }
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function setAccent(color: string | null): void {
  if (color) document.documentElement.style.setProperty('--accent', color);
}
