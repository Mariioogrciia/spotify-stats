// Las veces y los minutos contados por la app: Spotify solo da el orden de tus tops, sin cifras. Salen del diario de
// escuchas (lo que la app apunta al abrirla y lo que la nube apunta cada hora), así que cuentan desde el día en que
// vinculaste la cuenta, no desde siempre. Artistas y Canciones los ponen junto a cada puesto del top de Spotify.
import { claveNombre } from './nombre';
import { cargarDiario, versionDiario } from './diario';
import { sinApuntar, sonandoAhora } from './envivo';
import { UMBRAL, type Apunte } from './history';
import { num } from './graficos';
import { PERIODO, state } from './store';
import { esc, icon } from './ui';

export interface Cuenta { veces: number; ms: number }
export interface Contadas {
  /** Cuándo empezó la primera escucha del diario (ms): el día que vinculaste. null si aún no hay ninguna. */
  vinculo: number | null;
  /** Desde cuándo cuentan estas cifras: el día que vinculaste o, si es después, el principio del periodo. */
  desde: number | null;
  /** Si el periodo empieza después de vincular (solo se cuenta lo del periodo). */
  recortado: boolean;
  /** Escuchas de 30 s o más y minutos de lo contado. */
  total: Cuenta;
  /** Por nombre de artista en minúsculas (los que colaboran también suman). */
  artistas: Map<string, Cuenta & { nombre: string }>;
  /** Por id de canción. */
  porId: Map<string, Cuenta>;
  /** Por «canción|artista» en minúsculas, para cuando Spotify da otro id a la misma canción. */
  porNombre: Map<string, Cuenta & { n: string; a: string; id: string }>;
  /** Claves (de artista y de canción) de lo que suena ahora mismo. */
  vivo: Set<string>;
}

const bajo = claveNombre;
export const claveCancion = (nombre: string, artista: string) => `${bajo(nombre)}|${bajo(artista)}`;

