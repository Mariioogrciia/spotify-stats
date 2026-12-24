// Amigos: hablar con la nube (api/amigos.ts). Tu código de amigo va en un enlace (#amigo/<código>); quien lo abre con
// su cuenta te pide ser tu amigo y, cuando aceptas, os veis los dos en la pestaña Amigos: vuestra compatibilidad (con
// la tarjeta de gustos de cada uno, la misma del enlace de compatibilidad) y, si lo dejáis ver, los minutos de la
// semana, que la nube saca del diario de cada uno.
import { getAccessToken } from './auth';
import { codificar, type Tarjeta } from './compat';
import { esNativa } from './nativo';
import { URL_AMIGOS } from './nube';

export interface Semana {
  dias: number[]; hoy: number; min: number; escuchas: number; artistas: number;
  uno: { nombre: string; parte: number } | null;
  cancion: { nombre: string; artista: string; veces: number } | null;
  madruga: number | null; trasnocha: number | null; racha: number;
}
export interface Amigo {
  id: string; nombre: string; foto: string;
  /** Su tarjeta de gustos en código largo (vacía si aún no ha abierto Amigos ni compartido nada). */
  tarjeta: string; act: number; desde: number;
  /** Si deja ver sus minutos; `semana` es null si no lo deja o si aún no tiene diario en la nube. */
  minutos: boolean; semana: Semana | null;
}
export interface Pendiente { id: string; nombre: string; foto: string; cuando: number }
export interface MisAmigos { codigo: string; minutos: boolean; tarjeta: boolean; semana: Semana | null; amigos: Amigo[]; pendientes: Pendiente[] }

export class SinNube extends Error {}

async function pedir(metodo: 'GET' | 'PUT' | 'DELETE', query: string, cuerpo?: unknown): Promise<Response> {
  const token = await getAccessToken();
  if (!token) throw new SinNube('Sin sesión');
  let r: Response;
  try {
    r = await fetch(`${URL_AMIGOS}${query}`, {
      method: metodo, headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new SinNube('Sin conexión con la nube');
  }
  return r;
}

const CACHE = 'ss.amigos.v1';
/** Lo último que dijo la nube (para pintar al momento mientras llega lo nuevo). */
export function recordados(): MisAmigos | null {
  try { return JSON.parse(localStorage.getItem(CACHE) ?? 'null') as MisAmigos | null; } catch { return null; }
}

export async function misAmigos(): Promise<MisAmigos> {
  const r = await pedir('GET', `?tz=${new Date().getTimezoneOffset()}`);
  if (!r.ok) throw new SinNube(`La nube contesta ${r.status}`);
  const d = (await r.json()) as MisAmigos;
  try { localStorage.setItem(CACHE, JSON.stringify(d)); } catch { /* sin sitio */ }
  return d;
}

/** De quién es un enlace de amigo: null si no existe. */
export async function quienEs(codigo: string): Promise<{ nombre: string; foto: string; yo: boolean; amigos: boolean } | null> {
  const r = await pedir('GET', `?codigo=${encodeURIComponent(codigo)}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new SinNube(`La nube contesta ${r.status}`);
  return r.json();
}

async function accion<T = void>(a: string, cuerpo: unknown = {}): Promise<T> {
  const r = await pedir('PUT', `?accion=${a}`, cuerpo);
  if (!r.ok) throw new SinNube(`La nube contesta ${r.status}`);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export const pedirAmistad = (codigo: string) => accion<{ estado: 'pedido' | 'amigos' }>('pedir', { codigo });
export const aceptar = (id: string) => accion('aceptar', { id });
export const rechazar = (id: string) => accion('rechazar', { id });
export const quitar = (id: string) => accion('quitar', { id });
export const verMinutos = (minutos: boolean) => accion('minutos', { minutos });
export const codigoNuevo = () => accion<{ codigo: string }>('codigo');

// Tu tarjeta en la nube, para que tus amigos se comparen contigo. Se sube al abrir Amigos y, si tienes amigos, al
// abrir la app como mucho cada 12 horas (con los tops de 6 meses, que ya se piden: no gasta cuota de más).
const SUBIDA = 'ss.amigos.subida';
const CADA = 12 * 3600e3;
let ultimaFirma = '';
export async function subirTarjeta(t: Tarjeta): Promise<void> {
  const codigo = await codificar(t);
  if (codigo === ultimaFirma) return;
  await accion('ficha', { tarjeta: codigo });
  ultimaFirma = codigo;
  try { localStorage.setItem(SUBIDA, String(Date.now())); } catch { /* nada */ }
}
export function tocaSubir(): boolean {
  if (!(recordados()?.amigos.length)) return false;
  return Date.now() - Number(localStorage.getItem(SUBIDA) ?? 0) > CADA;
}

/** En un iPhone, el enlace de amigo para abrirlo en la app; si no, null. */
export function enApp(codigo: string): string | null {
  return !esNativa && /iPhone/.test(navigator.userAgent) && /^[a-z2-9]{8}$/.test(codigo) ? `com.mariioogrciia.escuchas://amigo/${codigo}` : null;
}

/** El enlace de tu código: el público si se ha configurado; en la web, esta misma dirección; en la app, la web de Escuchas. */
export function enlaceAmigo(codigo: string): string {
  const publica = import.meta.env.VITE_URL_PUBLICA as string | undefined;
  const base = publica ? publica.replace(/\/?$/, '/') : esNativa ? 'https://escuchas-seven.vercel.app/' : `${location.origin}${location.pathname}`;
  return `${base}#amigo/${codigo}`;
}
