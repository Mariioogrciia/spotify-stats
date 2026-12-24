// Tu historial en la nube: el diario y lo que subiste del zip, iguales en el móvil y en el ordenador. Cada dispositivo
// baja lo de la nube, lo junta con lo suyo y, si tenía algo que allí faltaba, lo sube. El servidor (api/sync.ts) sabe
// de quién es por tu sesión de Spotify. Si no hay nube configurada o falla, todo sigue igual que antes, en local.
import { getAccessToken } from './auth';
import { diarioCambiado } from './diario';
import { cargarDiario, cargarHistorial, guardarDiario, guardarHistorial, type Apunte, type Guardado } from './history';

/** Dónde está la nube: VITE_SYNC_URL o, si no, la de Escuchas en Vercel (proyecto escuchas-nube, Blob privado escuchas-historial). */
const URL_NUBE = (import.meta.env.VITE_SYNC_URL as string | undefined) || 'https://escuchas-nube.vercel.app/api/sync';
/** El panel de administración, junto a la nube (api/admin.ts). */
export const URL_ADMIN = URL_NUBE.replace(/\/sync\/?$/, '/admin');
/** Los enlaces cortos de compatibilidad (api/tarjeta.ts). */
export const URL_TARJETA = URL_NUBE.replace(/\/sync\/?$/, '/tarjeta');
/** El reloj del segundo plano (api/recoger.ts). */
const URL_RECOGER = URL_NUBE.replace(/\/sync\/?$/, '/recoger');
/** Amigos (api/amigos.ts). */
export const URL_AMIGOS = URL_NUBE.replace(/\/sync\/?$/, '/amigos');
export const hayNube = () => !!URL_NUBE && typeof CompressionStream !== 'undefined';

export interface Paquete { v: 1; diario: Apunte[]; historial: Guardado | null }

// ---------- Empaquetar: JSON (con los arrays tipados en base64) y gzip ----------

const TIPOS = { Uint8Array, Uint16Array, Uint32Array } as const;
type Tipo = keyof typeof TIPOS;

