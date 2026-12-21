// Lo que solo se puede contar con años de historial: qué sonó un día cualquiera, la vida de un artista contigo, tus
// etapas (quién mandó en cada época) y los artistas que dejaste de poner. Solo cuentas, sin pintar nada
// (src/views/ideas.ts). Como en el resto del Historial, los que colaboran en una canción cuentan sus mismos minutos.
import { UMBRAL, type Historial } from './history';
import { claveNombre } from './nombre';

/** Los artistas de una canción: el principal y los que colaboran. */
const artistasDe = (h: Historial, c: number) => [h.g.artistaDe[c], ...(h.g.colab?.[c] ?? [])];

// ---------- Un día ----------

/** Una canción de ese día: cuándo empezó (ms), cuál, cuántas veces seguidas y cuánto sonó en total. */
export interface Sono { ini: number; c: number; veces: number; ms: number }
export interface Dia {
  dia: number; ms: number; reproducciones: number; canciones: number;
  /** Las que no llegaron a 30 s: no salen en la lista, solo se dice cuántas. */
  cortas: number;
  /** De `ms`, lo que Spotify apuntó sin decir qué sonó. */
  sinNombreMs: number;
  /** El artista con más minutos ese día (-1 si no se sabe) y sus ms. */
  artista: number; artistaMs: number;
  /** Lo que sonó, en orden; la misma canción seguida, en una sola fila. */
  sono: Sono[];
}

