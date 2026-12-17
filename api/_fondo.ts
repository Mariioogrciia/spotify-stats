// Escuchas en segundo plano: lo que comparten api/fondo.ts (activar/desactivar, cada cuenta lo suyo) y
// api/recoger.ts (el reloj que, cada hora, pide a Spotify lo último que sonó y lo apunta en el diario de la nube).
// La nube guarda una llave de Spotify propia (un refresh token que la app pidió solo para esto, aparte de la sesión del
// dispositivo), cifrada con AES-GCM y la clave CLAVE_FONDO del proyecto de Vercel (32 bytes en base64). Sin esa
// variable, el segundo plano no se puede activar.
import { gunzipSync, gzipSync } from 'node:zlib';
import { BlobNotFoundError, BlobPreconditionFailedError, del, get, head, put } from '@vercel/blob';
import { rutaHistorial } from './_comun.js';

export const rutaLlave = (hash: string) => `fondo/${hash}.bin`;

/** Lo que se guarda de cada cuenta (cifrado). */
export interface Llave {
  /** El refresh token y el Client ID con el que se pidió (para renovarlo hace falta el mismo). */
  rt: string; cid: string;
  /** Cuándo se activó (Spotify hace caducar la llave a los 6 meses de darla). */
  alta: number;
  /** Hasta dónde está apuntado (played_at en ms de la última escucha recogida). */
  hasta: number;
  /** La última vez que se miró y cuántas escuchas se apuntaron en total. */
  visto: number; total: number;
  /** Si Spotify ya no la acepta (caducada o retirada): hay que volver a activarlo desde la app. */
  caducada?: boolean;
}

async function clave(): Promise<CryptoKey | null> {
  const b64 = process.env.CLAVE_FONDO?.trim();
  if (!b64) return null;
  const crudo = Buffer.from(b64, 'base64');
  if (crudo.length !== 32) return null;
  return crypto.subtle.importKey('raw', crudo, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export const hayClave = async () => (await clave()) !== null;

export async function leerLlave(hash: string): Promise<Llave | null> {
  const k = await clave();
  if (!k) return null;
  try {
    const b = await get(rutaLlave(hash), { access: 'private', useCache: false });
    if (!b || b.statusCode !== 200) return null;
    const todo = new Uint8Array(await new Response(b.stream).arrayBuffer());
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: todo.subarray(0, 12) }, k, todo.subarray(12));
    return JSON.parse(new TextDecoder().decode(claro)) as Llave;
  } catch {
    return null;
  }
}

export async function guardarLlave(hash: string, l: Llave): Promise<void> {
  const k = await clave();
  if (!k) throw new Error('Falta CLAVE_FONDO');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cif = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(l))));
  const todo = new Uint8Array(12 + cif.length);
  todo.set(iv);
  todo.set(cif, 12);
  await put(rutaLlave(hash), Buffer.from(todo), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream' });
}

export const borrarLlave = (hash: string) => del(rutaLlave(hash)).catch(() => {});

// ---------- Spotify ----------

export class LlaveMuerta extends Error {}

/** Renueva la llave: un access token y, si Spotify lo cambia, el refresh token nuevo. */
export async function renovar(l: Llave): Promise<{ at: string; rt: string }> {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: l.rt, client_id: l.cid }),
  });
  if (r.status === 400 || r.status === 401) throw new LlaveMuerta(await r.text());
  if (!r.ok) throw new Error(`Spotify: ${r.status}`);
  const j = (await r.json()) as { access_token: string; refresh_token?: string };
  return { at: j.access_token, rt: j.refresh_token ?? l.rt };
}

/** Una escucha del diario, igual que las que apunta la app (src/diario.ts). */
export interface Apunte { f: number; d: number; n: string; a: string; id: string; m?: number; o?: string[] }

interface Sonada { played_at: string; track: { id: string | null; name: string; duration_ms: number; artists: { name: string }[] } | null }

/**
 * Las escuchas posteriores a `hasta` (Spotify solo da las 50 últimas). Se piden las 50 últimas y se filtran aquí: con
 * `after`, Spotify devolvía la lista vacía (14-dic: cuatro cuentas con el segundo plano y 0 escuchas apuntadas).
 */
