// Recientes: tus 50 últimas escuchas en sesiones, día a día, la música del último día hora a hora y, de las 50,
// a qué hora escuchas y quién más suena.
import type { PlayHistory, Track } from '../api';
import { apuntar, recientes } from '../diario';
import { ajustarTextos } from '../fit';
import { artistasQueMas } from '../biblioteca';
import { barras, columnas, tabla } from '../graficos';
import { state } from '../store';
import { cuantos, durText, esc, fmtClock, icon } from '../ui';
import { conAviso, credito, enlace, EXPLICITA, esqueletoHero, foto, fotosDeArtistas, FUERA, nombres, siFalla } from './piezas';

/** Una sesión termina cuando pasan más de 30 minutos sin música. */
const PAUSA = 30 * 60_000;
/** Filas a la vista en cada sesión (dos filas de tres en escritorio); el resto, con «Ver más». */
const VISIBLES = 6;
interface Escucha { t: Track; ini: number; fin: number; ms: number }
interface Sesion { ini: number; fin: number; escuchas: Escucha[]; ms: number }

// Lo reciente cambia mientras escuchas: se vuelve a pedir si lo guardado tiene más de un minuto.


/**
 * Spotify apunta cada escucha con una hora (played_at) y no dice cuánto se escuchó. Se toma como la hora en que
 * acabó, como en el historial descargado. Cuenta lo que dura la canción o, si desde la anterior pasó menos, ese
 * rato: es que la pasaste antes de que acabara.
 */
function aEscuchas(items: PlayHistory[]): Escucha[] {
  const xs = items.map((h) => ({ t: h.track, fin: Date.parse(h.played_at) }))
    .filter((x) => x.t && !Number.isNaN(x.fin))
    .sort((a, b) => a.fin - b.fin);
  return xs.map((x, i) => {
    const ms = Math.max(0, Math.min(x.t.duration_ms, i ? x.fin - xs[i - 1].fin : Infinity));
    return { t: x.t, fin: x.fin, ini: x.fin - ms, ms };
  });
}

function aSesiones(xs: Escucha[]): Sesion[] {
  const out: Sesion[] = [];
  for (const e of xs) {
    const s = out[out.length - 1];
    if (s && e.ini - s.fin <= PAUSA) { s.escuchas.push(e); s.fin = e.fin; s.ms += e.ms; }
    else out.push({ ini: e.ini, fin: e.fin, escuchas: [e], ms: e.ms });
  }
  return out;
}

const inicioDia = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** El día siguiente empieza 24 h después, salvo el de los cambios de hora: por eso se calcula con la fecha. */
const diaSiguiente = (dia: number) => inicioDia(dia + 36 * 36e5);
/** Minutos de cada hora del día (0 a 23), repartiendo cada escucha entre las horas que toca. Solo cuenta lo que
 *  cae entre `desde` y `hasta`. */
function minutosPorHora(xs: Escucha[], desde = -Infinity, hasta = Infinity): number[] {
  const porHora = Array<number>(24).fill(0);
  for (const e of xs) {
    for (let a = Math.max(e.ini, desde), b = Math.min(e.fin, hasta); a < b;) {
      const d = new Date(a);
      d.setMinutes(0, 0, 0);
      const corte = Math.min(b, d.getTime() + 36e5);
      porHora[new Date(a).getHours()] += (corte - a) / 6e4;
      a = corte;
    }
  }
  return porHora;
}

const hora = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

/** «Hoy», «Ayer» o «Lunes 7 de diciembre»; y cómo se dice dentro de una frase. */
function nombreDia(dia: number): { titulo: string; en: string } {
  const n = Math.round((inicioDia(Date.now()) - dia) / 864e5);
  if (n === 0) return { titulo: 'Hoy', en: 'hoy' };
  if (n === 1) return { titulo: 'Ayer', en: 'ayer' };
  const f = new Date(dia).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  return { titulo: f[0].toUpperCase() + f.slice(1), en: `el ${f}` };
}