function aB64(u: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
function deB64(s: string): Uint8Array {
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}

async function empaquetar(p: Paquete): Promise<Blob> {
  const json = JSON.stringify(p, (_, v) =>
    ArrayBuffer.isView(v) && (v.constructor.name as string) in TIPOS
      ? { $t: v.constructor.name, b: aB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }
      : v);
  return new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

export async function desempaquetar(b: Blob): Promise<Paquete | null> {
  const json = await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const p = JSON.parse(json, (_, v) => {
    if (v && typeof v === 'object' && typeof v.$t === 'string' && typeof v.b === 'string' && v.$t in TIPOS) {
      const u = deB64(v.b);
      const T = TIPOS[v.$t as Tipo];
      return new T(u.buffer as ArrayBuffer, 0, u.byteLength / T.BYTES_PER_ELEMENT);
    }
    return v;
  }) as Paquete;
  return p?.v === 1 && Array.isArray(p.diario) ? p : null;
}

// ---------- Hablar con la nube ----------

async function pedir(metodo: 'GET' | 'PUT' | 'DELETE', cuerpo?: Blob, siNoEs?: string): Promise<Response | null> {
  const token = await getAccessToken();
  if (!token) return null;
  try {
    return await fetch(URL_NUBE, {
      method: metodo, body: cuerpo,
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/octet-stream' } : {}), ...(siNoEs ? { 'If-None-Match': siNoEs } : {}) },
    });
  } catch {
    return null; // sin red: ya se sincronizará
  }
}

/** Junta dos diarios: cada escucha una vez (por la hora en que acabó), las saltadas con lo que sonaron. */
function juntarDiarios(a: Apunte[], b: Apunte[]): Apunte[] {
  const m = new Map<number, Apunte>();
  for (const x of [...a, ...b]) { const y = m.get(x.f); if (!y || (x.m !== undefined && y.m === undefined)) m.set(x.f, x); }
  return [...m.values()].sort((x, y) => x.f - y.f);
}

/** De dos historiales subidos, el más reciente; a igualdad, el que más escuchas tiene. */
const masNuevo = (a: Guardado | null, b: Guardado | null) =>
  !a ? b : !b ? a : b.subido > a.subido || (b.subido === a.subido && b.t.length > a.t.length) ? b : a;
/** Si son el mismo historial subido (aunque sean copias distintas). */
const mismo = (a: Guardado | null, b: Guardado | null) => a === b || (!!a && !!b && a.subido === b.subido && a.t.length === b.t.length);

/**
 * Lo que había en la nube la última vez, ya junto con lo de este dispositivo: con su ETag, la nube solo lo vuelve a
 * mandar si ha cambiado. Solo vale mientras aquí siga estando todo aquello (ver `loTengo`).
 */
interface Vista { cuenta: string; etag: string; diario: number; subido: number; escuchas: number }
const CLAVE_VISTA = 'ss.nube.vista.v1';
function vistaDe(cuenta: string): Vista | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_VISTA) ?? 'null') as Vista | null;
    return v?.cuenta === cuenta && v.etag ? v : null;
  } catch { return null; }
}
function guardarVista(cuenta: string, etag: string | null, diario: Apunte[], h: Guardado | null) {
  try {
    if (etag) localStorage.setItem(CLAVE_VISTA, JSON.stringify({ cuenta, etag, diario: diario.length, subido: h?.subido ?? 0, escuchas: h?.t.length ?? 0 } satisfies Vista));
    else localStorage.removeItem(CLAVE_VISTA);
  } catch { /* sin localStorage: se baja entero cada vez, como antes */ }
}
/** El historial subido es el mismo de entonces. */
const mismoQue = (v: Vista, h: Guardado | null) => (h?.subido ?? 0) === v.subido && (h?.t.length ?? 0) === v.escuchas;
/** El diario solo crece: si aquí hay al menos tantas y el historial es aquel, no falta nada de lo que había. */
const loTengo = (v: Vista, diario: Apunte[], h: Guardado | null) => diario.length >= v.diario && mismoQue(v, h);

let enCurso: Promise<void> | null = null;
let otraVez = false;
/** Cuentas cuya nube ya se ha bajado (o se ha intentado) en esta sesión. */
const bajadas = new Set<string>();

/**
 * Si aún se está bajando la nube de esta cuenta por primera vez: lo que se calcule ahora (p. ej. «Este mes») saldría
 * corto. Al acabar llega el evento `nube-lista` (con la cuenta), haya traído algo o no.
 */
export const esperandoNube = (cuenta: string) => hayNube() && !!cuenta && cuenta !== 'sin-cuenta' && !bajadas.has(cuenta);

/**
 * Baja lo de la nube, lo junta con lo de este dispositivo y sube lo que faltaba. Avisa con `diario` (si entraron
 * escuchas nuevas al diario) y con `historial-nube` (si cambió lo subido del zip). Una a la vez.
 */
export function sincronizar(cuenta: string): Promise<void> {
  if (!hayNube() || !cuenta) return Promise.resolve();
  if (enCurso) { otraVez = true; return enCurso; }
  enCurso = (async () => {
    try {
      do {
        otraVez = false;
        await unaVez(cuenta);
      } while (otraVez);
    } catch { /* la nube es un extra: si falla, se queda en local */ }
    finally {
      enCurso = null;
      if (!bajadas.has(cuenta)) { bajadas.add(cuenta); dispatchEvent(new CustomEvent('nube-lista', { detail: cuenta })); }
    }
  })();
  return enCurso;
}

