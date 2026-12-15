// Canciones: tu setlist con lo que sube y baja, los artistas que más se repiten, tu top en cifras, de qué época es
// y cuánto duran sus canciones.
import { activarPestanas, htmlPestanas, htmlSiguiente, type Pestanas } from '../pestanas';
import { activarCrear, botonCrear } from '../crear';
import type { TimeRange, Track } from '../api';
import { epocas } from '../biblioteca';
import { ajustarTextos } from '../fit';
import { claveCancion, contadasUltimos, deCancion, HUECO_DESDE, huecoCancion, pintarRanking, rellenar, seguirRellenando } from '../contadas';
import { barras, columnas, num, tabla } from '../graficos';
import { PERIODO, RANGES, state } from '../store';
import { cuantos, decadaLarga, durText, esc, fechasPeriodo, fmtClock, icon } from '../ui';
import {
  COMPARA, conAviso, credito, enlace, enlaceArtista, escucharPeriodo, esqueletoFilas, esqueletoFotos, esqueletoHero, filaCancion, foto,
  fotosDeArtistas, FRASE_MOVIMIENTO, FUERA, movimiento, nombres, puestoCancion, puestos3, segHtml, siFalla, tile,
  topCanciones, verTodo,
} from './piezas';

/** Hasta la 10 se ven siempre; de la 11 a la 50, con «Ver las 50». */
const A_LA_VISTA = 10;
let turno = 0;

const PESTANAS: Pestanas = [['setlist', 'Tu setlist'], ['contadas', 'Veces y minutos'], ['olvidadas', 'Olvidadas'], ['repetidos', 'Repetidos'], ['cifras', 'En cifras'], ['epocas', 'Épocas']];
/** Las olvidadas que se ven a la vista (en la playlist van todas). */
const OLVIDADAS = 10;

export function pintarCanciones(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }) {
  vista.innerHTML = `
    <div class="title-row">
      <div><h1>Tus canciones</h1><p class="sub" id="sub"></p></div>
      ${segHtml()}
    </div>
    <section class="card hero hero-mini hero-ligero" id="hero" aria-label="Tu canción nº 1"></section>
    ${htmlPestanas('canciones', PESTANAS, 'Qué parte de tus canciones', true)}
    <section class="card" id="setlist" data-pest="setlist">
      <div class="sec-head"><div><h2>Tu setlist</h2><p id="setlist-sub"></p></div></div>
      ${HUECO_DESDE}
      <ol class="tiles big" id="t1"></ol>
      <ol class="tiles small" id="t2"></ol>
      <ol class="setlist mas" id="t3" hidden></ol>
      <button class="more" type="button" id="ver" aria-controls="t3" aria-expanded="false" hidden></button>
      ${botonCrear('crear-top', 'GUARDAR ESTE TOP COMO PLAYLIST')}
    </section>
    <section class="card" id="contadas" data-pest="contadas" aria-labelledby="contadas-h">
      <div class="sec-head"><div><h2 id="contadas-h">Contadas por la app</h2><p id="contadas-sub"></p></div></div>
      <div id="contadas-cuerpo" aria-busy="true">${'<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(5)}</div>
      <p class="privado">${icon('clock')}<span>Lo cuenta la app con tu diario de escuchas, también con la app cerrada (la nube lo apunta cada hora). Cuenta una vez cada escucha de 30 segundos o más. Lo de antes de vincular está en tu <a href="#historial">Historial</a> cuando subes tu descarga de datos.</span></p>
    </section>
    <section class="card" id="olv-card" data-pest="olvidadas" aria-labelledby="olv-h">
      <div class="sec-head"><div><h2 id="olv-h">Canciones olvidadas</h2><p id="olv-p">Estaban en tu top del último año y ya no salen en el de las últimas 4 semanas (ni las has puesto más de una vez). Vuelve a escucharlas.</p></div></div>
      <ol class="setlist" id="olv" aria-busy="true">${esqueletoFilas(5)}</ol>
      ${botonCrear('crear-olv', 'CREAR «TUS OLVIDADAS» EN SPOTIFY')}
    </section>
    <div class="two">
      <section class="card" data-pest="repetidos">
        <div class="sec-head"><div><h2>Repetidos en tu top</h2><p id="rep-sub">Artistas con más canciones en tu top.</p></div></div>
        <div class="fill" id="rep"></div>
      </section>
      <section class="card" data-pest="cifras">
        <div class="sec-head"><div><h2>Tu top, en cifras</h2><p id="cifras-sub">Lo que suman tus canciones.</p></div></div>
        <ul class="mini-stats fill" id="cifras"></ul>
      </section>
    </div>
    <div class="two">
      <section class="card" data-pest="epocas">
        <div class="sec-head"><div><h2>De qué época es tu top</h2><p id="dec-sub"></p></div></div>
        <figure class="chart" id="dec"></figure>
      </section>
      <section class="card" data-pest="cifras">
        <div class="sec-head"><div><h2>Cuánto duran</h2><p id="dur-sub"></p></div></div>
        <figure class="chart" id="dur"></figure>
      </section>
    </div>
    ${htmlSiguiente()}
    ${credito()}`;
  activarPestanas(vista, 'canciones', PESTANAS);

  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const ver = verTodo(q('ver') as HTMLButtonElement, q('t3'), 'las');
  escucharPeriodo(vista, () => periodo(vista, alCaducar, ver));
  periodo(vista, alCaducar, ver);
  // Tu top del periodo elegido, como playlist (con lo que haya pintado en ese momento).
  activarCrear(q('crear-top'), () => {
    const ts = topActual;
    if (!ts.length) return null;
    const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    return { nombre: `Tu top · ${PERIODO[state.range].titulo.replace(/^Tus? /, '')}`, descripcion: `${PERIODO[state.range].titulo}, a ${hoy}. Hecha con Escuchas.`, ids: ts.map((t) => t.id ?? '') };
  });
  void olvidadas(vista, alCaducar);
  const ranking = () => void pintarRanking(q('contadas-cuerpo'), q('contadas-sub'), 'canciones');
  ranking();
  seguirRellenando(vista, ranking);
}

