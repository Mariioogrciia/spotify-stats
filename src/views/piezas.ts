// Piezas que comparten Inicio, Artistas, Canciones y Recientes: fotos, filas, esperas, avisos, el periodo,
// lo que sube y baja entre tops y las fotos de artistas que no vienen en la respuesta.
import { ApiError, getArtist, getTopArtists, getTopTracks, type Artist, type Image, type Paging, type TimeRange, type Track } from '../api';
import { apuntarTop } from '../evolucion';
import { ajustarTextos } from '../fit';
import { logoCredito } from '../paleta';
import { EN_URL, guardado, once, RANGES, state } from '../store';
import { esc, fmtClock, icon, pickImage } from '../ui';
import { avisoHtml } from './avisos';
import { esperandoNube } from '../nube';

export const FUERA = 'target="_blank" rel="noopener"';
const SPOTIFY = 'https://open.spotify.com/';
/** El enlace a Spotify de algo; si no lo trae (un archivo local), la portada de Spotify. */
export const enlace = (u?: { spotify?: string }) => u?.spotify || SPOTIFY;
export const enlaceArtista = (a: { id: string | null; external_urls?: { spotify?: string } }) =>
  a.external_urls?.spotify || (a.id ? `${SPOTIFY}artist/${a.id}` : SPOTIFY);
export const nombres = (t: Track) => t.artists.map((a) => a.name).join(', ');
export const rk = (i: number) => String(i + 1).padStart(2, '0');

// El del último mes se apunta en este navegador cada día que se pide: así se ve cómo cambia (Artistas).
export const topArtistas = (r: TimeRange) => once(`ta-${r}`, async () => {
  const d = await getTopArtists(r);
  if (r === 'short_term' && d?.items && state.user?.id) apuntarTop(state.user.id, d.items);
  return d;
});
export const topCanciones = (r: TimeRange) => once(`tt-${r}`, () => getTopTracks(r));

/** Foto o portada de Spotify; si no hay ninguna, un hueco con un icono (nunca una imagen inventada). */
/** Sin foto en Spotify: un hueco con un icono (una nota para portadas, un micro para artistas), nunca una foto inventada. */
export function foto(images: Image[] | undefined, css: number, { cls = '', alt = '', lazy = true, icono = 'note' as 'note' | 'mic' } = {}): string {
  const src = pickImage(images, css);
  // Las fotos de artistas llenan su hueco cuadrado (vienen 274×320, 136×160…); las portadas nunca se recortan.
  const clases = [cls, icono === 'mic' ? 'art' : ''].filter(Boolean).join(' ');
  return src
    ? `<img${clases ? ` class="${clases}"` : ''} src="${esc(src)}" alt="${esc(alt)}" width="${css}" height="${css}"${lazy ? ' loading="lazy"' : ''}>`
    : `<span class="sin-foto${cls ? ` ${cls}` : ''}" aria-hidden="true">${icon(icono)}</span>`;
}

export const EXPLICITA = '<span class="e"><span aria-hidden="true">E</span><span class="sr">Explícita</span></span>';

// ---- Esperas ----
export const esqueletoFilas = (n = 5) => '<li aria-hidden="true"><span class="sk sk-fila"></span></li>'.repeat(n);
export const esqueletoFotos = (n: number) => '<li aria-hidden="true"><span class="sk sk-tile"></span><span class="sk sk-cap"></span></li>'.repeat(n);
export const esqueletoHero = () => '<span class="sk sk-art" aria-hidden="true"></span><div class="hero-text" aria-hidden="true"><span class="sk sk-nm"></span><span class="sk sk-l"></span><span class="sk sk-l corta"></span><span class="sk sk-btn"></span></div>';

// ---- Avisos ----
/** Sustituye el contenido por un aviso con «Volver a probar». */
export function conAviso(cont: HTMLElement, e: unknown, reintentar: () => void, envolver = (h: string) => h) {
  cont.innerHTML = envolver(avisoHtml(e, { reintentar: true }));
  cont.querySelector('[data-action="reintentar"]')?.addEventListener('click', reintentar);
}
/** Con la sesión caducada (401) se sale; con cualquier otro fallo, se pinta el aviso. */
export function siFalla(e: unknown, alCaducar: () => void, pintarAviso: () => void) {
  if (e instanceof ApiError && e.status === 401) alCaducar();
  else pintarAviso();
}

