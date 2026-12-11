// Biblioteca: tus playlists, tus me gusta, los artistas que sigues y tus álbumes guardados, con lo que cuentan.
// Una playlist se abre aquí mismo (#biblioteca/<id>): de las tuyas, sus canciones, quién más suena y de qué
// época son; de las de otros, Spotify solo da sus datos de fuera, y así se dice.
// Si la sesión es de antes de la Biblioteca y le faltan los permisos, se explica y se ofrece volver a entrar.
import { ApiError, type Artist, type Image, type PlaylistLite, type SavedAlbum, type SavedTrack } from '../api';
import { PERMISOS_BIBLIOTECA, tienePermiso } from '../auth';
import {
  albumesGuardados, artistasQueMas, cuantasTiene, epocas, esPlaylistMia, misPlaylists, playlistEntera, porAnioGuardado,
  primerMeGusta, primerosMeGusta, resumirPlaylist, seguidos, todosMeGusta, type ArtistaCuenta, type Epocas, type Lista,
  type PlaylistEntera,
} from '../biblioteca';
import { ajustarTextos } from '../fit';
import { cargarAnadidas, htmlAnadidas } from './anadidas';
import { barras, columnas, num, tabla } from '../graficos';
import { RANGES, state } from '../store';
import { cuantos, durText, esc, haceCuanto, icon } from '../ui';
import {
  conAviso, credito, enlace, enlaceArtista, EXPLICITA, esqueletoFilas, esqueletoFotos, esqueletoHero, filaCancion, foto,
  fotosDeArtistas, FUERA, nombres, siFalla, topArtistas, verTodo,
} from './piezas';

export interface Ctx { vista: HTMLElement; alCaducar: () => void; vigente: () => boolean }
type Ver = ReturnType<typeof verTodo>;

let turno = 0;
/** Cuántos se ven antes de «Ver los N». */
const A_LA_VISTA = { pls: 12, sig: 16, alb: 16, can: 20 };
/** El filtro de playlists elegido: se mantiene al abrir una playlist y volver. */
let filtro: 'todas' | 'mias' | 'otros' = 'todas';

export const COLORES = { marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--ink)', linea: 'var(--line)' };
const SIN_DATO = '—';
const fecha = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
export const MES = 30 * 864e5;
/** «hace 2 h», «ayer», «hace 5 días»; de hace más de un mes, la fecha («3 mar 2024»). */
export const cuandoFue = (iso: string) => {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return Date.now() - ms < MES ? haceCuanto(iso) : new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
};
const yo = () => state.user?.id ?? '';
const $ = (vista: HTMLElement, id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
/** Las descripciones de Spotify llegan con entidades y a veces con enlaces: aquí, solo el texto. */
const textoPlano = (html?: string | null) => (html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim() : '');
const duenio = (p: Pick<PlaylistLite, 'owner'>) => p.owner?.display_name || p.owner?.id || 'otra persona';

export function pintarBiblioteca(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }, sub: string) {
  const t = ++turno;
  const ctx: Ctx = { vista, alCaducar, vigente: () => t === turno && vista.isConnected && state.tab === 'biblioteca' };
  if (PERMISOS_BIBLIOTECA.some((p) => !tienePermiso(p))) { pintarPermiso(vista); return; }
  if (sub) pintarPlaylist(ctx, sub);
  else pintarResumen(ctx);
}

/** 401: se sale. 403: a la sesión le falta el permiso, se explica. Cualquier otro fallo: el aviso de esa parte. */
export function siFallaAqui(ctx: Ctx, e: unknown, pintarAviso: () => void) {
  if (!ctx.vigente()) return;
  if (e instanceof ApiError && e.status === 403) { pintarPermiso(ctx.vista); return; }
  siFalla(e, ctx.alCaducar, pintarAviso);
}

function pintarPermiso(vista: HTMLElement) {
  vista.innerHTML = `
    <div class="title-row"><div><h1>Tu biblioteca</h1><p class="sub">Tus playlists, tus me gusta y los artistas que sigues.</p></div></div>
    <section class="card hero hero-vacio" id="permiso" aria-labelledby="permiso-h">
      <div class="hero-text"><span class="nm" id="permiso-h">Falta un permiso</span>
        <p>Para enseñarte tus playlists, tus me gusta, tus álbumes y a quién sigues, Spotify tiene que dejar que Escuchas los lea. Vuelve a entrar y acéptalo: es solo de lectura y todo lo demás sigue igual.</p>
        <div class="actions"><button class="btn btn-ink" type="button" data-action="login">VOLVER A ENTRAR CON SPOTIFY</button></div></div>
    </section>
    ${credito()}`;
}

// ---- Piezas ----
const stat = (id: string, l: string) =>
  `<div class="stat" id="st-${id}"><span class="l">${l}</span><span class="v"><span class="sk sk-l corta" aria-hidden="true"></span></span><span class="n"></span></div>`;
function ponerStat(vista: HTMLElement, id: string, v: string, n = '') {
  const el = vista.querySelector(`#st-${id}`);
  if (!el) return;
  el.querySelector('.v')!.textContent = v;
  el.querySelector('.n')!.textContent = n;
  const cn = vista.querySelector(`[data-cn="${id}"]`);
  if (cn) cn.textContent = v === SIN_DATO ? '' : v;
}