/** Lo que hay ahora en el setlist (para «Guardar este top como playlist»). */
let topActual: Track[] = [];

/**
 * Canciones olvidadas: en tu top del último año y no en el de las últimas 4 semanas, en el orden del año. No depende
 * del periodo elegido (y no pide nada nuevo: son los mismos tops, ya pedidos).
 * Se compara canción a canción: una de ROA puede estar olvidada aunque ROA siga siendo tu nº 2 (escuchas otras suyas).
 * Para que no parezca un fallo, las de artistas que siguen en tu top de canciones del mes llevan la nota «ROA sigue en
 * tu top del mes con 4 canciones».
 */
async function olvidadas(vista: HTMLElement, alCaducar: () => void) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const ol = q('olv');
  let lista: Track[] = [];
  const listo = activarCrear(q('crear-olv'), () => (lista.length ? {
    nombre: 'Tus olvidadas', descripcion: 'Estaban en tu top del último año y ya no las pones. Hecha con Escuchas.', ids: lista.map((t) => t.id ?? ''),
  } : null));
  try {
    const [corto, largo, oidas] = await Promise.all([topCanciones('short_term'), topCanciones('long_term'), contadasUltimos(28).catch(() => null)]);
    if (!ol.isConnected) return;
    const mes = corto?.items ?? [], anio = largo?.items ?? [];
    // Cuántas canciones tiene cada artista en tu top del mes (por id y por nombre; sin pedir nada más a Spotify):
    // si el de la canción sigue ahí, no es que lo hayas olvidado a él.
    const delMes = new Map<string, number>();
    for (const t of mes) for (const a of new Set(t.artists.flatMap((x) => [x.id ?? '', x.name.toLocaleLowerCase('es')]).filter(Boolean))) delMes.set(a, (delMes.get(a) ?? 0) + 1);
    const cuantasDe = (a: Track['artists'][number]) => delMes.get(a.id ?? '') ?? delMes.get(a.name.toLocaleLowerCase('es')) ?? 0;
    const sigue = (t: Track) => t.artists.find((a) => cuantasDe(a) > 0);
    // El top de 4 semanas de Spotify va con retraso y solo tiene 50: una que la app te ha visto poner 2 veces o más en
    // las últimas 4 semanas no está olvidada, aunque no salga en él.
    const laPones = (t: Track) => !!oidas && (deCancion(oidas, t.id ?? '', claveCancion(t.name, t.artists[0]?.name ?? ''))?.veces ?? 0) >= 2;
    const todas = anio.filter((t) => puestoCancion(t, mes) < 0 && !laPones(t));
    lista = todas;
    const conArtista = todas.filter((t) => sigue(t)).length;
    ol.removeAttribute('aria-busy');
    q('olv-p').textContent = lista.length
      ? `${cuantos(lista.length, 'canción estaba', 'canciones estaban')} en tu top del último año y ya no ${lista.length === 1 ? 'sale' : 'salen'} en el de las últimas 4 semanas.${
        conArtista ? ' Se mira canción a canción: si su artista sigue en tu top del mes, lo verás debajo del nombre.' : ' Vuelve a escucharlas.'}`
      : 'Estaban en tu top del último año y ya no salen en el de las últimas 4 semanas.';
    const nota = (t: Track) => { const a = sigue(t); return a ? `<span class="olv-sigue">${icon('mic')}${esc(a.name)} sigue en tu top del mes con ${cuantos(cuantasDe(a), 'canción', 'canciones')}</span>` : ''; };
    ol.innerHTML = lista.length
      ? lista.slice(0, OLVIDADAS).map((t) => filaCancion(t, anio.indexOf(t), undefined, nota(t))).join('')
        + (lista.length > OLVIDADAS ? `<li class="vacio">Y ${cuantos(lista.length - OLVIDADAS, 'más', 'más')} en la playlist.</li>` : '')
      : anio.length ? '<li class="vacio">No has olvidado ninguna: todo tu top del año sigue sonando este mes.</li>'
        : '<li class="vacio">Spotify aún no tiene tu top del último año.</li>';
    listo();
  } catch (e) {
    if (!ol.isConnected) return;
    ol.removeAttribute('aria-busy');
    siFalla(e, alCaducar, () => conAviso(ol, e, () => { ol.setAttribute('aria-busy', 'true'); void olvidadas(vista, alCaducar); }, (h) => `<li class="li-aviso">${h}</li>`));
  }
}

