// Estado compartido de la app y caché de peticiones.
import type { TimeRange, User } from './api';
import type { Play } from './history';

export type Tab = 'inicio' | 'artistas' | 'canciones' | 'recientes' | 'historial';

export const state = {
  tab: 'inicio' as Tab,
  range: 'short_term' as TimeRange,
  user: null as User | null,
  loggedIn: false,
  plays: null as Play[] | null,
  year: 'all' as number | 'all',
};

export const RANGES: [TimeRange, string][] = [
  ['short_term', '4 semanas'], ['medium_term', '6 meses'], ['long_term', '1 año'],
];
export const rangeLabel = (r: TimeRange) =>
  ({ short_term: 'las últimas 4 semanas', medium_term: 'los últimos 6 meses', long_term: 'el último año' })[r];

const cache = new Map<string, Promise<unknown>>();
export function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key) as Promise<T>;
}
export const clearCache = () => cache.clear();

/** Timers de la vista actual (p. ej. refrescar lo que suena); se limpian al cambiar de pestaña. */
const timers: number[] = [];
export const addTimer = (id: number) => timers.push(id);
export function clearTimers() { while (timers.length) clearInterval(timers.pop()); }