// ---- Pestañas (solo en el móvil) ----
// En el móvil la biblioteca entera eran diez mil píxeles de scroll: se parte en pestañas que se quedan pegadas
// arriba al bajar, y se ve un apartado cada vez. En el escritorio no hay pestañas y se ve todo, como siempre.
// Cada pieza de la página lleva data-pest con su pestaña; las cifras de las tarjetas de arriba van en las pestañas.
const PESTANAS = [
  ['anadidas', 'Añadidas', 'an'], ['gustos', 'Tus gustos', ''], ['cruces', 'Añades y escuchas', ''], ['playlists', 'Playlists', 'pls'],
  ['megusta', 'Me gusta', 'mg'], ['artistas', 'Artistas', 'sig'], ['albumes', 'Álbumes', 'alb'],
] as const;
type Pestana = (typeof PESTANAS)[number][0];
/** La pestaña elegida: se mantiene al abrir una playlist y volver. */
let pestana: Pestana = 'anadidas';

const htmlPestanas = () => `<div class="chips pestanas" id="pestanas" role="group" aria-label="Qué parte de tu biblioteca">${
  PESTANAS.map(([k, nombre, cn]) => `<button type="button" data-pest-ir="${k}" aria-pressed="${k === pestana}">${nombre}${cn ? ` <span class="cn" data-cn="${cn}"></span>` : ''}</button>`).join('')}</div>`;

function activarPestanas(vista: HTMLElement) {
  const barra = vista.querySelector<HTMLElement>('#pestanas')!, sig = vista.querySelector<HTMLElement>('#pest-sig')!;
  const ir = (k: Pestana, subir: boolean) => {
    pestana = k;
    vista.querySelectorAll<HTMLElement>('[data-pest]').forEach((el) => el.classList.toggle('pest-fuera', el.dataset.pest !== k));
    barra.querySelectorAll<HTMLButtonElement>('[data-pest-ir]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pestIr === k)));
    const i = PESTANAS.findIndex(([x]) => x === k), otra = PESTANAS[i + 1];
    sig.innerHTML = otra ? `<button class="btn btn-ink" type="button" data-pest-ir="${otra[0]}">SIGUIENTE: ${otra[1].toUpperCase()} ›</button>` : '';
    // La pestaña elegida, a la vista en la barra; y si se había bajado, se vuelve al principio del apartado.
    const b = barra.querySelector<HTMLElement>(`[data-pest-ir="${k}"]`)!;
    barra.scrollTo({ left: b.offsetLeft - (barra.clientWidth - b.offsetWidth) / 2 });
    if (subir && getComputedStyle(barra).display !== 'none') {
      const alto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 0;
      const y = barra.getBoundingClientRect().top + scrollY - alto;
      if (scrollY > y) scrollTo({ top: y });
    }
  };
  // En la barra y en «Siguiente» (se crean con cada pintada: la vista se reutiliza y no debe acumular escuchas).
  for (const el of [barra, sig]) el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pest-ir]');
    if (b) ir(b.dataset.pestIr as Pestana, true);
  });
  ir(pestana, false);
}

/** Una ficha del cartel sin puesto (playlists, artistas que sigues, álbumes), con una o dos líneas debajo del nombre. */
function ficha(o: { href: string; fuera?: boolean; imgs?: Image[] | null; nombre: string; por?: (string | undefined)[]; icono?: 'note' | 'mic' }, css: number) {
  return `<li><a href="${esc(o.href)}"${o.fuera ? ` ${FUERA}` : ''} title="${esc(o.nombre)}">${foto(o.imgs ?? undefined, css, { icono: o.icono })}<span class="cap"><span><span class="nm">${
    esc(o.nombre)}</span>${(o.por ?? []).filter(Boolean).map((x) => `<span class="by">${esc(x!)}</span>`).join('')}</span></span></a></li>`;
}

const filaGuardada = (x: SavedTrack, i: number) => {
  const t = x.track;
  return `<li><span class="n">${i + 1}</span>${foto(t.album?.images, 48)}<div><b><a href="${esc(enlace(t.external_urls))}" ${FUERA} title="${esc(t.name)}">${esc(t.name)}</a></b><span class="meta">${
    t.explicit ? EXPLICITA : ''}<span title="${esc(nombres(t))}">${esc(nombres(t))}</span></span></div><span class="d"><span>${esc(cuandoFue(x.added_at))}</span></span></li>`;
};

const filaArtista = (a: Artist, detalle: string) =>
  `<li><a href="${esc(enlace(a.external_urls))}" ${FUERA} title="${esc(a.name)}">${foto(a.images, 56, { icono: 'mic' })}<span><b>${esc(a.name)}</b><span>${esc(detalle)}</span></span></a></li>`;

// Las listas de las parejas reservan sus cinco filas aunque traigan menos (sus rayas siguen a la par de la de al
// lado); un vacío o un aviso ocupa la tarjeta entera.
const vacio = (el: HTMLElement, texto: string) => { el.innerHTML = `<li class="vacio">${esc(texto)}</li>`; };
const avisoEnLista = (el: HTMLElement, e: unknown, reintentar: () => void) =>
  conAviso(el, e, reintentar, (h) => `<li class="li-aviso">${h}</li>`);

