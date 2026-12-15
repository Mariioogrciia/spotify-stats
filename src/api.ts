// Llamadas a la Web API de Spotify, con los tipos justos que usamos.
// Modo desarrollo (cambios de febrero de 2026): sin popularity ni followers, y /me sin country, product ni email.
import { getAccessToken, SinConexion } from './auth';
import { conGeneros } from './generos';

export type TimeRange = 'short_term' | 'medium_term' | 'long_term';

export interface Image { url: string; width?: number | null; height?: number | null }
interface Enlaces { spotify: string }
export interface Artist { id: string; name: string; genres?: string[]; images?: Image[]; external_urls: Enlaces }
export interface Album { name: string; images: Image[]; release_date?: string; release_date_precision?: 'year' | 'month' | 'day' }
export interface Track {
  type?: 'track'; id: string | null; name: string; duration_ms: number; explicit?: boolean;
  artists: { id: string | null; name: string; external_urls?: Partial<Enlaces> }[]; album: Album; external_urls: Enlaces;
}
export interface Episode {
  type: 'episode'; id: string; name: string; duration_ms: number; explicit?: boolean;
  images?: Image[]; show?: { name: string; images?: Image[] }; external_urls: Enlaces;
}
export interface Paging<T> { items: T[]; total?: number; next: string | null; offset?: number }
/** Listas con cursor (los artistas que sigues): la siguiente página va con `after`. */
export interface CursorPaging<T> { items: T[]; total?: number; next: string | null; cursors?: { after?: string | null } | null }

// Playlists (cambios de febrero de 2026): `tracks` pasa a llamarse `items` y, dentro, cada `track` pasa a `item`.
// Spotify solo da lo que hay dentro de las playlists del usuario; de las demás, solo sus datos de fuera.
// Se aceptan los dos nombres por si alguna respuesta llega con los antiguos.
interface Cuantos { total?: number; href?: string }
export interface PlaylistLite {
  id: string; name: string; description?: string | null; images?: Image[] | null; collaborative?: boolean; public?: boolean | null;
  owner: { id: string; display_name?: string | null; external_urls?: Partial<Enlaces> };
  items?: Cuantos | null; tracks?: Cuantos | null; external_urls: Enlaces; snapshot_id?: string;
}
export interface PlaylistItem {
  added_at?: string | null; added_by?: { id?: string | null } | null; is_local?: boolean; item?: Track | Episode | null; track?: Track | Episode | null;
}
export interface Playlist extends Omit<PlaylistLite, 'items' | 'tracks'> {
  items?: (Paging<PlaylistItem> & Cuantos) | null; tracks?: (Paging<PlaylistItem> & Cuantos) | null;
}
export interface SavedTrack { added_at: string; track: Track }
export interface SavedAlbum {
  added_at: string;
  album: Album & { id: string; artists: Track['artists']; external_urls: Enlaces; total_tracks?: number; album_type?: string };
}
export interface User { id: string; account_id?: string; display_name: string | null; images?: Image[] }
export interface PlayHistory { track: Track; played_at: string }
export interface NowPlaying {
  is_playing: boolean; progress_ms: number | null;
  currently_playing_type?: 'track' | 'episode' | 'ad' | 'unknown'; item: Track | Episode | null;
}
export interface Queue { currently_playing: Track | Episode | null; queue: (Track | Episode)[] }

/**
 * status 0: sin conexión. `reason` viene en algunos 429 («QUOTA_EXCEEDED»: la app ha gastado su cuota). `hasta`: en un
 * 429, cuándo se vuelve a preguntar (ms desde 1970); `sabe`: si esa hora la dijo Spotify (Retry-After) o es una prueba.
 */
export class ApiError extends Error {
  constructor(public status: number, message: string, public reason?: string, public hasta?: number, public sabe?: boolean) {
    super(message);
    this.name = 'ApiError';
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- El freno: con un 429 se deja de preguntar a Spotify hasta lo que diga Retry-After ----
// La cuota del modo de pruebas es de toda la cuenta de desarrollador (todas las personas y todos los dispositivos que
// usan la app) y va por grupos de peticiones que Spotify no publica. Así que, cuando un grupo se agota, se frena solo
// esa familia (el reproductor, los tops, la biblioteca…) y se guarda en localStorage: ni al recargar ni en otra
// pestaña se vuelve a gastar. Seguir preguntando con la cuota agotada solo alarga el castigo. Al acabar el plazo se
// lanza «cuota-libre» y las pantallas se vuelven a pintar solas.
const CLAVE_FRENO = 'ss.freno.v1';
type Freno = Record<string, { hasta: number; cuota: boolean; sabe?: boolean }>;
/** Cuántas veces seguidas se ha frenado cada grupo sin que Spotify dijera hasta cuándo (para esperar cada vez más). */
const CLAVE_VECES = 'ss.freno.n.v1';
function veces(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(CLAVE_VECES) ?? '{}') as Record<string, number>; } catch { return {}; }
}
function ponerVeces(fam: string, n: number) {
  const v = veces();
  if (n) v[fam] = n; else if (fam in v) delete v[fam]; else return;
  try { localStorage.setItem(CLAVE_VECES, JSON.stringify(v)); } catch { /* nada */ }
}

