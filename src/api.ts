// Llamadas a la Web API de Spotify, con los tipos justos que usamos.
import { getAccessToken } from './auth';

export type TimeRange = 'short_term' | 'medium_term' | 'long_term';

export interface Image { url: string; width?: number | null; height?: number | null }
export interface Artist { id: string; name: string; genres?: string[]; images?: Image[]; external_urls: { spotify: string } }
export interface Album { name: string; images: Image[]; release_date?: string }
export interface Track {
  id: string; name: string; duration_ms: number; explicit?: boolean;
  artists: { id: string; name: string }[]; album: Album; external_urls: { spotify: string };
}
export interface Paging<T> { items: T[]; total: number; next: string | null }
export interface User { display_name: string | null; id: string; images?: Image[]; country?: string; product?: string }
export interface PlayHistory { track: Track; played_at: string }
export interface Playlist { id: string; name: string; images: Image[] | null; owner: { display_name?: string; id: string }; tracks?: { total: number }; items?: { total: number } }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string): Promise<T | null> {
  const token = await getAccessToken();
  if (!token) throw new ApiError(401, 'Sesión caducada');
  const url = path.startsWith('http') ? path : `https://api.spotify.com/v1${path}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 204) return null;
    if (res.status === 429) {
      const wait = Number(res.headers.get('Retry-After') ?? '1');
      await new Promise((r) => setTimeout(r, Math.min(wait, 10) * 1000));
      continue;
    }
    if (!res.ok) {
      let msg = `${res.status}`;
      try { msg = (await res.json()).error?.message ?? msg; } catch { /* sin cuerpo */ }
      throw new ApiError(res.status, msg);
    }
    return (await res.json()) as T;
  }
  throw new ApiError(429, 'Spotify nos pide que vayamos más despacio');
}

export const getMe = () => api<User>('/me');
export const getTopArtists = (range: TimeRange) =>
  api<Paging<Artist>>(`/me/top/artists?time_range=${range}&limit=50`);
export const getTopTracks = (range: TimeRange) =>
  api<Paging<Track>>(`/me/top/tracks?time_range=${range}&limit=50`);
export const getRecent = () => api<Paging<PlayHistory>>('/me/player/recently-played?limit=50');
export const getNowPlaying = () =>
  api<{ is_playing: boolean; progress_ms: number; item: Track | null }>('/me/player/currently-playing');
export const getSavedCount = () => api<Paging<unknown>>('/me/tracks?limit=1');
export const getFollowed = () =>
  api<{ artists: Paging<Artist> }>('/me/following?type=artist&limit=50');

export async function getAllPlaylists(): Promise<Playlist[]> {
  const out: Playlist[] = [];
  let next: string | null = '/me/playlists?limit=50';
  while (next && out.length < 500) {
    const page: Paging<Playlist> | null = await api<Paging<Playlist>>(next);
    if (!page) break;
    out.push(...page.items.filter(Boolean));
    next = page.next;
  }
  return out;
}