/** Lo que hay que saber de una lista leída a medias: si faltó alguna página, cuántas cuentan; si llegó al tope, `tope`. */
function nota(l: Lista<unknown>, tope: (n: string) => string) {
  if (l.fallo) return ` Spotify no ha dado más: cuentan ${num(l.items.length)} de ${num(l.total)}.`;
  if (l.items.length < l.total) return ` ${tope(num(l.items.length))}`;
  return '';
}
const topeMeGusta = (n: string) => `Cuentan tus ${n} me gusta más recientes.`;

/** Los artistas que más salen, con su foto cuando llega (si no llega, el hueco: nunca una foto inventada). */
export async function pintarQuienes(ctx: Ctx, el: HTMLElement, top: ArtistaCuenta[], vacioTexto: string) {
  el.removeAttribute('aria-busy');
  if (!top.length) { el.innerHTML = `<p class="vacio">${esc(vacioTexto)}</p>`; return; }
  const html = (fotos?: Map<string, string>) => barras(top.map((a) => ({
    nombre: a.nombre, valor: a.n, url: enlaceArtista({ id: a.id, external_urls: { spotify: a.url } }),
    img: fotos ? (a.id && fotos.get(a.id)) || null : null,
  })), (v) => cuantos(v, 'canción', 'canciones'));
  el.innerHTML = html();
  const fotos = await fotosDeArtistas(top.map((a) => a.id), 32).catch(() => new Map<string, string>());
  if (ctx.vigente() && el.isConnected) el.innerHTML = html(fotos);
}

const decadaLarga = (d: number) => `De ${d} a ${d + 9}`;

/** De qué época son unas canciones: columnas por década, la edad media y la más antigua. */
export function pintarEpocas(fig: HTMLElement, sub: HTMLElement, e: Epocas, de: string) {
  fig.removeAttribute('aria-busy');
  if (!e.porDecada.length || e.edadMedia === null || !e.masAntigua) {
    fig.innerHTML = '<p class="vacio">Spotify no dice de qué año son.</p>';
    sub.textContent = '';
    return;
  }
  const xs = e.porDecada, titulo = `Canciones de ${de} por década`;
  const max = xs.reduce((m, x, i, a) => (x.n > a[m].n ? i : m), 0);
  fig.innerHTML = `<div class="columnas"></div><figcaption>${esc(`Canciones de ${de} según la década en que salieron.`)}</figcaption>${
    tabla(titulo, ['Década', 'Canciones'], xs.map((x) => [decadaLarga(x.decada), num(x.n)]))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, xs.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${decadaLarga(x.decada)}` })), {
    alto: 170, titulo, etiqueta: (i) => String(xs[i].decada), cifras: new Set([max]), formato: num, ...COLORES,
  });
  const edad = Math.round(e.edadMedia), m = e.masAntigua;
  sub.innerHTML = `${edad >= 1 ? `De media, salieron hace ${esc(cuantos(edad, 'año', 'años'))}.` : 'De media, son de este mismo año.'} La más antigua: <a href="${
    esc(enlace(m.t.external_urls))}" ${FUERA}>${esc(m.t.name)}</a>, de ${m.anio}.`;
}

