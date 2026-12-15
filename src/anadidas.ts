// Lo que añades a tus playlists: cada canción que metiste tú en una playlist tuya (o en una colaborativa), con cuándo.
// Para quien no usa el corazón y guarda la música en playlists. Spotify da `added_at` y `added_by` de cada canción
// solo en las playlists propias y colaborativas: de esas se lee todo (hasta 10.000 canciones por playlist).
import { ApiError, getItemsDePlaylist, type Artist, type Paging, type PlaylistItem, type PlaylistLite, type Track } from './api';
import {
  aLaVez, cuantasTiene, DESDE_SPOTIFY, esCancion, esPlaylistMia, misPlaylists, type ArtistaCuenta,
} from './biblioteca';
import { conGeneros } from './generos';
import { leerGuardado, ponerGuardado } from './history';
import { fresco, guardado } from './store';

const REFRESCO = 30 * 60_000;

export interface Anadida {
  t: Track;
  /** Cuándo la añadiste (null si Spotify no lo sabe: las playlists muy viejas dicen «1970»). */
  ms: number | null;
  pl: { id: string; nombre: string };
}
export interface Anadidas {
  items: Anadida[];
  /** Playlists en las que se ha mirado (tuyas y colaborativas) y en cuántas no se pudo. */
  playlists: number;
  fallidas: number;
  /** Alguna playlist se quedó a medias (tope de 1000 o una página que no llegó). */
  aMedias: boolean;
}


/** Si la añadiste tú: lo dice `added_by`; si no viene, se da por tuya cuando la playlist es tuya. */
export function soloLasMias(p: Pick<PlaylistLite, 'owner'>, items: PlaylistItem[], yo: string, pl: Anadida['pl']): Anadida[] {
  const mia = esPlaylistMia(p, yo), out: Anadida[] = [];
  for (const x of items) {
    const t = x.item ?? x.track ?? null;
    if (!esCancion(t)) continue;
    const quien = x.added_by?.id;
    if (quien ? quien !== yo : !mia) continue;
    const ms = Date.parse(x.added_at ?? '');
    out.push({ t, ms: Number.isFinite(ms) && ms >= DESDE_SPOTIFY ? ms : null, pl });
  }
  return out;
}

const PAGINA = 50, MAX_POR_PLAYLIST = 10_000, A_LA_VEZ = 6;

// Lo leído se guarda en el navegador por playlist, con su `snapshot_id`: si la playlist no ha cambiado, no se
// vuelve a pedir. Se guarda solo lo que se usa de cada canción. En IndexedDB: en localStorage no cabía con muchas
// playlists y entonces se volvían a pedir todas (60 peticiones) en cada carga.
const CLAVE = (yo: string) => `ss.anadidas.${yo}`, CLAVE_IDB = (yo: string) => `anadidas:${yo}`;
type Guardadas = Record<string, { s: string; xs: Anadida[] }>;
const recortar = (t: Track): Track => ({
  id: t.id, name: t.name, duration_ms: t.duration_ms, explicit: t.explicit, external_urls: t.external_urls,
  artists: (t.artists ?? []).map((a) => ({ id: a.id, name: a.name, external_urls: a.external_urls })),
  album: { name: t.album?.name ?? '', images: (t.album?.images ?? []).slice(-2), release_date: t.album?.release_date },
});
async function leerGuardadas(yo: string): Promise<Guardadas> {
  let g: Guardadas | undefined;
  try { g = await leerGuardado<Guardadas>(CLAVE_IDB(yo)); } catch { /* sin IndexedDB */ }
  if (g) return g;
  try { return JSON.parse(localStorage.getItem(CLAVE(yo)) ?? '{}') as Guardadas; } catch { return {}; }
}
async function guardar(yo: string, g: Guardadas) {
  try { await ponerGuardado(CLAVE_IDB(yo), g); localStorage.removeItem(CLAVE(yo)); } catch {
    try { localStorage.setItem(CLAVE(yo), JSON.stringify(g)); } catch { /* sin sitio: la próxima vez se vuelve a pedir */ }
  }
}

