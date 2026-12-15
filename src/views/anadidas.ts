// Biblioteca → «Lo que añades a tus playlists»: las canciones que has metido tú en tus playlists, con cuándo,
// a quién, en cuáles y de qué época. Para quien no le da al corazón y lo guarda todo en playlists.
import { alLlegarGeneros, buscandoGeneros } from '../generos';
import { cifraPestana } from '../pestanas';
import {
  artistasDistintos, cancionesDistintas, distintas, dondeMas, generos, misAnadidas, porMes, repetidas, ultimas, type Anadida, type Anadidas,
} from '../anadidas';
import { artistasQueMas, epocas, porAnioGuardado } from '../biblioteca';
import { ajustarTextos } from '../fit';
import { cruzar, miHistorial } from '../cruce';
import { activarCrear, botonCrear } from '../crear';
import { enlaceCancion, fichaCancion } from '../fichas';
import { barras, columnas, num, tabla } from '../graficos';
import type { Historial } from '../history';
import { state } from '../store';
import { cuantos, esc } from '../ui';
import { COLORES, cuandoFue, pintarEpocas, pintarQuienes, siFallaAqui, type Ctx } from './biblioteca';
import { conAviso, enlace, EXPLICITA, esqueletoFilas, FUERA, foto, nombres, selector } from './piezas';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sk = '<span class="sk sk-graf" aria-hidden="true"></span>';
const skFilas = '<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(3);
const stat = (id: string, l: string) =>
  `<div class="stat" id="an-st-${id}"><span class="l">${l}</span><span class="v"><span class="sk sk-l corta" aria-hidden="true"></span></span><span class="n"></span></div>`;
const tarjeta = (id: string, titulo: string, sub: string, cuerpo: string) =>
  `<section class="card"><div class="sec-head"><div><h2>${titulo}</h2><p id="${id}-sub">${sub}</p></div></div>${cuerpo}</section>`;

export const htmlAnadidas = () => `
  <div class="sec-head an-cab" id="an" data-pest="anadidas"><div><h2>Lo que añades a tus playlists</h2><p id="an-sub">Las canciones que has metido tú en tus playlists, aunque no les des al corazón.</p></div></div>
  <div id="an-aviso" data-pest="anadidas"></div>
  <div class="stats" id="an-stats" data-pest="anadidas" aria-busy="true">${stat('total', 'Canciones añadidas')}${stat('dist', 'Canciones distintas')}${stat('art', 'Artistas distintos')}${stat('anio', 'Este año')}</div>
  <section class="card" data-pest="anadidas">
    <div class="sec-head"><div><h2>Cuándo añades</h2><p id="an-meses-sub" data-vista="meses">Lo que has añadido en el último año.</p><p id="an-anios-sub" data-vista="anios" hidden></p></div>
      ${selector('Ver por', [['meses', 'Por mes'], ['anios', 'Por año']])}</div>
    <figure class="chart" id="an-meses" data-vista="meses" aria-busy="true">${sk}</figure>
    <figure class="chart" id="an-anios" data-vista="anios" aria-busy="true" hidden>${sk}</figure>
  </section>
  <div class="two an-par" data-pest="anadidas">
    ${tarjeta('an-art', 'A quién más añades', 'Artistas con más canciones distintas en tus playlists.', `<div class="fill" id="an-art" aria-busy="true">${skFilas}</div>`)}
    ${tarjeta('an-ult', 'Lo último que has añadido', 'Y a qué playlist.', `<ol class="setlist fill" id="an-ult" aria-busy="true">${esqueletoFilas(5)}</ol>`)}
  </div>
  <div class="two an-par" data-pest="gustos">
    ${tarjeta('an-gen', 'Qué géneros añades', 'Los de los artistas a los que más añades. Los de tu top, en <a href="#artistas">Artistas</a>.', `<div class="fill" id="an-gen" aria-busy="true">${skFilas}</div>`)}
    ${tarjeta('an-pls', 'Dónde más añades', 'Tus playlists con más canciones puestas por ti.', `<div class="fill" id="an-pls" aria-busy="true">${skFilas}</div>`)}
  </div>
  <div class="two an-par" data-pest="gustos">
    ${tarjeta('an-rep', 'Las que repites', 'Canciones que has metido en más de una playlist.', `<ol class="setlist fill" id="an-rep" aria-busy="true">${esqueletoFilas(5)}</ol>`)}
    ${tarjeta('an-dec', 'De qué época es lo que añades', '', `<figure class="chart" id="an-dec" aria-busy="true">${sk}</figure>`)}
  </div>
  <div class="two an-par" id="cr-par" data-pest="cruces">
    ${tarjeta('cr-pon', 'Lo que añades y escuchas', 'Las que más has puesto después de añadirlas.', `<ol class="setlist fill" id="cr-pon" aria-busy="true">${esqueletoFilas(5)}</ol>`)}
    ${tarjeta('cr-faltan', 'Te faltan en tus playlists', 'Las que más pones en tu último año y no están en ninguna playlist tuya.', `<ol class="setlist fill" id="cr-faltan" aria-busy="true">${esqueletoFilas(5)}</ol>`)}
  </div>
  <section class="card cr-sin" id="cr-sin" data-pest="cruces" hidden><div><h2>Lo que añades y lo que escuchas</h2>
    <p>Sube tu historial y aquí verás cuánto de lo que añades vuelves a poner, y lo que más pones sin tenerlo en tus playlists.</p></div>
    <a class="btn btn-ink" href="#historial">IR A TU HISTORIAL</a></section>`;

