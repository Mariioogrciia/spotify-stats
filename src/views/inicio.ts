// Inicio: tu nº 1 en grande, el resto de tu cartel, tus canciones y los nuevos del mes, con la API de Spotify.
import { activarPestanas, htmlPestanas, htmlSiguiente, type Pestanas } from '../pestanas';
import type { Artist, TimeRange, Track } from '../api';
import { ajustarTextos } from '../fit';
import { PERIODO, state, type Tab } from '../store';
import { esc, fechasPeriodo, icon, primerNombre } from '../ui';
import { racha } from '../racha';
import {
  btnMas, conAviso, credito, enlace, escucharPeriodo, esqueletoFilas, esqueletoFotos, esqueletoHero, filaCancion, foto, FUERA,
  masEnLista, segHtml, siFalla, tile, topArtistas, topCanciones,
} from './piezas';

const ver = (tab: Tab, texto: string, id: string) => `<a href="#${tab}" id="${id}">${texto}</a>`;
/** «Ver los N» con los que hay de verdad (Spotify a veces da 49): el mismo número que dice el top de esa pestaña. */
const verCuantos = (a: HTMLElement | null, n: number, palabra: 'los' | 'las') => { if (a) a.textContent = n ? `Ver ${palabra} ${n}` : `Ver ${palabra === 'los' ? 'todos' : 'todas'}`; };

let turno = 0;

const PESTANAS: Pestanas = [['cartel', 'Tu cartel'], ['canciones', 'Tus canciones'], ['nuevos', 'Nuevos'], ['compat', 'Compatibilidad']];

export function pintarInicio(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }) {
  vista.innerHTML = `
    <div class="title-row">
      <div><h1>Hola, ${esc(primerNombre(state.user))}</h1><p class="sub" id="sub"></p></div>
      ${segHtml()}
    </div>
    <section class="card hero hero-mini" id="hero" aria-label="Tu nº 1"></section>
    <section class="card racha" id="racha" aria-label="Tu racha" hidden></section>
    ${htmlPestanas('inicio', PESTANAS, 'Qué parte del inicio')}
    <section class="card" id="resto" data-pest="cartel">
      <div class="sec-head"><h2>El resto de tu cartel</h2>${ver('artistas', 'Ver todos', 'ver-art')}</div>
      <ol class="tiles big" id="big"></ol>
      <ol class="tiles small" id="small"></ol>
    </section>
    <div class="two">
      <section class="card" data-pest="canciones">
        <div class="sec-head"><div><h2>Tus canciones</h2><p id="tracks-sub"></p></div>${ver('canciones', 'Ver todas', 'ver-can')}</div>
        <ol class="setlist fill" id="tracks"></ol>
      </section>
      <section class="card" data-pest="nuevos">
        <div class="sec-head"><div><h2>Nuevos en tu cartel</h2><p>Este mes sí, en todo el año no.</p></div>${btnMas('new-ver', 'new')}</div>
        <ol class="plist fill" id="new"></ol>
      </section>
    </div>
    <section class="card wr-entrada compat-entrada" data-pest="compat" aria-labelledby="compat-h">
      <div><h2 id="compat-h">¿Cuánto os parecéis?</h2><p>Manda tu tarjeta de gustos a un amigo y mirad vuestra compatibilidad musical.</p></div>
      <a class="btn btn-ink" href="#compatibilidad">VER COMPATIBILIDAD</a>
    </section>
    ${htmlSiguiente()}
    ${credito()}`;
  activarPestanas(vista, 'inicio', PESTANAS);

  escucharPeriodo(vista, () => periodo(vista, alCaducar));
  periodo(vista, alCaducar);
  void nuevos(vista, alCaducar);
  void pintarRacha(vista);
  const otraVez = () => { if (!vista.querySelector('#racha')) { removeEventListener('diario', otraVez); return; } void pintarRacha(vista); };
  addEventListener('diario', otraVez);
}