/**
 * El grupo de una petición, por su dirección sin ids: me/player/queue, me/top/artists, me/tracks, playlists, tracks…
 * Los grupos de Spotify no se publican: así, si uno se agota, lo demás sigue funcionando (y si van juntos, se gasta
 * una sola petición de más por grupo).
 */
function familia(url: string): string {
  const p = url.replace(/^https:\/\/api\.spotify\.com\/v1\//, '').split('?')[0].split('/');
  return p[0] === 'me' ? p.slice(0, 3).join('/') : p[0];
}

function leerFreno(): Freno {
  try {
    const f = JSON.parse(localStorage.getItem(CLAVE_FRENO) ?? '{}') as Freno;
    const ahora = Date.now();
    for (const k of Object.keys(f)) if (!(f[k].hasta > ahora)) delete f[k];
    return f;
  } catch { return {}; }
}

let avisoLibre = 0;
/** Programa el aviso «cuota-libre» para cuando acabe el freno que antes acaba. */
function vigilarFreno() {
  clearTimeout(avisoLibre);
  const hastas = Object.values(leerFreno()).map((x) => x.hasta);
  if (!hastas.length) return;
  const falta = Math.min(...hastas) - Date.now() + 500;
  avisoLibre = window.setTimeout(() => { dispatchEvent(new Event('cuota-libre')); vigilarFreno(); }, Math.min(falta, 2 ** 31 - 1));
}

function frenar(fam: string, segundos: number, cuota: boolean) {
  const f = leerFreno();
  // Sin Retry-After (el navegador no siempre deja leerlo): un minuto si es ritmo; si es la cuota, 10 minutos la
  // primera vez y luego el doble cada vez, hasta una hora: una sola petición de prueba cada tanto. Como mucho dos días.
  const n = segundos ? 0 : (veces()[fam] ?? 0);
  if (!segundos && cuota) ponerVeces(fam, n + 1);
  const s = Math.min(Math.max(segundos || (cuota ? Math.min(600 * 2 ** n, 3600) : 60), 5), 2 * 86400);
  f[fam] = { hasta: Date.now() + s * 1000, cuota, sabe: !!segundos };
  try { localStorage.setItem(CLAVE_FRENO, JSON.stringify(f)); } catch { /* sin sitio: solo en memoria no hace falta */ }
  vigilarFreno();
  dispatchEvent(new Event('cuota'));
  return f[fam].hasta;
}

/** «Volver a probar» pulsado a mano: se quita el freno y se pregunta otra vez (si sigue agotada, vuelve a frenar). */
export function soltarFreno() {
  try { localStorage.removeItem(CLAVE_FRENO); } catch { /* nada */ }
  vigilarFreno();
}

/** Si hay algún grupo frenado, hasta cuándo (el que más dura) y si es por la cuota. */
export function frenadoHasta(): { hasta: number; cuota: boolean } | null {
  const xs = Object.values(leerFreno());
  if (!xs.length) return null;
  return xs.reduce((a, b) => (b.hasta > a.hasta ? b : a));
}

// Al volver a la app (el móvil puede dormir los relojes): si el freno ya pasó, se avisa en el acto.
let habiaFreno = Object.keys(leerFreno()).length > 0;
addEventListener('cuota', () => { habiaFreno = true; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (habiaFreno && !Object.keys(leerFreno()).length) { habiaFreno = false; dispatchEvent(new Event('cuota-libre')); }
  vigilarFreno();
});
addEventListener('storage', (e) => { if (e.key === CLAVE_FRENO) vigilarFreno(); });
vigilarFreno();

/** Para escribir (crear una playlist): método y cuerpo JSON. Sin red, no se repite (podría crearse dos veces). */
export interface Escribir { method: 'POST' | 'PUT'; body: unknown }

// ---- Lo que gasta este dispositivo: peticiones a Spotify hoy (para ir más despacio si se pasa) ----
const CLAVE_GASTO = 'ss.gasto.v1';
function contarPeticion() {
  try {
    const hoy = new Date().toDateString();
    const g = JSON.parse(localStorage.getItem(CLAVE_GASTO) ?? '{}') as { d?: string; n?: number };
    localStorage.setItem(CLAVE_GASTO, JSON.stringify({ d: hoy, n: g.d === hoy ? (g.n ?? 0) + 1 : 1 }));
  } catch { /* sin localStorage */ }
}
/** Peticiones a Spotify que lleva hoy este dispositivo. */
export function gastadasHoy(): number {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_GASTO) ?? '{}') as { d?: string; n?: number };
    return g.d === new Date().toDateString() ? g.n ?? 0 : 0;
  } catch { return 0; }
}