export function pintarRecientes(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }) {
  vista.innerHTML = `
    <div class="title-row">
      <div><h1>Recientes</h1><p class="sub" id="sub">Tus últimas escuchas, agrupadas en sesiones.</p></div>
    </div>
    <section class="card hero" id="hero" aria-label="Tu último día con música"></section>
    <div class="two" id="ritmo" hidden>
      <section class="card">
        <div class="sec-head"><div><h2>A qué hora escuchas</h2><p id="horas-sub"></p></div></div>
        <figure class="chart" id="horas"></figure>
      </section>
      <section class="card">
        <div class="sec-head"><div><h2>Quién suena estos días</h2><p id="quien-sub"></p></div></div>
        <div class="fill" id="quien"></div>
      </section>
    </div>
    <div class="dias" id="dias"></div>
    ${credito()}`;
  const dias = vista.querySelector<HTMLElement>('#dias')!;
  dias.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.ses .more');
    if (!b) return;
    const ol = b.previousElementSibling as HTMLElement;
    const abrir = b.getAttribute('aria-expanded') !== 'true';
    ol.querySelectorAll('li').forEach((li, k) => { if (k >= VISIBLES) li.hidden = !abrir; });
    b.setAttribute('aria-expanded', String(abrir));
    b.innerHTML = abrir ? `Ver menos ${icon('less')}` : `Ver ${ol.children.length - VISIBLES} más ${icon('down')}`;
  });
  cargar(vista, alCaducar);
}

function cargar(vista: HTMLElement, alCaducar: () => void) {
  const hero = vista.querySelector<HTMLElement>('#hero')!, dias = vista.querySelector<HTMLElement>('#dias')!;
  hero.classList.remove('hero-vacio');
  hero.setAttribute('aria-busy', 'true');
  hero.innerHTML = esqueletoHero();
  vista.querySelector<HTMLElement>('#ritmo')!.hidden = true;
  dias.innerHTML = `<section class="card dia-sk" aria-hidden="true"><span class="sk sk-l corta"></span>${'<span class="sk sk-fila"></span>'.repeat(5)}</section>`;
  recientes()
    .then((d) => {
      // Lo que se ve aquí también se apunta en el diario de escuchas (para el Historial).
      void apuntar(state.user?.account_id || state.user?.id || '', d?.items ?? []).catch(() => {});
      if (hero.isConnected) void pintar(vista, d?.items ?? []);
    })
    .catch((e) => { if (hero.isConnected) siFalla(e, alCaducar, () => {
      hero.removeAttribute('aria-busy');
      hero.classList.add('hero-vacio');
      conAviso(hero, e, () => cargar(vista, alCaducar));
      dias.innerHTML = '';
    }); });
}

async function pintar(vista: HTMLElement, items: PlayHistory[]) {
  const hero = vista.querySelector<HTMLElement>('#hero')!, dias = vista.querySelector<HTMLElement>('#dias')!;
  const xs = aEscuchas(items);
  if (!xs.length) {
    hero.removeAttribute('aria-busy');
    hero.classList.add('hero-vacio');
    hero.innerHTML = `<div class="hero-text"><span class="nm">Aún no hay escuchas</span>
      <p>Spotify no tiene nada reciente tuyo. Pon algo de música y vuelve en un rato: a veces tarda en apuntarlo.</p></div>`;
    dias.innerHTML = '';
    return;
  }
  pintarRitmo(vista, xs);
  vista.querySelector('#sub')!.textContent = `Tus ${xs.length} últimas escuchas, agrupadas en sesiones. Spotify a veces tarda un rato en apuntar las últimas.`;

  // Sesiones por el día en que empezaron, del día más reciente al más antiguo.
  const porDia = new Map<number, Sesion[]>();
  for (const s of aSesiones(xs)) {
    const d = inicioDia(s.ini);
    porDia.set(d, [...(porDia.get(d) ?? []), s]);
  }
  const orden = [...porDia].sort((a, b) => b[0] - a[0]);

  const cta = '<div class="ses-cta"><b>¿Y antes?</b><p>Spotify solo da tus 50 últimas escuchas. Para verlo todo, sube tu descarga de datos de Spotify en Historial.</p><a class="btn btn-ink" href="#historial">IR A HISTORIAL</a></div>';
  dias.innerHTML = orden.map(([d, lista], i) => tarjetaDia(d, lista, i === orden.length - 1 ? cta : '')).join('');

  const [dia, lista] = orden[0];
  await pintarHero(hero, dia, lista);
  ajustarTextos(vista);
}

