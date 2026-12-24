// Amigos: lo que usa api/amigos.ts. Cada cuenta tiene su «cuaderno» en la nube (amigos/<hash>.json): su código de
// amigo (el del enlace #amigo/<código>), su nombre y foto de Spotify, su tarjeta de gustos (la misma de la
// compatibilidad), si deja ver sus minutos, sus amigos y las peticiones que le han llegado. El código apunta a la
// cuenta con un fichero aparte (amigos/codigos/<código>.txt). La amistad va siempre en los dos cuadernos a la vez.
// Los minutos de la semana no se guardan: se sacan al momento del diario de la nube (el mismo de api/sync.ts, que el
// segundo plano rellena cada hora), así que están al día aunque tu amigo no abra la app.
import { del, get, HaCambiado, put } from './_almacen.js';
import { rutaHistorial } from './_comun.js';
import type { Apunte } from './_fondo.js';
import { abrirPaquete, type Base } from './_resumen.js';

export const rutaCuaderno = (hash: string) => `amigos/${hash}.json`;
export const rutaCodigo = (codigo: string) => `amigos/codigos/${codigo}.txt`;
export const CODIGO = /^[a-z2-9]{8}$/;
/** Hasta cuántos amigos y peticiones guarda cada uno (para que nadie llene la nube a base de peticiones). */
export const MAX_AMIGOS = 100;
export const MAX_PENDIENTES = 50;

export interface Cuaderno {
  v: 1;
  codigo: string;
  nombre: string;
  foto: string;
  /** La tarjeta de gustos, en código largo («z…»/«j…»), y cuándo se subió. */
  tarjeta: string;
  act: number;
  /** Si tus amigos ven tus minutos de la semana (clasificación y duelos). */
  minutos: boolean;
  amigos: { h: string; desde: number }[];
  /** Quién te ha pedido ser tu amigo (con tu enlace) y aún no has aceptado. */
  pendientes: { h: string; cuando: number }[];
  /** A quién se lo has pedido tú: para quitar la petición si borras tus datos. */
  pedidos: string[];
}

export const nuevoCuaderno = (codigo: string): Cuaderno => ({
  v: 1, codigo, nombre: '', foto: '', tarjeta: '', act: 0, minutos: true, amigos: [], pendientes: [], pedidos: [],
});

const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789';
export function codigoAlAzar(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => ALFABETO[x % ALFABETO.length]).join('');
}

function comoCuaderno(c: Cuaderno | null): Cuaderno | null {
  return c?.v === 1 && Array.isArray(c.amigos) ? { ...c, pedidos: c.pedidos ?? [] } : null;
}

/** El cuaderno de una cuenta, con su ETag para cambiarlo solo si nadie lo ha tocado entre medias. */
export async function leerCuaderno(hash: string): Promise<{ c: Cuaderno; etag: string } | null> {
  const b = await get(rutaCuaderno(hash)), c = b && comoCuaderno(JSON.parse(b.texto()) as Cuaderno);
  return c ? { c, etag: b.etag } : null;
}

const escribir = (hash: string, c: Cuaderno, etag?: string) => put(rutaCuaderno(hash), JSON.stringify(c), etag ? { etag } : { nuevo: true });

/** Un código nuevo, apuntado a la cuenta. Si (por casualidad) ya existía, se prueba otro. */
export async function darCodigo(hash: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const codigo = codigoAlAzar();
    try {
      await put(rutaCodigo(codigo), hash, { nuevo: true });
      return codigo;
    } catch (e) { if (!(e instanceof HaCambiado)) throw e; /* ocupado: otro */ }
  }
  throw new Error('No hay código libre');
}

/** De quién es un código, o null. */
export async function duenoDe(codigo: string): Promise<string | null> {
  if (!CODIGO.test(codigo)) return null;
  const h = (await get(rutaCodigo(codigo)))?.texto().trim() ?? '';
  return /^[0-9a-f]{64}$/.test(h) ? h : null;
}