/** `alAvanzar(leidas, total)`: cuántas playlists van leídas, para decirlo mientras carga. */
export const misAnadidas = (yo: string, alAvanzar?: (hechas: number, de: number) => void) => fresco(`an-${yo}`, REFRESCO, async (): Promise<Anadidas> => {
  const l = await misPlaylists();
  const pls = l.items.filter((p) => esPlaylistMia(p, yo) || p.collaborative);
  const viejas = await leerGuardadas(yo), nuevas: Guardadas = {};
  const porPl = new Map<string, Anadida[]>();
  const pendientes: PlaylistLite[] = [];
  for (const p of pls) {
    const v = viejas[p.id];
    if (v && p.snapshot_id && v.s === p.snapshot_id) { porPl.set(p.id, v.xs); nuevas[p.id] = v; } else pendientes.push(p);
  }
  let fallidas = 0, aMedias = l.fallo, hechas = pls.length - pendientes.length;
  alAvanzar?.(hechas, pls.length);
  // Todas las páginas de todas las playlists que faltan, seis a la vez (no una playlist detrás de otra).
  // Se pide por posición, no siguiendo `next`: así una página que falla no deja fuera las de después (las más nuevas).
  const paginas = new Map<string, { p: PlaylistLite; faltan: number; items: PlaylistItem[][]; fallo: boolean }>();
  const trabajos: { id: string; off: number }[] = [];
  for (const p of pendientes) {
    if (cuantasTiene(p) === 0) {
      porPl.set(p.id, []);
      if (p.snapshot_id) nuevas[p.id] = { s: p.snapshot_id, xs: [] };
      hechas++;
      continue;
    }
    const total = Math.min(cuantasTiene(p) ?? PAGINA, MAX_POR_PLAYLIST);
    if (total < (cuantasTiene(p) ?? 0)) aMedias = true;
    const offs = [];
    for (let o = 0; o < Math.max(total, 1); o += PAGINA) offs.push(o);
    paginas.set(p.id, { p, faltan: offs.length, items: [], fallo: false });
    trabajos.push(...offs.map((off) => ({ id: p.id, off })));
  }
  const acabar = (id: string) => {
    const x = paginas.get(id)!;
    const xs = soloLasMias(x.p, x.items.flat(), yo, { id: x.p.id, nombre: x.p.name }).map((a) => ({ ...a, t: recortar(a.t) }));
    porPl.set(id, xs);
    if (x.fallo) fallidas++;
    else if (x.p.snapshot_id) nuevas[id] = { s: x.p.snapshot_id, xs };
    alAvanzar?.(++hechas, pls.length);
  };
  await aLaVez(trabajos, A_LA_VEZ, async ({ id, off }) => {
    const x = paginas.get(id)!;
    try {
      const pag = await getItemsDePlaylist(id, off);
      x.items[off / PAGINA] = pag?.items ?? [];
      // Si `total` venía corto (o no venía) y hay más, se piden también.
      const total = Math.min(pag?.total ?? 0, MAX_POR_PLAYLIST);
      if (off === 0 && total > PAGINA && x.faltan === 1) {
        const mas = [];
        for (let o = PAGINA; o < total; o += PAGINA) mas.push({ id, off: o });
        x.faltan += mas.length;
        trabajos.push(...mas);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw e;
      x.fallo = true;
    }
    if (--x.faltan === 0) acabar(id);
  });
  if (pendientes.length && fallidas === pendientes.length && !porPl.size) throw new ApiError(0, 'Sin conexión');
  void guardar(yo, nuevas);
  return { items: pls.flatMap((p) => porPl.get(p.id) ?? []), playlists: pls.length, fallidas, aMedias };
});

// ---- Lo que cuentan ----
const claveCancion = (t: Track) => t.id ?? `${t.name}|${t.artists.map((a) => a.name).join(',')}`;

/** Las últimas `n` meses (este incluido), con cuántas añadiste en cada uno. */
export function porMes(xs: Anadida[], hoy = new Date(), n = 12): { anio: number; mes: number; n: number }[] {
  const out = Array.from({ length: n }, (_, i) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - (n - 1 - i), 1);
    return { anio: d.getFullYear(), mes: d.getMonth(), n: 0 };
  });
  for (const x of xs) {
    if (x.ms === null) continue;
    const d = new Date(x.ms);
    const k = out.find((o) => o.anio === d.getFullYear() && o.mes === d.getMonth());
    if (k) k.n++;
  }
  return out;
}

