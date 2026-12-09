// Historial completo: los JSON que Spotify te manda al pedir "Descargar tus datos".
// Acepta el "historial de reproducción ampliado" (Streaming_History_Audio_*.json)
// y el básico de "datos de la cuenta" (StreamingHistory_music_*.json / podcast).

export interface Play {
  t: number;        // epoch ms del final de la reproducción
  ms: number;       // milisegundos escuchados
  track: string;
  artist: string;
  album: string;
  podcast: boolean;
  skipped: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toPlay(r: any): Play | null {
  if (typeof r !== 'object' || r === null) return null;
  // Historial ampliado
  if ('ts' in r && 'ms_played' in r) {
    const track = r.master_metadata_track_name ?? r.episode_name;
    const artist = r.master_metadata_album_artist_name ?? r.episode_show_name;
    if (!track || !artist) return null; // audiolibros, vídeos, entradas vacías
    return {
      t: Date.parse(r.ts), ms: r.ms_played, track, artist,
      album: r.master_metadata_album_album_name ?? '',
      podcast: !r.master_metadata_track_name,
      skipped: r.skipped === true || r.reason_end === 'fwdbtn',
    };
  }
  // Historial básico (endTime en UTC "YYYY-MM-DD HH:mm")
  if ('endTime' in r && 'msPlayed' in r) {
    const track = r.trackName ?? r.episodeName;
    const artist = r.artistName ?? r.podcastName;
    if (!track || !artist) return null;
    return {
      t: Date.parse(String(r.endTime).replace(' ', 'T') + ':00Z'), ms: r.msPlayed,
      track, artist, album: '', podcast: !r.trackName, skipped: false,
    };
  }
  return null;
}

export async function parseFiles(files: File[]): Promise<{ plays: Play[]; ignored: string[] }> {
  const plays: Play[] = [];
  const ignored: string[] = [];
  for (const f of files) {
    if (!f.name.toLowerCase().endsWith('.json')) { ignored.push(f.name); continue; }
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data)) { ignored.push(f.name); continue; }
      let n = 0;
      for (const r of data) { const p = toPlay(r); if (p && !Number.isNaN(p.t)) { plays.push(p); n++; } }
      if (n === 0) ignored.push(f.name);
    } catch { ignored.push(f.name); }
  }
  // Quita duplicados (por si subes el mismo fichero dos veces)
  const seen = new Set<string>();
  const unique = plays.filter((p) => {
    const k = `${p.t}|${p.track}|${p.ms}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  unique.sort((a, b) => a.t - b.t);
  return { plays: unique, ignored };
}

// ---------- Guardado en IndexedDB para no tener que subirlo cada vez ----------
const DB = 'spotify-stats';
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function kv<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise((res, rej) => {
    const req = fn(db.transaction('kv', mode).objectStore('kv'));
    req.onsuccess = () => res(req.result as T);
    req.onerror = () => rej(req.error);
  });
}
export const savePlays = (plays: Play[]) => kv<void>('readwrite', (s) => s.put(plays, 'plays'));
export const loadPlays = () => kv<Play[] | undefined>('readonly', (s) => s.get('plays'));
export const clearPlays = () => kv<void>('readwrite', (s) => s.delete('plays'));

// ---------- Estadísticas ----------
export interface Ranked { name: string; sub?: string; ms: number; plays: number }
export interface Stats {
  from: number; to: number;
  totalMs: number; musicMs: number; podcastMs: number;
  plays: number; uniqueTracks: number; uniqueArtists: number;
  skipRate: number; activeDays: number; longestStreak: number;
  topArtists: Ranked[]; topTracks: Ranked[]; topAlbums: Ranked[]; topPodcasts: Ranked[];
  byHour: number[]; byWeekday: number[]; byMonth: { label: string; ms: number }[];
  bestDay: { date: string; ms: number } | null;
}

const COUNTS_AS_PLAY = 30_000; // Spotify cuenta una escucha a partir de 30 s

function rank(map: Map<string, Ranked>, by: 'ms' | 'plays', n = 50): Ranked[] {
  return [...map.values()].sort((a, b) => b[by] - a[by] || b.ms - a.ms).slice(0, n);
}
function bump(map: Map<string, Ranked>, key: string, name: string, ms: number, play: boolean, sub?: string) {
  let r = map.get(key);
  if (!r) { r = { name, sub, ms: 0, plays: 0 }; map.set(key, r); }
  r.ms += ms; if (play) r.plays++;
}
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function years(plays: Play[]): number[] {
  return [...new Set(plays.map((p) => new Date(p.t).getFullYear()))].sort((a, b) => b - a);
}

export function computeStats(all: Play[], year: number | 'all'): Stats {
  const plays = year === 'all' ? all : all.filter((p) => new Date(p.t).getFullYear() === year);
  const artists = new Map<string, Ranked>(), tracks = new Map<string, Ranked>();
  const albums = new Map<string, Ranked>(), podcasts = new Map<string, Ranked>();
  const byHour = new Array(24).fill(0), byWeekday = new Array(7).fill(0);
  const months = new Map<string, number>(), days = new Map<string, number>();
  let totalMs = 0, musicMs = 0, podcastMs = 0, counted = 0, skips = 0;

  for (const p of plays) {
    const d = new Date(p.t);
    const isPlay = p.ms >= COUNTS_AS_PLAY;
    totalMs += p.ms;
    byHour[d.getHours()] += p.ms;
    byWeekday[(d.getDay() + 6) % 7] += p.ms; // lunes = 0
    const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.set(mk, (months.get(mk) ?? 0) + p.ms);
    const dk = dayKey(d);
    days.set(dk, (days.get(dk) ?? 0) + p.ms);
    if (p.podcast) {
      podcastMs += p.ms;
      bump(podcasts, p.artist, p.artist, p.ms, isPlay);
      continue;
    }
    musicMs += p.ms;
    if (isPlay) counted++;
    if (p.skipped || p.ms < COUNTS_AS_PLAY) skips++;
    bump(artists, p.artist, p.artist, p.ms, isPlay);
    bump(tracks, `${p.track}|${p.artist}`, p.track, p.ms, isPlay, p.artist);
    if (p.album) bump(albums, `${p.album}|${p.artist}`, p.album, p.ms, isPlay, p.artist);
  }

  // Racha más larga de días seguidos escuchando
  const sortedDays = [...days.keys()].sort();
  let longest = 0, run = 0, prev = 0;
  for (const k of sortedDays) {
    const t = Date.parse(k + 'T12:00:00');
    run = prev && Math.round((t - prev) / 86_400_000) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run); prev = t;
  }
  let bestDay: Stats['bestDay'] = null;
  for (const [date, ms] of days) if (!bestDay || ms > bestDay.ms) bestDay = { date, ms };

  const musicPlays = plays.filter((p) => !p.podcast);
  return {
    from: plays[0]?.t ?? 0, to: plays[plays.length - 1]?.t ?? 0,
    totalMs, musicMs, podcastMs, plays: counted,
    uniqueTracks: tracks.size, uniqueArtists: artists.size,
    skipRate: musicPlays.length ? skips / musicPlays.length : 0,
    activeDays: days.size, longestStreak: longest,
    topArtists: rank(artists, 'ms'), topTracks: rank(tracks, 'plays'),
    topAlbums: rank(albums, 'ms'), topPodcasts: rank(podcasts, 'ms', 20),
    byHour, byWeekday,
    byMonth: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, ms]) => ({ label, ms })),
    bestDay,
  };
}
