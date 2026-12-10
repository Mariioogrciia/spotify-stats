// Lo que añades a tus playlists: cada canción que metiste tú en una playlist tuya (o en una colaborativa), con cuándo.
// Para quien no usa el corazón y guarda la música en playlists. Spotify da `added_at` y `added_by` de cada canción
// solo en las playlists propias y colaborativas: de esas se lee todo (como mucho 1000 canciones por playlist).
import { ApiError, getArtist, type PlaylistItem, type PlaylistLite, type Track } from './api';
import {
  aLaVez, DESDE_SPOTIFY, esCancion, esPlaylistMia, misPlaylists, playlistEntera, type ArtistaCuenta,
} from './biblioteca';
import { fresco, once } from './store';

const REFRESCO = 10 * 60_000;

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

const cortar = (e: unknown) => e instanceof ApiError && (e.status === 401 || e.status === 403);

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

export const misAnadidas = (yo: string) => fresco(`an-${yo}`, REFRESCO, async (): Promise<Anadidas> => {
  const l = await misPlaylists();
  const pls = l.items.filter((p) => esPlaylistMia(p, yo) || p.collaborative);
  const porPl = new Map<string, Anadida[]>();
  let fallidas = 0, aMedias = l.fallo;
  await aLaVez(pls, 3, async (p) => {
    try {
      const d = await playlistEntera(p.id);
      if (d.fallo || d.items.length < d.total) aMedias = true;
      porPl.set(p.id, soloLasMias(d.p, d.items, yo, { id: p.id, nombre: p.name }));
    } catch (e) {
      if (cortar(e)) throw e;
      fallidas++;
    }
  });
  // Si no se pudo leer ninguna, es un fallo de verdad (red, cuota): se dice.
  if (pls.length && fallidas === pls.length) throw new ApiError(0, 'Sin conexión');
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
export function repetidas(xs: Anadida[], cuantas = 5): { t: Track; pls: string[] }[] {
  const m = new Map<string, { t: Track; pls: Set<string>; primero: number }>();
  xs.forEach((x, i) => {
    const k = claveCancion(x.t), y = m.get(k);
    if (y) y.pls.add(x.pl.nombre);
    else m.set(k, { t: x.t, pls: new Set([x.pl.nombre]), primero: i });
  });
  return [...m.values()].filter((x) => x.pls.size > 1).sort((a, b) => b.pls.size - a.pls.size || a.primero - b.primero)
    .slice(0, cuantas).map((x) => ({ t: x.t, pls: [...x.pls] }));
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
  const ids = top.map((a) => a.id).filter((id): id is string => !!id);
  const r = await Promise.allSettled(ids.map((id) => once(`ar-${id}`, () => getArtist(id))));
  const peso = new Map(top.map((a) => [a.id, a.n]));
  const m = new Map<string, number>();
  let alguno = false;
  for (const x of r) {
    if (x.status !== 'fulfilled' || !x.value) continue;
    for (const g of x.value.genres ?? []) { alguno = true; m.set(g, (m.get(g) ?? 0) + (peso.get(x.value.id) ?? 1)); }
  }
  if (!alguno) return null;
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, cuantos).map(([nombre, n]) => ({ nombre, n }));
}

