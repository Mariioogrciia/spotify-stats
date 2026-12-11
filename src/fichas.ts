// Fotos, portadas y enlaces de Spotify para lo que sale en el historial descargado, que solo trae nombres (y, en el
// ampliado, el id de cada canción). Un artista se busca en tus tops ya pedidos, por una canción suya o por su nombre
// exacto; una canción, por su id o por su título y su artista. Lo encontrado se recuerda 30 días en este navegador
// para no volver a pedirlo. Lo que no aparece enlaza a una búsqueda en Spotify y se queda sin foto: nunca se pone otra.
// Sin sesión (el Historial solo con el zip) o con la cuota de la API agotada, la portada de una canción con id se pide
// al oEmbed público de Spotify, que no necesita cuenta. Los artistas no tienen equivalente: se quedan sin foto.
import { buscar, getArtist, getTrack, type Artist, type Image, type Paging, type Track } from './api';
import { guardado, once, RANGES } from './store';

export interface Ficha { url: string; imgs?: Image[] }

const SPOTIFY = 'https://open.spotify.com/';
export const enlaceBusqueda = (q: string) => `${SPOTIFY}search/${encodeURIComponent(q)}`;
export const enlaceCancion = (nombre: string, artista: string, id?: string) =>
  id ? `${SPOTIFY}track/${id}` : enlaceBusqueda(`${nombre} ${artista}`);

/** Mismo nombre sin mirar mayúsculas («ROSALÍA» y «Rosalía»), pero sí tildes. */
const igual = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'accent' }) === 0;

// ---- Lo encontrado, recordado en este navegador ----
const CLAVE = 'escuchas-fichas', VIDA = 30 * 864e5, CUANTAS = 600;
type Recuerdo = Record<string, { u: string; i?: Image[]; at: number }>;
let recuerdo: Recuerdo | null = null;
let aGuardar = 0;

function recuerdos(): Recuerdo {
  if (recuerdo) return recuerdo;
  try { recuerdo = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Recuerdo; } catch { recuerdo = {}; }
  const ahora = Date.now();
  for (const [k, v] of Object.entries(recuerdo)) if (!(ahora - v.at < VIDA)) delete recuerdo[k];
  return recuerdo;
}

function recordar(k: string, f: Ficha) {
  const r = recuerdos();
  r[k] = { u: f.url, i: f.imgs, at: Date.now() };
  clearTimeout(aGuardar);
  aGuardar = window.setTimeout(() => {
    recuerdo = Object.fromEntries(Object.entries(r).sort((a, b) => b[1].at - a[1].at).slice(0, CUANTAS));
    try { localStorage.setItem(CLAVE, JSON.stringify(recuerdo)); } catch { /* sin sitio: se queda solo en memoria */ }
  }, 400);
}

function recordado(k: string): Ficha | null {
  const r = recuerdos()[k];
  return r ? { url: r.u, imgs: r.i } : null;
}

// ---- Como mucho cuatro peticiones a la vez: el cartel, los himnos y las curiosidades piden a la par ----
let enCurso = 0;
const esperando: (() => void)[] = [];
async function porTurno<T>(fn: () => Promise<T>): Promise<T> {
  while (enCurso >= 4) await new Promise<void>((r) => esperando.push(r));
  enCurso++;
  try { return await fn(); } finally { enCurso--; esperando.shift()?.(); }
}

const cancion = (id: string) => once(`tr-${id}`, () => porTurno(() => getTrack(id)));

// ---- El año de cada canción (el de su disco), para «La edad de tu música». No cambia: se recuerda para siempre. ----
const CLAVE_ANIOS = 'escuchas-anios';
let anios: Record<string, number> | null = null;
let aGuardarAnios = 0;
const losAnios = () => {
  if (!anios) try { anios = JSON.parse(localStorage.getItem(CLAVE_ANIOS) ?? '{}') as Record<string, number>; } catch { anios = {}; }
  return anios;
};

/** El año en que salió una canción (0 si Spotify no lo sabe); null si no se ha podido preguntar (sin sesión, cuota…). */
export function anioCancion(id: string): Promise<number | null> {
  const ya = losAnios()[id];
  if (ya !== undefined) return Promise.resolve(ya);
  return once(`anio-${id}`, async () => {
    const t = await cancion(id);
    const y = Number.parseInt(t?.album?.release_date ?? '', 10), anio = y >= 1900 && y <= 2100 ? y : 0;
    losAnios()[id] = anio;
    clearTimeout(aGuardarAnios);
    aGuardarAnios = window.setTimeout(() => { try { localStorage.setItem(CLAVE_ANIOS, JSON.stringify(losAnios())); } catch { /* sin sitio */ } }, 400);
    return anio;
  }).catch(() => null);
}