// ---- La biblioteca ----
function pintarResumen(ctx: Ctx) {
  const { vista } = ctx;
  vista.innerHTML = `
    <div class="title-row"><div><h1>Tu biblioteca</h1><p class="sub">Tus playlists, tus me gusta y los artistas que sigues.</p></div></div>
    <section class="card hero hero-mini" id="hero" aria-label="Tu primer me gusta" aria-busy="true">${esqueletoHero()}</section>
    ${htmlPestanas()}
    <div class="stats" id="stats">${stat('mg', 'Me gusta')}${stat('pls', 'Playlists')}${stat('sig', 'Artistas que sigues')}${stat('alb', 'Álbumes guardados')}</div>
    ${htmlAnadidas()}
    <section class="card" id="pls" data-pest="playlists" aria-busy="true">
      <div class="sec-head"><div><h2>Tus playlists</h2><p id="pls-sub"></p></div><button class="more" type="button" id="ver-pls" aria-controls="pls-2" aria-expanded="false" hidden></button></div>
      <div class="chips" role="group" aria-label="Qué playlists" id="pls-filtro" hidden></div>
      <ol class="tiles small sin-rk" id="pls-1">${esqueletoFotos(6)}</ol>
      <ol class="tiles small sin-rk" id="pls-2" hidden></ol>
    </section>
    <div class="two" data-pest="megusta">
      <section class="card">
        <div class="sec-head"><div><h2>Tus me gusta, año a año</h2><p id="mg-anios-sub"></p></div></div>
        <figure class="chart" id="mg-anios" aria-busy="true"><span class="sk sk-graf" aria-hidden="true"></span></figure>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>De qué época es</h2><p id="mg-dec-sub"></p></div></div>
        <figure class="chart" id="mg-dec" aria-busy="true"><span class="sk sk-graf" aria-hidden="true"></span></figure>
      </section>
    </div>
    <div class="two" data-pest="megusta">
      <section class="card">
        <div class="sec-head"><div><h2>Los que más guardas</h2><p>Artistas con más canciones en tus me gusta.</p></div></div>
        <div class="fill" id="mg-art" aria-busy="true"><span class="sk sk-fila" aria-hidden="true"></span><span class="sk sk-fila" aria-hidden="true"></span><span class="sk sk-fila" aria-hidden="true"></span></div>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>Lo último que has guardado</h2><p>Tus me gusta más recientes.</p></div></div>
        <ol class="setlist fill" id="mg-ult" aria-busy="true">${esqueletoFilas(5)}</ol>
      </section>
    </div>
    <section class="card" id="sig" data-pest="artistas" aria-busy="true">
      <div class="sec-head"><div><h2>Artistas que sigues</h2><p id="sig-sub"></p></div><button class="more" type="button" id="ver-sig" aria-controls="sig-2" aria-expanded="false" hidden></button></div>
      <ol class="tiles tiny sin-rk" id="sig-1">${esqueletoFotos(8)}</ol>
      <ol class="tiles tiny sin-rk" id="sig-2" hidden></ol>
    </section>
    <div class="two" data-pest="artistas">
      <section class="card">
        <div class="sec-head"><div><h2>Los escuchas y no los sigues</h2><p id="nosig-sub">Los que más suenan en tus tops.</p></div></div>
        <ol class="plist fill" id="nosig" aria-busy="true">${esqueletoFilas(5)}</ol>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>Los sigues y no suenan</h2><p id="nosuen-sub">No salen en ninguno de tus tops.</p></div></div>
        <ol class="plist fill" id="nosuen" aria-busy="true">${esqueletoFilas(5)}</ol>
      </section>
    </div>
    <section class="card" id="alb" data-pest="albumes" aria-busy="true">
      <div class="sec-head"><div><h2>Álbumes guardados</h2><p id="alb-sub"></p></div><button class="more" type="button" id="ver-alb" aria-controls="alb-2" aria-expanded="false" hidden></button></div>
      <ol class="tiles tiny sin-rk" id="alb-1">${esqueletoFotos(8)}</ol>
      <ol class="tiles tiny sin-rk" id="alb-2" hidden></ol>
    </section>
    <div class="pest-sig" id="pest-sig"></div>
    ${credito()}`;
  const q = (id: string) => $(vista, id);
  activarPestanas(vista);
  void cargarPlaylists(ctx, verTodo(q('ver-pls') as HTMLButtonElement, q('pls-2'), 'las'));
  void cargarAnadidas(ctx);
  void cargarMeGusta(ctx);
  void cargarSeguidos(ctx, verTodo(q('ver-sig') as HTMLButtonElement, q('sig-2'), 'los'));
  void cargarAlbumes(ctx, verTodo(q('ver-alb') as HTMLButtonElement, q('alb-2'), 'los'));
}

// ---- Playlists ----
async function cargarPlaylists(ctx: Ctx, ver: Ver) {
  const q = (id: string) => $(ctx.vista, id), sec = q('pls');
  sec.setAttribute('aria-busy', 'true');
  try {
    const l = await misPlaylists();
    if (!ctx.vigente()) return;
    sec.removeAttribute('aria-busy');
    const mias = l.items.filter((p) => esPlaylistMia(p, yo())).length;
    ponerStat(ctx.vista, 'pls', num(l.total), l.items.length ? cuantos(mias, 'tuya', 'tuyas') : '');
    pintarPlaylists(ctx, l, ver);
  } catch (e) {
    siFallaAqui(ctx, e, () => {
      sec.removeAttribute('aria-busy');
      ponerStat(ctx.vista, 'pls', SIN_DATO);
      q('pls-filtro').hidden = true;
      q('pls-sub').textContent = '';
      ver(0, false);
      conAviso(q('pls-1'), e, () => void cargarPlaylists(ctx, ver), (h) => `<li class="li-aviso">${h}</li>`);
    });
  }
}

