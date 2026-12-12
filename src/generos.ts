// Géneros de MusicBrainz para los artistas que Spotify trae sin géneros (a las apps nuevas ya no se los da).
// MusicBrainz es libre (datos CC0), no pide clave y deja pedir desde el navegador. Por cada tanda de hasta 50
// artistas: 1) sus enlaces de Spotify → ids de MusicBrainz, 2) una búsqueda con todos esos ids, que trae sus
// etiquetas, y de ellas se quedan solo las que están en la lista oficial de géneros (fuera «female vocals»,
// «spanish»…). Pide como mucho una vez por segundo, como pide MusicBrainz, y todo se guarda en localStorage.
import type { Artist } from './api';

const MB = 'https://musicbrainz.org/ws/2';
const CLAVE = 'ss.generos.v1', CLAVE_LISTA = 'ss.mbgeneros.v1';
const DIA = 864e5, VALE = 30 * DIA, VALE_VACIO = 7 * DIA;
/** Lo más que se espera a MusicBrainz antes de pintar sin géneros (lo que llegue después queda para la próxima). */
const ESPERA_MAX = 6000;

type Guardado = Record<string, { t: number; g: string[] }>;

const leer = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const guardar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* lleno: da igual */ } };

const cache: Guardado = leer<Guardado>(CLAVE) ?? {};
const vigente = (id: string) => {
  const c = cache[id];
  return c && Date.now() - c.t < (c.g.length ? VALE : VALE_VACIO) ? c : null;
};

// Una petición cada 1,1 s como mucho, en fila.
let turno = Promise.resolve(), ultima = 0;
function pedir(url: string): Promise<Response> {
  const p = turno.then(async () => {
    const falta = ultima + 1100 - Date.now();
    if (falta > 0) await new Promise((r) => setTimeout(r, falta));
    ultima = Date.now();
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok && res.status !== 404) throw new Error(`MusicBrainz respondió ${res.status}`);
    return res;
  });
  turno = p.then(() => undefined, () => undefined);
  return p;
}

let lista: Promise<Set<string>> | null = null;
function listaGeneros(): Promise<Set<string>> {
  const g = leer<{ t: number; l: string[] }>(CLAVE_LISTA);
  if (g && Date.now() - g.t < VALE) return Promise.resolve(new Set(g.l));
  lista ??= pedir(`${MB}/genre/all?fmt=txt`).then((r) => r.text()).then((t) => {
    const l = t.split('\n').map((x) => x.trim()).filter(Boolean);
    guardar(CLAVE_LISTA, { t: Date.now(), l });
    return new Set(l);
  }).catch((e) => { lista = null; throw e; });
  return lista;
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
  guardar(CLAVE, cache);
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

/**
 * Rellena (en el mismo objeto) los géneros de los artistas que Spotify da sin ninguno. Espera como mucho unos
 * segundos: si MusicBrainz tarda o falla, sigue sin géneros y lo que llegue sirve para la próxima vez.
 */
export async function conGeneros<T extends Artist>(xs: T[]): Promise<T[]> {
  if (!aplicar(xs) || Date.now() < caidoHasta) return xs;
  const ps = xs.filter((a) => a.id && !a.genres?.length && !vigente(a.id)).map((a) => encargar(a.id));
  await Promise.race([Promise.allSettled(ps), new Promise((r) => setTimeout(r, ESPERA_MAX))]);
  aplicar(xs);
  return xs;
}