export async function api<T>(path: string, escribir?: Escribir): Promise<T | null> {
  const url = path.startsWith('http') ? path : `https://api.spotify.com/v1${path}`;
  const fam = familia(url);
  let rechazado: string | undefined, renovado = false;
  for (let intento = 0; ; intento++) {
    const fr = leerFreno()[fam];
    if (fr) throw new ApiError(429, 'Spotify pide esperar', fr.cuota ? 'QUOTA_EXCEEDED' : undefined, fr.hasta, fr.sabe);
    let token: string | null;
    try { token = await getAccessToken(rechazado); } catch (e) {
      if (e instanceof SinConexion) throw new ApiError(0, 'Sin conexión');
      throw e;
    }
    rechazado = undefined;
    if (!token) throw new ApiError(401, 'Sesión caducada');
    let res: Response;
    contarPeticion();
    try {
      res = await fetch(url, escribir
        ? { method: escribir.method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(escribir.body) }
        : { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      if (intento < 2 && !escribir) { await espera(800 * (intento + 1)); continue; }
      throw new ApiError(0, 'Sin conexión');
    }
    if (res.ok || res.status === 204) ponerVeces(fam, 0);
    if (res.status === 204) return null;
    if (res.ok) return (await res.json()) as T;
    const cuerpo = (await res.json().catch(() => null)) as { error?: { message?: string; reason?: string }; reason?: string } | null;
    const reason = cuerpo?.error?.reason ?? cuerpo?.reason;
    const msg = cuerpo?.error?.message ?? `Spotify respondió ${res.status}`;
    // Token caducado o revocado: se renueva una vez y se repite.
    if (res.status === 401 && !renovado) { rechazado = token; renovado = true; continue; }
    if (res.status === 429) {
      const s = Number(res.headers.get('Retry-After') ?? '') || 0;
      const cuota = reason === 'QUOTA_EXCEEDED';
      // Límite de ritmo corto: se espera lo que diga Retry-After y se repite (como mucho tres veces).
      if (!cuota && s > 0 && s <= 15 && intento < 3) { await espera(s * 1000); continue; }
      // La cuota agotada o una espera larga: se frena ese grupo y no se vuelve a preguntar hasta entonces.
      throw new ApiError(429, msg, reason, frenar(fam, s, cuota), s > 0);
    }
    if (res.status >= 500 && intento < 2 && !escribir) { await espera(1000 * (intento + 1)); continue; }
    throw new ApiError(res.status, msg, reason);
  }
}

export const getMe = () => api<User>('/me');
export const getTopArtists = async (range: TimeRange) => {
  const d = await api<Paging<Artist>>(`/me/top/artists?time_range=${range}&limit=50`);
  if (d?.items) await conGeneros(d.items);
  return d;
};
export const getTopTracks = (range: TimeRange) =>
  api<Paging<Track>>(`/me/top/tracks?time_range=${range}&limit=50`);
export const getArtist = async (id: string) => {
  const a = await api<Artist>(`/artists/${encodeURIComponent(id)}`);
  if (a) await conGeneros([a]);
  return a;
};
export const getTrack = (id: string) => api<Track>(`/tracks/${encodeURIComponent(id)}`);
/** Búsqueda por texto. En modo desarrollo Spotify da como mucho 10 resultados: aquí basta con 5. */
export const buscar = (q: string, tipo: 'artist' | 'track') =>
  api<{ artists?: Paging<Artist>; tracks?: Paging<Track> }>(`/search?q=${encodeURIComponent(q)}&type=${tipo}&limit=5`);
export const getRecent = (limit = 50) => api<Paging<PlayHistory>>(`/me/player/recently-played?limit=${limit}`);
export const getNowPlaying = () => api<NowPlaying>('/me/player/currently-playing?additional_types=track,episode');
/** El estado del reproductor: a veces sigue dando la canción en pausa cuando currently-playing ya da 204. */
export const getPlayer = () => api<NowPlaying>('/me/player?additional_types=track,episode');
export const getQueue = () => api<Queue>('/me/player/queue');

// Biblioteca. `next` es la dirección entera de la página siguiente, tal como la da Spotify.
export const getMisPlaylists = (next?: string) => api<Paging<PlaylistLite>>(next ?? '/me/playlists?limit=50');
/** Una página de lo que hay dentro de una playlist (como mucho 50). */
export const getItemsDePlaylist = (id: string, offset: number) =>
  api<Paging<PlaylistItem>>(`/playlists/${encodeURIComponent(id)}/items?limit=50&offset=${offset}`);
export const getPlaylist = (id: string) => api<Playlist>(`/playlists/${encodeURIComponent(id)}`);
export const getMeGusta = (offset = 0) => api<Paging<SavedTrack>>(`/me/tracks?limit=50&offset=${offset}`);
export const getAlbumesGuardados = () => api<Paging<SavedAlbum>>('/me/albums?limit=50');
export const getSeguidos = (after?: string) =>
  api<{ artists: CursorPaging<Artist> }>(`/me/following?type=artist&limit=50${after ? `&after=${encodeURIComponent(after)}` : ''}`);