/** Cuenta el diario: cada escucha dura lo que la canción o, si la siguiente empezó antes, hasta entonces (como el Historial). */
export function contar(apuntes: Apunte[], inicio = -Infinity): Contadas {
  const r: Contadas = { vinculo: null, desde: null, recortado: false, total: { veces: 0, ms: 0 }, artistas: new Map(), porId: new Map(), porNombre: new Map(), vivo: new Set() };
  const sumar = <T extends Cuenta>(m: Map<string, T>, k: string, ms: number, nuevo: () => T) => {
    let x = m.get(k);
    if (!x) m.set(k, (x = nuevo()));
    x.ms += ms;
    if (ms >= UMBRAL) x.veces++;
  };
  apuntes.forEach((x, i) => {
    const ms = x.m ?? Math.max(0, Math.min(x.d, i ? x.f - apuntes[i - 1].f : Infinity));
    r.vinculo ??= x.f - ms;
    if (x.f - ms < inicio) { r.recortado = true; return; }
    r.desde ??= r.recortado ? inicio : x.f - ms;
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
interface Leido { cuenta: string; version: number; p: Promise<Apunte[]> }
let guardadas: Leido | null = null;
let contado: { g: Leido; k: number; c: Contadas } | null = null;

// Lo que llega de la nube (las escuchas que apunta cada hora) avisa con `diario` sin pasar por apuntar(): se vuelve a leer.
addEventListener('diario', () => { guardadas = null; });

/** El principio del periodo elegido (4 semanas, 6 meses o 1 año), en ms. */
const inicioPeriodo = () => Date.now() - PERIODO[state.range].dias * 864e5;

/**
 * Lo contado de la cuenta con la que has entrado, dentro del periodo elegido (si vinculaste antes de que empiece) o
 * desde que vinculaste. El diario se vuelve a leer solo si ha apuntado algo.
 */
export function contadas(): Promise<Contadas> {
  const cuenta = cuentaActual(), version = versionDiario(), inicio = inicioPeriodo();
  if (guardadas?.cuenta !== cuenta || guardadas.version !== version) {
    guardadas = { cuenta, version, p: (cuenta ? cargarDiario(cuenta) : Promise.resolve([])).catch(() => [] as Apunte[]) };
    contado = null;
  }
  const g = guardadas;
  return g.p.then((a) => {
    // Lo del diario se cuenta una vez por periodo (el principio del periodo, redondeado a la hora); lo de ahora, siempre.
    const k = Math.floor(inicio / 36e5);
    if (contado?.g !== g || contado.k !== k) contado = { g, k, c: contar(a, inicio) };
    return conVivo(contado!.c, a, inicio);
  });
}

/** Lo contado en los últimos `dias` días, sea cual sea el periodo elegido (p. ej. para las olvidadas). */
export async function contadasUltimos(dias: number): Promise<Contadas> {
  const cuenta = cuentaActual();
  const a = cuenta ? await cargarDiario(cuenta).catch(() => [] as Apunte[]) : [];
  return contar(a, Date.now() - dias * 864e5);
}

/**
 * Suma lo que ha sonado y aún no está en el diario: la canción de ahora hasta donde va (cuenta como una vez al pasar
 * de los 30 s, igual que al apuntarse) y las que acabaron y Spotify todavía no ha dado. Como en Recientes e Historial.
 */
function conVivo(c: Contadas, apuntes: Apunte[], inicio: number): Contadas {
  const apuntadas = [{ id: '', fin: -Infinity }, ...apuntes.slice(-60).map((x) => ({ id: x.id || `${x.n}·${x.d}`, fin: x.f }))];
  const falta = sinApuntar(apuntadas).filter((o) => o.ms > 0 && o.ini + o.ms >= inicio && o.t.name && o.t.artists?.[0]?.name);
  if (!falta.length) return c;
  const r: Contadas = {
    ...c, total: { ...c.total }, artistas: new Map(c.artistas), porId: new Map(c.porId), porNombre: new Map(c.porNombre), vivo: new Set(),
  };
  const sumar = <T extends Cuenta>(m: Map<string, T>, k: string, ms: number, nuevo: () => T) => {
    const x = { ...(m.get(k) ?? nuevo()) };
    x.ms += ms;
    if (ms >= UMBRAL) x.veces++;
    m.set(k, x);
  };
  for (const o of falta) {
    const t = o.t, a0 = t.artists[0].name, kc = claveCancion(t.name, a0);
    r.desde ??= o.ini;
    r.vinculo ??= o.ini;
    r.total.ms += o.ms;
    if (o.ms >= UMBRAL) r.total.veces++;
    for (const a of new Set(t.artists.map((x) => x.name.trim()).filter(Boolean))) {
      sumar(r.artistas, bajo(a), o.ms, () => ({ veces: 0, ms: 0, nombre: a }));
      if (o.vivo) r.vivo.add(`a:${bajo(a)}`);
    }
    if (t.id) sumar(r.porId, t.id, o.ms, () => ({ veces: 0, ms: 0 }));
    sumar(r.porNombre, kc, o.ms, () => ({ veces: 0, ms: 0, n: t.name, a: a0, id: t.id ?? '' }));
    if (o.vivo) { r.vivo.add(`c:${kc}`); if (t.id) r.vivo.add(`i:${t.id}`); }
  }
  return r;
}

/** «en las últimas 4 semanas (desde el 16 de noviembre de 2026)» o «desde el 8 de diciembre de 2026, cuando vinculaste tu cuenta». */
const frasePeriodo = (c: Contadas) => (c.recortado
  ? `${PERIODO[state.range].en} (desde el ${fechaDesde(c.desde!)})`
  : `desde el ${fechaDesde(c.desde!)}, cuando vinculaste tu cuenta`);

/** «12 de diciembre de 2026». */
export const fechaDesde = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

/** «3 veces · 9 min», o «—» (corto) si no está en el diario: la app solo cuenta desde que vinculaste. */
export const SIN_CONTAR = '—';
export function textoCuenta(c: Cuenta | undefined, corto = false): string {
  if (!c || (!c.veces && c.ms < 60_000)) return corto ? SIN_CONTAR : 'Aún no ha sonado desde que vinculaste';
  const min = c.ms / 60_000, m = min < 1 ? '<1 min' : `${num(min)} min`;
  return `${num(c.veces)} ${c.veces === 1 ? 'vez' : 'veces'} · ${m}`;
}

// ---- Las marcas que se rellenan solas ----
// Cada puesto pinta un hueco `<span class="cont" data-ca="artista">` o `data-cid/data-cn` (canción); `rellenar`
// les pone la cifra cuando el diario está leído, y otra vez cada vez que apunta algo nuevo.

/**
 * Cómo se leen las cifras del top («el orden es de Spotify, las veces las cuenta la app…»): plegado en una línea,
 * como «De dónde sale esto», para que el top empiece arriba. `rellenar` pone el texto y lo enseña.
 */
export const HUECO_DESDE = `<details class="explica plegada cont-desde" data-cont-desde hidden><summary>${icon('info')}<b>Cómo leer estas cifras</b>${icon('down', 'ico flecha')}</summary><p class="cont-desde-txt"></p></details>`;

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
    const suena = el.dataset.ca !== undefined ? c.vivo.has(`a:${el.dataset.ca}`) : c.vivo.has(`i:${el.dataset.cid}`) || c.vivo.has(`c:${el.dataset.cn}`);
    const texto = textoCuenta(x, corto);
    // Sin contar (p. ej. tu nº 2 de 4 semanas que no ha sonado desde que vinculaste): un «—» discreto, sin reloj,
    // que no se lee como un error; al pasar por encima dice por qué.
    const html = c.desde === null ? '' : texto === SIN_CONTAR ? `<span aria-hidden="true">${SIN_CONTAR}</span><span class="sr">Sin contar aún</span>`
      : `${icon('clock')}${esc(texto)}${suena && sonandoAhora() ? ' <span class="cont-vivo">· sonando</span>' : ''}`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.toggle('cont-cero', !x || !x.veces);
    el.title = c.desde === null ? '' : texto === SIN_CONTAR ? `Aún no ha sonado ${frasePeriodo(c)}: la app solo cuenta lo que escuchas desde entonces` : `Contado por la app ${frasePeriodo(c)}`;
  }
  const per = PERIODO[state.range];
  for (const det of raiz.querySelectorAll<HTMLElement>('details[data-cont-desde]')) {
    const el = det.querySelector<HTMLElement>('.cont-desde-txt')!;
    const orden = `<strong>El orden</strong> es el que da Spotify para ${per.titulo.charAt(0).toLowerCase() + per.titulo.slice(1)}, sin cifras.`;
    el.innerHTML = c.desde === null
      ? `<span>${orden} Las veces y minutos los cuenta la app con lo que vaya apuntando: aún no ha apuntado ninguna escucha.</span>`
      : c.recortado
        ? `<span>${orden} <strong>Las veces y minutos</strong> los cuenta la app ${per.en}, desde el ${fechaDesde(c.desde)}.</span>`
        : `<span>${orden} <strong>Las veces y minutos</strong> los cuenta la app desde el ${fechaDesde(c.desde)}, cuando vinculaste tu cuenta${c.vinculo! >= Date.now() - PERIODO.short_term.dias * 864e5
          ? ': como es menos de lo que mira Spotify, salen iguales en 4 semanas, 6 meses y 1 año' : ''}.</span>`;
    det.hidden = false;
  }
}

/** Vuelve a rellenar mientras la vista siga puesta, cada vez que el diario apunta algo (abriendo la app o desde la nube). */
export function seguirRellenando(raiz: HTMLElement, tambien?: () => void) {
  let reloj = 0;
  // La vista se reutiliza entre páginas: `raiz` sigue conectada al ir a otra. Lo que dice si esta página sigue puesta
  // es su primer hijo (al cambiar de página se sustituye). Sin esto, al pasar por Artistas o Canciones se seguía
  // pintando en la página siguiente (su «Comparar» encima del del Historial, y un error cada 5 s en la consola).
  const ancla = raiz.firstElementChild;
  const puesta = () => !!ancla && ancla.isConnected && ancla.parentElement === raiz;
  const al = () => {
    if (!puesta()) { removeEventListener('diario', al); removeEventListener('envivo', al); clearInterval(reloj); return; }
    void rellenar(raiz); tambien?.();
    // Mientras suena algo, los minutos de esa canción y su artista van subiendo (cada 5 s basta para una cifra en minutos).
    clearInterval(reloj);
    if (sonandoAhora()) reloj = window.setInterval(() => { if (document.hidden) return; if (!puesta() || !sonandoAhora()) { al(); return; } void rellenar(raiz); tambien?.(); }, 5000);
  };
  addEventListener('diario', al);
  addEventListener('envivo', al);
  if (sonandoAhora()) al();
}

/**
 * Tu ranking contado por la app, sin depender del top de Spotify: artistas por minutos o canciones por veces.
 * `cont` recibe las barras y `sub` la frase de debajo del título.
 */
export async function pintarRanking(cont: HTMLElement | null, sub: HTMLElement | null, tipo: 'artistas' | 'canciones', cuantas = 15) {
  if (!cont || !sub) return;
  const c = await contadas();
  if (!cont.isConnected) return;
  cont.removeAttribute('aria-busy');
  if (c.desde === null) {
    sub.textContent = c.vinculo === null ? 'Lo que la app cuenta desde que vinculaste tu cuenta.' : `Nada contado ${PERIODO[state.range].en}.`;
    cont.innerHTML = '<p class="vacio">La app aún no ha apuntado ninguna escucha. Pon algo en Spotify y vuelve en un rato.</p>';
    return;
  }
  const total = `${num(c.total.veces)} ${c.total.veces === 1 ? 'escucha' : 'escuchas'} y ${num(c.total.ms / 60_000)} min en total`;
  const filas = tipo === 'artistas'
    ? [...c.artistas.values()].sort((x, y) => y.ms - x.ms || y.veces - x.veces).slice(0, cuantas)
      .map((x) => ({ nombre: x.nombre, por: '', url: '', veces: x.veces, ms: x.ms, valor: x.ms }))
    : [...c.porNombre.values()].filter((x) => x.veces > 0).sort((x, y) => y.veces - x.veces || y.ms - x.ms).slice(0, cuantas)
      .map((x) => ({ nombre: x.n, por: x.a, url: x.id ? `https://open.spotify.com/track/${encodeURIComponent(x.id)}` : '', veces: x.veces, ms: x.ms, valor: x.veces }));
  sub.textContent = `${tipo === 'artistas' ? 'Por minutos' : 'Por veces'}, ${frasePeriodo(c)}: ${total}.`;
  const max = Math.max(1, ...filas.map((x) => x.valor));
  cont.innerHTML = filas.length
    ? `<ol class="cont-rank">${filas.map((x, i) => {
      const nm = x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nombre)}</a>` : esc(x.nombre);
      return `<li><span class="n">${i + 1}</span><span class="q"><b title="${esc(x.nombre)}">${nm}</b>${x.por ? `<span class="by">${esc(x.por)}</span>` : ''}<i style="width:${((x.valor / max) * 100).toFixed(1)}%" aria-hidden="true"></i></span><span class="v">${esc(textoCuenta(x))}</span></li>`;
    }).join('')}</ol>`
    : '<p class="vacio">Aún nada ha sonado 30 segundos o más en lo que cuenta la app.</p>';
}