/** Primer índice de `xs` (que no baja) que llega a `x`. */
function desde(xs: Int32Array, x: number) {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

export function unDia(h: Historial, dia: number): Dia {
  const { g } = h, sono: Sono[] = [], de = new Map<number, number>(), distintas = new Set<number>();
  let ms = 0, cortas = 0, reproducciones = 0, sinNombreMs = 0;
  for (let i = desde(h.dia, dia); i < h.dia.length && h.dia[i] === dia; i++) {
    const m = g.ms[i], c = g.c[i];
    ms += m;
    for (const a of artistasDe(h, c)) de.set(a, (de.get(a) ?? 0) + m);
    if (m < UMBRAL) { cortas++; continue; }
    reproducciones++;
    distintas.add(c);
    const ultima = sono[sono.length - 1];
    if (ultima?.c === c) { ultima.veces++; ultima.ms += m; } else sono.push({ ini: g.t[i] * 1000 - m, c, veces: 1, ms: m });
  }
  for (let i = desde(h.sin.dia, dia); i < h.sin.dia.length && h.sin.dia[i] === dia; i++) sinNombreMs += g.nms![i];
  const [artista, artistaMs] = [...de].sort((x, y) => y[1] - x[1])[0] ?? [-1, 0];
  return { dia, ms: ms + sinNombreMs, reproducciones, canciones: distintas.size, cortas, sinNombreMs, artista, artistaMs, sono };
}

// ---------- Minutos de cada artista: en total, por año y por mes ----------

interface Cuentas {
  total: Float64Array; veces: Uint32Array;
  porAnio: Map<number, Float64Array>;
  /** Por mes (año × 12 + mes): ms de cada artista y de toda la música. */
  porMes: Map<number, Map<number, number>>; msMes: Map<number, number>;
  /** Su canción con id más escuchada, para encontrar su foto (-1 si no hay). */
  cancion: Int32Array;
}
const hechas = new WeakMap<Historial, Cuentas>();

function cuentas(h: Historial): Cuentas {
  const ya = hechas.get(h);
  if (ya) return ya;
  const { g } = h, nA = g.artistas.length;
  const k: Cuentas = { total: new Float64Array(nA), veces: new Uint32Array(nA), porAnio: new Map(), porMes: new Map(), msMes: new Map(), cancion: new Int32Array(nA).fill(-1) };
  const msC = new Float64Array(g.canciones.length);
  for (let i = 0; i < g.t.length; i++) {
    const c = g.c[i], m = g.ms[i], y = h.anio[i], mes = y * 12 + h.mes[i];
    msC[c] += m;
    let anio = k.porAnio.get(y), delMes = k.porMes.get(mes);
    if (!anio) k.porAnio.set(y, (anio = new Float64Array(nA)));
    if (!delMes) k.porMes.set(mes, (delMes = new Map()));
    k.msMes.set(mes, (k.msMes.get(mes) ?? 0) + m);
    for (const a of artistasDe(h, c)) {
      k.total[a] += m; anio[a] += m;
      delMes.set(a, (delMes.get(a) ?? 0) + m);
      if (m >= UMBRAL) k.veces[a]++;
    }
  }
  for (let c = 0; c < msC.length; c++) {
    const a = g.artistaDe[c];
    if (msC[c] && g.ids[c] && (k.cancion[a] < 0 || msC[c] > msC[k.cancion[a]])) k.cancion[a] = c;
  }
  hechas.set(h, k);
  return k;
}

/** El id de una canción suya, para dar con su foto sin buscarlo por el nombre. */
export const idParaFoto = (h: Historial, a: number) => { const c = cuentas(h).cancion[a]; return c >= 0 ? h.g.ids[c] : undefined; };

/** Puesto (desde 1) de un artista en una lista de minutos. */
function puesto(ms: Float64Array, a: number) {
  let n = 1;
  for (const v of ms) if (v > ms[a]) n++;
  return n;
}

// ---------- La ficha de un artista ----------

export interface FichaDe {
  a: number; ms: number; veces: number; puesto: number;
  /** La primera y la última vez que sonó 30 s o más (o lo que haya, si nunca llegó): canción y cuándo empezó (ms). */
  primera: { c: number; t: number }; ultima: { c: number; t: number };
  /** Su mes con más minutos (año × 12 + mes) y su puesto ese mes. */
  mejorMes: { clave: number; ms: number; puesto: number };
  /** Por año, de tu primer año a tu último; con un solo año de historial, por mes. `puesto`: null si no sonó. */
  unidad: 'anio' | 'mes'; periodos: { clave: number; ms: number; puesto: number | null }[];
  /** Sus canciones, por veces (hasta 5). */
  canciones: { c: number; veces: number; ms: number }[];
}

export function fichaDe(h: Historial, a: number): FichaDe | null {
  const { g } = h, k = cuentas(h);
  if (!k.total[a]) return null;
  const suyas = new Map<number, { veces: number; ms: number }>();
  let primera: FichaDe['primera'] | null = null, ultima: FichaDe['ultima'] | null = null;
  const minimo = k.veces[a] ? UMBRAL : 0;
  for (let i = 0; i < g.t.length; i++) {
    const c = g.c[i];
    if (g.artistaDe[c] !== a && !g.colab?.[c]?.includes(a)) continue;
    const x = suyas.get(c) ?? { veces: 0, ms: 0 }, m = g.ms[i];
    x.ms += m;
    if (m >= UMBRAL) x.veces++;
    suyas.set(c, x);
    if (m >= minimo) { ultima = { c, t: g.t[i] * 1000 - m }; primera ??= ultima; }
  }
  if (!primera || !ultima) return null;
  let mejor = { clave: 0, ms: -1 };
  for (const [clave, de] of k.porMes) { const ms = de.get(a) ?? 0; if (ms > mejor.ms) mejor = { clave, ms }; }
  const enMes = (clave: number) => {
    const de = k.porMes.get(clave), ms = de?.get(a);
    return ms ? 1 + [...de!.values()].filter((v) => v > ms).length : null;
  };
  const porAnio = h.anios.length > 1;
  const claves = [...(porAnio ? k.porAnio : k.porMes).keys()], lo = Math.min(...claves), hi = Math.max(...claves);
  const periodos: FichaDe['periodos'] = [];
  for (let clave = lo; clave <= hi; clave++) {
    const anio = k.porAnio.get(clave), ms = porAnio ? anio?.[a] ?? 0 : k.porMes.get(clave)?.get(a) ?? 0;
    periodos.push({ clave, ms, puesto: !ms ? null : porAnio ? puesto(anio!, a) : enMes(clave) });
  }
  return {
    a, ms: k.total[a], veces: k.veces[a], puesto: puesto(k.total, a), primera, ultima,
    mejorMes: { ...mejor, puesto: enMes(mejor.clave)! },
    unidad: porAnio ? 'anio' : 'mes', periodos,
    canciones: [...suyas].map(([c, x]) => ({ c, ...x })).filter((x) => x.veces > 0).sort((x, y) => y.veces - x.veces || y.ms - x.ms).slice(0, 5),
  };
}

/** Posición de un artista por su nombre (-1 si no está). */
export function indiceDe(h: Historial, nombre: string) {
  const k = claveNombre(nombre);
  return h.g.artistas.findIndex((x) => claveNombre(x) === k);
}

/** Sin tildes, para que «rosalia» encuentre a ROSALÍA. */
const llano = (s: string) => claveNombre(s).normalize('NFD').replace(/\p{M}/gu, '');

/** Los artistas cuyo nombre lleva `texto`: antes los que empiezan por él y, a igualdad, los de más minutos. */
export function buscarArtistas(h: Historial, texto: string, cuantos = 8): { a: number; ms: number }[] {
  const q = llano(texto), k = cuentas(h);
  if (!q) return [];
  const xs: { a: number; ms: number; pos: number }[] = [];
  h.g.artistas.forEach((n, a) => {
    if (!k.total[a]) return;
    const x = llano(n), i = x.indexOf(q);
    if (i >= 0) xs.push({ a, ms: k.total[a], pos: i === 0 ? 0 : x[i - 1] === ' ' ? 1 : 2 });
  });
  return xs.sort((x, y) => x.pos - y.pos || y.ms - x.ms).slice(0, cuantos);
}

// ---------- Tus etapas ----------

/** Una época: del mes `desde` al mes `hasta` (año × 12 + mes), con el artista que mandó. */
export interface Etapa {
  a: number; desde: number; hasta: number;
  /** Lo que sonó en esos meses: suyo y en total. */
  ms: number; totalMs: number;
  /** Su canción más puesta en esa época (-1 si ninguna llegó a 30 s) y cuántas veces. */
  c: number; veces: number;
}

/** Meses con música a partir de los que se pueden sacar etapas. */
const MESES_MIN = 6;
/** Lo que «cuesta» cambiar de etapa: que otro gane un mes suelto no basta, tiene que mandar unos cuantos. */
const CAMBIO = 0.8;

/**
 * Parte tu historial en épocas. Cada mes, cada artista vale de 0 a 1 según sus minutos frente a los del nº 1 de ese
 * mes, y se busca el reparto de meses entre artistas que más suma, pagando `CAMBIO` cada vez que se pasa de uno a
 * otro (programación dinámica). Los meses con muy poca música pesan menos.
 */
export function etapas(h: Historial): Etapa[] {
  const { g } = h, k = cuentas(h);
  if (k.porMes.size < MESES_MIN) return [];
  const claves = [...k.porMes.keys()], lo = Math.min(...claves), n = Math.max(...claves) - lo + 1;
  const medio = [...k.msMes.values()].sort((x, y) => x - y)[Math.floor(k.msMes.size / 2)] || 1;
  // Solo pueden mandar los que han estado entre los tres primeros algún mes.
  const candidatos = [...new Set([...k.porMes.values()].flatMap((de) => [...de].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([a]) => a)))];
  if (!candidatos.length) return [];
  let suma = new Float64Array(candidatos.length);
  const viene: Int32Array[] = [];
  for (let m = 0; m < n; m++) {
    const de = k.porMes.get(lo + m), max = de ? Math.max(...de.values()) : 0;
    const peso = Math.min(1, (k.msMes.get(lo + m) ?? 0) / (medio / 2));
    const mejor = suma.reduce((b, v, j) => (v > suma[b] ? j : b), 0);
    const nueva = new Float64Array(candidatos.length), antes = new Int32Array(candidatos.length);
    candidatos.forEach((a, j) => {
      const cambia = m > 0 && suma[mejor] - CAMBIO > suma[j];
      antes[j] = cambia ? mejor : j;
      nueva[j] = (cambia ? suma[mejor] - CAMBIO : suma[j]) + (max ? (peso * (de!.get(a) ?? 0)) / max : 0);
    });
    suma = nueva;
    viene.push(antes);
  }
  const quien = new Int32Array(n);
  let j = suma.reduce((b, v, i) => (v > suma[b] ? i : b), 0);
  for (let m = n - 1; m >= 0; m--) { quien[m] = candidatos[j]; j = viene[m][j]; }

  const xs: Etapa[] = [];
  const deMes = new Int32Array(n);
  for (let m = 0; m < n; m++) {
    if (!m || quien[m] !== quien[m - 1]) xs.push({ a: quien[m], desde: lo + m, hasta: lo + m, ms: 0, totalMs: 0, c: -1, veces: 0 });
    const e = xs[xs.length - 1];
    e.hasta = lo + m;
    e.ms += k.porMes.get(lo + m)?.get(e.a) ?? 0;
    e.totalMs += k.msMes.get(lo + m) ?? 0;
    deMes[m] = xs.length - 1;
  }
  const puestas = xs.map(() => new Map<number, number>());
  for (let i = 0; i < g.t.length; i++) {
    if (g.ms[i] < UMBRAL) continue;
    const e = deMes[h.anio[i] * 12 + h.mes[i] - lo], c = g.c[i];
    if (g.artistaDe[c] === xs[e].a || g.colab?.[c]?.includes(xs[e].a)) puestas[e].set(c, (puestas[e].get(c) ?? 0) + 1);
  }
  xs.forEach((e, i) => { for (const [c, v] of puestas[i]) if (v > e.veces) { e.c = c; e.veces = v; } });
  return xs;
}

