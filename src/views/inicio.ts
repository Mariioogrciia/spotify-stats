// Inicio: tu nº 1 en grande, el resto de tu cartel, tus canciones y los nuevos del mes, con la API de Spotify.
import { ApiError, getTopArtists, getTopTracks, type Artist, type Image, type TimeRange, type Track } from '../api';
import { ajustarTextos } from '../fit';
import { logoCredito } from '../paleta';
import { LISTAS, once, PERIODO, RANGES, state, type Tab } from '../store';
import { esc, fechasPeriodo, fmtClock, icon, pickImage, primerNombre } from '../ui';
import { avisoHtml } from './avisos';

const topArtistas = (r: TimeRange) => once(`ta-${r}`, () => getTopArtists(r));
const topCanciones = (r: TimeRange) => once(`tt-${r}`, () => getTopTracks(r));
const FUERA = 'target="_blank" rel="noopener"';
const rk = (i: number) => String(i + 1).padStart(2, '0');
const ver = (tab: Tab, texto: string) => (LISTAS.has(tab) ? `<a href="#${tab}">${texto}</a>` : '');

/** Foto o portada de Spotify; si no hay ninguna, un hueco con un icono (nunca una imagen inventada). */
function foto(images: Image[] | undefined, css: number, { cls = '', alt = '', lazy = true } = {}): string {
  const src = pickImage(images, css);
  return src
    ? `<img${cls ? ` class="${cls}"` : ''} src="${esc(src)}" alt="${esc(alt)}" width="${css}" height="${css}"${lazy ? ' loading="lazy"' : ''}>`
    : `<span class="sin-foto${cls ? ` ${cls}` : ''}" aria-hidden="true">${icon('note')}</span>`;
}

const esqueletoFilas = () => '<li aria-hidden="true"><span class="sk sk-fila"></span></li>'.repeat(5);

/** Sustituye el contenido por un aviso con «Volver a probar». */
function conAviso(cont: HTMLElement, e: unknown, reintentar: () => void, envolver = (h: string) => h) {
  cont.innerHTML = envolver(avisoHtml(e, { reintentar: true }));
  cont.querySelector('[data-action="reintentar"]')?.addEventListener('click', reintentar);
}

let turno = 0;

export function pintarInicio(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }) {
  vista.innerHTML = `
    <div class="title-row">
      <div><h1>Hola, ${esc(primerNombre(state.user))}</h1><p class="sub" id="sub"></p></div>
      <div class="seg" role="group" aria-label="Periodo">${RANGES.map(([r, l]) =>
        `<button type="button" data-range="${r}" aria-pressed="${r === state.range}">${l}</button>`).join('')}</div>
    </div>
    <section class="card hero" id="hero" aria-label="Tu nº 1"></section>
    <section class="card" id="resto">
      <div class="sec-head"><h2>El resto de tu cartel</h2>${ver('artistas', 'Ver los 50')}</div>
      <ol class="tiles big" id="big"></ol>
      <ol class="tiles small" id="small"></ol>
    </section>
    <div class="two">
      <section class="card">
        <div class="sec-head"><div><h2>Tus canciones</h2><p id="tracks-sub"></p></div>${ver('canciones', 'Ver las 50')}</div>
        <ol class="setlist fill" id="tracks"></ol>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>Nuevos en tu cartel</h2><p>Este mes sí, en todo el año no.</p></div>${ver('artistas', 'Ver todos')}</div>
        <ol class="plist fill" id="new"></ol>
      </section>
    </div>
    <footer class="credit">Datos de <img class="logo-credito" src="${logoCredito()}" alt="Spotify" width="96" height="26"></footer>`;

  const seg = vista.querySelector<HTMLElement>('.seg')!;
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-range]');
    if (!b || b.dataset.range === state.range) return;
    state.range = b.dataset.range as TimeRange;
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    periodo(vista, alCaducar);
  });
  periodo(vista, alCaducar);
  void nuevos(vista, alCaducar);
}

/** Lo que depende del periodo elegido: el nº 1, el resto del cartel y tus canciones. */
function periodo(vista: HTMLElement, alCaducar: () => void) {
  const r = state.range, yo = ++turno;
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), resto = q('resto'), tracks = q('tracks');
  const vigente = () => yo === turno && hero.isConnected;
  q('sub').textContent = `${PERIODO[r].titulo} · ${fechasPeriodo(PERIODO[r].dias)}`;
  q('tracks-sub').textContent = PERIODO[r].canciones;

  // Mientras llega: el esqueleto de cada parte (si ya estaba pedido, se sustituye antes de pintarse).
  hero.classList.remove('hero-vacio');
  hero.setAttribute('aria-busy', 'true');
  hero.innerHTML = `<span class="sk sk-art" aria-hidden="true"></span><div class="hero-text" aria-hidden="true"><span class="sk sk-nm"></span><span class="sk sk-l"></span><span class="sk sk-l corta"></span><span class="sk sk-btn"></span></div>`;
  resto.hidden = false;
  resto.setAttribute('aria-busy', 'true');
  q('big').innerHTML = '<li aria-hidden="true"><span class="sk sk-tile"></span><span class="sk sk-cap"></span></li>'.repeat(3);
  q('small').hidden = false;
  q('small').innerHTML = '<li aria-hidden="true"><span class="sk sk-tile"></span><span class="sk sk-cap"></span></li>'.repeat(6);
  tracks.setAttribute('aria-busy', 'true');
  tracks.innerHTML = esqueletoFilas();

  const fallo = (e: unknown, pintarAviso: () => void) => {
    if (!vigente()) return;
    if (e instanceof ApiError && e.status === 401) { alCaducar(); return; }
    pintarAviso();
  };
  topArtistas(r)
    .then((d) => { if (vigente()) cartel(vista, d?.items ?? [], r); })
    .catch((e) => fallo(e, () => {
      hero.removeAttribute('aria-busy');
      resto.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => periodo(vista, alCaducar));
      resto.hidden = true;
    }));
  topCanciones(r)
    .then((d) => { if (vigente()) canciones(tracks, d?.items ?? []); })
    .catch((e) => fallo(e, () => {
      tracks.removeAttribute('aria-busy');
      conAviso(tracks, e, () => periodo(vista, alCaducar), (h) => `<li class="li-aviso">${h}</li>`);
    }));
}

