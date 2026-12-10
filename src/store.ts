// Estado compartido de la app y caché de peticiones.
import type { TimeRange, User } from './api';

export type Tab = 'inicio' | 'artistas' | 'canciones' | 'recientes' | 'historial';

/** [id, nombre, icono] */
export const TABS: [Tab, string, string][] = [
  ['inicio', 'Inicio', 'home'], ['artistas', 'Artistas', 'mic'], ['canciones', 'Canciones', 'note'],
  ['recientes', 'Recientes', 'clock'], ['historial', 'Historial', 'chart'],
];
/** Pestañas ya montadas con el diseño nuevo. Las demás enseñan lo que traerán. */
export const LISTAS = new Set<Tab>(['inicio']);

export const state = {
  tab: 'inicio' as Tab,
  range: 'short_term' as TimeRange,
  user: null as User | null,
};

export const RANGES: [TimeRange, string][] = [
  ['short_term', '4 semanas'], ['medium_term', '6 meses'], ['long_term', '1 año'],
];

/** Lo que cubre cada top de Spotify, más o menos: unas 4 semanas, unos 6 meses y alrededor de un año. */
export const PERIODO: Record<TimeRange, { titulo: string; en: string; dias: number; canciones: string }> = {
  short_term: { titulo: 'Tus últimas 4 semanas', en: 'en las últimas 4 semanas', dias: 28, canciones: 'Las que más has puesto este mes.' },
  medium_term: { titulo: 'Tus últimos 6 meses', en: 'en los últimos 6 meses', dias: 182, canciones: 'Las que más has puesto en 6 meses.' },
  long_term: { titulo: 'Tu último año', en: 'en el último año', dias: 365, canciones: 'Las que más has puesto en el último año.' },
};

const cache = new Map<string, Promise<unknown>>();
/** Pide una vez y guarda la promesa; si falla, se olvida para poder reintentar. */
export function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key) as Promise<T>;
}
export const clearCache = () => cache.clear();
