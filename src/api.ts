// Llamadas a la Web API de Spotify, con los tipos justos que usamos.
// Modo desarrollo (cambios de febrero de 2026): sin popularity ni followers, y /me sin country, product ni email.
import { getAccessToken, SinConexion } from './auth';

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
export interface Paging<T> { items: T[]; total?: number; next: string | null }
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
export const getTopArtists = (range: TimeRange) =>
  api<Paging<Artist>>(`/me/top/artists?time_range=${range}&limit=50`);
export const getTopTracks = (range: TimeRange) =>
  api<Paging<Track>>(`/me/top/tracks?time_range=${range}&limit=50`);
export const getArtist = (id: string) => api<Artist>(`/artists/${encodeURIComponent(id)}`);
export const getTrack = (id: string) => api<Track>(`/tracks/${encodeURIComponent(id)}`);
/** Búsqueda por texto. En modo desarrollo Spotify da como mucho 10 resultados: aquí basta con 5. */
export const buscar = (q: string, tipo: 'artist' | 'track') =>
  api<{ artists?: Paging<Artist>; tracks?: Paging<Track> }>(`/search?q=${encodeURIComponent(q)}&type=${tipo}&limit=5`);
export const getRecent = (limit = 50) => api<Paging<PlayHistory>>(`/me/player/recently-played?limit=${limit}`);
export const getNowPlaying = () => api<NowPlaying>('/me/player/currently-playing?additional_types=track,episode');
export const getQueue = () => api<Queue>('/me/player/queue');