// ---------- Artistas que abandonaste ----------

export interface Abandonado {
  a: number; ms: number; veces: number;
  /** La última que sonó (30 s o más) y cuándo empezó (ms). */
  c: number; t: number; dia: number;
  /** El año en que más sonó y sus ms ese año. */
  anio: number; anioMs: number;
}

/** Cuánto hay que haberlos puesto y cuánto hace que no suenan para decir que los has abandonado. */
export const ABANDONO = { minutos: 60, veces: 15, dias: 180, diasConMusica: 30 };

/**
 * Los que ponías mucho y llevan medio año sin sonar, los de más minutos primero. Se cuenta hasta el final de tu
 * historial, no hasta hoy, y hace falta que desde entonces hayas escuchado música al menos 30 días: un hueco en los
 * datos no es un abandono.
 */
export function abandonados(h: Historial): Abandonado[] {
  const { g } = h, k = cuentas(h), n = g.t.length;
  if (!n) return [];
  const ultima = new Int32Array(g.artistas.length).fill(-1);
  /** Días con música desde cada escucha hasta el final. */
  const despues = new Int32Array(n);
  for (let i = n - 1, dias = 0; i >= 0; i--) {
    if (i < n - 1 && h.dia[i] !== h.dia[i + 1]) dias++;
    despues[i] = dias;
    if (g.ms[i] >= UMBRAL) for (const a of artistasDe(h, g.c[i])) if (ultima[a] < 0) ultima[a] = i;
  }
  const xs: Abandonado[] = [];
  ultima.forEach((i, a) => {
    if (i < 0 || k.total[a] < ABANDONO.minutos * 60_000 || k.veces[a] < ABANDONO.veces) return;
    if (h.dia[n - 1] - h.dia[i] < ABANDONO.dias || despues[i] < ABANDONO.diasConMusica) return;
    let anio = 0, anioMs = -1;
    for (const [y, ms] of k.porAnio) if (ms[a] > anioMs) { anio = y; anioMs = ms[a]; }
    xs.push({ a, ms: k.total[a], veces: k.veces[a], c: g.c[i], t: g.t[i] * 1000 - g.ms[i], dia: h.dia[i], anio, anioMs });
  });
  return xs.sort((x, y) => y.ms - x.ms);
}
