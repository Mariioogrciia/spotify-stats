// Artistas: tu cartel completo con lo que sube y baja, los que están en tus tres tops y tus géneros.
import { activarPestanas, htmlPestanas, htmlSiguiente, type Pestanas } from '../pestanas';
import type { Artist, TimeRange } from '../api';
import { ajustarTextos } from '../fit';
import { HUECO_DESDE, huecoArtista, pintarRanking, rellenar, seguirRellenando } from '../contadas';
import { alLlegarGeneros, buscandoGeneros } from '../generos';
import { evolucion, leerFotos } from '../evolucion';
import { barras, carrera, COLORES_SERIE, num, tabla } from '../graficos';
import { PERIODO, RANGES, state } from '../store';
import { cuantos, esc, fechasPeriodo, icon } from '../ui';
import { comparar, type Unidad } from '../comparar';
import { enlaceBusqueda } from '../fichas';
import { historialLocal } from '../racha';
import {
  btnMas, COMPARA, conAviso, credito, DE_COMPARA, enlace, escucharPeriodo, esperarNube, esqueletoFilas, esqueletoFotos, esqueletoHero, foto,
  FRASE_MOVIMIENTO, FUERA, masEnLista, movimiento, mv, puestoArtista, puestos3, segHtml, siFalla, tile, topArtistas, verTodo,
} from './piezas';

/** Hasta el 18 se ven siempre; del 19 al 50, con «Ver los 50». */
const A_LA_VISTA = 18;
let turno = 0;

const PESTANAS: Pestanas = [['cartel', 'Tu cartel'], ['contadas', 'Veces y minutos'], ['comparar', 'Comparar'], ['olvidados', 'Olvidados'], ['siempre', 'Siempre'], ['generos', 'Géneros'], ['semanas', 'Semana a semana']];

export function pintarArtistas(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }) {
  vista.innerHTML = `
    <div class="title-row">
      <div><h1>Tus artistas</h1><p class="sub" id="sub"></p></div>
      ${segHtml()}
    </div>
    <section class="card hero hero-mini hero-ligero" id="hero" aria-label="Tu nº 1"></section>
    ${htmlPestanas('artistas', PESTANAS, 'Qué parte de tus artistas', true)}
    <section class="card" id="cartel" data-pest="cartel">
      <div class="sec-head"><div><h2>Tu cartel completo</h2><p id="cartel-sub"></p></div></div>
      ${HUECO_DESDE}
      <ol class="tiles big" id="t1"></ol>
      <ol class="tiles small" id="t2"></ol>
      <ol class="tiles tiny" id="t3"></ol>
      <ol class="tiles tiny" id="t4" hidden></ol>
      <button class="more" type="button" id="ver" aria-controls="t4" aria-expanded="false" hidden></button>
    </section>
    <section class="card" id="contadas" data-pest="contadas" aria-labelledby="contadas-h">
      <div class="sec-head"><div><h2 id="contadas-h">Contadas por la app</h2><p id="contadas-sub"></p></div></div>
      <div id="contadas-cuerpo" aria-busy="true">${'<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(5)}</div>
      <p class="privado">${icon('clock')}<span>Lo cuenta la app con tu diario de escuchas, también con la app cerrada (la nube lo apunta cada hora). Lo de antes de vincular está en tu <a href="#historial">Historial</a> cuando subes tu descarga de datos.</span></p>
    </section>
    <section class="card" id="cmp-card" data-pest="comparar" aria-labelledby="cmp-h">
      <div class="sec-head"><div><h2 id="cmp-h">Este mes frente al anterior</h2><p id="cmp-p"></p></div>
        <div class="seg seg-mini" role="group" aria-label="Comparar" id="cmp-seg">${UNIDADES.map(([k, l]) =>
          `<button type="button" data-u="${k}" aria-pressed="${k === unidadCmp}">${l}</button>`).join('')}</div></div>
      <div class="stats cmp-stats" id="cmp-stats"></div>
      <ol class="cmp-l cmp-art" id="cmp-art" aria-busy="true">${esqueletoFilas(5)}</ol>
      <p class="privado">${icon('clock')}<span>Con tus minutos de verdad: tu diario de escuchas y, si la subiste, tu descarga de datos. Todo, en tu <a href="#historial/comparar">Historial</a>.</span></p>
    </section>
    <section class="card" id="olvidados-card" data-pest="olvidados" aria-labelledby="olvidados-h">
      <div class="sec-head"><div><h2 id="olvidados-h">Artistas olvidados</h2><p id="olvidados-p">Estaban en tu top del último año y ya no salen en el de las últimas 4 semanas.</p></div><span class="sec-n" id="olvidados-n"></span>${btnMas('olvidados-ver', 'olvidados')}</div>
      <ol class="plist" id="olvidados" aria-busy="true">${esqueletoFilas()}</ol>
    </section>
    <div class="two">
      <section class="card" data-pest="siempre">
        <div class="sec-head"><div><h2>Siempre en tu cartel</h2><p>En tus tres tops a la vez.</p></div><span class="sec-n" id="fieles-n"></span>${btnMas('fieles-ver', 'fieles')}</div>
        <ol class="plist fill" id="fieles"></ol>
      </section>
      <section class="card" data-pest="generos">
        <div class="sec-head"><div><h2>Tus géneros</h2><p id="generos-sub">Cuántos de tus artistas tocan cada uno.</p></div></div>
        <div class="fill" id="generos"></div>
      </section>
    </div>
    <section class="card" id="evo" data-pest="semanas">
      <div class="sec-head"><div><h2>Tu top del mes, semana a semana</h2><p id="evo-p"></p></div></div>
      <div id="evo-cuerpo"><ul class="leyenda" id="evo-ley"></ul><figure class="chart"><div id="evo-graf"></div><div id="evo-tabla"></div></figure></div>
    </section>
    ${htmlSiguiente()}
    ${credito()}`;
  activarPestanas(vista, 'artistas', PESTANAS);

  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const ver = verTodo(q('ver') as HTMLButtonElement, q('t4'), 'los');
  escucharPeriodo(vista, () => periodo(vista, alCaducar, ver));
  periodo(vista, alCaducar, ver);
  void fieles(vista, alCaducar);
  void olvidados(vista, alCaducar);
  q('cmp-seg').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-u]');
    if (!b || b.dataset.u === unidadCmp) return;
    unidadCmp = b.dataset.u as Unidad;
    q('cmp-seg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    void pintarComparar(vista);
  });
  const ranking = () => { void pintarRanking(q('contadas-cuerpo'), q('contadas-sub'), 'artistas'); void pintarComparar(vista); };
  ranking();
  seguirRellenando(vista, ranking);
}