export async function recientes(at: string, hasta: number, info?: { dadas: number; ultima: number }): Promise<Apunte[]> {
  const q = new URLSearchParams({ limit: '50' });
  const r = await fetch(`https://api.spotify.com/v1/me/player/recently-played?${q}`, { headers: { Authorization: `Bearer ${at}` } });
  if (r.status === 401) throw new LlaveMuerta('401');
  if (!r.ok) throw new Error(`Spotify: ${r.status}`);
  const j = (await r.json()) as { items?: Sonada[] };
  const out: Apunte[] = [];
  if (info) { info.dadas = j.items?.length ?? 0; info.ultima = Math.max(0, ...(j.items ?? []).map((h) => Date.parse(h.played_at) || 0)); }
  for (const h of j.items ?? []) {
    const f = Date.parse(h.played_at), t = h.track;
    if (!t || Number.isNaN(f) || f <= hasta || !t.name || !t.artists?.[0]?.name) continue;
    const o = t.artists.slice(1).map((x) => x.name).filter(Boolean);
    out.push({ f, d: t.duration_ms, n: t.name, a: t.artists[0].name, id: t.id ?? '', ...(o.length ? { o } : {}) });
  }
  return out;
}

// ---------- El paquete de la nube (el mismo que sube la app: JSON con gzip) ----------

/**
 * Apunta escuchas en el diario de la nube sin tocar lo demás (lo subido del zip pasa tal cual). Si la app lo cambia a
 * la vez, se vuelve a leer y a probar. Devuelve cuántas eran nuevas; si no se pudo guardar, lanza un error (y quien
 * llama no da esas escuchas por apuntadas).
 * La ETag para la escritura condicional sale de head() y no de get(): la de get() viene de la CDN y no coincide con la
 * del almacén, así que todas las escrituras fallaban con «precondition failed» y se apuntaba 0 (15-dic).
 */
export async function apuntarEnNube(hash: string, nuevos: Apunte[], info?: Record<string, unknown>): Promise<number> {
  if (!nuevos.length) return 0;
  for (let intento = 0; intento < 3; intento++) {
    // Solo «no existe» cuenta como nube vacía: con cualquier otro fallo se para, para no pisar lo subido.
    const cab = await head(rutaHistorial(hash)).catch((e) => { if (e instanceof BlobNotFoundError) return null; throw e; });
    const b = cab ? await get(rutaHistorial(hash), { access: 'private', useCache: false }) : null;
    if (cab && (!b || b.statusCode !== 200)) throw new Error('No se pudo leer la nube');
    let paquete: { v: 1; diario: Apunte[]; historial: unknown } = { v: 1, diario: [], historial: null };
    if (b && b.statusCode === 200) {
      const p = JSON.parse(gunzipSync(Buffer.from(await new Response(b.stream).arrayBuffer())).toString('utf8'));
      if (p?.v === 1 && Array.isArray(p.diario)) paquete = p;
    }
    const vistos = new Set(paquete.diario.map((x) => x.f));
    // Una saltada que apuntó la app (con su propia hora) no se apunta dos veces; igual que en src/diario.ts.
    const saltadas = paquete.diario.filter((x) => x.m !== undefined);
    const anadir = nuevos.filter((x) => !vistos.has(x.f) && !saltadas.some((y) => y.id === x.id && Math.abs(y.f - x.f) < 60_000) && (vistos.add(x.f), true));
    if (info) Object.assign(info, { enNube: paquete.diario.length, yaEstaban: nuevos.length - anadir.length, intento });
    if (!anadir.length) return 0;
    paquete.diario = [...paquete.diario, ...anadir].sort((x, y) => x.f - y.f);
    try {
      await put(rutaHistorial(hash), gzipSync(JSON.stringify(paquete)), {
        access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream',
        ...(cab ? { ifMatch: cab.etag } : {}),
      });
      return anadir.length;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError)) throw e; // la app subió justo ahora: se vuelve a leer
      if (info) info.choques = ((info.choques as number) ?? 0) + 1;
    }
  }
  throw new Error('No se pudo guardar: la nube cambió tres veces seguidas');
}

// ---------- La bitácora del reloj (api/recoger.ts) ----------

/** La bitácora del reloj: quién llamó y cuándo (las 200 últimas llamadas), para ver en el panel si de verdad va cada hora. */
const BITACORA = 'fondo/_bitacora.json';
export interface Llamada { t: number; de: string; vuelta: boolean; nuevas?: number; cuentas?: number; fallos?: number }

export async function leerBitacora(): Promise<Llamada[]> {
  const b = await get(BITACORA, { access: 'private', useCache: false }).catch(() => null);
  if (!b || b.statusCode !== 200) return [];
  const xs = await new Response(b.stream).json().catch(() => []);
  return Array.isArray(xs) ? (xs as Llamada[]) : [];
}
export async function apuntarLlamada(l: Llamada): Promise<void> {
  try {
    const xs = await leerBitacora();
    await put(BITACORA, JSON.stringify([...xs, l].slice(-200)), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  } catch (e) { console.error('bitácora', e); }
}