export const credito = () =>
  `<footer class="credit">Datos de <img class="logo-credito" src="${logoCredito()}" alt="Spotify" width="96" height="26"></footer>`;

/** «De dónde salen estos datos»: una nota corta con lo que cuenta y lo que no (`puntos` lleva HTML). Plegada, es
 *  una sola línea («ⓘ De dónde sale esto ▸») que se abre para quien quiera leerla, sin empujar lo de abajo. */
export const explicacion = (titulo: string, puntos: string[], plegada = false) => {
  const lista = `<ul>${puntos.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return plegada
    ? `<details class="explica plegada"><summary>${icon('info')}<b>${esc(titulo)}</b>${icon('down', 'ico flecha')}</summary>${lista}</details>`
    : `<aside class="explica" aria-label="${esc(titulo)}">${icon('clock')}<div><b>${esc(titulo)}</b>${lista}</div></aside>`;
};

// ---- Periodo ----
export const segHtml = () => `<div class="seg" role="group" aria-label="Periodo">${RANGES.map(([r, l]) =>
  `<button type="button" data-range="${r}" aria-pressed="${r === state.range}">${l}</button>`).join('')}</div>`;

/** Al pulsar otro periodo se guarda en el estado (lo comparten las pestañas) y se llama a `alCambiar`. */
export function escucharPeriodo(vista: HTMLElement, alCambiar: () => void) {
  const seg = vista.querySelector<HTMLElement>('.seg')!;
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-range]');
    if (!b || b.dataset.range === state.range) return;
    state.range = b.dataset.range as TimeRange;
    const u = new URL(location.href);
    if (state.range === 'short_term') u.searchParams.delete('periodo'); else u.searchParams.set('periodo', EN_URL[state.range]);
    history.replaceState(history.state, '', u);
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    alCambiar();
  });
}

// ---- Lo que sube y baja ----
/** Cada top se compara con el siguiente más largo: el mes con los 6 meses y los 6 meses con el año.
 *  El año no tiene con qué: Spotify no da un periodo más largo. */
export const COMPARA: Record<TimeRange, TimeRange | null> = { short_term: 'medium_term', medium_term: 'long_term', long_term: null };
export const DE_COMPARA: Record<TimeRange, string> = { short_term: 'tus últimos 6 meses', medium_term: 'tu último año', long_term: '' };
export const FRASE_MOVIMIENTO: Record<TimeRange, string> = {
  short_term: 'Con lo que suben y bajan frente a tus últimos 6 meses.',
  medium_term: 'Con lo que suben y bajan frente a tu último año.',
  long_term: 'Tu año entero: Spotify no da un periodo más largo con el que compararlo.',
};

/** Puestos que sube (positivo) o baja (negativo); «nuevo» si no estaba en el otro top; sin nada si no hay con qué comparar. */
export type Mov = number | 'nuevo' | undefined;
/** `i`: su puesto ahora (desde 0). `j`: su puesto en el top con el que se compara (-1 si no está; undefined si no hay). */
export const movimiento = (i: number, j: number | undefined): Mov => (j === undefined ? undefined : j < 0 ? 'nuevo' : j - i);

export function mv(m: Mov): string {
  if (m === undefined) return '';
  if (m === 'nuevo') return '<span class="mv new"><span aria-hidden="true">NUEVO</span><span class="sr">Nuevo en tu top</span></span>';
  if (m > 0) return `<span class="mv up"><span aria-hidden="true">${icon('up')}${m}</span><span class="sr">Sube ${m}</span></span>`;
  if (m < 0) return `<span class="mv down"><span aria-hidden="true">${icon('dn')}${-m}</span><span class="sr">Baja ${-m}</span></span>`;
  return `<span class="mv same"><span aria-hidden="true">${icon('same')}</span><span class="sr">Igual</span></span>`;
}

/** La misma canción en dos tops: el mismo id o, si Spotify la ha reeditado, el mismo título del mismo artista. */
const mismaCancion = (a: Track, b: Track) =>
  (!!a.id && a.id === b.id) || (a.name.toLowerCase() === b.name.toLowerCase() && a.artists[0]?.name === b.artists[0]?.name);
export const puestoCancion = (t: Track, lista: Track[]) => lista.findIndex((x) => mismaCancion(t, x));
export const puestoArtista = (a: Artist, lista: Artist[]) => lista.findIndex((x) => x.id === a.id);

/** Sus puestos en los tres tops («fuera» si no está en alguno). `p`: puesto desde 0, o -1. */
export const puestos3 = (p: Record<TimeRange, number>) =>
  `<ul class="ranks3" aria-label="Sus puestos en tus tres tops">${RANGES.map(([r, l]) =>
    `<li>${l} <b>${p[r] >= 0 ? `nº ${p[r] + 1}` : 'fuera'}</b></li>`).join('')}</ul>`;

// ---- Fotos del cartel y filas ----
export type Tam = 'big' | 'small' | 'tiny';
const CSS: Record<Tam, number> = { big: 260, small: 130, tiny: 100 };

/** Una foto del cartel con su puesto, su nombre, quién la canta (canciones) y lo que se ha movido. */
export function tile(o: { url: string; imgs?: Image[]; nombre: string; por?: string; mov?: Mov; icono?: 'note' | 'mic'; extra?: string }, i: number, tam: Tam): string {
  return `<li><a href="${esc(o.url)}" ${FUERA} title="${esc(o.nombre)}">${foto(o.imgs, CSS[tam], { icono: o.icono })}<span class="cap"><span class="rk">${rk(i)}</span><span><span class="nm">${esc(o.nombre)}</span>${
    o.por ? `<span class="by">${esc(o.por)}</span>` : ''}${mv(o.mov)}${o.extra ?? ''}</span></span></a></li>`;
}

/** Una canción en fila: puesto, portada, título (el enlace), explícita, artistas, lo que se ha movido y duración. */
export const filaCancion = (t: Track, i: number, m?: Mov, extra = '') =>
  `<li><span class="n">${i + 1}</span>${foto(t.album?.images, 48)}<div><b><a href="${esc(enlace(t.external_urls))}" ${FUERA} title="${esc(t.name)}">${esc(t.name)}</a></b><span class="meta">${
    t.explicit ? EXPLICITA : ''}<span title="${esc(nombres(t))}">${esc(nombres(t))}</span></span>${extra}</div><span class="d">${mv(m)}<span>${fmtClock(t.duration_ms)}</span></span></li>`;

/**
 * Botón «Ver los 50» que enseña u oculta el resto de un top. Devuelve con qué ponerlo al día después de pintar:
 * `al(n)` lo esconde si no hay nada más que ver y, si lo hay, pone «Ver los n».
 */
export function verTodo(btn: HTMLButtonElement, resto: HTMLElement, palabra: 'los' | 'las') {
  let total = 0;
  const rotulo = () => {
    const abierto = !resto.hidden;
    btn.setAttribute('aria-expanded', String(abierto));
    btn.innerHTML = abierto ? `Ver menos ${icon('less')}` : `Ver ${palabra} ${total} ${icon('down')}`;
  };
  btn.addEventListener('click', () => {
    resto.hidden = !resto.hidden;
    rotulo();
    if (!resto.hidden) ajustarTextos(resto);
  });
  return (n: number, hayMas: boolean) => {
    total = n;
    btn.hidden = !hayMas;
    if (!hayMas) resto.hidden = true;
    rotulo();
  };
}

// ---- Fotos de artistas ----
/**
 * Las canciones traen a sus artistas sin foto. Se buscan en los tops de artistas que ya se hayan pedido (casi
 * siempre están) y los que falten, uno a uno en Spotify. Si alguno no se puede, se queda sin foto: nunca se pone otra.
 */
export async function fotosDeArtistas(ids: (string | null)[], css: number): Promise<Map<string, string>> {
  const conocidos = new Map<string, Artist>();
  const pedidos = RANGES.map(([r]) => guardado<Paging<Artist> | null>(`ta-${r}`)).filter((x) => x !== undefined);
  for (const x of await Promise.allSettled(pedidos)) {
    if (x.status === 'fulfilled') for (const a of x.value?.items ?? []) conocidos.set(a.id, a);
  }
  const faltan = [...new Set(ids.filter((id): id is string => !!id && !conocidos.has(id)))];
  for (const x of await Promise.allSettled(faltan.map((id) => once(`ar-${id}`, () => getArtist(id))))) {
    if (x.status === 'fulfilled' && x.value) conocidos.set(x.value.id, x.value);
  }
  const fotos = new Map<string, string>();
  for (const id of ids) {
    const src = id ? pickImage(conocidos.get(id)?.images, css) : '';
    if (id && src) fotos.set(id, src);
  }
  return fotos;
}

// ---- «Ver los N» dentro de una lista de cinco ----
/** El botón de la cabecera de una tarjeta que despliega el resto de su lista (las filas de más van con hidden). */
export const btnMas = (id: string, controla: string) => `<button class="sec-mas" type="button" id="${id}" aria-controls="${controla}" aria-expanded="false" hidden></button>`;
/** Deja a la vista las `cuantas` primeras filas de `ol` y pone el botón para ver las demás (si hay). */
export function masEnLista(btn: HTMLButtonElement, ol: HTMLElement, palabra: 'los' | 'las', cuantas = 5) {
  const filas = [...ol.children] as HTMLElement[];
  const iniciales = matchMedia('(max-width: 720px)').matches ? Math.min(3, cuantas) : cuantas;
  btn.hidden = filas.length <= iniciales;
  let abierto = false;
  const poner = () => {
    filas.forEach((li, i) => { li.hidden = !abierto && i >= iniciales });
    btn.setAttribute('aria-expanded', String(abierto));
    btn.textContent = abierto ? 'Ver menos' : `Ver ${palabra} ${filas.length}`;
  };
  btn.onclick = () => { abierto = !abierto; poner(); };
  poner();
}

/**
 * Un selector pequeño dentro de una tarjeta para ver una gráfica u otra en el mismo sitio (en vez de dos tarjetas
 * iguales una al lado de otra). Cada vista lleva data-vista="<clave>"; lo activa `activarSelectores`.
 */
export const selector = (etiqueta: string, vistas: [string, string][]) =>
  `<div class="seg seg-mini" role="group" aria-label="${esc(etiqueta)}" data-selector>${vistas.map(([k, l], i) =>
    `<button type="button" data-ver="${k}" aria-pressed="${i === 0}">${esc(l)}</button>`).join('')}</div>`;

/** Los selectores de una página: al pulsar, se ve lo de esa clave en su tarjeta y se esconde lo demás. */
export function activarSelectores(vista: HTMLElement) {
  vista.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-selector] button[data-ver]');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const card = b.closest('section')!, k = b.dataset.ver!;
    b.parentElement!.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    card.querySelectorAll<HTMLElement>('[data-vista]').forEach((el) => { el.hidden = el.dataset.vista !== k; });
  });
}

const esperando = new WeakSet<HTMLElement>();
/**
 * Comparar, recién abierta la app: hasta que baja la nube solo está lo de este dispositivo y «Este mes» saldría corto.
 * Mientras, la tarjeta dice que espera y se pinta al llegar (`luego`). Da true si hay que esperar.
 */
export function esperarNube(vista: HTMLElement, card: HTMLElement, luego: () => void): boolean {
  const cuenta = state.user?.account_id || state.user?.id || '';
  if (!esperandoNube(cuenta)) return false;
  const p = card.querySelector<HTMLElement>('#cmp-p'), st = card.querySelector<HTMLElement>('#cmp-stats');
  if (p) p.textContent = 'Bajando tu historial de la nube para contar todo lo de tus otros dispositivos…';
  if (st) st.innerHTML = '<span class="sk sk-l" aria-hidden="true"></span>';
  card.querySelectorAll<HTMLElement>('.cmp-l').forEach((ol) => { ol.innerHTML = ''; });
  if (esperando.has(card)) return true;
  esperando.add(card);
  const al = (e: Event) => {
    if ((e as CustomEvent<string>).detail !== cuenta) return;
    removeEventListener('nube-lista', al);
    if (card.isConnected && vista.contains(card)) luego();
  };
  addEventListener('nube-lista', al);
  return true;
}
