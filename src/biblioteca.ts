// Tu biblioteca de Spotify: playlists, me gusta, álbumes guardados y artistas que sigues, y lo que cuentan.
// Se pide en páginas de 50 (de cuatro en cuatro las de me gusta) y se guarda en memoria diez minutos.
// Si una página falla (cuota, red), se cuenta con lo que haya llegado y se dice; sin sesión (401) o sin
// permiso (403), se corta para que la vista lo explique.
import {
  api, ApiError, getAlbumesGuardados, getMeGusta, getMisPlaylists, getPlaylist, getSeguidos, type Artist, type Episode,
  type Paging, type Playlist, type PlaylistItem, type PlaylistLite, type SavedTrack, type Track,
} from './api';
import { fresco } from './store';

/** Como mucho se leen 5000 me gusta (100 páginas), 500 playlists, 1000 artistas seguidos y 1000 canciones de una playlist. */
export const MAX_ME_GUSTA = 5000;
const MAX_PLAYLISTS = 500, MAX_SEGUIDOS = 1000, MAX_EN_PLAYLIST = 1000;
const REFRESCO = 10 * 60_000;

/** Una lista leída entera o en parte: `fallo`, alguna página no llegó; si no, y hay menos que `total`, es por el tope. */
export interface Lista<T> { items: T[]; total: number; fallo: boolean }

const cortar = (e: unknown) => e instanceof ApiError && (e.status === 401 || e.status === 403);

/** Sigue los `next` de Spotify hasta el final o hasta `max`. Si falla una página que no es la primera, se queda ahí. */
async function seguirNext<T>(primera: Paging<T> | null, max: number): Promise<Lista<T>> {
  const items = [...(primera?.items ?? [])];
  let next = primera?.next ?? null, fallo = false;
  while (next && items.length < max) {
    try {
      const p = await api<Paging<T>>(next);
      items.push(...(p?.items ?? []));
      next = p?.next ?? null;
    } catch (e) {
      if (cortar(e)) throw e;
      fallo = true;
      break;
    }
  }
  return { items: items.slice(0, max), total: Math.max(primera?.total ?? 0, items.length), fallo };
}

/** Hace `fn` con cada elemento, `n` a la vez. */
export async function aLaVez<T>(xs: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  const trabajador = async () => { while (i < xs.length) await fn(xs[i++]); };
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, trabajador));
}

// ---- Lo que se pide ----
export const misPlaylists = () => fresco('bib-pls', REFRESCO, async () => seguirNext(await getMisPlaylists(), MAX_PLAYLISTS));

/** La primera página de me gusta (los 50 últimos que guardaste) y cuántos hay. */
export const primerosMeGusta = () => fresco('bib-mg-1', REFRESCO, () => getMeGusta(0));

/** El primer me gusta de todos: Spotify los da del más nuevo al más viejo, así que es el último. */
export const primerMeGusta = () => fresco('bib-mg-primero', REFRESCO, async (): Promise<SavedTrack | null> => {
  const p1 = await primerosMeGusta();
  const total = p1?.total ?? p1?.items.length ?? 0;
  if (!total || !p1) return null;
  if (total <= p1.items.length) return p1.items[total - 1] ?? null;
  return (await getMeGusta(total - 1))?.items[0] ?? null;
});

export const todosMeGusta = () => fresco('bib-mg-todo', REFRESCO, async (): Promise<Lista<SavedTrack>> => {
  const p1 = await primerosMeGusta();
  const total = p1?.total ?? p1?.items.length ?? 0;
  const offsets: number[] = [];
  for (let o = p1?.items.length || 50; o < Math.min(total, MAX_ME_GUSTA); o += 50) offsets.push(o);
  const paginas = new Map<number, SavedTrack[]>();
  let fallo = false;
  await aLaVez(offsets, 4, async (o) => {
    try { paginas.set(o, (await getMeGusta(o))?.items ?? []); } catch (e) { if (cortar(e)) throw e; fallo = true; }
  });
  const items = [...(p1?.items ?? []), ...offsets.flatMap((o) => paginas.get(o) ?? [])];
  return { items: items.slice(0, MAX_ME_GUSTA), total: Math.max(total, items.length), fallo };
});