function pintarPlaylists(ctx: Ctx, l: Lista<PlaylistLite>, ver: Ver) {
  const q = (id: string) => $(ctx.vista, id), chips = q('pls-filtro'), sub = q('pls-sub');
  const mias = l.items.filter((p) => esPlaylistMia(p, yo())), otras = l.items.filter((p) => !esPlaylistMia(p, yo()));
  if (!l.items.length) {
    chips.hidden = true;
    sub.textContent = '';
    q('pls-1').innerHTML = '<li class="vacio">Aún no tienes playlists: ni tuyas ni de otros que sigas.</li>';
    ver(0, false);
    return;
  }
  const grupos = [['todas', 'Todas', l.items], ['mias', 'Tuyas', mias], ['otros', 'De otros', otras]] as const;
  // Si todas son del mismo tipo, el filtro sobra.
  chips.hidden = !mias.length || !otras.length;
  if (chips.hidden) filtro = 'todas';
  const porDe = (p: PlaylistLite) => {
    const n = cuantasTiene(p);
    return [n !== undefined ? cuantos(n, 'canción', 'canciones') : '', esPlaylistMia(p, yo()) ? 'Tuya' : `De ${duenio(p)}`];
  };
  const html = (p: PlaylistLite) => ficha({ href: `#biblioteca/${encodeURIComponent(p.id)}`, imgs: p.images, nombre: p.name, por: porDe(p) }, 130);
  const pintar = () => {
    const xs = grupos.find(([k]) => k === filtro)![2];
    chips.innerHTML = grupos.map(([k, nombre, ys]) =>
      `<button type="button" data-filtro="${k}" aria-pressed="${k === filtro}">${nombre} <span class="cn">${num(ys.length)}</span></button>`).join('');
    q('pls-1').innerHTML = xs.slice(0, A_LA_VISTA.pls).map(html).join('');
    q('pls-2').innerHTML = xs.slice(A_LA_VISTA.pls).map(html).join('');
    ver(xs.length, xs.length > A_LA_VISTA.pls);
    ajustarTextos(q('pls'));
  };
  sub.textContent = `${mias.length && otras.length ? `${cuantos(mias.length, 'es tuya', 'son tuyas')} y ${num(otras.length)}, de otras personas.`
    : mias.length ? 'Todas son tuyas.' : 'Todas son de otras personas.'}${nota(l, (n) => `Aquí, las ${n} primeras.`)}`;
  chips.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-filtro]');
    if (!b || b.dataset.filtro === filtro) return;
    filtro = b.dataset.filtro as typeof filtro;
    pintar();
    chips.querySelector<HTMLButtonElement>(`[data-filtro="${filtro}"]`)?.focus();
  };
  pintar();
}

// ---- Me gusta ----
async function cargarMeGusta(ctx: Ctx) {
  const q = (id: string) => $(ctx.vista, id), hero = q('hero');
  const partes = ['mg-anios', 'mg-dec', 'mg-art', 'mg-ult'].map(q);
  try {
    const p1 = await primerosMeGusta();
    if (!ctx.vigente()) return;
    const total = p1?.total ?? p1?.items.length ?? 0;
    ponerStat(ctx.vista, 'mg', num(total));
    const ult = q('mg-ult');
    ult.removeAttribute('aria-busy');
    const ultimas = (p1?.items ?? []).slice(0, 5);
    if (ultimas.length) ult.innerHTML = ultimas.map(filaGuardada).join('');
    else vacio(ult, 'Aún no has guardado ninguna canción.');
    if (!total) {
      pintarHero(hero, null, 0);
      for (const el of partes.slice(0, 3)) { el.removeAttribute('aria-busy'); el.innerHTML = '<p class="vacio">Cuando guardes canciones, aquí verás lo que cuentan.</p>'; }
      return;
    }
    primerMeGusta()
      .then((x) => {
        if (!ctx.vigente()) return;
        pintarHero(hero, x, total);
        const y = x ? new Date(x.added_at).getFullYear() : NaN;
        if (y >= 2008) ponerStat(ctx.vista, 'mg', num(total), `desde ${y}`);
      })
      .catch((e) => siFallaAqui(ctx, e, () => {
        hero.removeAttribute('aria-busy');
        hero.classList.add('hero-vacio');
        conAviso(hero, e, () => void cargarMeGusta(ctx));
      }));
    const todo = await todosMeGusta();
    if (!ctx.vigente()) return;
    const ts = todo.items.map((x) => x.track).filter(Boolean);
    pintarAnios(q('mg-anios'), q('mg-anios-sub'), todo);
    pintarEpocas(q('mg-dec'), q('mg-dec-sub'), epocas(ts), 'tus me gusta');
    const n = nota(todo, topeMeGusta);
    if (n) q('mg-dec-sub').append(n);
    void pintarQuienes(ctx, q('mg-art'), artistasQueMas(ts), 'Aún no hay artistas en tus me gusta.');
  } catch (e) {
    siFallaAqui(ctx, e, () => {
      ponerStat(ctx.vista, 'mg', SIN_DATO);
      hero.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => void cargarMeGusta(ctx));
      for (const el of partes) {
        el.removeAttribute('aria-busy');
        if (el.tagName === 'OL') vacio(el, 'Sin datos por ahora.');
        else el.innerHTML = '<p class="vacio">Sin datos por ahora.</p>';
      }
    });
  }
}

function pintarHero(hero: HTMLElement, x: SavedTrack | null, total: number) {
  hero.removeAttribute('aria-busy');
  hero.classList.toggle('hero-vacio', !x);
  if (!x) {
    hero.innerHTML = `<div class="hero-text"><span class="nm">Aún no hay me gusta</span>
      <p>Dale al corazón a una canción en Spotify y aquí saldrá la primera que guardaste.</p></div>`;
    return;
  }
  const t = x.track, url = enlace(t.external_urls), cuando = Date.parse(x.added_at);
  const desde = total > 1 ? `; desde entonces, ${cuantos(total - 1, 'canción', 'canciones')} más` : '';
  hero.innerHTML = `${foto(t.album?.images, 400, { cls: 'hero-art', alt: `Portada de ${t.album?.name || t.name}`, lazy: false })}
    <div class="hero-text"><a class="nm" data-fit="128" href="${esc(url)}" ${FUERA} title="${esc(t.name)}">${esc(t.name)}</a>
      <p><strong>Tu primer me gusta.</strong> De ${esc(nombres(t))}.${Number.isFinite(cuando) ? ` Lo guardaste el ${esc(fecha(cuando))}${desde}.` : ''}</p>
      <div class="actions"><a class="btn btn-ink" href="${esc(url)}" ${FUERA}>ESCUCHAR EN SPOTIFY ${icon('out')}</a></div></div>`;
  ajustarTextos(hero);
}

