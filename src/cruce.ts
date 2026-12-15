// Lo que añades frente a lo que escuchas: cruza las canciones que metes en tus playlists con tu historial (lo
// descargado y tu diario). Todo se hace en este navegador: el historial no sale de aquí.
import { claveNombre } from './nombre';
import type { Anadida } from './anadidas';
import type { Track } from './api';
import { conDiario } from './diario';
import { cargarDiario, cargarHistorial, preparar, UMBRAL, type Historial } from './history';

/** Tu historial (lo descargado más el diario), o null si no hay nada. */
export async function miHistorial(cuenta: string): Promise<Historial | null> {
  const [base, apuntes] = await Promise.all([cargarHistorial(cuenta).catch(() => null), cargarDiario(cuenta).catch(() => [])]);
  const { g } = conDiario(base, apuntes);
  return g && g.t.length ? preparar(g) : null;
}

export interface Cruce {
  /** De las que añadiste mientras el historial ya contaba (y hace más de un mes), cuántas has vuelto a poner. */
  consideradas: number;
  puestas: number;
  /** Las que más has puesto después de añadirlas. */
  masPuestas: { t: Track; veces: number; pl: string }[];
  /** Las que más pones (en el último año del historial) y no están en ninguna playlist tuya. */
  teFaltan: { c: number; veces: number }[];
  /** Desde cuándo y hasta cuándo cuenta el historial (ms). */
  desde: number; hasta: number;
}

const MES = 30 * 864e5, ANIO = 365 * 864e5;
const clave = (nombre: string, artista: string) => `${claveNombre(artista)}|${claveNombre(nombre)}`;

export function cruzar(xs: Anadida[], h: Historial): Cruce {
  const g = h.g, n = g.t.length;
  const desde = g.t[0] * 1000 - g.ms[0], hasta = g.t[n - 1] * 1000;
  // Cuándo sonó cada canción (30 s o más), en orden.
  const cuando = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    if (g.ms[i] < UMBRAL) continue;
    const l = cuando.get(g.c[i]);
    if (l) l.push(g.t[i] * 1000); else cuando.set(g.c[i], [g.t[i] * 1000]);
  }
  const porId = new Map<string, number>(), porClave = new Map<string, number>();
  for (let c = 0; c < g.canciones.length; c++) {
    if (g.ids[c]) porId.set(g.ids[c], c);
    porClave.set(clave(g.canciones[c], g.artistas[g.artistaDe[c]]), c);
  }
  const deCancion = (t: Track) => (t.id ? porId.get(t.id) : undefined) ?? porClave.get(clave(t.name, t.artists[0]?.name ?? ''));
  /** Cuántas veces sonó desde `ms` (todas si no se sabe cuándo se añadió). */
  const despues = (l: number[], ms: number | null) => {
    if (ms === null) return l.length;
    let lo = 0, hi = l.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] <= ms) lo = m + 1; else hi = m; }
    return l.length - lo;
  };

  // Cada canción una vez: la primera vez que la añadiste.
  const primera = new Map<string, Anadida>();
  for (const x of xs) {
    const k = x.t.id ?? clave(x.t.name, x.t.artists[0]?.name ?? ''), y = primera.get(k);
    if (!y || (x.ms !== null && (y.ms === null || x.ms < y.ms))) primera.set(k, x);
  }
  let consideradas = 0, puestas = 0;
  const conVeces: Cruce['masPuestas'] = [], enPlaylists = new Set<number>();
  for (const x of primera.values()) {
    const c = deCancion(x.t);
    if (c !== undefined) enPlaylists.add(c);
    const veces = c === undefined ? 0 : despues(cuando.get(c) ?? [], x.ms);
    if (x.ms !== null && x.ms >= desde && x.ms <= hasta - MES) {
      consideradas++;
      if (veces > 0) puestas++;
    }
    if (veces > 0) conVeces.push({ t: x.t, veces, pl: x.pl.nombre });
  }
  const masPuestas = conVeces.sort((a, b) => b.veces - a.veces).slice(0, 5);

  const veces = new Map<number, number>();
  for (let i = n - 1; i >= 0 && g.t[i] * 1000 > hasta - ANIO; i--) {
    if (g.ms[i] >= UMBRAL && !enPlaylists.has(g.c[i])) veces.set(g.c[i], (veces.get(g.c[i]) ?? 0) + 1);
  }
  const teFaltan = [...veces].filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 5).map(([c, v]) => ({ c, veces: v }));
  return { consideradas, puestas, masPuestas, teFaltan, desde, hasta };
}