const IDS = ['an-meses', 'an-anios', 'an-art', 'an-ult', 'an-gen', 'an-pls', 'an-rep', 'an-dec', 'cr-pon', 'cr-faltan'];

export async function cargarAnadidas(ctx: Ctx) {
  const q = (id: string) => ctx.vista.querySelector<HTMLElement>(`#${id}`)!;
  try {
    const sub = q('an-sub'), antes = sub.textContent;
    const a = await misAnadidas(state.user?.id ?? '', (hechas, de) => {
      if (ctx.vigente() && hechas < de) sub.textContent = `Leyendo tus playlists: ${num(hechas)} de ${num(de)}…`;
    });
    sub.textContent = antes;
    if (!ctx.vigente()) return;
    pintar(ctx, a);
  } catch (e) {
    siFallaAqui(ctx, e, () => {
      q('an-stats').removeAttribute('aria-busy');
      for (const s of ['total', 'dist', 'art', 'anio']) q(`an-st-${s}`).querySelector('.v')!.textContent = '—';
      conAviso(q('an-aviso'), e, () => { q('an-aviso').innerHTML = ''; void cargarAnadidas(ctx); });
      for (const id of IDS) vacio(q(id), 'Sin datos por ahora.');
    });
  }
}

function vacio(el: HTMLElement, texto: string) {
  el.removeAttribute('aria-busy');
  el.innerHTML = el.tagName === 'OL' ? `<li class="vacio">${esc(texto)}</li>` : `<p class="vacio">${esc(texto)}</p>`;
}

