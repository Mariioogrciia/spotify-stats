// Compatibilidad musical: tu «tarjeta de gustos» (tus 50 artistas, sus géneros y tus 30 canciones de los últimos
// 6 meses) va comprimida en un código; la nube lo guarda (api/tarjeta.ts) y el enlace lleva solo un id corto. Quien
// lo abre con su cuenta ve cuánto os parecéis, calculado en su navegador. Los enlaces largos de antes siguen valiendo. Se compara por nombre (sin mirar
// mayúsculas), para que algún día valga también una tarjeta sacada del historial descargado.
import { claveNombre } from './nombre';
import type { Artist, Track } from './api';
import { getAccessToken } from './auth';
import { URL_TARJETA } from './nube';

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

/**
 * El enlace corto: la nube guarda el código largo y devuelve un id de 10 letras, y el código pasa a ser «c» + id.
 * null si no hay nube o falla: entonces se comparte el largo, que sigue valiendo.
 */
export async function acortar(codigo: string): Promise<string | null> {
  try {
    const token = await getAccessToken();
    if (!token) return null;
    const r = await fetch(URL_TARJETA, { method: 'PUT', body: codigo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' } });
    const id = r.ok ? ((await r.json()) as { id?: unknown }).id : null;
    return typeof id === 'string' && /^[A-Za-z0-9_-]{10}$/.test(id) ? `c${id}` : null;
  } catch {
    return null;
  }
}

/** El código largo de uno corto, pidiéndoselo a la nube. */
async function alargar(id: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{10}$/.test(id)) return null;
  try {
    const r = await fetch(`${URL_TARJETA}?id=${id}`);
    return r.ok ? (await r.text()).trim() : null;
  } catch {
    return null;
  }
}

/** La tarjeta de un código (o de un enlace entero pegado): largo («z…»/«j…») o corto («c…»). null si no se entiende. */
export async function decodificar(texto: string): Promise<Tarjeta | null> {
  let codigo = texto.trim().replace(/^.*#compatibilidad\//, '');
  if (codigo[0] === 'c') codigo = (await alargar(codigo.slice(1))) ?? '';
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
const clave = claveNombre;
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
  /** Suyos que no están en tu top ni has escuchado antes: para que los descubras. Y tuyos que no están en el suyo. */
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

/** Pone géneros (de `mapa`, por id de artista) a los artistas de la tarjeta que vienen sin ninguno. */
export function rellenarGeneros(t: Tarjeta, mapa: Map<string, string[]>): Tarjeta {
  const g = [...t.g], pos = new Map(g.map((x, i) => [x, i]));
  const a = t.a.map(([id, nombre, gs]): [string, string, number[]] => {
    const nuevos = gs.length ? null : mapa.get(id);
    if (!nuevos?.length) return [id, nombre, gs];
    return [id, nombre, nuevos.slice(0, 4).map((x) => { let i = pos.get(x); if (i === undefined) { i = g.push(x) - 1; pos.set(x, i); } return i; })];
  });
  return { ...t, a, g };
}

/** Cuántos géneros lleva como mucho cada artista (4 en la tarjeta del enlace, 2 en la del QR). */
const generosPorArtista = (t: Tarjeta) => t.a.reduce((m, x) => Math.max(m, x[2].length), 0);
/** Qué parte de los artistas lleva algún género. */
const conGenero = (t: Tarjeta) => (t.a.length ? t.a.filter((x) => x[2].length).length / t.a.length : 0);

/**
 * Las dos tarjetas, cortadas a la misma medida: tantos artistas y canciones como la más corta, y tantos géneros por
 * artista como la que menos lleva. Así da lo mismo quién abre la de quién (o si una vino por QR): sale la misma cifra.
 */
function igualar(x: Tarjeta, y: Tarjeta): [Tarjeta, Tarjeta] {
  const na = Math.min(x.a.length, y.a.length), nt = Math.min(x.t.length, y.t.length);
  const gx = generosPorArtista(x), gy = generosPorArtista(y), ng = gx && gy ? Math.min(gx, gy) : Math.max(gx, gy);
  const corta = (t: Tarjeta): Tarjeta => ({ ...t, a: t.a.slice(0, na).map(([i, n, gs]) => [i, n, gs.slice(0, ng)]), t: t.t.slice(0, nt) });
  return [corta(x), corta(y)];
}

/**
 * Lo que pesa cada cosa en la cifra. Si a una de las dos tarjetas le faltan los géneros (se hizo antes de que
 * llegaran), no cuentan para ninguno de los dos: si no, a uno le saldría un 70 % y al otro un 33 %.
 */
export function pesos(yo: Tarjeta, otro: Tarjeta) {
  const hayGeneros = conGenero(yo) >= 0.3 && conGenero(otro) >= 0.3;
  return hayGeneros ? { artistas: 0.45, generos: 0.4, canciones: 0.15 } : { artistas: 0.75, generos: 0, canciones: 0.25 };
}

/** La cifra de dos tarjetas, de 0 a 100. Simétrica: compatibilidad(a, b) === compatibilidad(b, a). */
export function compatibilidad(a: Tarjeta, b: Tarjeta): number {
  const [x, y] = igualar(a, b), w = pesos(x, y);
  const nombresA = (t: Tarjeta) => t.a.map((z) => clave(z[1])), nombresT = (t: Tarjeta) => t.t.map((z) => clave(`${z[1]}|${z[2]}`));
  const bruto = w.artistas * similitud(nombresA(x), nombresA(y)) + w.generos * (w.generos ? coseno(generos(x), generos(y)) : 0)
    + w.canciones * similitud(nombresT(x), nombresT(y));
  // Dos personas casi nunca comparten mucho top: la curva sube rápido al principio para que 0,3 ya sea un 50 %.
  return Math.round(100 * Math.min(1, bruto ** 0.6));
}

/** Tú (`yo`) frente a tu amigo (`otro`). `oidos`: los artistas de tu historial (src/conocidos.ts), que no se te recomiendan. */
export function comparar(yo: Tarjeta, otro: Tarjeta, oidos: ReadonlySet<string> = new Set()): Comparacion {
  const misA = yo.a.map((x) => clave(x[1])), susA = otro.a.map((x) => clave(x[1]));
  const misT = yo.t.map((x) => clave(`${x[1]}|${x[2]}`)), susT = otro.t.map((x) => clave(`${x[1]}|${x[2]}`));
  const gy = generos(yo), go = generos(otro);
  const pct = compatibilidad(yo, otro);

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
  const paraTi = otro.a.filter((x) => !mios.has(clave(x[1])) && !oidos.has(clave(x[1]))).slice(0, 5).map((x) => ({ id: x[0], nombre: x[1] }));
  const paraEl = yo.a.filter((x) => !suyos.has(clave(x[1]))).slice(0, 5).map((x) => ({ id: x[0], nombre: x[1] }));
  return { pct, artistas, generos: comunesG, puente, paraTi, paraEl };
}

export function frase(pct: number): string {
  return pct >= 80 ? 'Almas gemelas' : pct >= 60 ? 'Muy compatibles' : pct >= 40 ? 'Os entendéis' : pct >= 20 ? 'Algo en común' : 'Polos opuestos';
}
