// Biblioteca → «Lo que añades a tus playlists»: las canciones que has metido tú en tus playlists, con cuándo,
// a quién, en cuáles y de qué época. Para quien no le da al corazón y lo guarda todo en playlists.
import {
  artistasDistintos, distintas, dondeMas, generos, misAnadidas, porMes, repetidas, ultimas, type Anadida, type Anadidas,
} from '../anadidas';
import { artistasQueMas, epocas, porAnioGuardado } from '../biblioteca';
import { ajustarTextos } from '../fit';
import { barras, columnas, num, tabla } from '../graficos';
import { state } from '../store';
import { cuantos, esc } from '../ui';
import { COLORES, cuandoFue, pintarEpocas, pintarQuienes, siFallaAqui, type Ctx } from './biblioteca';
import { conAviso, enlace, EXPLICITA, esqueletoFilas, FUERA, foto, nombres } from './piezas';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sk = '<span class="sk sk-graf" aria-hidden="true"></span>';
const skFilas = '<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(3);
const stat = (id: string, l: string) =>
  `<div class="stat" id="an-st-${id}"><span class="l">${l}</span><span class="v"><span class="sk sk-l corta" aria-hidden="true"></span></span><span class="n"></span></div>`;
const tarjeta = (id: string, titulo: string, sub: string, cuerpo: string) =>
  `<section class="card"><div class="sec-head"><div><h2>${titulo}</h2><p id="${id}-sub">${sub}</p></div></div>${cuerpo}</section>`;

export const htmlAnadidas = () => `
  <div class="sec-head an-cab" id="an"><div><h2>Lo que añades a tus playlists</h2><p id="an-sub">Las canciones que has metido tú en tus playlists, aunque no les des al corazón.</p></div></div>
  <div id="an-aviso"></div>
  <div class="stats" id="an-stats" aria-busy="true">${stat('total', 'Canciones añadidas')}${stat('dist', 'Canciones distintas')}${stat('art', 'Artistas distintos')}${stat('anio', 'Este año')}</div>
  <div class="two an-par">
    ${tarjeta('an-meses', 'Mes a mes', 'Lo que has añadido en el último año.', `<figure class="chart" id="an-meses" aria-busy="true">${sk}</figure>`)}
    ${tarjeta('an-anios', 'Año a año', '', `<figure class="chart" id="an-anios" aria-busy="true">${sk}</figure>`)}
  </div>
  <div class="two an-par">
    ${tarjeta('an-art', 'A quién más añades', 'Artistas con más canciones añadidas por ti.', `<div class="fill" id="an-art" aria-busy="true">${skFilas}</div>`)}
    ${tarjeta('an-ult', 'Lo último que has añadido', 'Y a qué playlist.', `<ol class="setlist fill" id="an-ult" aria-busy="true">${esqueletoFilas(5)}</ol>`)}
  </div>
  <div class="two an-par">
    ${tarjeta('an-gen', 'Tus géneros', 'Los de los artistas a los que más añades.', `<div class="fill" id="an-gen" aria-busy="true">${skFilas}</div>`)}
    ${tarjeta('an-pls', 'Dónde más añades', 'Tus playlists con más canciones puestas por ti.', `<div class="fill" id="an-pls" aria-busy="true">${skFilas}</div>`)}
  </div>
  <div class="two an-par">
    ${tarjeta('an-rep', 'Las que repites', 'Canciones que has metido en más de una playlist.', `<ol class="setlist fill" id="an-rep" aria-busy="true">${esqueletoFilas(5)}</ol>`)}
    ${tarjeta('an-dec', 'De qué época es', '', `<figure class="chart" id="an-dec" aria-busy="true">${sk}</figure>`)}
  </div>`;

const IDS = ['an-meses', 'an-anios', 'an-art', 'an-ult', 'an-gen', 'an-pls', 'an-rep', 'an-dec'];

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
  const top = artistasQueMas(xs.map((x) => x.t), 20);
  void pintarQuienes(ctx, q('an-art'), top.slice(0, 5), 'Spotify no dice de quién son.');
  pintarUltimas(q('an-ult'), xs);
  void pintarGeneros(ctx, q('an-gen'), q('an-gen-sub'), top);
  const pls = dondeMas(xs);
  q('an-pls').removeAttribute('aria-busy');
  q('an-pls').innerHTML = barras(pls.map((p) => ({ nombre: p.nombre, valor: p.n, url: `#biblioteca/${encodeURIComponent(p.id)}` })), (v) => cuantos(v, 'canción', 'canciones'));
  // Los enlaces a una playlist se abren aquí mismo.
  q('an-pls').querySelectorAll('a').forEach((x) => { x.removeAttribute('target'); x.removeAttribute('rel'); });
  pintarRepetidas(q('an-rep'), xs);
  pintarEpocas(q('an-dec'), q('an-dec-sub'), epocas(xs.map((x) => x.t), hoy), 'lo que añades');
  ajustarTextos(ctx.vista);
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
  ol.innerHTML = rs.map((r, i) => fila(r.t, i, `${nombres(r.t)} · ${r.pls.join(', ')}`, cuantos(r.pls.length, 'playlist', 'playlists'))).join('');
}

async function pintarGeneros(ctx: Ctx, el: HTMLElement, sub: HTMLElement, top: ReturnType<typeof artistasQueMas>) {
  const gs = await generos(top).catch(() => null);
  if (!ctx.vigente() || !el.isConnected) return;
  el.removeAttribute('aria-busy');
  if (!gs?.length) {
    sub.textContent = '';
    el.innerHTML = '<p class="vacio">Spotify no da los géneros de estos artistas.</p>';
    return;
  }
  el.innerHTML = barras(gs.map((g) => ({ nombre: g.nombre, valor: g.n })), (v) => cuantos(v, 'canción', 'canciones'));
}
