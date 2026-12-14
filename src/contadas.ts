// Las veces y los minutos contados por la app: Spotify solo da el orden de tus tops, sin cifras. Salen del diario de
// escuchas (lo que la app apunta al abrirla y lo que la nube apunta cada hora), así que cuentan desde el día en que
// vinculaste la cuenta, no desde siempre. Artistas y Canciones los ponen junto a cada puesto del top de Spotify.
import { cargarDiario, versionDiario } from './diario';
import { UMBRAL, type Apunte } from './history';
import { num } from './graficos';
import { state } from './store';
import { esc, icon } from './ui';

export interface Cuenta { veces: number; ms: number }
export interface Contadas {
  /** Cuándo empezó la primera escucha del diario (ms), o null si aún no hay ninguna. */
  desde: number | null;
  /** Escuchas de 30 s o más y minutos de todo el diario. */
  total: Cuenta;
  /** Por nombre de artista en minúsculas (los que colaboran también suman). */
  artistas: Map<string, Cuenta & { nombre: string }>;
  /** Por id de canción. */
  porId: Map<string, Cuenta>;
  /** Por «canción|artista» en minúsculas, para cuando Spotify da otro id a la misma canción. */
  porNombre: Map<string, Cuenta & { n: string; a: string; id: string }>;
}

const bajo = (s: string) => s.trim().toLocaleLowerCase('es');
export const claveCancion = (nombre: string, artista: string) => `${bajo(nombre)}|${bajo(artista)}`;

/** Cuenta el diario: cada escucha dura lo que la canción o, si la siguiente empezó antes, hasta entonces (como el Historial). */
export function contar(apuntes: Apunte[]): Contadas {
  const r: Contadas = { desde: null, total: { veces: 0, ms: 0 }, artistas: new Map(), porId: new Map(), porNombre: new Map() };
  const sumar = <T extends Cuenta>(m: Map<string, T>, k: string, ms: number, nuevo: () => T) => {
    let x = m.get(k);
    if (!x) m.set(k, (x = nuevo()));
    x.ms += ms;
    if (ms >= UMBRAL) x.veces++;
  };
  apuntes.forEach((x, i) => {
    const ms = x.m ?? Math.max(0, Math.min(x.d, i ? x.f - apuntes[i - 1].f : Infinity));
    r.desde ??= x.f - ms;
    r.total.ms += ms;
    if (ms >= UMBRAL) r.total.veces++;
    for (const a of new Set([x.a, ...(x.o ?? [])].map((n) => n.trim()).filter(Boolean))) {
      sumar(r.artistas, bajo(a), ms, () => ({ veces: 0, ms: 0, nombre: a }));
    }
    if (x.id) sumar(r.porId, x.id, ms, () => ({ veces: 0, ms: 0 }));
    sumar(r.porNombre, claveCancion(x.n, x.a), ms, () => ({ veces: 0, ms: 0, n: x.n, a: x.a, id: x.id }));
  });
  return r;
}

const cuentaActual = () => state.user?.account_id || state.user?.id || '';
let guardadas: { cuenta: string; version: number; p: Promise<Contadas> } | null = null;

/** Lo contado de la cuenta con la que has entrado. Se vuelve a leer solo si el diario ha apuntado algo. */
export function contadas(): Promise<Contadas> {
  const cuenta = cuentaActual(), version = versionDiario();
  if (guardadas?.cuenta === cuenta && guardadas.version === version) return guardadas.p;
  const p = (cuenta ? cargarDiario(cuenta) : Promise.resolve([])).catch(() => [] as Apunte[]).then(contar);
  guardadas = { cuenta, version, p };
  return p;
}

/** «12 de diciembre de 2026». */
export const fechaDesde = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

/** «3 veces · 9 min», o «Sin escuchas aún» si no está en el diario. */
export function textoCuenta(c: Cuenta | undefined, corto = false): string {
  if (!c || (!c.veces && c.ms < 60_000)) return corto ? 'Sin contar aún' : 'Aún no ha sonado desde que vinculaste';
  const min = c.ms / 60_000, m = min < 1 ? '<1 min' : `${num(min)} min`;
  return `${num(c.veces)} ${c.veces === 1 ? 'vez' : 'veces'} · ${m}`;
}

// ---- Las marcas que se rellenan solas ----
// Cada puesto pinta un hueco `<span class="cont" data-ca="artista">` o `data-cid/data-cn` (canción); `rellenar`
// les pone la cifra cuando el diario está leído, y otra vez cada vez que apunta algo nuevo.

export const huecoArtista = (nombre: string, largo = false) => `<span class="cont${largo ? ' cont-largo' : ''}" data-ca="${esc(bajo(nombre))}"></span>`;
export const huecoCancion = (id: string | null | undefined, nombre: string, artista: string, largo = false) =>
  `<span class="cont${largo ? ' cont-largo' : ''}" data-cid="${esc(id ?? '')}" data-cn="${esc(claveCancion(nombre, artista))}"></span>`;