function periodo(vista: HTMLElement, alCaducar: () => void, ver: ReturnType<typeof verTodo>) {
  const r = state.range, yo = ++turno;
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), setlist = q('setlist'), rep = q('rep'), cifras = q('cifras'), dec = q('dec'), dur = q('dur');
  const vigente = () => yo === turno && hero.isConnected;
  const fechas = `${PERIODO[r].titulo} · ${fechasPeriodo(PERIODO[r].dias)}`;
  q('sub').textContent = fechas;
  q('setlist-sub').textContent = FRASE_MOVIMIENTO[r];

  hero.classList.remove('hero-vacio');
  hero.setAttribute('aria-busy', 'true');
  hero.innerHTML = esqueletoHero();
  setlist.hidden = false;
  setlist.setAttribute('aria-busy', 'true');
  q('t1').innerHTML = esqueletoFotos(3);
  q('t2').innerHTML = esqueletoFotos(6);
  q('t2').hidden = false;
  rep.setAttribute('aria-busy', 'true');
  rep.innerHTML = '<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(5);
  cifras.setAttribute('aria-busy', 'true');
  cifras.innerHTML = esqueletoFilas();
  for (const f of [dec, dur]) {
    f.setAttribute('aria-busy', 'true');
    f.innerHTML = '<span class="sk sk-graf" aria-hidden="true"></span>';
  }

  Promise.all(RANGES.map(([x]) => topCanciones(x)))
    .then(([c, m, l]) => {
      if (!vigente()) return;
      const tops: Record<TimeRange, Track[]> = { short_term: c?.items ?? [], medium_term: m?.items ?? [], long_term: l?.items ?? [] };
      const tracks = tops[r];
      if (tracks.length) q('sub').textContent = `Top ${tracks.length} · ${fechas}`;
      pintarSetlist(vista, tops, r, ver);
      pintarCifras(cifras, q('cifras-sub'), tracks);
      pintarDecadas(dec, q('dec-sub'), tracks);
      pintarDuraciones(dur, q('dur-sub'), tracks);
      void repetidos(rep, q('rep-sub'), tracks, vigente);
    })
    .catch((e) => { if (vigente()) siFalla(e, alCaducar, () => {
      for (const x of [hero, setlist, rep, cifras, dec, dur]) x.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => periodo(vista, alCaducar, ver));
      setlist.hidden = true;
      rep.innerHTML = '<p class="vacio">Sin datos de este periodo por ahora.</p>';
      cifras.innerHTML = '<li class="vacio">Sin datos de este periodo por ahora.</li>';
      dec.innerHTML = dur.innerHTML = '<p class="vacio">Sin datos de este periodo por ahora.</p>';
    }); });
}