export const albumesGuardados = () => fresco('bib-alb', REFRESCO, () => getAlbumesGuardados());

/** Los artistas que sigues: páginas con cursor (`after`). Si falla la primera, falla todo; si falla otra, se dice. */
export const seguidos = () => fresco('bib-sig', REFRESCO, async (): Promise<Lista<Artist>> => {
  const items: Artist[] = [];
  let after: string | undefined, total = 0, fallo = false;
  for (;;) {
    let r: Awaited<ReturnType<typeof getSeguidos>>;
    try { r = await getSeguidos(after); } catch (e) {
      if (cortar(e) || !items.length) throw e;
      fallo = true;
      break;
    }
    const a = r?.artists;
    items.push(...(a?.items ?? []));
    total = Math.max(total, a?.total ?? 0);
    after = a?.cursors?.after ?? undefined;
    if (!a?.next || !after || items.length >= MAX_SEGUIDOS) break;
  }
  return { items: items.slice(0, MAX_SEGUIDOS), total: Math.max(total, items.length), fallo };
});

/** Una playlist con lo que tiene dentro. `dentro` false: Spotify solo ha dado sus datos de fuera (es de otro). */
export interface PlaylistEntera { p: Playlist; items: PlaylistItem[]; total: number; fallo: boolean; dentro: boolean }

export const playlistEntera = (id: string) => fresco(`bib-pl-${id}`, REFRESCO, async (): Promise<PlaylistEntera> => {
  const p = await getPlaylist(id);
  if (!p) throw new ApiError(404, 'No existe esa playlist');
  const pag = p.items ?? p.tracks ?? null;
  const total = pag?.total ?? 0;
  // De las playlists de otros, Spotify da solo cuántas tiene (o nada), sin la lista.
  if (!pag || !Array.isArray(pag.items) || (!pag.items.length && total > 0)) return { p, items: [], total, fallo: false, dentro: false };
  const l = await seguirNext(pag, MAX_EN_PLAYLIST);
  return { p, items: l.items, total: Math.max(total, l.items.length), fallo: l.fallo, dentro: true };
});

// ---- Lo que cuentan ----
export const esPlaylistMia = (p: Pick<PlaylistLite, 'owner'>, yo: string) => p.owner?.id === yo;
/** Tuya (la creaste tú), colaboras (es de otro pero colaborativa: puedes añadir) o guardada (de otro, solo la sigues). */
export type TipoPlaylist = 'mia' | 'colabora' | 'otros';
export const tipoPlaylist = (p: Pick<PlaylistLite, 'owner' | 'collaborative'>, yo: string): TipoPlaylist =>
  esPlaylistMia(p, yo) ? 'mia' : p.collaborative ? 'colabora' : 'otros';
export const cuantasTiene = (p: PlaylistLite) => (p.items ?? p.tracks)?.total;

/** El año en que salió una canción (0 si Spotify no lo sabe: archivos locales o fechas «0000»). */
export const anioDe = (t: Track) => {
  const y = Number.parseInt(t.album?.release_date ?? '', 10);
  return y >= 1900 && y <= 2100 ? y : 0;
};

export interface ArtistaCuenta { id: string | null; nombre: string; url?: string; n: number }

/** Los artistas con más canciones: cada canción cuenta para todos sus artistas (también los que colaboran). */
export function artistasQueMas(ts: Track[], cuantos = 5): ArtistaCuenta[] {
  const n = new Map<string, ArtistaCuenta & { primero: number }>();
  ts.forEach((t, i) => {
    const vistos = new Set<string>();
    for (const a of t.artists ?? []) {
      const clave = a.id ?? a.name;
      if (!clave || vistos.has(clave)) continue;
      vistos.add(clave);
      const x = n.get(clave);
      if (x) x.n++;
      else n.set(clave, { id: a.id, nombre: a.name, url: a.external_urls?.spotify, n: 1, primero: i });
    }
  });
  return [...n.values()].sort((x, y) => y.n - x.n || x.primero - y.primero).slice(0, cuantos)
    .map(({ id, nombre, url, n: k }) => ({ id, nombre, url, n: k }));
}

