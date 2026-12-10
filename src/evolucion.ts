// Tu top del mes, semana a semana. Spotify solo da el top de ahora: la app lo apunta en este navegador cada día
// que lo pide (los 10 primeros de las últimas 4 semanas) y con eso pinta cómo sube y baja cada artista.
import type { Artist } from './api';

/** Un día (desde 1970, en hora local) y su top 10: id y nombre. */
export interface Foto { d: number; a: [string, string][] }

const CLAVE = (yo: string) => `ss.tops.${yo}`;
const MAX_FOTOS = 400;

export const hoyLocal = (ahora = Date.now()) => Math.floor((ahora - new Date(ahora).getTimezoneOffset() * 60_000) / 864e5);

export function leerFotos(yo: string): Foto[] {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE(yo)) ?? '[]') as unknown;
    return Array.isArray(x) ? x.filter((f): f is Foto => typeof f?.d === 'number' && Array.isArray(f.a)) : [];
  } catch { return []; }
}

/** Apunta el top de hoy (si ya había uno de hoy, lo cambia). Sin sitio en el navegador, no pasa nada. */
export function apuntarTop(yo: string, arts: Artist[], ahora = Date.now()): Foto[] {
  if (!yo || !arts.length) return leerFotos(yo);
  const d = hoyLocal(ahora), a = arts.slice(0, 10).map((x) => [x.id, x.name] as [string, string]);
  const fotos = leerFotos(yo).filter((f) => f.d !== d);
  fotos.push({ d, a });
  fotos.sort((x, y) => x.d - y.d);
  const quedan = fotos.slice(-MAX_FOTOS);
  try { localStorage.setItem(CLAVE(yo), JSON.stringify(quedan)); } catch { /* sin sitio */ }
  return quedan;
}

export interface Evolucion { dias: number[]; series: { id: string; nombre: string; puestos: (number | null)[] }[] }

/** Una foto por semana (la última de cada una), las `max` más recientes, y el puesto en cada una de tus 5 de ahora. */
export function evolucion(fotos: Foto[], max = 12): Evolucion {
  const porSemana = new Map<number, Foto>();
  for (const f of fotos) porSemana.set(Math.floor((f.d + 3) / 7), f); // semanas de lunes a domingo
  const puntos = [...porSemana.values()].sort((x, y) => x.d - y.d).slice(-max);
  const ultima = puntos[puntos.length - 1];
  if (!ultima) return { dias: [], series: [] };
  return {
    dias: puntos.map((f) => f.d),
    series: ultima.a.slice(0, 5).map(([id, nombre]) => ({
      id, nombre, puestos: puntos.map((f) => { const i = f.a.findIndex(([x]) => x === id); return i < 0 ? null : i + 1; }),
    })),
  };
}