function tarjetaDia(dia: number, lista: Sesion[], extra: string) {
  const n = lista.reduce((k, s) => k + s.escuchas.length, 0), ms = lista.reduce((k, s) => k + s.ms, 0);
  const ses = [...lista].reverse();
  // Una sesión debajo de otra, de la última a la primera, con lo que duró la pausa entre medias.
  const partes = ses.map((s, i) => (i ? `<p class="pausa"><span>Pausa de ${durText(ses[i - 1].ini - s.fin)}</span></p>` : '') + bloque(s));
  return `<section class="card day"><div class="sec-head"><div><h2>${esc(nombreDia(dia).titulo)}</h2><p>${cuantos(n, 'canción', 'canciones')} · ${durText(ms)} en ${cuantos(lista.length, 'sesión', 'sesiones')}</p></div></div>
    ${tira(dia, ses)}
    <div class="sesiones">${partes.join('')}${extra}</div></section>`;
}

/** El día de 0 a 24 h con un trozo por sesión, para ver de un vistazo cuándo sonó música. */
function tira(dia: number, ses: Sesion[]) {
  const fin = diaSiguiente(dia), pct = (ms: number) => Math.max(0, Math.min(100, ((ms - dia) / (fin - dia)) * 100));
  return `<div class="tira" aria-hidden="true"><div class="tira-barra">${ses.map((s) =>
    `<i style="left:${pct(s.ini).toFixed(2)}%;width:${(pct(s.fin) - pct(s.ini)).toFixed(2)}%" title="${hora(s.ini)} – ${hora(s.fin)}"></i>`).join('')}</div>
    <div class="tira-horas"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div></div>`;
}

/** Una sesión: de qué hora a qué hora, cuánto duró y sus canciones, de la última a la primera. */
function bloque(s: Sesion) {
  const filas = [...s.escuchas].reverse(), mas = filas.length - VISIBLES;
  return `<div class="ses"><div class="ses-h"><b>${hora(s.ini)} – ${hora(s.fin)}</b><span>${cuantos(s.escuchas.length, 'canción', 'canciones')} · ${durText(s.ms)}</span></div>
    <ol class="setlist rec">${filas.map((e, k) => fila(e, k >= VISIBLES)).join('')}</ol>
    ${mas > 0 ? `<button class="more" type="button" aria-expanded="false">Ver ${mas} más ${icon('down')}</button>` : ''}</div>`;
}

const fila = (e: Escucha, oculta: boolean) =>
  `<li${oculta ? ' hidden' : ''}>${foto(e.t.album?.images, 44)}<div><b><a href="${esc(enlace(e.t.external_urls))}" ${FUERA} title="${esc(e.t.name)}">${esc(e.t.name)}</a></b><span class="meta"><span class="t">${hora(e.ini)} ·</span>${
    e.t.explicit ? EXPLICITA : ''}<span title="${esc(nombres(e.t))}">${esc(nombres(e.t))}</span></span></div><span class="d">${fmtClock(e.t.duration_ms)}</span></li>`;