/**
 * Cambia el cuaderno de una cuenta sin pisar lo que otro haya cambiado a la vez (se vuelve a leer y a probar). Con
 * `crear`, si no tenía, se le hace uno (con su código). Sin `crear` y sin cuaderno, no hace nada y da null.
 */
export async function cambiar(hash: string, fn: (c: Cuaderno) => void, crear = false): Promise<Cuaderno | null> {
  for (let intento = 0; intento < 4; intento++) {
    const l = await leerCuaderno(hash);
    if (!l && !crear) return null;
    const c = l?.c ?? nuevoCuaderno(await darCodigo(hash));
    const antes = l ? JSON.stringify(l.c) : '';
    fn(c);
    if (l && JSON.stringify(c) === antes) return c; // nada que cambiar: no se gasta una escritura
    try {
      await escribir(hash, c, l?.etag);
      return c;
    } catch (e) {
      if (!(e instanceof HaCambiado)) throw e;
      await new Promise((r) => setTimeout(r, 100 + Math.random() * 300 * (intento + 1)));
    }
  }
  throw new Error('El cuaderno cambia sin parar');
}

export const sonAmigos = (c: Cuaderno, h: string) => c.amigos.some((x) => x.h === h);

/** Hace amigos a dos cuentas (en los dos cuadernos) y quita las peticiones que hubiera entre ellas. */
export async function juntar(a: string, b: string): Promise<void> {
  const ahora = Date.now();
  const poner = (otro: string) => (c: Cuaderno) => {
    if (!sonAmigos(c, otro) && c.amigos.length < MAX_AMIGOS) c.amigos.push({ h: otro, desde: ahora });
    c.pendientes = c.pendientes.filter((x) => x.h !== otro);
    c.pedidos = c.pedidos.filter((x) => x !== otro);
  };
  await cambiar(a, poner(b));
  await cambiar(b, poner(a));
}

/** Deja de ser amigos (en los dos cuadernos). */
export async function separar(a: string, b: string): Promise<void> {
  const quitar = (otro: string) => (c: Cuaderno) => {
    c.amigos = c.amigos.filter((x) => x.h !== otro);
    c.pendientes = c.pendientes.filter((x) => x.h !== otro);
    c.pedidos = c.pedidos.filter((x) => x !== otro);
  };
  await cambiar(a, quitar(b));
  await cambiar(b, quitar(a));
}

/** Borra todo lo de amigos de una cuenta: su cuaderno, su código, y a ella de los cuadernos de los demás. */
export async function borrarAmigos(hash: string): Promise<void> {
  const l = await leerCuaderno(hash);
  if (!l) return;
  const otros = new Set([...l.c.amigos.map((x) => x.h), ...l.c.pedidos]);
  for (const o of otros) {
    await cambiar(o, (c) => {
      c.amigos = c.amigos.filter((x) => x.h !== hash);
      c.pendientes = c.pendientes.filter((x) => x.h !== hash);
    }).catch(() => {});
  }
  await Promise.all([del(rutaCuaderno(hash)).catch(() => {}), del(rutaCodigo(l.c.codigo)).catch(() => {})]);
}

// ---------- La semana de cada uno, sacada del diario de la nube ----------

export interface Semana {
  /** Minutos de lunes a domingo (de tu semana, en tu hora). */
  dias: number[];
  /** Qué día es hoy (0 = lunes): los siguientes aún no han pasado. */
  hoy: number;
  min: number;
  escuchas: number;
  artistas: number;
  /** Su artista más puesto de la semana y qué parte de sus escuchas es suya (0 a 1). */
  uno: { nombre: string; parte: number } | null;
  cancion: { nombre: string; artista: string; veces: number } | null;
  /** La hora (minutos desde las 0:00) de su primera escucha más temprana y de la más tardía de la noche. */
  madruga: number | null;
  trasnocha: number | null;
  /** Días seguidos con música hasta hoy (o hasta ayer, si hoy aún no ha puesto nada), con el diario y lo subido del zip. */
  racha: number;
}