// Los relojes de la nube (crons de Vercel y GitHub) se saltan horas. Cada vez que alguien abre la app se le da un
// toque al reloj: si hace 50 min que no da una vuelta, recoge lo que ha sonado en TODAS las cuentas con el segundo
// plano. Si no, contesta 429 sin tocar Spotify. Como mucho un toque cada 20 min por dispositivo. Sin cabeceras ni
// cuerpo (no hace falta permiso CORS previo) y sin esperar la respuesta.
const CLAVE_TOQUE = 'ss.reloj.v1';
function despertarReloj() {
  try {
    if (Date.now() - Number(localStorage.getItem(CLAVE_TOQUE) ?? 0) < 20 * 60_000) return;
    localStorage.setItem(CLAVE_TOQUE, String(Date.now()));
  } catch { /* sin localStorage: se da el toque igual */ }
  fetch(`${URL_RECOGER}?de=app`, { method: 'POST', keepalive: true, mode: 'no-cors' }).catch(() => {});
}

async function unaVez(cuenta: string) {
  despertarReloj();
  const leer = () => Promise.all([cargarDiario(cuenta), cargarHistorial(cuenta).catch(() => null)]);
  const vista = vistaDe(cuenta), antes = vista ? await leer() : null;
  const r = await pedir('GET', undefined, vista && antes && loTengo(vista, ...antes) ? vista.etag : undefined);
  if (!r) return;
  if (r.status === 304 && vista) {
    // Nada nuevo allí. Si aquí se ha apuntado algo desde entonces, se sube.
    const [diario, historial] = await leer();
    if (diario.length > vista.diario || !mismoQue(vista, historial)) await subir(cuenta, diario, historial);
    return;
  }
  if (r.status !== 200 && r.status !== 204) return;
  const nube = r.status === 200 ? await desempaquetar(await r.blob()) : null;
  const [diario, historial] = await leer();

  const diarioJunto = juntarDiarios(diario, nube?.diario ?? []);
  const historialBueno = masNuevo(historial, nube?.historial ?? null);

  if (diarioJunto.length > diario.length) {
    await guardarDiario(cuenta, diarioJunto);
    diarioCambiado(); // si no, lo leído antes (Comparar, la racha…) seguía con el diario de antes de bajar la nube
    dispatchEvent(new CustomEvent('diario', { detail: cuenta }));
  }
  if (historialBueno && !mismo(historialBueno, historial)) {
    await guardarHistorial(cuenta, historialBueno).catch(() => {});
    dispatchEvent(new CustomEvent('historial-nube', { detail: cuenta }));
  }
  const faltaEnNube = !nube || diarioJunto.length > nube.diario.length || !mismo(historialBueno, nube.historial);
  if (faltaEnNube) await subir(cuenta, diarioJunto, historialBueno);
  else guardarVista(cuenta, r.headers.get('ETag'), nube.diario, nube.historial);
}

async function subir(cuenta: string, diario: Apunte[], historial: Guardado | null) {
  const b = await empaquetar({ v: 1, diario, historial });
  // Si con el zip no cabe, se sube al menos el diario.
  const cabe = b.size <= 4 * 1024 * 1024;
  const r = await pedir('PUT', cabe ? b : await empaquetar({ v: 1, diario, historial: null }));
  guardarVista(cuenta, r?.ok ? r.headers.get('ETag') : null, diario, cabe ? historial : null);
}

let espera = 0;
/** Para después de apuntar algo: se sube a los pocos segundos, todo junto. */
export function sincronizarLuego(cuenta: string) {
  if (!hayNube()) return;
  clearTimeout(espera);
  espera = window.setTimeout(() => void sincronizar(cuenta), 8_000);
}

/**
 * Al borrar tu historial de este dispositivo, también se borra de la nube (si no, volvería). Lanza error si la nube no
 * lo confirma (sin red, sesión caducada o fallo allí), para no decir «Borrado» cuando la copia sigue ahí.
 */
export async function borrarDeLaNube(): Promise<void> {
  if (!hayNube()) return;
  await enCurso?.catch(() => {}); // que una sincronización a medias no lo vuelva a subir justo después
  guardarVista('', null, [], null);
  const r = await pedir('DELETE');
  if (!r || !r.ok) throw new Error(`No se pudo borrar de la nube (${r?.status ?? 'sin conexión'})`);
}