function pintarSetlist(vista: HTMLElement, tops: Record<TimeRange, Track[]>, r: TimeRange, ver: ReturnType<typeof verTodo>) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), setlist = q('setlist');
  hero.removeAttribute('aria-busy');
  setlist.removeAttribute('aria-busy');
  const tracks = tops[r];
  topActual = tracks;
  const caja = q('crear-top');
  if (caja) { const b = caja.querySelector<HTMLButtonElement>('.btn-crear'); if (b) b.disabled = !tracks.length; }
  if (!tracks.length) {
    hero.classList.add('hero-vacio');
    hero.innerHTML = `<div class="hero-text"><span class="nm">Aún no hay setlist</span>
      <p>Spotify todavía no tiene tus canciones top de este periodo. Escucha un poco más y vuelve en unos días.</p></div>`;
    setlist.hidden = true;
    return;
  }
  const otro = COMPARA[r];
  const antes = (t: Track) => (otro ? puestoCancion(t, tops[otro]) : undefined);

  const t = tracks[0], url = esc(enlace(t.external_urls));
  const p = Object.fromEntries(RANGES.map(([x]) => [x, puestoCancion(t, tops[x])])) as Record<TimeRange, number>;
  hero.innerHTML = `${foto(t.album?.images, 400, { cls: 'hero-art', alt: `Portada de ${t.name}`, lazy: false })}
    <div class="hero-text"><span class="hero-eti">${icon('note')} Tu canción nº 1</span><a class="nm" data-fit="72" href="${url}" ${FUERA} title="${esc(t.name)}">${esc(t.name)}</a>
      <p><strong>La que más has puesto ${PERIODO[r].en}.</strong> De ${esc(nombres(t))} · ${fmtClock(t.duration_ms)}${t.explicit ? ' · Explícita' : ''}.</p>
      ${puestos3(p)}
      <p class="hero-cont">${huecoCancion(t.id, t.name, t.artists[0]?.name ?? '', true)}</p>
      <div class="actions"><a class="btn btn-ink" href="${url}" ${FUERA}>ESCUCHAR EN SPOTIFY ${icon('out')}</a></div></div>`;

  setlist.hidden = tracks.length < 2;
  const ficha = (x: Track, i: number) => ({ url: enlace(x.external_urls), imgs: x.album?.images, nombre: x.name, por: nombres(x), mov: movimiento(i, antes(x)), extra: huecoCancion(x.id, x.name, x.artists[0]?.name ?? '') });
  q('t1').innerHTML = tracks.slice(1, 4).map((x, k) => tile(ficha(x, k + 1), k + 1, 'big')).join('');
  q('t2').innerHTML = tracks.slice(4, A_LA_VISTA).map((x, k) => tile(ficha(x, k + 4), k + 4, 'small')).join('');
  q('t2').hidden = tracks.length <= 4;
  // De la 11 a la 50, en filas: los títulos de canción son largos para fotos pequeñas. En dos columnas, de arriba abajo.
  const resto = tracks.slice(A_LA_VISTA, 50);
  q('t3').style.setProperty('--filas', String(Math.ceil(resto.length / 2)));
  q('t3').innerHTML = resto.map((x, k) => filaCancion(x, A_LA_VISTA + k, movimiento(A_LA_VISTA + k, antes(x)), huecoCancion(x.id, x.name, x.artists[0]?.name ?? ''))).join('');
  ver(tracks.length, tracks.length > A_LA_VISTA);
  ajustarTextos(vista);
  void rellenar(vista);
  void pintarRanking(q('contadas-cuerpo'), q('contadas-sub'), 'canciones');
}