// ---- Comparar (como en Historial, solo artistas): esta semana, este mes o este año frente al anterior hasta el mismo
// punto, por minutos, con las flechas frente a su puesto de entonces. Sale de tu historial (descarga + diario). ----
const UNIDADES = [['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']] as const;
const NOMBRE_U: Record<Unidad, [string, string]> = { semana: ['Esta semana', 'la semana pasada'], mes: ['Este mes', 'el mes pasado'], anio: ['Este año', 'el año pasado'] };
let unidadCmp: Unidad = 'mes';
async function pintarComparar(vista: HTMLElement) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`);
  // Se coge la lista antes de esperar: si mientras tanto se cambia de página, ya no está puesta y no se pinta en otra.
  const ol = q('cmp-art');
  if (!ol) return;
  if (esperarNube(vista, q('cmp-card')!, () => void pintarComparar(vista))) return;
  const g = await historialLocal();
  if (!ol.isConnected || state.tab !== 'artistas') return;
  ol.removeAttribute('aria-busy');
  const [este, aquel] = NOMBRE_U[unidadCmp];
  if (!g || !g.t.length) {
    q('cmp-h')!.textContent = `${este} frente a ${aquel}`;
    q('cmp-p')!.textContent = 'Aún no hay escuchas apuntadas. La app las va guardando desde que vinculas tu cuenta.';
    q('cmp-stats')!.innerHTML = '';
    ol.innerHTML = '<li class="vacio">Pon algo en Spotify y vuelve en un rato.</li>';
    return;
  }
  const c = comparar(g, unidadCmp, new Date(), 10);
  const antesNombre = unidadCmp === 'mes' ? new Date(c.antes.desde).toLocaleDateString('es-ES', { month: 'long' })
    : unidadCmp === 'anio' ? String(new Date(c.antes.desde).getFullYear()) : aquel;
  q('cmp-h')!.textContent = `${este} frente a ${antesNombre}`;
  const hasta = new Date(c.antes.hasta).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
  q('cmp-p')!.textContent = c.hayAntes
    ? `Por minutos, hasta el mismo punto (${aquel} cuenta hasta el ${hasta}). Las flechas, frente a su puesto de entonces.`
    : `Por minutos. Aún no tienes datos ${aquel.startsWith('el ') ? `del ${aquel.slice(3)}` : `de ${aquel}`} entero: las flechas saldrán cuando los haya.`;
  const pct = c.antes.ms ? Math.round(((c.ahora.ms - c.antes.ms) / c.antes.ms) * 100) : null;
  const flecha = pct === null || !c.hayAntes ? '' : pct > 0 ? `${icon('up')} ${pct} %` : pct < 0 ? `${icon('dn')} ${-pct} %` : `${icon('same')} igual`;
  q('cmp-stats')!.innerHTML = `<div class="stat"><span class="l">${este}</span><span class="v">${num(c.ahora.ms / 60000)} min</span></div>
    <div class="stat"><span class="l">${esc(aquel[0].toUpperCase() + aquel.slice(1))}, hasta el mismo punto</span><span class="v">${c.hayAntes ? `${num(c.antes.ms / 60000)} min` : '—'}</span></div>
    ${flecha ? `<div class="stat cmp-dif ${pct! > 0 ? 'sube' : pct! < 0 ? 'baja' : ''}"><span class="l">Diferencia</span><span class="v">${flecha}</span></div>` : ''}`;
  ol.innerHTML = c.artistas.length
    ? c.artistas.map((x, i) => `<li><span class="n">${i + 1}</span><div><b><a href="${esc(enlaceBusqueda(g.artistas[x.k]))}" ${FUERA} title="${esc(g.artistas[x.k])}">${esc(g.artistas[x.k])}</a></b>${
      c.hayAntes && x.antes >= 0 ? `<span>${x.antes === i ? 'Mismo puesto' : `Era el nº ${x.antes + 1}`} ${esc(unidadCmp === 'semana' ? aquel : `en ${antesNombre}`)}</span>` : ''}</div><span class="d">${num(x.ms / 60000)} min</span>${c.hayAntes ? mv(movimiento(i, x.antes)) : ''}</li>`).join('')
    : `<li class="vacio">${esc(este)} aún no has escuchado nada.</li>`;
}

/**
 * Artistas olvidados: en tu top del último año y no en el de las últimas 4 semanas, en el orden del año (como las
 * canciones olvidadas). No depende del periodo elegido ni pide nada nuevo: son los mismos tops.
 */
async function olvidados(vista: HTMLElement, alCaducar: () => void) {
  const ol = vista.querySelector<HTMLElement>('#olvidados')!, n = vista.querySelector<HTMLElement>('#olvidados-n')!;
  try {
    const [corto, largo] = await Promise.all([topArtistas('short_term'), topArtistas('long_term')]);
    if (!ol.isConnected) return;
    const mes = corto?.items ?? [], anio = largo?.items ?? [];
    const lista = anio.map((a, i) => ({ a, i })).filter(({ a }) => puestoArtista(a, mes) < 0);
    n.textContent = lista.length > 5 ? `${lista.length} en total` : '';
    vista.querySelector('#olvidados-p')!.textContent = lista.length
      ? `${cuantos(lista.length, 'estaba', 'estaban')} en tu top del último año y ya no ${lista.length === 1 ? 'sale' : 'salen'} en el de las últimas 4 semanas. Vuelve a ponerlos.`
      : 'Estaban en tu top del último año y ya no salen en el de las últimas 4 semanas.';
    ol.innerHTML = lista.length
      ? lista.map(({ a, i }) => `<li><a href="${esc(enlace(a.external_urls))}" ${FUERA} title="${esc(a.name)}">${foto(a.images, 56, { icono: 'mic' })}<span><b>${esc(a.name)}</b><span>nº ${i + 1} en tu año · fuera de tu top del mes</span></span></a></li>`).join('')
      : `<li class="vacio">${anio.length ? 'No has olvidado a nadie: todo tu top del año sigue sonando este mes.' : 'Spotify aún no tiene tu top del último año.'}</li>`;
  } catch (e) {
    if (!ol.isConnected) return;
    siFalla(e, alCaducar, () => conAviso(ol, e, () => void olvidados(vista, alCaducar), (h) => `<li class="li-aviso">${h}</li>`));
  } finally {
    ol.removeAttribute('aria-busy');
    if (ol.isConnected) masEnLista(vista.querySelector<HTMLButtonElement>('#olvidados-ver')!, ol, 'los');
  }
}

/** Lo que depende del periodo: el nº 1, el cartel con lo que sube y baja y los géneros. */
function periodo(vista: HTMLElement, alCaducar: () => void, ver: ReturnType<typeof verTodo>) {
  const r = state.range, yo = ++turno;
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), cartel = q('cartel'), generos = q('generos');
  const vigente = () => yo === turno && hero.isConnected;
  const fechas = `${PERIODO[r].titulo} · ${fechasPeriodo(PERIODO[r].dias)}`;
  q('sub').textContent = fechas;
  q('cartel-sub').textContent = FRASE_MOVIMIENTO[r];

  hero.classList.remove('hero-vacio');
  hero.setAttribute('aria-busy', 'true');
  hero.innerHTML = esqueletoHero();
  cartel.hidden = false;
  cartel.setAttribute('aria-busy', 'true');
  q('t1').innerHTML = esqueletoFotos(3);
  q('t2').innerHTML = esqueletoFotos(6);
  q('t3').innerHTML = esqueletoFotos(8);
  q('t2').hidden = q('t3').hidden = false;
  generos.closest<HTMLElement>('section')!.hidden = false;
  generos.setAttribute('aria-busy', 'true');
  generos.innerHTML = '<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(5);

  // El top del periodo y los otros dos: para lo que sube y baja y para sus puestos en los tres.
  Promise.all(RANGES.map(([x]) => topArtistas(x)))
    .then(([c, m, l]) => {
      if (!vigente()) return;
      const tops: Record<TimeRange, Artist[]> = { short_term: c?.items ?? [], medium_term: m?.items ?? [], long_term: l?.items ?? [] };
      const arts = tops[r];
      if (arts.length) q('sub').textContent = `Top ${arts.length} · ${fechas}`;
      pintarCartel(vista, tops, r, ver);
      pintarGeneros(generos, q('generos-sub'), arts);
      alLlegarGeneros(generos, () => { if (vigente()) pintarGeneros(generos, q('generos-sub'), arts); });
    })
    .catch((e) => { if (vigente()) siFalla(e, alCaducar, () => {
      hero.removeAttribute('aria-busy');
      cartel.removeAttribute('aria-busy');
      generos.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => periodo(vista, alCaducar, ver));
      cartel.hidden = true;
      generos.innerHTML = '<p class="vacio">Sin datos de este periodo por ahora.</p>';
    }); });
}

function pintarCartel(vista: HTMLElement, tops: Record<TimeRange, Artist[]>, r: TimeRange, ver: ReturnType<typeof verTodo>) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const hero = q('hero'), cartel = q('cartel');
  hero.removeAttribute('aria-busy');
  cartel.removeAttribute('aria-busy');
  const arts = tops[r];
  if (!arts.length) {
    hero.classList.add('hero-vacio');
    hero.innerHTML = `<div class="hero-text"><span class="nm">Aún no hay cartel</span>
      <p>Spotify todavía no tiene tu top de este periodo. Escucha un poco más y vuelve en unos días.</p></div>`;
    cartel.hidden = true;
    return;
  }
  const otro = COMPARA[r];
  const antes = (a: Artist) => (otro ? puestoArtista(a, tops[otro]) : undefined);

  // Inicio ya enseña tu nº 1 en grande: aquí, el que más sube frente al periodo de antes (o el que entra directo
  // más arriba).
  let k = 0, sube = 0;
  if (otro) arts.forEach((x, i) => {
    const j = antes(x)!, salto = j < 0 ? tops[otro].length - i : j - i;
    if (salto > sube) { sube = salto; k = i; }
  });
  // Nadie sube: tu nº 1 ya está en grande en Inicio (su pestaña dueña). Aquí, el mejor de los que están en tus
  // tres tops (los de siempre) o, si no hay, tu nº 2. Solo con un artista en el top sale el nº 1.
  let fiel = false;
  if (k === 0 && arts.length > 1) {
    const i = arts.findIndex((x, n) => n > 0 && RANGES.every(([y]) => puestoArtista(x, tops[y]) >= 0));
    fiel = i > 0;
    k = fiel ? i : 1;
    sube = 0;
  }
  const a = arts[k], url = esc(enlace(a.external_urls)), j = antes(a);
  let frase = '', fuerte = `Tu nº 1 ${PERIODO[r].en}.`, eti = `${icon('mic')} Tu nº 1`;
  if (k > 0 && !sube) {
    fuerte = fiel ? `Tu nº ${k + 1}, y está en tus tres tops.` : `Tu nº ${k + 1} ${PERIODO[r].en}.`;
    eti = fiel ? `${icon('fuego')} De los de siempre` : `${icon('mic')} Tu nº ${k + 1}`;
    frase = `Tu nº 1, ${arts[0].name}, lo tienes en grande en Inicio.`;
  } else if (k > 0 && j !== undefined) {
    fuerte = `El que más sube ${PERIODO[r].en}.`;
    eti = `${icon('up')} El que más sube`;
    frase = j < 0 ? `Ni salía en tu top de ${DE_COMPARA[r]}: entra directo al nº ${k + 1}.`
      : `Del nº ${j + 1} al nº ${k + 1} frente a ${DE_COMPARA[r]}.`;
  } else if (otro && j !== undefined) {
    frase = j < 0 ? `Ni salía en el top de ${DE_COMPARA[r]}: entrada directa al nº 1.`
      : j === 0 ? `También era tu nº 1 en ${DE_COMPARA[r]}.`
        : `Ha subido ${cuantos(j, 'puesto', 'puestos')} frente a ${DE_COMPARA[r]}.`;
  }
  const p = Object.fromEntries(RANGES.map(([x]) => [x, puestoArtista(a, tops[x])])) as Record<TimeRange, number>;
  hero.setAttribute('aria-label', !k ? 'Tu nº 1' : sube ? 'El que más sube' : fiel ? 'De los de siempre' : `Tu nº ${k + 1}`);
  hero.innerHTML = `${foto(a.images, 400, { cls: 'hero-art', alt: `Foto de ${a.name}`, lazy: false, icono: 'mic' })}
    <div class="hero-text"><span class="hero-eti">${eti}</span><a class="nm" data-fit="72" href="${url}" ${FUERA} title="${esc(a.name)}">${esc(a.name)}</a>
      <p><strong>${fuerte}</strong>${frase ? ` ${k && !sube ? esc(frase).replace(esc(arts[0].name), `<a href="#inicio">${esc(arts[0].name)}</a>`) : esc(frase)}` : ''}</p>
      ${puestos3(p)}
      <p class="hero-cont">${huecoArtista(a.name, true)}</p>
      <div class="actions"><a class="btn btn-ink" href="${url}" ${FUERA}>ESCUCHAR EN SPOTIFY ${icon('out')}</a></div></div>`;

  // El cartel empieza en el nº 2 si el de arriba es el nº 1; si es otro, el nº 1 va en el cartel.
  const d = k ? 0 : 1;
  cartel.hidden = arts.length < 1 + d;
  const ficha = (x: Artist, i: number) => ({ url: enlace(x.external_urls), imgs: x.images, nombre: x.name, mov: movimiento(i, antes(x)), icono: 'mic' as const, extra: huecoArtista(x.name) });
  const trozo = (desde: number, hasta: number, tam: 'big' | 'small' | 'tiny') =>
    arts.slice(desde, hasta).map((x, k) => tile(ficha(x, desde + k), desde + k, tam)).join('');
  q('t1').innerHTML = trozo(d, d + 3, 'big');
  q('t2').innerHTML = trozo(d + 3, d + 9, 'small');
  q('t3').innerHTML = trozo(d + 9, A_LA_VISTA, 'tiny');
  q('t4').innerHTML = trozo(A_LA_VISTA, 50, 'tiny');
  q('t2').hidden = arts.length <= d + 3;
  q('t3').hidden = arts.length <= d + 9;
  ver(arts.length, arts.length > A_LA_VISTA);
  ajustarTextos(vista);
  void rellenar(vista);
  void pintarRanking(q('contadas-cuerpo'), q('contadas-sub'), 'artistas');
}

/** Cuántos artistas de tu top tocan cada género: los cinco con más. Los géneros van tal como los da Spotify. */
function pintarGeneros(cont: HTMLElement, sub: HTMLElement, arts: Artist[]) {
  cont.removeAttribute('aria-busy');
  const n = new Map<string, number>();
  for (const a of arts) for (const g of new Set(a.genres ?? [])) n.set(g, (n.get(g) ?? 0) + 1);
  const top = [...n].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'es')).slice(0, 5);
  sub.textContent = (arts.length > 1 ? `Cuántos de tus ${arts.length} artistas tocan cada uno.` : 'Cuántos de tus artistas tocan cada uno.')
    + (n.size > 5 ? ` En total, ${cuantos(n.size, 'género', 'géneros')} distintos.` : '');
  // Sin géneros (MusicBrainz no conoce a tus artistas): la sección no sale, en vez de decir que no hay.
  const card = cont.closest<HTMLElement>('section')!;
  const nada = !top.length && arts.length > 0;
  card.hidden = nada && !buscandoGeneros();
  if (nada && buscandoGeneros()) { cont.setAttribute('aria-busy', 'true'); cont.innerHTML = '<span class="sk sk-fila" aria-hidden="true"></span>'.repeat(5); return; }
  cont.innerHTML = top.length
    ? barras(top.map(([nombre, valor]) => ({ nombre, valor })), (v) => cuantos(v, 'artista', 'artistas'))
    : `<p class="vacio">${arts.length ? 'No hay géneros para tus artistas de este periodo.' : 'Aún no hay artistas en tu top de este periodo.'}</p>`;
}

const diaCorto = (d: number) => new Date(d * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const diaLargo = (d: number) => new Date(d * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

/** Cómo han subido y bajado tus 5 de ahora en tu top del mes, con lo que la app ha ido apuntando. */
function pintarEvolucion(vista: HTMLElement) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const e = evolucion(leerFotos(state.user?.id ?? ''));
  const n = e.dias.length;
  q('evo-cuerpo').hidden = n < 2;
  if (n < 2) {
    q('evo-p').textContent = 'La app apunta tu top del último mes cada día que entras. Vuelve en una semana y aquí verás quién sube y quién baja.';
    return;
  }
  q('evo-p').textContent = `El puesto de tus 5 de ahora en tu top del mes, ${n === 2 ? 'en las dos últimas semanas' : `en las últimas ${n} semanas`} (desde el ${diaLargo(e.dias[0])}).`;
  q('evo-ley').innerHTML = e.series.map((s, k) => `<li><i style="background:${COLORES_SERIE[k]}" aria-hidden="true"></i>${esc(s.nombre)}</li>`).join('');
  const sitio = document.createElement('div');
  sitio.id = 'evo-graf';
  q('evo-graf').replaceWith(sitio);
  const titulo = 'El puesto de tus 5 artistas de ahora en tu top del mes, semana a semana';
  carrera(sitio, e.series, (i) => diaCorto(e.dias[i]), (i) => `semana del ${diaLargo(e.dias[i])}`, titulo);
  q('evo-tabla').innerHTML = tabla(titulo, ['Semana', ...e.series.map((s) => s.nombre)],
    e.dias.map((d, i) => [diaLargo(d), ...e.series.map((s) => (s.puestos[i] === null ? '—' : `nº ${s.puestos[i]}`))]));
}

/** Siempre en tu cartel: los que están en los tres tops, ordenados por la suma de sus puestos. No depende del periodo. */
async function fieles(vista: HTMLElement, alCaducar: () => void) {
  const ol = vista.querySelector<HTMLElement>('#fieles')!, n = vista.querySelector<HTMLElement>('#fieles-n')!;
  ol.setAttribute('aria-busy', 'true');
  ol.innerHTML = esqueletoFilas();
  try {
    const [c, m, l] = (await Promise.all(RANGES.map(([x]) => topArtistas(x)))).map((d) => d?.items ?? []);
    if (!ol.isConnected) return;
    const todos = c.map((a) => ({ a, p: [c, m, l].map((lista) => puestoArtista(a, lista)) }))
      .filter((x) => x.p.every((k) => k >= 0))
      .sort((x, y) => x.p[0] + x.p[1] + x.p[2] - (y.p[0] + y.p[1] + y.p[2]));
    n.textContent = todos.length > 5 ? `${todos.length} en total` : '';
    ol.innerHTML = todos.length
      ? todos.map(({ a, p }) => `<li><a href="${esc(enlace(a.external_urls))}" ${FUERA} title="${esc(a.name)}">${foto(a.images, 56, { icono: 'mic' })}<span><b>${esc(a.name)}</b><span>4 semanas nº ${p[0] + 1} · 6 meses nº ${p[1] + 1} · 1 año nº ${p[2] + 1}</span></span></a></li>`).join('')
      : `<li class="vacio">${c.length && m.length && l.length ? 'Nadie está en tus tres tops a la vez: tu cartel cambia mucho.' : 'Aún no hay artistas en tus tres tops.'}</li>`;
  } catch (e) {
    if (!ol.isConnected) return;
    siFalla(e, alCaducar, () => conAviso(ol, e, () => void fieles(vista, alCaducar), (h) => `<li class="li-aviso">${h}</li>`));
  } finally {
    ol.removeAttribute('aria-busy');
    if (ol.isConnected) { masEnLista(vista.querySelector<HTMLButtonElement>('#fieles-ver')!, ol, 'los'); pintarEvolucion(vista); }
  }
}