/** La portada de una canción por el oEmbed de Spotify: solo la imagen (de i.scdn.co) y su enlace. Si falla, null. */
const porOembed = (id: string) => once(`oe-${id}`, () => porTurno(async (): Promise<Ficha | null> => {
  const url = `${SPOTIFY}track/${id}`;
  const res = await fetch(`${SPOTIFY}oembed?url=${encodeURIComponent(url)}`);
  if (!res.ok) return null;
  const j = (await res.json()) as { thumbnail_url?: unknown; thumbnail_width?: unknown; thumbnail_height?: unknown };
  const src = typeof j.thumbnail_url === 'string' ? j.thumbnail_url : '';
  if (!/^https:\/\/i\.scdn\.co\//.test(src)) return null;
  const lado = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 300);
  return { url, imgs: [{ url: src, width: lado(j.thumbnail_width), height: lado(j.thumbnail_height) }] };
}).catch(() => null));
const artista = (id: string) => once(`ar-${id}`, () => porTurno(() => getArtist(id)));

async function enTusTops(nombre: string): Promise<Artist | null> {
  for (const [r] of RANGES) {
    const top = await guardado<Paging<Artist> | null>(`ta-${r}`)?.catch(() => null);
    const a = top?.items.find((x) => igual(x.name, nombre));
    if (a) return a;
  }
  return null;
}

async function porSuCancion(nombre: string, idCancion?: string): Promise<Artist | null> {
  if (!idCancion) return null;
  const a = (await cancion(idCancion))?.artists.find((x) => x.id && igual(x.name, nombre));
  return a?.id ? artista(a.id) : null;
}

async function porNombre(nombre: string): Promise<Artist | null> {
  const r = await once(`ba-${nombre.toLowerCase()}`, () => porTurno(() => buscar(nombre, 'artist')));
  return r?.artists?.items.find((x) => igual(x.name, nombre)) ?? null;
}

/** Un artista del historial. `idCancion`: una canción suya con id, si la hay (es lo más seguro para encontrarlo). */
export function fichaArtista(nombre: string, idCancion?: string): Promise<Ficha> {
  const k = `a:${nombre.toLowerCase()}`, sinEncontrar = { url: enlaceBusqueda(nombre) };
  return once(`f${k}`, async () => {
    const ya = recordado(k);
    if (ya) return ya;
    // Si su canción ya no está en Spotify (pasa con algunas retiradas), se busca por el nombre.
    const a = (await enTusTops(nombre)) ?? (await porSuCancion(nombre, idCancion).catch(() => null)) ?? (await porNombre(nombre));
    if (!a) return sinEncontrar;
    const f = { url: a.external_urls?.spotify || `${SPOTIFY}artist/${a.id}`, imgs: a.images };
    recordar(k, f);
    return f;
  }).catch(() => sinEncontrar);
}

async function buscarCancion(nombre: string, autor: string): Promise<Track | null> {
  const r = await once(`bc-${autor.toLowerCase()}|${nombre.toLowerCase()}`, () => porTurno(() => buscar(`${nombre} ${autor}`, 'track')));
  return r?.tracks?.items.find((t) => igual(t.name, nombre) && t.artists.some((a) => igual(a.name, autor))) ?? null;
}

/** Una canción del historial, por su id si lo trae o por su título y su artista. */
export function fichaCancion(nombre: string, autor: string, id?: string): Promise<Ficha> {
  const k = id ? `t:${id}` : `t:${autor.toLowerCase()}|${nombre.toLowerCase()}`;
  const sinEncontrar = { url: enlaceCancion(nombre, autor, id) };
  return once(`f${k}`, async () => {
    const ya = recordado(k);
    if (ya) return ya;
    const t = (id ? await cancion(id).catch(() => null) : null) ?? (await buscarCancion(nombre, autor).catch(() => null));
    if (!t) {
      const oe = id ? await porOembed(id) : null;
      if (oe) recordar(k, oe);
      return oe ?? sinEncontrar;
    }
    const f = { url: t.external_urls?.spotify || sinEncontrar.url, imgs: t.album?.images };
    recordar(k, f);
    return f;
  }).catch(() => sinEncontrar);
}