/** Las canciones que has metido en más de una playlist, de la que más a la que menos. */
export function repetidas(xs: Anadida[], cuantas = 5): { t: Track; pls: Anadida['pl'][] }[] {
  const m = new Map<string, { t: Track; pls: Map<string, Anadida['pl']>; primero: number }>();
  xs.forEach((x, i) => {
    const k = claveCancion(x.t), y = m.get(k);
    if (y) { if (!y.pls.has(x.pl.id)) y.pls.set(x.pl.id, x.pl); }
    else m.set(k, { t: x.t, pls: new Map([[x.pl.id, x.pl]]), primero: i });
  });
  return [...m.values()].filter((x) => x.pls.size > 1).sort((a, b) => b.pls.size - a.pls.size || a.primero - b.primero)
    .slice(0, cuantas).map((x) => ({ t: x.t, pls: [...x.pls.values()] }));
}

/** Cada canción una sola vez, aunque esté en varias playlists (la primera vez que sale). */
export function cancionesDistintas(xs: Anadida[]): Track[] {
  const m = new Map<string, Track>();
  for (const x of xs) { const k = claveCancion(x.t); if (!m.has(k)) m.set(k, x.t); }
  return [...m.values()];
}

export const distintas = (xs: Anadida[]) => new Set(xs.map((x) => claveCancion(x.t))).size;
export const artistasDistintos = (xs: Anadida[]) => new Set(xs.flatMap((x) => x.t.artists.map((a) => a.id ?? a.name))).size;

/** Lo último que añadiste, de lo más nuevo a lo más viejo (sin las que no tienen fecha). */
export const ultimas = (xs: Anadida[], n = 5) => xs.filter((x) => x.ms !== null).sort((a, b) => b.ms! - a.ms!).slice(0, n);

/** Las playlists en las que más añades. */
export function dondeMas(xs: Anadida[], cuantas = 5): { id: string; nombre: string; n: number }[] {
  const m = new Map<string, { id: string; nombre: string; n: number }>();
  for (const x of xs) {
    const y = m.get(x.pl.id);
    if (y) y.n++;
    else m.set(x.pl.id, { ...x.pl, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, cuantas);
}

/**
 * Tus géneros: los de los artistas a los que más añades (los 20 primeros), cada uno con lo que pesa su artista.
 * Spotify puede no dar géneros (null si ninguno trae): entonces no se inventan.
 */
export async function generos(top: ArtistaCuenta[], cuantos = 5): Promise<{ nombre: string; n: number }[] | null> {
  // Spotify ya no da géneros a las apps en modo desarrollo: en vez de pedir cada artista (20 peticiones que solo
  // traían géneros vacíos), salen directamente de MusicBrainz (src/generos.ts), con lo guardado al momento.
  // Si Spotify sí da géneros (apps con más permisos), se aprovechan los de tus tops, que ya están pedidos.
  const deTops = new Map<string, string[]>();
  for (const r of ['short_term', 'medium_term', 'long_term']) {
    const d = await guardado<Paging<Artist> | null>(`ta-${r}`)?.catch(() => null);
    for (const a of d?.items ?? []) if (a.genres?.length) deTops.set(a.id, a.genres);
  }
  const arts = top.filter((a): a is ArtistaCuenta & { id: string } => !!a.id)
    .map((a) => ({ id: a.id, name: a.nombre, genres: [...(deTops.get(a.id) ?? [])], external_urls: { spotify: a.url ?? '' } }));
  await conGeneros(arts);
  const peso = new Map(top.map((a) => [a.id, a.n]));
  const m = new Map<string, number>();
  let alguno = false;
  for (const x of arts) for (const g of x.genres) { alguno = true; m.set(g, (m.get(g) ?? 0) + (peso.get(x.id) ?? 1)); }
  if (!alguno) return null;
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, cuantos).map(([nombre, n]) => ({ nombre, n }));
}

