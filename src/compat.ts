// Compatibilidad musical: tu «tarjeta de gustos» (tus 50 artistas, sus géneros y tus 30 canciones de los últimos
// 6 meses) va dentro de un enlace, comprimida. Quien lo abre con su cuenta ve cuánto os parecéis, calculado en su
// navegador: no hay servidor, y el amigo no necesita más que el enlace. Se compara por nombre (sin mirar
// mayúsculas), para que algún día valga también una tarjeta sacada del historial descargado.
import type { Artist, Track } from './api';

export interface Tarjeta {
  v: 1;
  /** Nombre de quien la comparte (el que muestra Spotify). */
  n: string;
  /** Artistas, del 1 al 50: id, nombre y sus géneros (posiciones en `g`). */
  a: [string, string, number[]][];
  /** Canciones, de la 1 a la 30: id, título y su primer artista. */
  t: [string, string, string][];
  g: string[];
}

export function hacerTarjeta(nombre: string, artistas: Artist[], canciones: Track[]): Tarjeta {
  const g: string[] = [], pos = new Map<string, number>();
  const a = artistas.slice(0, 50).map((x): [string, string, number[]] => [x.id, x.name, (x.genres ?? []).slice(0, 4).map((gen) => {
    let i = pos.get(gen);
    if (i === undefined) { i = g.push(gen) - 1; pos.set(gen, i); }
    return i;
  })]);
  const t = canciones.slice(0, 30).map((x): [string, string, string] => [x.id ?? '', x.name, x.artists[0]?.name ?? '']);
  return { v: 1, n: nombre, a, t, g };
}

/**
 * La tarjeta para el QR: tus 25 primeros artistas (con dos géneros) y tus 10 primeras canciones, sin ids. Cabe en un
 * QR que la cámara del móvil lee sin esfuerzo; se compara igual (por nombre) y los enlaces van a la búsqueda.
 */
export function tarjetaCorta(t: Tarjeta): Tarjeta {
  const g: string[] = [], pos = new Map<number, number>();
  const a = t.a.slice(0, 25).map(([, nombre, gs]): [string, string, number[]] => ['', nombre, gs.slice(0, 2).map((i) => {
    let j = pos.get(i);
    if (j === undefined) { j = g.push(t.g[i]) - 1; pos.set(i, j); }
    return j;
  })]);
  return { v: 1, n: t.n, a, t: t.t.slice(0, 10).map(([, nombre, artista]): [string, string, string] => ['', nombre, artista]), g };
}

// ---- El código del enlace: JSON comprimido en base64 para URL ----
const aB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function pasar(datos: Uint8Array, flujo: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([datos as BlobPart]).stream().pipeThrough(flujo));
  return new Uint8Array(await out.arrayBuffer());
}

/** «z» + comprimido, o «j» + el JSON tal cual si el navegador no sabe comprimir. */
export async function codificar(t: Tarjeta): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(t));
  if (typeof CompressionStream === 'undefined') return `j${aB64(json)}`;
  return `z${aB64(await pasar(json, new CompressionStream('deflate-raw')))}`;
}

