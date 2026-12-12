// Géneros de MusicBrainz para los artistas que Spotify trae sin géneros (a las apps nuevas ya no se los da).
// MusicBrainz es libre (datos CC0), no pide clave y deja pedir desde el navegador. Por cada tanda de hasta 50
// artistas: 1) sus enlaces de Spotify → ids de MusicBrainz, 2) una búsqueda con todos esos ids, que trae sus
// etiquetas, y de ellas se quedan solo las que están en la lista oficial de géneros (fuera «female vocals»,
// «spanish»…). Pide como mucho una vez por segundo, como pide MusicBrainz.
// Nunca se espera a MusicBrainz para pintar: lo guardado (en IndexedDB) se pone al momento y lo que falta se pide
// por detrás; cuando llega, se avisa con el evento «generos» en window y cada pantalla repinta sus géneros.
import type { Artist } from './api';
import { leerGuardado, ponerGuardado } from './history';

const MB = 'https://musicbrainz.org/ws/2';
const CLAVE = 'generos:v1', CLAVE_LISTA = 'mbgeneros:v1', VIEJA = 'ss.generos.v1', VIEJA_LISTA = 'ss.mbgeneros.v1';
const DIA = 864e5, VALE = 30 * DIA, VALE_VACIO = 7 * DIA;

type Guardado = Record<string, { t: number; g: string[] }>;

let cache: Guardado = {};
let lista: { t: number; l: string[] } | null = null;
/** Lo guardado, leído una vez al arrancar (y lo de localStorage de antes, pasado a IndexedDB). */
const cargado: Promise<void> = (async () => {
  try {
    cache = (await leerGuardado<Guardado>(CLAVE)) ?? {};
    lista = (await leerGuardado<{ t: number; l: string[] }>(CLAVE_LISTA)) ?? null;
  } catch { /* sin IndexedDB: se queda en memoria */ }
  try {
    const v = localStorage.getItem(VIEJA);
    if (v) { cache = { ...JSON.parse(v) as Guardado, ...cache }; localStorage.removeItem(VIEJA); guardarCache(); }
    localStorage.removeItem(VIEJA_LISTA);
  } catch { /* nada que pasar */ }
})();
let guardando = 0;
function guardarCache() {
  clearTimeout(guardando);
  guardando = window.setTimeout(() => { void ponerGuardado(CLAVE, cache).catch(() => undefined); }, 200);
}

const vigente = (id: string) => {
  const c = cache[id];
  return c && Date.now() - c.t < (c.g.length ? VALE : VALE_VACIO) ? c : null;
};

// Una petición cada 1,1 s como mucho, en fila. Un 503 (MusicBrainz limitando) se reintenta una vez, más tarde.
let turno = Promise.resolve(), ultima = 0;
function pedir(url: string, reintento = false): Promise<Response> {
  const p = turno.then(async () => {
    const falta = ultima + 1100 - Date.now();
    if (falta > 0) await new Promise((r) => setTimeout(r, falta));
    ultima = Date.now();
    return fetch(url, { headers: { Accept: 'application/json' } });
  });
  turno = p.then(() => undefined, () => undefined);
  return p.then((res) => {
    if (res.status === 503 && !reintento) { ultima = Date.now() + 2000; return pedir(url, true); }
    if (!res.ok && res.status !== 404) throw new Error(`MusicBrainz respondió ${res.status}`);
    return res;
  });
}

let pidiendoLista: Promise<Set<string>> | null = null;
function listaGeneros(): Promise<Set<string>> {
  if (lista && Date.now() - lista.t < VALE) return Promise.resolve(new Set(lista.l));
  pidiendoLista ??= pedir(`${MB}/genre/all?fmt=txt`).then((r) => r.text()).then((t) => {
    const l = t.split('\n').map((x) => x.trim()).filter(Boolean);
    lista = { t: Date.now(), l };
    void ponerGuardado(CLAVE_LISTA, lista).catch(() => undefined);
    return new Set(l);
  }).catch((e) => { pidiendoLista = null; throw e; });
  return pidiendoLista;
}
interface Etiqueta { name: string; count: number }