function pintarAnios(fig: HTMLElement, sub: HTMLElement, l: Lista<SavedTrack>) {
  fig.removeAttribute('aria-busy');
  const xs = porAnioGuardado(l.items);
  if (!xs.length) { fig.innerHTML = '<p class="vacio">Spotify no dice cuándo las guardaste.</p>'; sub.textContent = ''; return; }
  const max = xs.reduce((m, x, i, a) => (x.n > a[m].n ? i : m), 0), n = xs.length, titulo = 'Me gusta por año';
  fig.innerHTML = `<div class="columnas"></div><figcaption>${esc(`Canciones que guardaste cada año.${nota(l, topeMeGusta)}`)}</figcaption>${
    tabla(titulo, ['Año', 'Canciones'], xs.map((x) => [String(x.anio), num(x.n)]))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, xs.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${x.anio}` })), {
    alto: 170, titulo, etiqueta: (i) => (n <= 8 || (xs[n - 1].anio - xs[i].anio) % (n <= 16 ? 2 : 4) === 0 ? String(xs[i].anio) : ''),
    cifras: new Set([max]), formato: num, ...COLORES,
  });
  sub.textContent = n > 1 ? `El año que más: ${xs[max].anio}, con ${cuantos(xs[max].n, 'canción', 'canciones')}.` : `Todas en ${xs[0].anio}.`;
}

// ---- Artistas que sigues ----
async function cargarSeguidos(ctx: Ctx, ver: Ver) {
  const q = (id: string) => $(ctx.vista, id), sec = q('sig');
  sec.setAttribute('aria-busy', 'true');
  try {
    const l = await seguidos();
    if (!ctx.vigente()) return;
    sec.removeAttribute('aria-busy');
    ponerStat(ctx.vista, 'sig', num(l.total));
    const html = (a: Artist) => ficha({ href: enlace(a.external_urls), fuera: true, imgs: a.images, nombre: a.name, por: [a.genres?.[0]], icono: 'mic' }, 100);
    q('sig-1').innerHTML = l.items.length ? l.items.slice(0, A_LA_VISTA.sig).map(html).join('') : '<li class="vacio">Aún no sigues a ningún artista.</li>';
    q('sig-2').innerHTML = l.items.slice(A_LA_VISTA.sig).map(html).join('');
    ver(l.items.length, l.items.length > A_LA_VISTA.sig);
    q('sig-sub').textContent = l.items.length
      ? `Sigues a ${cuantos(l.total, 'artista', 'artistas')}.${l.fallo ? ' Spotify no ha dado todos.' : l.items.length < l.total ? ` Aquí, los ${num(l.items.length)} primeros.` : ''}`
      : '';
    ajustarTextos(sec);
    await compararConTops(ctx, l);
  } catch (e) {
    siFallaAqui(ctx, e, () => {
      sec.removeAttribute('aria-busy');
      ponerStat(ctx.vista, 'sig', SIN_DATO);
      ver(0, false);
      q('sig-sub').textContent = '';
      conAviso(q('sig-1'), e, () => void cargarSeguidos(ctx, ver), (h) => `<li class="li-aviso">${h}</li>`);
      for (const id of ['nosig', 'nosuen']) { q(id).removeAttribute('aria-busy'); vacio(q(id), 'Sin datos por ahora.'); }
    });
  }
}