function pintar(ctx: Ctx, a: Anadidas) {
  const q = (id: string) => ctx.vista.querySelector<HTMLElement>(`#${id}`)!;
  const xs = a.items, hoy = new Date();
  const ponerStat = (id: string, v: string, n = '') => {
    const el = q(`an-st-${id}`);
    el.querySelector('.v')!.textContent = v;
    el.querySelector('.n')!.textContent = n;
  };
  q('an-stats').removeAttribute('aria-busy');
  const esteAnio = xs.filter((x) => x.ms !== null && new Date(x.ms).getFullYear() === hoy.getFullYear()).length;
  cifraPestana(ctx.vista, 'an', num(xs.length));
  ponerStat('total', num(xs.length), xs.length ? `en ${cuantos(new Set(xs.map((x) => x.pl.id)).size, 'playlist', 'playlists')}` : '');
  ponerStat('dist', num(distintas(xs)));
  ponerStat('art', num(artistasDistintos(xs)));
  ponerStat('anio', num(esteAnio), String(hoy.getFullYear()));
  const avisos = [
    a.fallidas ? `No se ha podido leer ${cuantos(a.fallidas, 'playlist', 'playlists')}.` : '',
    a.aMedias ? 'De las playlists enormes cuentan sus 10.000 primeras canciones.' : '',
  ].filter(Boolean).join(' ');
  if (avisos) q('an-sub').textContent = `Las canciones que has metido tú en tus playlists. ${avisos}`;

  if (!xs.length) {
    // Sin nada que contar, sobran las gráficas: basta con decirlo.
    q('an-sub').textContent = a.playlists ? 'Aún no has añadido canciones a tus playlists. Cuando lo hagas, aquí verás cuándo, de quién y dónde.'
      : 'Aún no tienes playlists tuyas. Cuando crees una y le añadas canciones, aquí verás lo que cuentan.';
    for (const id of IDS) vacio(q(id), '');
    ctx.vista.querySelectorAll<HTMLElement>('.an-par').forEach((x) => { x.hidden = true; });
    return;
  }
  pintarMeses(q('an-meses'), q('an-meses-sub'), xs, hoy);
  pintarAnios(q('an-anios'), q('an-anios-sub'), xs, hoy);
  // Cada canción cuenta una vez para sus artistas, aunque la tengas en varias playlists.
  const unicas = cancionesDistintas(xs);
  const top = artistasQueMas(unicas, 20);
  void pintarQuienes(ctx, q('an-art'), top.slice(0, 5), 'Spotify no dice de quién son.');
  pintarUltimas(q('an-ult'), xs);
  void pintarGeneros(ctx, q('an-gen'), q('an-gen-sub'), top);
  const pls = dondeMas(xs);
  q('an-pls').removeAttribute('aria-busy');
  q('an-pls').innerHTML = barras(pls.map((p) => ({ nombre: p.nombre, valor: p.n, url: `#biblioteca/${encodeURIComponent(p.id)}` })), (v) => cuantos(v, 'canción', 'canciones'));
  // Los enlaces a una playlist se abren aquí mismo.
  q('an-pls').querySelectorAll('a').forEach((x) => { x.removeAttribute('target'); x.removeAttribute('rel'); });
  pintarRepetidas(q('an-rep'), xs);
  pintarEpocas(q('an-dec'), q('an-dec-sub'), epocas(unicas, hoy), 'lo que añades', true);
  void pintarCruce(ctx, xs);
  // Si el historial llega después (de la nube o al subir el zip), el cruce se pone al día: nunca
  // se quedan a la vez el cruce y la invitación a subir el historial.
  const otra = () => { if (ctx.vigente()) void pintarCruce(ctx, xs); else for (const ev of EVENTOS) removeEventListener(ev, otra); };
  for (const ev of EVENTOS) addEventListener(ev, otra);
  ajustarTextos(ctx.vista);
}

const EVENTOS = ['historial-nube', 'historial-subido'];
let cruceTurno = 0;
const fecha = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const veces = (n: number) => cuantos(n, 'vez', 'veces');

/** Lo que añades frente a lo que escuchas: solo con tu historial (lo descargado o tu diario) en este navegador. */
async function pintarCruce(ctx: Ctx, xs: Anadida[]) {
  const q = (id: string) => ctx.vista.querySelector<HTMLElement>(`#${id}`)!;
  const yo = ++cruceTurno;
  const h = await miHistorial(state.user?.account_id || state.user?.id || 'sin-cuenta').catch(() => null);
  if (!ctx.vigente() || yo !== cruceTurno) return;
  const pon = q('cr-pon'), faltan = q('cr-faltan');
  pon.removeAttribute('aria-busy');
  faltan.removeAttribute('aria-busy');
  q('cr-par').hidden = !h;
  q('cr-sin').hidden = !!h;
  if (!h) { pon.innerHTML = faltan.innerHTML = ''; return; }
  const r = cruzar(xs, h);
  if (r.consideradas >= 5) {
    const pct = Math.round((r.puestas / r.consideradas) * 100);
    q('cr-pon-sub').textContent = `De lo que añadiste desde el ${fecha(r.desde)}, vuelves a poner el ${pct} %. Las que más:`;
  }
  if (r.masPuestas.length) pon.innerHTML = r.masPuestas.map((x, i) => fila(x.t, i, `${nombres(x.t)} · En ${x.pl}`, veces(x.veces))).join('');
  else vacio(pon, 'Aún no has puesto ninguna de las que has añadido.');
  pintarFaltan(ctx, faltan, r.teFaltan, h);
}