/** El último día con música: cuánta, quién más ha sonado y cómo se reparte por horas. */
async function pintarHero(hero: HTMLElement, dia: number, lista: Sesion[]) {
  const xs = lista.flatMap((s) => s.escuchas);
  const { en } = nombreDia(dia);
  const ms = xs.reduce((s, e) => s + e.ms, 0);

  // Quién más ha sonado: cada canción cuenta para todos sus artistas, también los que colaboran (como en
  // Canciones). Si empatan, el que sonó más tarde.
  const veces = new Map<string, { a: Track['artists'][number]; n: number; ultima: number }>();
  for (const e of xs) {
    const vistos = new Set<string>();
    for (const a of e.t.artists ?? []) {
      const clave = a.id ?? a.name;
      if (!clave || vistos.has(clave)) continue;
      vistos.add(clave);
      const v = veces.get(clave);
      if (v) { v.n++; v.ultima = e.fin; } else veces.set(clave, { a, n: 1, ultima: e.fin });
    }
  }
  const top = [...veces.values()].sort((x, y) => y.n - x.n || y.ultima - x.ultima)[0];

  // Minutos de cada hora de ese día.
  const porHora = minutosPorHora(xs, dia, diaSiguiente(dia));
  const hMax = porHora.indexOf(Math.max(...porHora));

  const fotos = top?.a.id ? await fotosDeArtistas([top.a.id], 400) : new Map<string, string>();
  if (!hero.isConnected) return;
  const src = top?.a.id ? fotos.get(top.a.id) : undefined;
  const img = src
    ? `<img class="hero-art" src="${esc(src)}" alt="Foto de ${esc(top!.a.name)}" width="400" height="400">`
    : `<span class="sin-foto hero-art" aria-hidden="true">${icon('mic')}</span>`;
  const quien = !top ? ''
    : top.n > 1 ? ` Quien más ha sonado: <strong>${esc(top.a.name)}</strong>, ${top.n === xs.length ? 'en todas' : `en ${top.n} de ellas`}.`
      : ` Lo último que sonó: <strong>${esc(top.a.name)}</strong>.`;
  const titulo = `Minutos por hora, ${en}`;
  hero.removeAttribute('aria-busy');
  hero.innerHTML = `${img}
    <div class="hero-text"><span class="fig" data-fit="96">${durText(ms)}</span>
      <p><strong>De música ${esc(en)}</strong>, en ${cuantos(xs.length, 'canción', 'canciones')}.${quien}</p>
      <figure class="chart"><div class="horas"></div><figcaption>${esc(titulo)}. Cada canción cuenta lo que sonó: entera o hasta que la pasaste.</figcaption>
      ${tabla(titulo, ['Hora', 'Minutos'], porHora.flatMap((m, h) => (m > 0 ? [[`${h}:00`, `${Math.round(m)} min`]] : [])))}</figure></div>`;
  columnas(hero.querySelector<HTMLElement>('.horas')!, porHora.map((m, h) => ({ valor: m, tip: `${Math.round(m)} min|De ${h}:00 a ${(h + 1) % 24}:00` })), {
    alto: 132, titulo, etiqueta: (h) => (h % 6 ? '' : `${h} h`), cifras: new Set([hMax]), formato: (v) => `${Math.round(v)} min`,
    marca: 'var(--on-paper)', eje: 'var(--on-paper-2)', valor: 'var(--on-paper)', linea: 'color-mix(in srgb, var(--on-paper) 35%, transparent)',
  });
}

const COLORES = { marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--ink)', linea: 'var(--line)' };
const franja = (h: number) => `de ${h}:00 a ${(h + 1) % 24}:00`;

/** De tus últimas escuchas: los minutos de cada hora del día, sumando todos los días, y quién más ha sonado. */
function pintarRitmo(vista: HTMLElement, xs: Escucha[]) {
  const ritmo = vista.querySelector<HTMLElement>('#ritmo')!;
  const fig = vista.querySelector<HTMLElement>('#horas')!, quien = vista.querySelector<HTMLElement>('#quien')!;
  ritmo.hidden = false;

  const porHora = minutosPorHora(xs), hMax = porHora.indexOf(Math.max(...porHora));
  const desde = new Date(xs[0].ini).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  vista.querySelector('#horas-sub')!.textContent = `Tu hora fuerte: ${franja(hMax)}, con ${Math.round(porHora[hMax])} min. Sumando tus ${xs.length} últimas escuchas, desde el ${desde}.`;
  const titulo = 'Minutos por hora del día, en tus últimas escuchas';
  fig.innerHTML = `<div class="columnas"></div><figcaption>Minutos de música en cada hora del día, sumando todos los días.</figcaption>${
    tabla(titulo, ['Hora', 'Minutos'], porHora.flatMap((m, h) => (m > 0 ? [[`${h}:00`, `${Math.round(m)} min`]] : [])))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, porHora.map((m, h) => ({ valor: m, tip: `${Math.round(m)} min|${franja(h)[0].toUpperCase()}${franja(h).slice(1)}` })), {
    alto: 170, titulo, etiqueta: (h) => (h % 6 ? '' : `${h} h`), cifras: new Set([hMax]), formato: (v) => `${Math.round(v)} min`, ...COLORES,
  });

  const top = artistasQueMas(xs.map((e) => e.t), 5);
  vista.querySelector('#quien-sub')!.textContent = `Los que más suenan en tus ${xs.length} últimas escuchas.`;
  // Sin fotos: pedirlas una a una gastaría la cuota de Spotify por algo que ya se ve en el resto de la pestaña.
  quien.innerHTML = barras(top.map((a) => ({ nombre: a.nombre, valor: a.n, url: a.url })), (v) => cuantos(v, 'escucha', 'escuchas'));
}
