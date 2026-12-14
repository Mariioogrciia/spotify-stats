// Estado compartido de la app y caché de peticiones.
import type { TimeRange, User } from './api';

export type Tab = 'inicio' | 'artistas' | 'canciones' | 'recientes' | 'biblioteca' | 'historial' | 'amigos' | 'compatibilidad' | 'admin';

/** [id, nombre, icono, nombre corto para la barra de abajo del móvil (siete en 360 px se tocaban)] */
export const TABS: [Tab, string, string, string?][] = [
  ['inicio', 'Inicio', 'home'], ['artistas', 'Artistas', 'mic'], ['canciones', 'Canciones', 'note', 'Temas'],
  ['recientes', 'Recientes', 'clock', 'Últimas'], ['biblioteca', 'Biblioteca', 'lib', 'Tuyo'], ['historial', 'Historial', 'chart'],
  ['amigos', 'Amigos', 'amigos'],
];

/** El periodo va en la dirección (?periodo=6-meses) para que al recargar o compartir siga el mismo. */
export const EN_URL: Record<TimeRange, string> = { short_term: '4-semanas', medium_term: '6-meses', long_term: '1-anio' };
const deUrl = (): TimeRange => {
  const v = new URLSearchParams(location.search).get('periodo');
  return (Object.keys(EN_URL) as TimeRange[]).find((k) => EN_URL[k] === v) ?? 'short_term';
};

export const state = {
  tab: 'inicio' as Tab,
  /** Lo que va tras la pestaña en la dirección (#biblioteca/<id de una playlist>, #compatibilidad/<código>). */
  sub: '',
  range: deUrl(),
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
const pedido = new Map<string, number>();
/** Pide una vez y guarda la promesa; si falla, se olvida para poder reintentar. */
export function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) {
    pedido.set(key, performance.now());
    cache.set(key, fn().catch((e) => { cache.delete(key); throw e; }));
  }
  return cache.get(key) as Promise<T>;
}
/** Lo que ya se pidió con `once` (aunque no haya llegado), sin pedirlo si no se ha pedido. */
export const guardado = <T>(key: string) => cache.get(key) as Promise<T> | undefined;
/** Como `once`, pero lo vuelve a pedir si lo guardado tiene más de `ms` (lo que cambia mientras escuchas). */
export function fresco<T>(key: string, ms: number, fn: () => Promise<T>): Promise<T> {
  if (performance.now() - (pedido.get(key) ?? Infinity) > ms) cache.delete(key);
  return once(key, fn);
}
/** Cambia lo guardado por algo recién pedido (lo hacen los refrescos en directo). */
export function poner<T>(key: string, v: T) { cache.set(key, Promise.resolve(v)); pedido.set(key, performance.now()); }
export const clearCache = () => { cache.clear(); pedido.clear(); };