/** La canción, por id o (si Spotify le dio otro) por nombre y artista. */
export const deCancion = (c: Contadas, id: string, clave: string) => c.porId.get(id) ?? c.porNombre.get(clave);

/** Pone las cifras en los huecos de `raiz` y el «desde el…» en `[data-cont-desde]`. */
export async function rellenar(raiz: HTMLElement) {
  const c = await contadas();
  if (!raiz.isConnected) return;
  for (const el of raiz.querySelectorAll<HTMLElement>('.cont')) {
    const x = el.dataset.ca !== undefined ? c.artistas.get(el.dataset.ca) : deCancion(c, el.dataset.cid ?? '', el.dataset.cn ?? '');
    const corto = !el.classList.contains('cont-largo');
    el.innerHTML = c.desde === null ? '' : `${icon('clock')}${esc(textoCuenta(x, corto))}`;
    el.classList.toggle('cont-cero', !x || !x.veces);
    el.title = c.desde === null ? '' : `Contado por la app desde el ${fechaDesde(c.desde)}`;
  }
  for (const el of raiz.querySelectorAll<HTMLElement>('[data-cont-desde]')) {
    el.innerHTML = c.desde === null
      ? `${icon('clock')}<span>La app aún no ha apuntado ninguna escucha. En cuanto suene algo, aquí verás cuántas veces y cuántos minutos.</span>`
      : `${icon('clock')}<span>Veces y minutos <strong>contados por la app desde el ${fechaDesde(c.desde)}</strong>, cuando vinculaste tu cuenta. Spotify solo da el orden de tu top, sin cifras.</span>`;
    el.hidden = false;
  }
}

/** Vuelve a rellenar mientras la vista siga puesta, cada vez que el diario apunta algo (abriendo la app o desde la nube). */
export function seguirRellenando(raiz: HTMLElement, tambien?: () => void) {
  const al = () => { if (!raiz.isConnected) { removeEventListener('diario', al); return; } void rellenar(raiz); tambien?.(); };
  addEventListener('diario', al);
}

/**
 * Tu ranking contado por la app, sin depender del top de Spotify: artistas por minutos o canciones por veces.
 * `cont` recibe las barras y `sub` la frase de debajo del título.
 */
export async function pintarRanking(cont: HTMLElement, sub: HTMLElement, tipo: 'artistas' | 'canciones', cuantas = 15) {
  const c = await contadas();
  if (!cont.isConnected) return;
  cont.removeAttribute('aria-busy');
  if (c.desde === null) {
    sub.textContent = 'Lo que la app cuenta desde que vinculaste tu cuenta.';
    cont.innerHTML = '<p class="vacio">La app aún no ha apuntado ninguna escucha. Pon algo en Spotify y vuelve en un rato.</p>';
    return;
  }
  const desde = fechaDesde(c.desde);
  const total = `${num(c.total.veces)} ${c.total.veces === 1 ? 'escucha' : 'escuchas'} y ${num(c.total.ms / 60_000)} min en total`;
  const filas = tipo === 'artistas'
    ? [...c.artistas.values()].sort((x, y) => y.ms - x.ms || y.veces - x.veces).slice(0, cuantas)
      .map((x) => ({ nombre: x.nombre, por: '', url: '', veces: x.veces, ms: x.ms, valor: x.ms }))
    : [...c.porNombre.values()].filter((x) => x.veces > 0).sort((x, y) => y.veces - x.veces || y.ms - x.ms).slice(0, cuantas)
      .map((x) => ({ nombre: x.n, por: x.a, url: x.id ? `https://open.spotify.com/track/${encodeURIComponent(x.id)}` : '', veces: x.veces, ms: x.ms, valor: x.veces }));
  sub.textContent = `${tipo === 'artistas' ? 'Por minutos' : 'Por veces'}, desde el ${desde}, cuando vinculaste tu cuenta: ${total}.`;
  const max = Math.max(1, ...filas.map((x) => x.valor));
  cont.innerHTML = filas.length
    ? `<ol class="cont-rank">${filas.map((x, i) => {
      const nm = x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nombre)}</a>` : esc(x.nombre);
      return `<li><span class="n">${i + 1}</span><span class="q"><b title="${esc(x.nombre)}">${nm}</b>${x.por ? `<span class="by">${esc(x.por)}</span>` : ''}<i style="width:${((x.valor / max) * 100).toFixed(1)}%" aria-hidden="true"></i></span><span class="v">${esc(textoCuenta(x))}</span></li>`;
    }).join('')}</ol>`
    : '<p class="vacio">Aún nada ha sonado 30 segundos o más desde que vinculaste.</p>';
}