/** Las que más pones sin tenerlas en tus playlists: el hueco de la portada y la portada cuando llega de Spotify. */
function pintarFaltan(ctx: Ctx, ol: HTMLElement, xs: { c: number; veces: number }[], h: Historial) {
  const g = h.g;
  if (!xs.length) { vacio(ol, 'Lo que más pones ya está en tus playlists.'); return; }
  // Guardarlas de una vez en una playlist nueva (las que traen id de Spotify).
  const card = ol.closest('section')!, ids = xs.map((x) => g.ids[x.c]).filter(Boolean);
  if (ids.length && !card.querySelector('.crear')) {
    card.querySelector('.sec-head')!.insertAdjacentHTML('beforeend', botonCrear('crear-faltan', 'GUARDARLAS'));
    activarCrear(card.querySelector<HTMLElement>('#crear-faltan')!, () => ({
      nombre: 'Te faltaban', descripcion: 'Las que más pones y no tenías en ninguna playlist. Hecha con Escuchas.', ids,
    }));
  }
  const html = (x: (typeof xs)[number], i: number, url: string, imgs?: Parameters<typeof foto>[0]) => {
    const nombre = g.canciones[x.c], artista = g.artistas[g.artistaDe[x.c]];
    return `<li><span class="n">${i + 1}</span>${imgs === undefined ? '<span class="sk sk-cover" aria-hidden="true"></span>' : foto(imgs, 48)}<div><b><a href="${esc(url)}" ${FUERA} title="${esc(nombre)}">${esc(nombre)}</a></b><span class="meta"><span title="${esc(artista)}">${esc(artista)}</span></span></div><span class="d"><span>${esc(veces(x.veces))}</span></span></li>`;
  };
  ol.innerHTML = xs.map((x, i) => html(x, i, enlaceCancion(g.canciones[x.c], g.artistas[g.artistaDe[x.c]], g.ids[x.c] || undefined))).join('');
  xs.forEach((x, i) => {
    void fichaCancion(g.canciones[x.c], g.artistas[g.artistaDe[x.c]], g.ids[x.c] || undefined).then((f) => {
      const li = ol.children[i];
      if (ctx.vigente() && li) li.outerHTML = html(x, i, f.url, f.imgs ?? []);
    });
  });
}

function pintarMeses(fig: HTMLElement, sub: HTMLElement, xs: Anadida[], hoy: Date) {
  fig.removeAttribute('aria-busy');
  const ms = porMes(xs, hoy), titulo = 'Canciones añadidas por mes';
  const max = ms.reduce((m, x, i, arr) => (x.n > arr[m].n ? i : m), 0);
  const largo = (x: { anio: number; mes: number }) => `${MESES_LARGOS[x.mes]} de ${x.anio}`;
  fig.innerHTML = `<div class="columnas"></div><figcaption>Canciones que añadiste a tus playlists cada mes, de los últimos doce.</figcaption>${
    tabla(titulo, ['Mes', 'Canciones'], ms.map((x) => [largo(x), num(x.n)]))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, ms.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${largo(x)}` })), {
    alto: 170, titulo, etiqueta: (i) => (i % 2 === 1 || i === 11 ? '' : MESES[ms[i].mes]), cifras: ms[max].n ? new Set([max]) : new Set(), formato: num, ...COLORES,
  });
  const total = ms.reduce((s, x) => s + x.n, 0);
  sub.textContent = !total ? 'No has añadido nada en el último año.'
    : `${cuantos(total, 'canción', 'canciones')} en el último año. El mes que más: ${largo(ms[max])}, con ${num(ms[max].n)}.`;
}