/** Los que más escuchas y no sigues, y los que sigues y no salen en ninguno de tus tops. */
async function compararConTops(ctx: Ctx, l: Lista<Artist>) {
  const q = (id: string) => $(ctx.vista, id), ol1 = q('nosig'), ol2 = q('nosuen');
  const r = await Promise.allSettled(RANGES.map(([x]) => topArtistas(x)));
  if (!ctx.vigente()) return;
  ol1.removeAttribute('aria-busy');
  ol2.removeAttribute('aria-busy');
  const tops = r.map((x) => (x.status === 'fulfilled' ? x.value?.items ?? [] : null));
  if (tops.every((x) => x === null)) {
    const e = (r.find((x) => x.status === 'rejected') as PromiseRejectedResult).reason;
    siFallaAqui(ctx, e, () => {
      const otra = () => void compararConTops(ctx, l);
      avisoEnLista(ol1, e, otra);
      avisoEnLista(ol2, e, otra);
    });
    return;
  }
  const sigo = new Set(l.items.map((a) => a.id));
  // Del top más largo que haya: el año; si no, 6 meses; si no, el mes.
  const [lista, periodo] = tops[2]?.length ? [tops[2], 'tu último año'] : tops[1]?.length ? [tops[1], 'tus últimos 6 meses'] : [tops[0] ?? [], 'tus últimas 4 semanas'];
  const noSigo = lista.map((a, i) => ({ a, i })).filter(({ a }) => !sigo.has(a.id)).slice(0, 5);
  q('nosig-sub').textContent = `Los que más suenan en ${periodo}.`;
  if (noSigo.length) ol1.innerHTML = noSigo.map(({ a, i }) => filaArtista(a, `Nº ${i + 1} de ${periodo}`)).join('');
  else vacio(ol1, lista.length ? 'Sigues a todos los de tu top. ¡Qué fiel!' : 'Aún no hay artistas en tus tops.');

  const enTops = new Set(tops.flatMap((x) => (x ?? []).map((a) => a.id)));
  const noSuenan = l.items.filter((a) => !enTops.has(a.id));
  q('nosuen-sub').textContent = l.items.length
    ? `De los ${num(l.items.length)} que sigues, ${num(noSuenan.length)} no ${noSuenan.length === 1 ? 'sale' : 'salen'} en ninguno de tus tops.`
    : 'No salen en ninguno de tus tops.';
  if (noSuenan.length) {
    ol2.innerHTML = noSuenan.slice(0, 5).map((a) => filaArtista(a, a.genres?.length ? a.genres.slice(0, 2).join(', ') : 'Sin géneros en Spotify')).join('');
  } else vacio(ol2, l.items.length ? 'Todos los que sigues salen en alguno de tus tops.' : 'Aún no sigues a ningún artista.');
}

// ---- Álbumes ----
async function cargarAlbumes(ctx: Ctx, ver: Ver) {
  const q = (id: string) => $(ctx.vista, id), sec = q('alb');
  sec.setAttribute('aria-busy', 'true');
  try {
    const p = await albumesGuardados();
    if (!ctx.vigente()) return;
    sec.removeAttribute('aria-busy');
    const xs = p?.items ?? [], total = p?.total ?? xs.length;
    ponerStat(ctx.vista, 'alb', num(total));
    const html = (x: SavedAlbum) => ficha({
      href: enlace(x.album.external_urls), fuera: true, imgs: x.album.images, nombre: x.album.name,
      por: [(x.album.artists ?? []).map((a) => a.name).join(', ')],
    }, 100);
    q('alb-1').innerHTML = xs.length ? xs.slice(0, A_LA_VISTA.alb).map(html).join('') : '<li class="vacio">Aún no has guardado ningún álbum.</li>';
    q('alb-2').innerHTML = xs.slice(A_LA_VISTA.alb).map(html).join('');
    ver(xs.length, xs.length > A_LA_VISTA.alb);
    q('alb-sub').textContent = !total ? ''
      : total > xs.length ? `Tienes ${num(total)}: aquí, los ${num(xs.length)} últimos que guardaste.`
        : 'Del último que guardaste al primero.';
    ajustarTextos(sec);
  } catch (e) {
    siFallaAqui(ctx, e, () => {
      sec.removeAttribute('aria-busy');
      ponerStat(ctx.vista, 'alb', SIN_DATO);
      ver(0, false);
      q('alb-sub').textContent = '';
      conAviso(q('alb-1'), e, () => void cargarAlbumes(ctx, ver), (h) => `<li class="li-aviso">${h}</li>`);
    });
  }
}

// ---- Una playlist ----
function pintarPlaylist(ctx: Ctx, id: string) {
  const { vista } = ctx;
  vista.innerHTML = `
    <a class="volver" href="#biblioteca">${icon('atras')}Tu biblioteca</a>
    <div class="title-row"><div><h1 id="pl-h1">Playlist</h1><p class="sub" id="sub"></p></div></div>
    <section class="card hero" id="hero" aria-label="La playlist" aria-busy="true">${esqueletoHero()}</section>
    <div class="stats" id="stats" hidden></div>
    <div class="two" id="pl-dos" hidden>
      <section class="card">
        <div class="sec-head"><div><h2>Quién más suena</h2><p>Artistas con más canciones en esta playlist.</p></div></div>
        <div class="fill" id="pl-art"></div>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>De qué época es</h2><p id="pl-dec-sub"></p></div></div>
        <figure class="chart" id="pl-dec"></figure>
      </section>
    </div>
    <section class="card" id="pl-can" hidden>
      <div class="sec-head"><div><h2>Sus canciones</h2><p id="pl-can-sub"></p></div><button class="more" type="button" id="ver-can" aria-controls="pl-can-2" aria-expanded="false" hidden></button></div>
      <ol class="setlist" id="pl-can-1"></ol>
      <ol class="setlist" id="pl-can-2" hidden></ol>
    </section>
    ${credito()}`;
  const ver = verTodo($(vista, 'ver-can') as HTMLButtonElement, $(vista, 'pl-can-2'), 'las');
  void cargarPlaylist(ctx, id, ver);
}

