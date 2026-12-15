// Lo que comparten las funciones de la nube (los ficheros con _ delante no son rutas en Vercel).
import { inflateRawSync } from 'node:zlib';
import { get, put } from '@vercel/blob';

// Solo la web de Escuchas y las apps (Capacitor sirve la app desde capacitor://localhost en iOS y https://localhost
// en Android) pueden llamar desde un navegador; a cualquier otra web no se le da permiso CORS. Para probar en local,
// 127.0.0.1:5173. Con ORIGENES (separados por comas) en el proyecto de Vercel se pueden añadir más.
const ORIGENES = new Set([
  'https://escuchas-seven.vercel.app', 'capacitor://localhost', 'https://localhost', 'http://localhost', 'http://127.0.0.1:5173',
  ...(process.env.ORIGENES ?? '').split(',').map((s) => s.trim()).filter(Boolean),
]);
export const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get('origin');
  return {
    ...(o && ORIGENES.has(o) ? { 'Access-Control-Allow-Origin': o } : {}),
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
};
export const responder = (req: Request, status: number, body: BodyInit | null = null, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { ...cors(req), 'Cache-Control': 'no-store', ...extra } });
/**
 * Envuelve una ruta para que un fallo dentro salga como 500 CON las cabeceras CORS (sin ellas, el navegador lo
 * enseña como un fallo de conexión y la app no sabe que la nube contestó) y quede en los registros con su ruta.
 */
export const seguro = (fn: (req: Request) => Promise<Response> | Response) => async (req: Request): Promise<Response> => {
  try {
    return await fn(req);
  } catch (e) {
    console.error(`${req.method} ${new URL(req.url).pathname}:`, e);
    return responder(req, 500, JSON.stringify({ error: e instanceof Error ? e.message : 'fallo' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
};
export const json = (req: Request, status: number, datos: unknown) =>
  responder(req, status, JSON.stringify(datos), { 'Content-Type': 'application/json; charset=utf-8' });

/** Lo que Spotify dice de la cuenta que llama. */
export interface Yo { id: string; display_name?: string | null; images?: { url: string; width?: number | null }[]; country?: string; product?: string }

/** De quién es la sesión, o null si el token no vale. */
// Cada llamada a la nube preguntaba a Spotify quién es (/me), y eso gasta la cuota de toda la app. Un token de Spotify
// vale una hora: lo que se ha sabido de un token se recuerda 30 minutos en esta instancia (por su hash, no el token).
const CONOCIDOS = new Map<string, { me: Yo; hasta: number }>();
async function huella(token: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function quien(req: Request): Promise<Yo | null> {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return null;
  const k = await huella(token), ahora = Date.now();
  const c = CONOCIDOS.get(k);
  if (c && c.hasta > ahora) return c.me;
  const r = await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const me = (await r.json()) as Yo;
  if (!me.id) return null;
  if (CONOCIDOS.size > 500) for (const [x, v] of CONOCIDOS) if (v.hasta <= ahora) CONOCIDOS.delete(x);
  CONOCIDOS.set(k, { me, hasta: ahora + 30 * 60_000 });
  return me;
}

/** El hash del id de cada cuenta: así se llaman sus ficheros. */
export async function hashDe(id: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`escuchas:${id}`)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const rutaHistorial = (hash: string) => `historial/${hash}.bin`;
export const rutaPerfil = (hash: string) => `perfiles/${hash}.json`;

/** La ficha de cada cuenta, para el panel de administración: quién es y cuándo sincronizó. */
export interface Perfil {
  id: string; nombre: string; foto: string; pais: string; plan: string; alta: number;
  /** La última vez que subió algo a la nube. */
  visto: number;
  /** La última vez que abrió la app (al bajarse lo de la nube), con una hora de margen. */
  abierto?: number;
}

export async function leerPerfil(hash: string): Promise<Perfil | null> {
  try {
    const b = await get(rutaPerfil(hash), { access: 'private', useCache: false });
    if (!b || b.statusCode !== 200) return null;
    return (await new Response(b.stream).json()) as Perfil;
  } catch {
    return null;
  }
}

export async function apuntarPerfil(me: Yo, hash: string, o: { antes?: Perfil | null; abierto?: boolean } = {}): Promise<void> {
  const antes = o.antes !== undefined ? o.antes : await leerPerfil(hash);
  const fotos = [...(me.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const ahora = Date.now();
  const p: Perfil = {
    id: me.id, nombre: me.display_name?.trim() || me.id, foto: (fotos.find((f) => (f.width ?? 0) >= 64) ?? fotos[0])?.url ?? '',
    pais: me.country ?? '', plan: me.product ?? '', alta: antes?.alta ?? ahora,
    visto: o.abierto ? antes?.visto ?? 0 : ahora, abierto: o.abierto ? ahora : antes?.abierto ?? ahora,
  };
  await put(rutaPerfil(hash), JSON.stringify(p), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
}

/** Al abrir la app (GET de la nube): apunta que la ha abierto, como mucho una vez por hora para no gastar escrituras. */
export async function tocarPerfil(me: Yo, hash: string): Promise<void> {
  const p = await leerPerfil(hash);
  if (p && Date.now() - (p.abierto ?? 0) < 3_600_000) return;
  await apuntarPerfil(me, hash, { antes: p, abierto: true });
}

/** Quién puede ver el panel: los ids de Spotify de ADMIN_IDS (separados por comas). Sin la variable, nadie. */
export const esAdmin = (id: string) => (process.env.ADMIN_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean).includes(id);

/** Que sea de verdad una tarjeta de Escuchas (y no cualquier cosa guardada a nuestra costa). */
export function esTarjeta(codigo: string): boolean {
  if (!/^[zj][A-Za-z0-9_-]+$/.test(codigo)) return false;
  try {
    const bytes = Buffer.from(codigo.slice(1), 'base64url');
    const texto = (codigo[0] === 'z' ? inflateRawSync(bytes, { maxOutputLength: 256 * 1024 }) : bytes).toString('utf8');
    const t = JSON.parse(texto);
    return t?.v === 1 && typeof t.n === 'string' && Array.isArray(t.a) && Array.isArray(t.t) && Array.isArray(t.g);
  } catch {
    return false;
  }
}