function cartel(vista: HTMLElement, arts: Artist[], r: TimeRange) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), resto = q('resto');
  hero.removeAttribute('aria-busy');
  resto.removeAttribute('aria-busy');
  if (!arts.length) {
    hero.classList.add('hero-vacio');
    hero.innerHTML = `<div class="hero-text"><span class="nm">Aún no hay cartel</span>
      <p>Spotify todavía no tiene tu top de este periodo. Escucha un poco más y vuelve en unos días.</p></div>`;
    resto.hidden = true;
    return;
  }
  const a = arts[0], url = esc(a.external_urls.spotify);
  hero.innerHTML = `${foto(a.images, 400, { cls: 'hero-art', alt: `Foto de ${a.name}`, lazy: false })}
    <div class="hero-text"><a class="nm" data-fit="128" href="${url}" ${FUERA} title="${esc(a.name)}">${esc(a.name)}</a>
      <p><strong>Cabeza de tu cartel.</strong> Es quien más has escuchado ${PERIODO[r].en}.</p>
      <div class="actions"><a class="btn btn-ink" href="${url}" ${FUERA}>ESCUCHAR EN SPOTIFY ${icon('out')}</a></div></div>`;
  resto.hidden = arts.length < 2;
  q('big').innerHTML = arts.slice(1, 4).map((x, k) => tile(x, k + 1, true)).join('');
  const peq = arts.slice(4, 10);
  q('small').hidden = !peq.length;
  q('small').innerHTML = peq.map((x, k) => tile(x, k + 4, false)).join('');
  ajustarTextos(vista);
}

const tile = (a: Artist, i: number, big: boolean) =>
  `<li><a href="${esc(a.external_urls.spotify)}" ${FUERA} title="${esc(a.name)}">${foto(a.images, big ? 260 : 130)}<span class="cap"><span class="rk">${rk(i)}</span><span><span class="nm">${esc(a.name)}</span></span></span></a></li>`;

function canciones(ol: HTMLElement, tracks: Track[]) {
  ol.removeAttribute('aria-busy');
  ol.innerHTML = tracks.length
    ? tracks.slice(0, 5).map((t, i) => `<li><span class="n">${i + 1}</span>${foto(t.album?.images, 48)}<div><b><a href="${esc(t.external_urls?.spotify ?? '')}" ${FUERA}>${esc(t.name)}</a></b><span class="meta">${
      t.explicit ? '<span class="e"><span aria-hidden="true">E</span><span class="sr">Explícita</span></span>' : ''}<span>${esc(t.artists.map((x) => x.name).join(', '))}</span></span></div><span class="d">${fmtClock(t.duration_ms)}</span></li>`).join('')
    : '<li class="vacio">Aún no hay canciones en tu top de este periodo.</li>';
}

/** Nuevos en tu cartel: en tu top de 4 semanas y no en el del último año. No depende del periodo elegido. */
async function nuevos(vista: HTMLElement, alCaducar: () => void) {
  const ol = vista.querySelector<HTMLElement>('#new')!;
  ol.setAttribute('aria-busy', 'true');
  ol.innerHTML = esqueletoFilas();
  try {
    const [corto, largo] = await Promise.all([topArtistas('short_term'), topArtistas('long_term')]);
    if (!ol.isConnected) return;
    const de = new Set((largo?.items ?? []).map((a) => a.id));
    const mes = corto?.items ?? [];
    const n = mes.map((a, i) => ({ a, i })).filter(({ a }) => !de.has(a.id)).slice(0, 5);
    ol.innerHTML = n.length
      ? n.map(({ a, i }) => `<li><a href="${esc(a.external_urls.spotify)}" ${FUERA}>${foto(a.images, 56)}<span><b>${esc(a.name)}</b><span>nº ${i + 1} este mes</span></span></a></li>`).join('')
      : mes.length
        ? '<li class="vacio">Este mes repites con los de siempre: nadie nuevo en tu cartel.</li>'
        : '<li class="vacio">Aún no hay artistas en tu top de este mes.</li>';
  } catch (e) {
    if (!ol.isConnected) return;
    if (e instanceof ApiError && e.status === 401) { alCaducar(); return; }
    conAviso(ol, e, () => void nuevos(vista, alCaducar), (h) => `<li class="li-aviso">${h}</li>`);
  } finally {
    ol.removeAttribute('aria-busy');
  }
}