async function cargarPlaylist(ctx: Ctx, id: string, ver: Ver) {
  const hero = $(ctx.vista, 'hero');
  hero.classList.remove('hero-vacio');
  hero.setAttribute('aria-busy', 'true');
  hero.innerHTML = esqueletoHero();
  try {
    const d = await playlistEntera(id);
    if (!ctx.vigente()) return;
    pintarDetalle(ctx, d, ver);
  } catch (e) {
    siFallaAqui(ctx, e, () => {
      hero.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      if (e instanceof ApiError && (e.status === 404 || e.status === 400)) {
        hero.innerHTML = `<div class="hero-text"><span class="nm">No está</span>
          <p>Spotify no encuentra esa playlist: puede que se haya borrado o que ya no la sigas.</p>
          <div class="actions"><a class="btn btn-ink" href="#biblioteca">VOLVER A TU BIBLIOTECA</a></div></div>`;
      } else conAviso(hero, e, () => void cargarPlaylist(ctx, id, ver));
    });
  }
}

function pintarDetalle(ctx: Ctx, d: PlaylistEntera, ver: Ver) {
  const q = (id: string) => $(ctx.vista, id), hero = q('hero'), { p } = d;
  const mia = esPlaylistMia(p, yo()), url = enlace(p.external_urls), desc = textoPlano(p.description);
  document.title = `${p.name} · Escuchas`;
  q('pl-h1').textContent = mia ? 'Tu playlist' : `Playlist de ${duenio(p)}`;
  hero.removeAttribute('aria-busy');
  const cabeza = `${foto(p.images ?? undefined, 400, { cls: 'hero-art', alt: `Portada de ${p.name}`, lazy: false })}
    <div class="hero-text"><a class="nm" data-fit="128" href="${esc(url)}" ${FUERA} title="${esc(p.name)}">${esc(p.name)}</a>${desc ? `<p class="pl-desc">${esc(desc)}</p>` : ''}`;
  const boton = `<div class="actions"><a class="btn btn-ink" href="${esc(url)}" ${FUERA}>ABRIR EN SPOTIFY ${icon('out')}</a></div></div>`;
  if (!d.dentro) {
    q('sub').textContent = d.total ? cuantos(d.total, 'canción', 'canciones') : '';
    hero.innerHTML = `${cabeza}<p>${mia ? '<strong>Spotify no ha dado lo que tiene dentro.</strong> Ábrela en Spotify para verla.'
      : `<strong>Spotify solo deja ver lo que hay dentro de tus propias playlists.</strong> Esta es de ${esc(duenio(p))}: ábrela en Spotify para escucharla.`}</p>${boton}`;
    ajustarTextos(ctx.vista);
    return;
  }
  const r = resumirPlaylist(d.items);
  const que = [r.canciones.length ? cuantos(r.canciones.length, 'canción', 'canciones') : '', r.episodios ? cuantos(r.episodios, 'episodio', 'episodios') : ''].filter(Boolean).join(' y ');
  q('sub').textContent = que ? `${que} · ${durText(r.ms)}` : 'Vacía';
  const cuando = r.primera && r.ultima
    ? r.ultima - r.primera < 864e5 ? `Todas sus canciones entraron el ${fecha(r.primera)}.`
      : `Su primera canción entró el ${fecha(r.primera)} y la última, ${Date.now() - r.ultima < MES ? haceCuanto(new Date(r.ultima).toISOString()) : `el ${fecha(r.ultima)}`}.`
    : '';
  hero.innerHTML = `${cabeza}${!que ? '<p><strong>Está vacía.</strong> Cuando le añadas canciones, aquí verás lo que cuentan.</p>' : cuando ? `<p>${esc(cuando)}</p>` : ''}${boton}`;
  ajustarTextos(hero);
  if (!r.canciones.length) return;

  const edad = r.edadMedia === null ? SIN_DATO : Math.round(r.edadMedia) >= 1 ? cuantos(Math.round(r.edadMedia), 'año', 'años') : 'De este año';
  q('stats').innerHTML = ([
    ['Canciones', num(r.canciones.length)], ['Duración', durText(r.ms)], ['Artistas distintos', num(r.distintos)], ['Edad media', edad],
  ] as const).map(([l, v]) => `<div class="stat"><span class="l">${l}</span><span class="v">${esc(v)}</span></div>`).join('');
  q('stats').hidden = false;
  q('pl-dos').hidden = false;
  void pintarQuienes(ctx, q('pl-art'), r.artistas, 'Spotify no dice de quién son.');
  pintarEpocas(q('pl-dec'), q('pl-dec-sub'), r, 'esta playlist');

  q('pl-can').hidden = false;
  q('pl-can-1').innerHTML = r.canciones.slice(0, A_LA_VISTA.can).map((t, i) => filaCancion(t, i)).join('');
  q('pl-can-2').innerHTML = r.canciones.slice(A_LA_VISTA.can).map((t, i) => filaCancion(t, i + A_LA_VISTA.can)).join('');
  ver(r.canciones.length, r.canciones.length > A_LA_VISTA.can);
  q('pl-can-sub').textContent = d.items.length < d.total
    ? `Aquí, las ${num(d.items.length)} primeras de ${num(d.total)}${d.fallo ? ': Spotify no ha dado más' : ''}.`
    : `En el orden de la playlist${r.episodios === 1 ? ', sin el episodio' : r.episodios ? `, sin los ${num(r.episodios)} episodios` : ''}.`;
  ajustarTextos(ctx.vista);
}