/** Busca en MusicBrainz los géneros de unos ids de Spotify (como mucho 50) y los deja en la caché. */
async function tanda(ids: string[]) {
  const res = (id: string) => `https://open.spotify.com/artist/${id}`;
  const r = await pedir(`${MB}/url?${ids.map((id) => `resource=${encodeURIComponent(res(id))}`).join('&')}&inc=artist-rels&fmt=json`);
  const j = (r.status === 404 ? {} : await r.json()) as { urls?: Enlace[] } & Enlace; // 404: ninguno está
  type Enlace = { resource?: string; relations?: { artist?: { id: string } }[] };
  const deSpotify = new Map<string, string>(); // id de MusicBrainz → id de Spotify
  for (const u of j.urls ?? (j.resource ? [j] : [])) {
    const sp = u.resource?.split('/artist/')[1]?.split(/[/?]/)[0];
    const mb = u.relations?.find((x) => x.artist)?.artist?.id;
    if (sp && mb && !deSpotify.has(mb)) deSpotify.set(mb, sp);
  }
  const ahora = Date.now(), generos = new Map<string, string[]>();
  if (deSpotify.size) {
    const validos = await listaGeneros();
    const q = [...deSpotify.keys()].map((id) => `arid:${id}`).join(' OR ');
    const b = (await (await pedir(`${MB}/artist?fmt=json&limit=100&query=${encodeURIComponent(q)}`)).json()) as { artists?: { id: string; tags?: Etiqueta[] }[] };
    for (const a of b.artists ?? []) {
      const sp = deSpotify.get(a.id);
      if (!sp) continue;
      const g = (a.tags ?? []).filter((t) => t.count > 0 && validos.has(t.name)).sort((x, y) => y.count - x.count).slice(0, 4).map((t) => t.name);
      generos.set(sp, g);
    }
  }
  // Los que no están en MusicBrainz quedan vacíos (se vuelve a mirar en una semana).
  for (const id of ids) cache[id] = { t: ahora, g: generos.get(id) ?? [] };
  guardarCache();
}

// Los ids que se piden casi a la vez van juntos en tandas de 50.
const enCamino = new Map<string, Promise<void>>();
let cola: string[] = [], soltar: Promise<void> | null = null, caidoHasta = 0;
function encargar(id: string): Promise<void> {
  const ya = enCamino.get(id);
  if (ya) return ya;
  cola.push(id);
  soltar ??= new Promise<void>((r) => setTimeout(r, 30)).then(async () => {
    const ids = cola; cola = []; soltar = null;
    for (let i = 0; i < ids.length; i += 50) {
      const t = ids.slice(i, i + 50);
      await tanda(t).catch(() => { for (const x of t) enCamino.delete(x); caidoHasta = Date.now() + 5 * 60e3; });
    }
  });
  const p = soltar;
  enCamino.set(id, p);
  return p;
}

/** Copia los géneros guardados en los artistas que no traen ninguno. Devuelve si alguno sigue sin mirar. */
function aplicar(xs: Artist[]): boolean {
  let faltan = false;
  for (const a of xs) {
    if (a.genres?.length || !a.id) continue;
    const c = vigente(a.id);
    if (c) { if (c.g.length) a.genres = c.g; } else faltan = true;
  }
  return faltan;
}

/** Las listas que esperan géneros: se rellenan (en el mismo objeto) cuando llegan. */
const esperando = new Set<Artist[]>();
let avisar = 0;

/**
 * Rellena (en el mismo objeto) los géneros de los artistas que Spotify da sin ninguno, con lo guardado. No espera a
 * MusicBrainz: lo que falta se pide por detrás y, al llegar, se copia en estos mismos objetos y se lanza «generos».
 */
export async function conGeneros<T extends Artist>(xs: T[]): Promise<T[]> {
  await cargado;
  if (!aplicar(xs) || Date.now() < caidoHasta) return xs;
  esperando.add(xs);
  const ps = xs.filter((a) => a.id && !a.genres?.length && !vigente(a.id)).map((a) => encargar(a.id));
  void Promise.allSettled(ps).then(() => {
    esperando.delete(xs);
    aplicar(xs);
    // Varias tandas casi a la vez: un solo aviso.
    clearTimeout(avisar);
    avisar = window.setTimeout(() => dispatchEvent(new Event('generos')), 50);
  });
  return xs;
}

/** Si aún se están buscando géneros (para decir «buscando…» en vez de «no hay»). */
export const buscandoGeneros = () => esperando.size > 0;

/** Llama a `fn` cada vez que lleguen géneros nuevos mientras `el` siga en la página. */
export function alLlegarGeneros(el: Element, fn: () => void) {
  const h = () => { if (!el.isConnected) removeEventListener('generos', h); else fn(); };
  addEventListener('generos', h);
}

/**
 * Los géneros de unos artistas (por id de Spotify), esperando a MusicBrainz como mucho `ms`. Para lo que no se puede
 * pintar a medias, como la tarjeta de compatibilidad: si una tarjeta va sin géneros, la cifra sale otra.
 */
export async function generosDe(ids: string[], ms = 12000): Promise<Map<string, string[]>> {
  await cargado;
  const faltan = [...new Set(ids.filter((id) => id && !vigente(id)))];
  if (faltan.length && Date.now() >= caidoHasta) {
    await Promise.race([Promise.allSettled(faltan.map(encargar)), new Promise((r) => setTimeout(r, ms))]);
  }
  const m = new Map<string, string[]>();
  for (const id of ids) { const c = vigente(id); if (c?.g.length) m.set(id, c.g); }
  return m;
}
