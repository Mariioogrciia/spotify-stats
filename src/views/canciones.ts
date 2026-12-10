// Canciones: tu setlist con lo que sube y baja, los artistas que más se repiten y tu top en cifras.
import type { TimeRange, Track } from '../api';
import { ajustarTextos } from '../fit';
import { barras } from '../graficos';
import { PERIODO, RANGES, state } from '../store';
import { cuantos, durText, esc, fechasPeriodo, fmtClock, icon } from '../ui';
import {
  COMPARA, conAviso, credito, enlace, enlaceArtista, escucharPeriodo, esqueletoFilas, esqueletoFotos, esqueletoHero, filaCancion, foto,
  fotosDeArtistas, FRASE_MOVIMIENTO, FUERA, movimiento, nombres, puestoCancion, puestos3, segHtml, siFalla, tile,
  topCanciones, verTodo,
} from './piezas';

/** Hasta la 10 se ven siempre; de la 11 a la 50, con «Ver las 50». */
const A_LA_VISTA = 10;
let turno = 0;

export function pintarCanciones(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }) {
  vista.innerHTML = `
    <div class="title-row">
      <div><h1>Tus canciones</h1><p class="sub" id="sub"></p></div>
      ${segHtml()}
    </div>
    <section class="card hero" id="hero" aria-label="Tu canción nº 1"></section>
    <section class="card" id="setlist">
      <div class="sec-head"><div><h2>Tu setlist</h2><p id="setlist-sub"></p></div></div>
      <ol class="tiles big" id="t1"></ol>
      <ol class="tiles small" id="t2"></ol>
      <ol class="setlist mas" id="t3" hidden></ol>
      <button class="more" type="button" id="ver" aria-controls="t3" aria-expanded="false" hidden></button>
    </section>
    <div class="two">
      <section class="card">
        <div class="sec-head"><div><h2>Repetidos en tu top</h2><p id="rep-sub">Artistas con más canciones en tu top.</p></div></div>
        <div class="fill" id="rep"></div>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>Tu top, en cifras</h2><p id="cifras-sub">Lo que suman tus canciones.</p></div></div>
        <ul class="mini-stats fill" id="cifras"></ul>
      </section>
    </div>
    ${credito()}`;

  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const ver = verTodo(q('ver') as HTMLButtonElement, q('t3'), 'las');
  escucharPeriodo(vista, () => periodo(vista, alCaducar, ver));
  periodo(vista, alCaducar, ver);
}

function periodo(vista: HTMLElement, alCaducar: () => void, ver: ReturnType<typeof verTodo>) {
  const r = state.range, yo = ++turno;
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), setlist = q('setlist'), rep = q('rep'), cifras = q('cifras');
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

  Promise.all(RANGES.map(([x]) => topCanciones(x)))
    .then(([c, m, l]) => {
      if (!vigente()) return;
      const tops: Record<TimeRange, Track[]> = { short_term: c?.items ?? [], medium_term: m?.items ?? [], long_term: l?.items ?? [] };
      const tracks = tops[r];
      if (tracks.length) q('sub').textContent = `Top ${tracks.length} · ${fechas}`;
      pintarSetlist(vista, tops, r, ver);
      pintarCifras(cifras, q('cifras-sub'), tracks);
      void repetidos(rep, q('rep-sub'), tracks, vigente);
    })
    .catch((e) => { if (vigente()) siFalla(e, alCaducar, () => {
      for (const x of [hero, setlist, rep, cifras]) x.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => periodo(vista, alCaducar, ver));
      setlist.hidden = true;
      rep.innerHTML = '<p class="vacio">Sin datos de este periodo por ahora.</p>';
      cifras.innerHTML = '<li class="vacio">Sin datos de este periodo por ahora.</li>';
    }); });
}

function pintarSetlist(vista: HTMLElement, tops: Record<TimeRange, Track[]>, r: TimeRange, ver: ReturnType<typeof verTodo>) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), setlist = q('setlist');
  hero.removeAttribute('aria-busy');
  setlist.removeAttribute('aria-busy');
  const tracks = tops[r];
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
    <div class="hero-text"><a class="nm" data-fit="128" href="${url}" ${FUERA} title="${esc(t.name)}">${esc(t.name)}</a>
      <p><strong>La que más has puesto ${PERIODO[r].en}.</strong> De ${esc(nombres(t))} · ${fmtClock(t.duration_ms)}${t.explicit ? ' · Explícita' : ''}.</p>
      ${puestos3(p)}
      <div class="actions"><a class="btn btn-ink" href="${url}" ${FUERA}>ESCUCHAR EN SPOTIFY ${icon('out')}</a></div></div>`;

  setlist.hidden = tracks.length < 2;
  const ficha = (x: Track, i: number) => ({ url: enlace(x.external_urls), imgs: x.album?.images, nombre: x.name, por: nombres(x), mov: movimiento(i, antes(x)) });
  q('t1').innerHTML = tracks.slice(1, 4).map((x, k) => tile(ficha(x, k + 1), k + 1, 'big')).join('');
  q('t2').innerHTML = tracks.slice(4, A_LA_VISTA).map((x, k) => tile(ficha(x, k + 4), k + 4, 'small')).join('');
  q('t2').hidden = tracks.length <= 4;
  // De la 11 a la 50, en filas: los títulos de canción son largos para fotos pequeñas. En dos columnas, de arriba abajo.
  const resto = tracks.slice(A_LA_VISTA, 50);
  q('t3').style.setProperty('--filas', String(Math.ceil(resto.length / 2)));
  q('t3').innerHTML = resto.map((x, k) => filaCancion(x, A_LA_VISTA + k, movimiento(A_LA_VISTA + k, antes(x)))).join('');
  ver(tracks.length, tracks.length > A_LA_VISTA);
  ajustarTextos(vista);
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