const DIA = 864e5;

/**
 * Lo que el diario dice de la semana en curso. `tz`: getTimezoneOffset() de quien mira (minutos, UTC menos local).
 * `base`: lo subido del zip, solo para la racha (si no, empezaba el día en que empieza el diario).
 */
export function semanaDe(diario: Apunte[], ahora: number, tz: number, base: Base | null = null): Semana {
  const local = (t: number) => t - tz * 60_000;
  const hoyLocal = local(ahora);
  const diaHoy = Math.floor(hoyLocal / DIA);
  const hoy = (new Date(diaHoy * DIA).getUTCDay() + 6) % 7;
  const lunes = diaHoy - hoy;
  const dias = [0, 0, 0, 0, 0, 0, 0];
  const porArtista = new Map<string, { nombre: string; n: number }>();
  const porCancion = new Map<string, { nombre: string; artista: string; veces: number }>();
  const conMusica = new Set<number>();
  let escuchas = 0, madruga: number | null = null, trasnocha: number | null = null;
  for (const [i, x] of diario.entries()) {
    const t = local(x.f), d = Math.floor(t / DIA);
    conMusica.add(d);
    if (d < lunes || d > diaHoy) continue;
    // Como en la app y en _resumen.ts: suma lo que dura o, si la siguiente empezó antes, hasta ahí. Las saltadas no cuentan enteras.
    dias[d - lunes] += (x.m ?? Math.max(0, Math.min(x.d, i ? x.f - diario[i - 1].f : Infinity))) / 60_000;
    if (x.m !== undefined) continue; // las saltadas suman sus minutos, pero no cuentan como escucha
    escuchas++;
    const ka = x.a.toLocaleLowerCase('es');
    const a = porArtista.get(ka) ?? { nombre: x.a, n: 0 };
    a.n++;
    porArtista.set(ka, a);
    const kc = `${x.n}|${x.a}`.toLocaleLowerCase('es');
    const c = porCancion.get(kc) ?? { nombre: x.n, artista: x.a, veces: 0 };
    c.veces++;
    porCancion.set(kc, c);
    // El día «empieza» a las 5:00: lo de las 3:00 es trasnochar, no madrugar.
    const m = Math.floor((t - d * DIA) / 60_000), desde5 = (m - 300 + 1440) % 1440;
    if (madruga === null || desde5 < (madruga - 300 + 1440) % 1440) madruga = m;
    if (trasnocha === null || desde5 > (trasnocha - 300 + 1440) % 1440) trasnocha = m;
  }
  const sumar = (t?: Uint32Array, ms?: Uint32Array) => t?.forEach((s, i) => { if (ms?.[i]) conMusica.add(Math.floor(local(s * 1000) / DIA)); });
  sumar(base?.t, base?.ms);
  sumar(base?.nt, base?.nms);
  const uno = [...porArtista.values()].sort((p, q) => q.n - p.n)[0];
  const cancion = [...porCancion.values()].sort((p, q) => q.veces - p.veces)[0] ?? null;
  let racha = 0;
  for (let d = conMusica.has(diaHoy) ? diaHoy : diaHoy - 1; conMusica.has(d); d--) racha++;
  return {
    dias: dias.map((x) => Math.round(x)), hoy, min: Math.round(dias.reduce((s, x) => s + x, 0)), escuchas,
    artistas: porArtista.size, uno: uno ? { nombre: uno.nombre, parte: uno.n / escuchas } : null, cancion,
    madruga, trasnocha, racha,
  };
}

/** El diario de la nube de una cuenta y lo subido de su zip (null si no tiene nada). */
export async function paqueteDe(hash: string): Promise<{ diario: Apunte[]; historial: Base | null } | null> {
  const b = await get(rutaHistorial(hash)).catch(() => null);
  return b && abrirPaquete(b.datos);
}