/** Tu racha de días seguidos con música y el próximo logro (src/racha.ts). Sin nada apuntado, no sale. */
async function pintarRacha(vista: HTMLElement) {
  const el = vista.querySelector<HTMLElement>('#racha');
  const x = await racha().catch(() => null);
  if (!el?.isConnected) return;
  el.hidden = !x || !x.actual;
  if (!x || !x.actual) return;
  const dias = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;
  const nota = !x.hoy ? 'Aún no has puesto nada hoy: pon algo para no perderla.'
    : x.mejor > x.actual ? `Tu mejor racha: ${dias(x.mejor)}.` : x.actual > 1 ? 'Es tu mejor racha.' : 'Vuelve mañana y suma otro.';
  const p = x.proximo;
  el.innerHTML = `<span class="racha-n" aria-hidden="true">${icon('fuego')}<b>${x.actual}</b></span>
    <div class="racha-txt"><b>${x.actual === 1 ? 'Hoy has puesto música' : `${dias(x.actual)} seguidos con música`}</b><span>${esc(nota)}</span></div>
    ${p ? `<a class="racha-logro" href="#historial/logros"><span>Próximo logro: <b>${esc(p.titulo)}</b> · ${esc(p.llevas)}</span><span class="barra" aria-hidden="true"><i style="width:${(p.hecho * 100).toFixed(1)}%"></i></span><span class="racha-ver">${x.tienes} de ${x.total} logros ›</span></a>` : ''}`;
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
  hero.innerHTML = esqueletoHero();
  resto.hidden = false;
  resto.setAttribute('aria-busy', 'true');
  q('big').innerHTML = esqueletoFotos(3);
  q('small').hidden = false;
  q('small').innerHTML = esqueletoFotos(6);
  tracks.setAttribute('aria-busy', 'true');
  tracks.innerHTML = esqueletoFilas();

  topArtistas(r)
    .then((d) => { if (vigente()) cartel(vista, d?.items ?? [], r); })
    .catch((e) => { if (vigente()) siFalla(e, alCaducar, () => {
      hero.removeAttribute('aria-busy');
      resto.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => periodo(vista, alCaducar));
      resto.hidden = true;
    }); });
  topCanciones(r)
    .then((d) => { if (vigente()) canciones(tracks, d?.items ?? []); })
    .catch((e) => { if (vigente()) siFalla(e, alCaducar, () => {
      tracks.removeAttribute('aria-busy');
      conAviso(tracks, e, () => periodo(vista, alCaducar), (h) => `<li class="li-aviso">${h}</li>`);
    }); });
}

function cartel(vista: HTMLElement, arts: Artist[], r: TimeRange) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), resto = q('resto');
  hero.removeAttribute('aria-busy');
  resto.removeAttribute('aria-busy');
  verCuantos(vista.querySelector('#ver-art'), arts.length, 'los');
  if (!arts.length) {
    hero.classList.add('hero-vacio');
    hero.innerHTML = `<div class="hero-text"><span class="nm">Aún no hay cartel</span>
      <p>Spotify todavía no tiene tu top de este periodo. Escucha un poco más y vuelve en unos días.</p></div>`;
    resto.hidden = true;
    return;
  }
  const a = arts[0], url = esc(enlace(a.external_urls));
  hero.innerHTML = `${foto(a.images, 400, { cls: 'hero-art', alt: `Foto de ${a.name}`, lazy: false, icono: 'mic' })}
    <div class="hero-text"><a class="nm" data-fit="128" href="${url}" ${FUERA} title="${esc(a.name)}">${esc(a.name)}</a>
      <p><strong>Cabeza de tu cartel.</strong> Es quien más has escuchado ${PERIODO[r].en}.</p>
      <div class="actions"><a class="btn btn-ink" href="${url}" ${FUERA}>ESCUCHAR EN SPOTIFY ${icon('out')}</a></div></div>`;
  resto.hidden = arts.length < 2;
  const ficha = (x: Artist) => ({ url: enlace(x.external_urls), imgs: x.images, nombre: x.name, icono: 'mic' as const });
  q('big').innerHTML = arts.slice(1, 4).map((x, k) => tile(ficha(x), k + 1, 'big')).join('');
  const peq = arts.slice(4, 10);
  q('small').hidden = !peq.length;
  q('small').innerHTML = peq.map((x, k) => tile(ficha(x), k + 4, 'small')).join('');
  ajustarTextos(vista);
}

function canciones(ol: HTMLElement, tracks: Track[]) {
  ol.removeAttribute('aria-busy');
  verCuantos(ol.closest('section')?.querySelector<HTMLElement>('#ver-can') ?? null, tracks.length, 'las');
  ol.innerHTML = tracks.length
    ? tracks.slice(0, 5).map((t, i) => filaCancion(t, i)).join('')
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
    const n = mes.map((a, i) => ({ a, i })).filter(({ a }) => !de.has(a.id));
    ol.innerHTML = n.length
      ? n.map(({ a, i }) => `<li><a href="${esc(enlace(a.external_urls))}" ${FUERA} title="${esc(a.name)}">${foto(a.images, 56, { icono: 'mic' })}<span><b>${esc(a.name)}</b><span>nº ${i + 1} en 4 semanas</span></span></a></li>`).join('')
      : mes.length
        ? '<li class="vacio">Este mes repites con los de siempre: nadie nuevo en tu cartel.</li>'
        : '<li class="vacio">Aún no hay artistas en tu top de este mes.</li>';
  } catch (e) {
    if (!ol.isConnected) return;
    siFalla(e, alCaducar, () => conAviso(ol, e, () => void nuevos(vista, alCaducar), (h) => `<li class="li-aviso">${h}</li>`));
  } finally {
    ol.removeAttribute('aria-busy');
    if (ol.isConnected) masEnLista(vista.querySelector<HTMLButtonElement>('#new-ver')!, ol, 'los');
  }
}