export interface Epocas {
  /** Canciones por década en que salieron, sin huecos entre la primera y la última. */
  porDecada: { decada: number; n: number }[];
  /** Años que tienen de media (desde el año en que salieron hasta este). */
  edadMedia: number | null;
  masAntigua: { t: Track; anio: number } | null;
  /** Cuántas tienen año. */
  conAnio: number;
  /** Por año, sin huecos, solo si caben en 12 años o menos (si no, vacío): con una o dos décadas dice más. */
  porAnio: { anio: number; n: number }[];
}

export function epocas(ts: Track[], hoy = new Date()): Epocas {
  const con = ts.map((t) => ({ t, anio: anioDe(t) })).filter((x) => x.anio);
  if (!con.length) return { porDecada: [], edadMedia: null, masAntigua: null, conAnio: 0, porAnio: [] };
  const dec = new Map<number, number>();
  for (const { anio } of con) { const d = Math.floor(anio / 10) * 10; dec.set(d, (dec.get(d) ?? 0) + 1); }
  const desde = Math.min(...dec.keys()), hasta = Math.max(...dec.keys());
  const porDecada: Epocas['porDecada'] = [];
  for (let d = desde; d <= hasta; d += 10) porDecada.push({ decada: d, n: dec.get(d) ?? 0 });
  const y = hoy.getFullYear();
  const anios = con.map((x) => x.anio), a0 = Math.min(...anios), a1 = Math.max(...anios);
  const porAnio: Epocas['porAnio'] = [];
  if (a1 - a0 < 12) for (let a = a0; a <= a1; a++) porAnio.push({ anio: a, n: anios.filter((x) => x === a).length });
  return {
    porDecada, porAnio,
    edadMedia: con.reduce((a, x) => a + Math.max(0, y - x.anio), 0) / con.length,
    masAntigua: con.reduce((a, x) => (x.anio < a.anio ? x : a)),
    conAnio: con.length,
  };
}

/** Cuántos me gusta guardaste cada año (en tu hora), del primero a este, sin huecos. */
export function porAnioGuardado(xs: { added_at: string }[], hoy = new Date()): { anio: number; n: number }[] {
  const n = new Map<number, number>();
  for (const x of xs) {
    const ms = Date.parse(x.added_at);
    if (!Number.isFinite(ms) || ms < DESDE_SPOTIFY) continue;
    const y = new Date(ms).getFullYear();
    n.set(y, (n.get(y) ?? 0) + 1);
  }
  if (!n.size) return [];
  const out: { anio: number; n: number }[] = [];
  for (let y = Math.min(...n.keys()); y <= Math.max(hoy.getFullYear(), ...n.keys()); y++) out.push({ anio: y, n: n.get(y) ?? 0 });
  return out;
}

/** Spotify abrió en 2008: una fecha anterior es de relleno (las playlists muy viejas traen 1970). */
export const DESDE_SPOTIFY = Date.UTC(2008, 0, 1);

export const esCancion = (x: Track | Episode | null | undefined): x is Track => !!x && x.type !== 'episode';

export interface ResumenPlaylist extends Epocas {
  canciones: Track[];
  episodios: number;
  ms: number;
  distintos: number;
  artistas: ArtistaCuenta[];
  /** Cuándo se añadió lo primero y lo último (null si Spotify no lo dice). */
  primera: number | null;
  ultima: number | null;
}

export function resumirPlaylist(items: PlaylistItem[], hoy = new Date()): ResumenPlaylist {
  const cosas = items.map((x) => x.item ?? x.track ?? null).filter((x): x is Track | Episode => !!x);
  const canciones = cosas.filter(esCancion);
  const fechas = items.map((x) => Date.parse(x.added_at ?? '')).filter((ms) => Number.isFinite(ms) && ms >= DESDE_SPOTIFY);
  return {
    canciones,
    episodios: cosas.length - canciones.length,
    ms: cosas.reduce((a, x) => a + (x.duration_ms || 0), 0),
    distintos: new Set(canciones.flatMap((t) => (t.artists ?? []).map((a) => a.id ?? a.name))).size,
    artistas: artistasQueMas(canciones),
    ...epocas(canciones, hoy),
    primera: fechas.length ? Math.min(...fechas) : null,
    ultima: fechas.length ? Math.max(...fechas) : null,
  };
}