/** Repetidos: los artistas con más canciones en tu top (cuentan también las colaboraciones). */
async function repetidos(cont: HTMLElement, sub: HTMLElement, tracks: Track[], vigente: () => boolean) {
  sub.textContent = tracks.length > 1 ? `Artistas con más canciones entre tus ${tracks.length}.` : 'Artistas con más canciones en tu top.';
  const n = new Map<string, { id: string | null; nombre: string; url: string; veces: number; primero: number }>();
  tracks.forEach((t, i) => {
    for (const a of t.artists) {
      const clave = a.id ?? a.name, x = n.get(clave);
      if (x) x.veces++;
      else n.set(clave, { id: a.id, nombre: a.name, url: enlaceArtista(a), veces: 1, primero: i });
    }
  });
  const top = [...n.values()].filter((x) => x.veces >= 2).sort((x, y) => y.veces - x.veces || x.primero - y.primero).slice(0, 5);
  if (!top.length) {
    cont.removeAttribute('aria-busy');
    cont.innerHTML = `<p class="vacio">${tracks.length ? 'Nadie repite: cada canción de tu top es de un artista distinto.' : 'Aún no hay canciones en tu top de este periodo.'}</p>`;
    return;
  }
  const fotos = await fotosDeArtistas(top.map((x) => x.id), 32);
  if (!vigente()) return;
  cont.removeAttribute('aria-busy');
  cont.innerHTML = barras(top.map((x) => ({ nombre: x.nombre, valor: x.veces, url: x.url, img: (x.id && fotos.get(x.id)) || null })),
    (v) => cuantos(v, 'canción', 'canciones'));
}

const anioDe = (t: Track) => Number.parseInt(t.album?.release_date ?? '', 10) || 0;

/** Tu top en cifras: lo que dura seguido, cuántos artistas, las explícitas, las de este año y la más antigua. */
function pintarCifras(ul: HTMLElement, sub: HTMLElement, tracks: Track[]) {
  ul.removeAttribute('aria-busy');
  const n = tracks.length;
  sub.textContent = n > 1 ? `Lo que suman tus ${n} canciones.` : 'Lo que suman tus canciones.';
  if (!n) { ul.innerHTML = '<li class="vacio">Aún no hay canciones en tu top de este periodo.</li>'; return; }
  const anio = new Date().getFullYear();
  const conAnio = tracks.map((t) => ({ t, y: anioDe(t) })).filter((x) => x.y > 0);
  const antigua = conAnio.reduce<(typeof conAnio)[number] | null>((m, x) => (!m || x.y < m.y ? x : m), null);
  const filas: [string, string][] = [
    ['Duración total', durText(tracks.reduce((s, t) => s + t.duration_ms, 0))],
    ['Artistas distintos', String(new Set(tracks.flatMap((t) => t.artists.map((a) => a.id ?? a.name))).size)],
    ['Explícitas', `${tracks.filter((t) => t.explicit).length} de ${n}`],
    [`Estrenadas en ${anio}`, conAnio.length ? `${conAnio.filter((x) => x.y === anio).length} de ${n}` : '—'],
  ];
  ul.innerHTML = filas.map(([l, v]) => `<li><span>${esc(l)}</span><b>${esc(v)}</b></li>`).join('')
    + (antigua
      ? `<li><span>La más antigua<a class="cual" href="${esc(enlace(antigua.t.external_urls))}" ${FUERA}>${esc(antigua.t.name)} · ${esc(nombres(antigua.t))}</a></span><b>${antigua.y}</b></li>`
      : '<li><span>La más antigua</span><b>—</b></li>');
}

const COLORES = { marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--ink)', linea: 'var(--line)' };
/** Los índices con algo, para poner la cifra encima de cada columna (no solo de la más alta). */
const conValor = (xs: { n: number }[]) => new Set(xs.flatMap((x, i) => (x.n ? [i] : [])));
const masAlta = (xs: { n: number }[]) => xs.reduce((m, x, i, a) => (x.n > a[m].n ? i : m), 0);

