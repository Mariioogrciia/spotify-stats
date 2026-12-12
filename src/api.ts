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

/** status 0: sin conexión. `reason` viene en algunos 429 («QUOTA_EXCEEDED»: la app ha gastado su cuota). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public reason?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T>(path: string): Promise<T | null> {
  const url = path.startsWith('http') ? path : `https://api.spotify.com/v1${path}`;
  let rechazado: string | undefined, renovado = false;
  for (let intento = 0; ; intento++) {
    let token: string | null;
    try { token = await getAccessToken(rechazado); } catch (e) {
      if (e instanceof SinConexion) throw new ApiError(0, 'Sin conexión');
      throw e;
    }
    rechazado = undefined;
    if (!token) throw new ApiError(401, 'Sesión caducada');
    let res: Response;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      if (intento < 2) { await espera(800 * (intento + 1)); continue; }
      throw new ApiError(0, 'Sin conexión');
    }
    if (res.status === 204) return null;
    if (res.ok) return (await res.json()) as T;
    const cuerpo = (await res.json().catch(() => null)) as { error?: { message?: string; reason?: string }; reason?: string } | null;
    const reason = cuerpo?.error?.reason ?? cuerpo?.reason;
    const msg = cuerpo?.error?.message ?? `Spotify respondió ${res.status}`;
    // Token caducado o revocado: se renueva una vez y se repite.
    if (res.status === 401 && !renovado) { rechazado = token; renovado = true; continue; }
    // Límite de ritmo: se reintenta respetando Retry-After. La cuota agotada no se reintenta.
    if (res.status === 429 && reason !== 'QUOTA_EXCEEDED' && intento < 4) {
      const s = Number(res.headers.get('Retry-After') ?? '1') || 1;
      if (s <= 15) { await espera(s * 1000); continue; }
    }
    if (res.status >= 500 && intento < 2) { await espera(1000 * (intento + 1)); continue; }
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