function pintarAnios(fig: HTMLElement, sub: HTMLElement, xs: Anadida[], hoy: Date) {
  fig.removeAttribute('aria-busy');
  const ys = porAnioGuardado(xs.filter((x) => x.ms !== null).map((x) => ({ added_at: new Date(x.ms!).toISOString() })), hoy);
  if (!ys.length) { fig.innerHTML = '<p class="vacio">Spotify no dice cuándo las añadiste.</p>'; sub.textContent = ''; return; }
  const max = ys.reduce((m, x, i, a) => (x.n > a[m].n ? i : m), 0), n = ys.length, titulo = 'Canciones añadidas por año';
  fig.innerHTML = `<div class="columnas"></div><figcaption>Canciones que añadiste a tus playlists cada año.</figcaption>${
    tabla(titulo, ['Año', 'Canciones'], ys.map((x) => [String(x.anio), num(x.n)]))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, ys.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${x.anio}` })), {
    alto: 170, titulo, etiqueta: (i) => (n <= 8 || (ys[n - 1].anio - ys[i].anio) % (n <= 16 ? 2 : 4) === 0 ? String(ys[i].anio) : ''),
    cifras: new Set([max]), formato: num, ...COLORES,
  });
  sub.textContent = n > 1 ? `Desde ${ys[0].anio}. El año que más: ${ys[max].anio}, con ${cuantos(ys[max].n, 'canción', 'canciones')}.` : `Todas en ${ys[0].anio}.`;
}

const fila = (t: Anadida['t'], i: number, abajo: string, d: string) =>
  `<li><span class="n">${i + 1}</span>${foto(t.album?.images, 48)}<div><b><a href="${esc(enlace(t.external_urls))}" ${FUERA} title="${esc(t.name)}">${esc(t.name)}</a></b><span class="meta">${
    t.explicit ? EXPLICITA : ''}<span title="${esc(abajo)}">${esc(abajo)}</span></span></div><span class="d"><span>${esc(d)}</span></span></li>`;

function pintarUltimas(ol: HTMLElement, xs: Anadida[]) {
  ol.removeAttribute('aria-busy');
  const us = ultimas(xs);
  if (!us.length) { vacio(ol, 'Spotify no dice cuándo las añadiste.'); return; }
  ol.innerHTML = us.map((x, i) => fila(x.t, i, `En ${x.pl.nombre} · ${nombres(x.t)}`, cuandoFue(new Date(x.ms!).toISOString()))).join('');
}

function pintarRepetidas(ol: HTMLElement, xs: Anadida[]) {
  ol.removeAttribute('aria-busy');
  const rs = repetidas(xs);
  if (!rs.length) { vacio(ol, 'Ninguna canción está en dos playlists tuyas: ¡no repites ni una!'); return; }
  // Debajo, en qué playlists la tienes: todas, con su enlace (se abren aquí mismo), no cortadas con «…».
  ol.innerHTML = rs.map((r, i) => fila(r.t, i, nombres(r.t), cuantos(r.pls.length, 'playlist', 'playlists'))
    .replace(/<\/div><span class="d">/, `<span class="en-pls">${r.pls.map((pl) => `<a href="#biblioteca/${encodeURIComponent(pl.id)}">${esc(pl.nombre)}</a>`).join('')}</span></div><span class="d">`)).join('');
}

async function pintarGeneros(ctx: Ctx, el: HTMLElement, sub: HTMLElement, top: ReturnType<typeof artistasQueMas>) {
  const gs = await generos(top).catch(() => null);
  if (!ctx.vigente() || !el.isConnected) return;
  el.removeAttribute('aria-busy');
  // Sin géneros: la tarjeta no sale (si aún se están buscando, se espera y se vuelve a mirar al llegar).
  const card = el.closest<HTMLElement>('section')!;
  if (!el.dataset.oye) { el.dataset.oye = '1'; alLlegarGeneros(el, () => { if (ctx.vigente()) void pintarGeneros(ctx, el, sub, top); }); }
  card.hidden = !gs?.length && !buscandoGeneros();
  if (!gs?.length) { if (card.hidden) el.innerHTML = ''; return; }
  el.innerHTML = barras(gs.map((g) => ({ nombre: g.nombre, valor: g.n })), (v) => cuantos(v, 'canción', 'canciones'));
}