/** De qué época es tu top: canciones por década en que salieron y cuántos años tienen de media. */
function pintarDecadas(fig: HTMLElement, sub: HTMLElement, tracks: Track[]) {
  fig.removeAttribute('aria-busy');
  const e = epocas(tracks);
  if (!e.porDecada.length || e.edadMedia === null) {
    sub.textContent = '';
    fig.innerHTML = `<p class="vacio">${tracks.length ? 'Spotify no dice de qué año son.' : 'Aún no hay canciones en tu top de este periodo.'}</p>`;
    return;
  }
  const edad = Math.round(e.edadMedia);
  const media = edad >= 1 ? `De media, salieron hace ${cuantos(edad, 'año', 'años')}.` : 'De media, son de este mismo año.';
  // Con una o dos décadas, una barra por año dice más (47 de 50 de 2026 eran una sola barra «2020»).
  if (e.porDecada.length <= 2 && e.porAnio.length >= 2) {
    const ys = e.porAnio, max = masAlta(ys), titulo = 'Canciones de tu top por año';
    sub.textContent = `${media} Tu año: ${ys[max].anio}.`;
    fig.innerHTML = `<div class="columnas"></div><figcaption>Según el año en que salió el disco de cada una.</figcaption>${
      tabla(titulo, ['Año', 'Canciones'], ys.map((x) => [String(x.anio), num(x.n)]))}`;
    columnas(fig.querySelector<HTMLElement>('.columnas')!, ys.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${x.anio}` })), {
      alto: 170, titulo, etiqueta: (i) => (ys.length <= 6 ? String(ys[i].anio) : `’${String(ys[i].anio).slice(2)}`),
      cifras: conValor(ys), formato: num, ...COLORES,
    });
    return;
  }
  const xs = e.porDecada, max = masAlta(xs), titulo = 'Canciones de tu top por década';
  sub.textContent = `${media} Tu década: los ${xs[max].decada}.`;
  fig.innerHTML = `<div class="columnas"></div><figcaption>Según el año en que salió el disco de cada una.</figcaption>${
    tabla(titulo, ['Década', 'Canciones'], xs.map((x) => [decadaLarga(x.decada), num(x.n)]))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, xs.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${decadaLarga(x.decada)}` })), {
    alto: 170, titulo, etiqueta: (i) => (xs.length <= 6 || i % 2 === 0 ? String(xs[i].decada) : ''),
    cifras: xs.length <= 8 ? conValor(xs) : new Set([max]), formato: num, ...COLORES,
  });
}

/** Tramos de duración, en minutos: [desde, hasta). */
const TRAMOS: [number, number, string, string][] = [
  [0, 2, '<2', 'Menos de 2 min'], [2, 3, '2–3', 'De 2 a 3 min'], [3, 4, '3–4', 'De 3 a 4 min'],
  [4, 5, '4–5', 'De 4 a 5 min'], [5, Infinity, '5+', '5 min o más'],
];

/** Cuánto duran las canciones de tu top: cuántas hay en cada tramo, la media y la más larga. */
function pintarDuraciones(fig: HTMLElement, sub: HTMLElement, tracks: Track[]) {
  fig.removeAttribute('aria-busy');
  if (!tracks.length) {
    sub.textContent = '';
    fig.innerHTML = '<p class="vacio">Aún no hay canciones en tu top de este periodo.</p>';
    return;
  }
  const xs = TRAMOS.map(([a, b, corta, larga]) => ({
    corta, larga, n: tracks.filter((t) => t.duration_ms >= a * 60000 && t.duration_ms < b * 60000).length,
  }));
  const titulo = 'Canciones de tu top por duración';
  const media = tracks.reduce((s, t) => s + t.duration_ms, 0) / tracks.length;
  const larga = tracks.reduce((m, t) => (t.duration_ms > m.duration_ms ? t : m));
  sub.innerHTML = `De media, ${esc(fmtClock(media))}. La más larga: <a href="${esc(enlace(larga.external_urls))}" ${FUERA}>${esc(larga.name)}</a> (${esc(fmtClock(larga.duration_ms))}).`;
  fig.innerHTML = `<div class="columnas"></div><figcaption>Cuántas canciones de tu top hay en cada tramo de duración.</figcaption>${
    tabla(titulo, ['Duración', 'Canciones'], xs.map((x) => [x.larga, num(x.n)]))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, xs.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'canción', 'canciones')}|${x.larga}` })), {
    alto: 170, titulo, etiqueta: (i) => `${xs[i].corta} min`, cifras: conValor(xs), formato: num, ...COLORES,
  });
}