/** La tarjeta de un código (o de un enlace entero pegado). null si no se entiende. */
export async function decodificar(texto: string): Promise<Tarjeta | null> {
  const codigo = texto.trim().replace(/^.*#compatibilidad\//, '');
  try {
    const bytes = deB64(codigo.slice(1));
    const json = codigo[0] === 'z' ? await pasar(bytes, new DecompressionStream('deflate-raw')) : codigo[0] === 'j' ? bytes : null;
    if (!json) return null;
    const t = JSON.parse(new TextDecoder().decode(json)) as Tarjeta;
    return t?.v === 1 && Array.isArray(t.a) && Array.isArray(t.t) && Array.isArray(t.g) && typeof t.n === 'string' ? t : null;
  } catch {
    return null;
  }
}

// ---- Comparar ----
const clave = (s: string) => s.trim().toLocaleLowerCase('es');
/** Peso de un puesto: el 1 vale más que el 50, pero el 50 sigue contando. */
const peso = (i: number, n: number) => 1 - i / (n + 10);

export interface EnComun { nombre: string; id: string; tuPuesto: number; suPuesto: number }
export interface Comparacion {
  /** 0 a 100. */
  pct: number;
  artistas: EnComun[];
  generos: string[];
  /** La que tenéis los dos en el top, o si no hay, la que más pone el otro de un artista que compartís. */
  puente: { id: string; nombre: string; artista: string; deLosDos: boolean } | null;
  /** Suyos que no están en tu top: para que los descubras. Y al revés. */
  paraTi: { id: string; nombre: string }[];
  paraEl: { id: string; nombre: string }[];
}

function similitud(xs: string[], ys: string[]): number {
  const wy = new Map(ys.map((k, i) => [k, peso(i, ys.length)]));
  let comun = 0, total = 0;
  xs.forEach((k, i) => { const w = peso(i, xs.length); total += w; if (wy.has(k)) comun += Math.min(w, wy.get(k)!); });
  for (const w of wy.values()) total += w;
  return total ? (2 * comun) / total : 0;
}

/** Géneros, cada uno con el peso de los artistas que lo tocan. */
function generos(t: Tarjeta): Map<string, number> {
  const m = new Map<string, number>();
  t.a.forEach(([, , gs], i) => gs.forEach((gi) => { const g = t.g[gi]; if (g) m.set(g, (m.get(g) ?? 0) + peso(i, t.a.length)); }));
  return m;
}
function coseno(a: Map<string, number>, b: Map<string, number>): number {
  let p = 0, na = 0, nb = 0;
  for (const [k, v] of a) { na += v * v; if (b.has(k)) p += v * b.get(k)!; }
  for (const v of b.values()) nb += v * v;
  return na && nb ? p / Math.sqrt(na * nb) : 0;
}

/** Tú (`yo`) frente a tu amigo (`otro`). */
export function comparar(yo: Tarjeta, otro: Tarjeta): Comparacion {
  const misA = yo.a.map((x) => clave(x[1])), susA = otro.a.map((x) => clave(x[1]));
  const misT = yo.t.map((x) => clave(`${x[1]}|${x[2]}`)), susT = otro.t.map((x) => clave(`${x[1]}|${x[2]}`));
  const gy = generos(yo), go = generos(otro);
  const bruto = 0.45 * similitud(misA, susA) + 0.4 * coseno(gy, go) + 0.15 * similitud(misT, susT);
  // Dos personas casi nunca comparten mucho top: la curva sube rápido al principio para que 0,3 ya sea un 50 %.
  const pct = Math.round(100 * Math.min(1, bruto ** 0.6));

  const suPuesto = new Map(susA.map((k, i) => [k, i]));
  const artistas = yo.a.map((x, i) => ({ x, i, j: suPuesto.get(misA[i]) }))
    .filter((y) => y.j !== undefined)
    .map(({ x, i, j }) => ({ nombre: x[1], id: x[0], tuPuesto: i + 1, suPuesto: j! + 1 }))
    .sort((p, q) => p.tuPuesto + p.suPuesto - (q.tuPuesto + q.suPuesto));

  const comunesG = [...gy].filter(([g]) => go.has(g)).sort((p, q) => q[1] * go.get(q[0])! - p[1] * go.get(p[0])!).map(([g]) => g).slice(0, 6);

  let puente: Comparacion['puente'] = null;
  const suT = new Map(susT.map((k, i) => [k, i]));
  const ambas = yo.t.map((x, i) => ({ x, s: i + (suT.get(misT[i]) ?? Infinity) })).filter((y) => Number.isFinite(y.s)).sort((p, q) => p.s - q.s)[0];
  if (ambas) puente = { id: ambas.x[0], nombre: ambas.x[1], artista: ambas.x[2], deLosDos: true };
  else {
    const mios = new Set(misA);
    const suya = otro.t.find((x) => mios.has(clave(x[2])));
    if (suya) puente = { id: suya[0], nombre: suya[1], artista: suya[2], deLosDos: false };
  }
  const mios = new Set(misA), suyos = new Set(susA);
  const paraTi = otro.a.filter((x) => !mios.has(clave(x[1]))).slice(0, 5).map((x) => ({ id: x[0], nombre: x[1] }));
  const paraEl = yo.a.filter((x) => !suyos.has(clave(x[1]))).slice(0, 5).map((x) => ({ id: x[0], nombre: x[1] }));
  return { pct, artistas, generos: comunesG, puente, paraTi, paraEl };
}

export function frase(pct: number): string {
  return pct >= 80 ? 'Almas gemelas' : pct >= 60 ? 'Muy compatibles' : pct >= 40 ? 'Os entendéis' : pct >= 20 ? 'Algo en común' : 'Polos opuestos';
}
