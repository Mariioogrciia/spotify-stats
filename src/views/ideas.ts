// Lo del Historial que necesita años de datos (las cuentas, en src/etapas.ts): qué sonó un día del calendario, la ficha
// de un artista, tus etapas y los artistas que abandonaste. Las fotos se piden solo cuando se van a ver.
import { ABANDONO, abandonados, buscarArtistas, etapas, fichaDe, idParaFoto, indiceDe, unDia } from '../etapas';
import { enlaceBusqueda, enlaceCancion, fichaArtista } from '../fichas';
import { ajustarTextos } from '../fit';
import { columnas, minutos, num, tabla } from '../graficos';
import type { Historial } from '../history';
import { cuantos, esc, icon } from '../ui';
import { btnMas, foto, FUERA, masEnLista } from './piezas';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesDe = (clave: number) => `${MESES[clave % 12]} de ${Math.floor(clave / 12)}`;
const mesCorto = (clave: number) => `${MESES[clave % 12].slice(0, 3)} ${Math.floor(clave / 12)}`;
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fecha = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const hora = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
/** Un día contado desde 1970 (ya en hora local): «lunes, 3 de marzo de 2025». */
const diaLargo = (dia: number) =>
  new Date(dia * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** «7 meses», «2 años», «1 año y 3 meses». */
const meses = (n: number) => {
  const a = Math.floor(n / 12), m = n % 12;
  return [a ? cuantos(a, 'año', 'años') : '', m ? cuantos(m, 'mes', 'meses') : ''].filter(Boolean).join(' y ');
};
const enlaceDe = (h: Historial, c: number) => enlaceCancion(h.g.canciones[c], h.g.artistas[h.g.artistaDe[c]], h.g.ids[c] || undefined);

/** El nombre de un artista que abre su ficha. */
const abre = (nombre: string) => `<button type="button" class="abre-ficha" data-ficha="${esc(nombre)}" aria-haspopup="dialog">${esc(nombre)}</button>`;

/** Hueco de la foto de un artista: se rellena cuando está a la vista (en una pestaña cerrada no se pide nada). */
const hueco = (nombre: string, id: string | undefined, css: number) =>
  `<span class="foto-de" data-foto="${esc(nombre)}" data-id="${id ?? ''}" data-css="${css}">${foto(undefined, css, { icono: 'mic' })}</span>`;
function traerFotos(cont: HTMLElement) {
  const io = new IntersectionObserver((xs) => {
    for (const x of xs) {
      if (!x.isIntersecting) continue;
      io.unobserve(x.target);
      const el = x.target as HTMLElement, css = Number(el.dataset.css);
      void fichaArtista(el.dataset.foto!, el.dataset.id || undefined).then((f) => {
        if (el.isConnected && f.imgs?.length) el.innerHTML = foto(f.imgs, css, { icono: 'mic', lazy: false });
      });
    }
  }, { rootMargin: '200px' });
  cont.querySelectorAll('[data-foto]').forEach((el) => io.observe(el));
}

// ---------- Trozos de la página (los coloca historial.ts) ----------

export const htmlBuscador = () => `<div class="busca-art">
    <label class="sr" for="busca-art">Buscar un artista en tu historial</label>
    <input type="search" id="busca-art" placeholder="Busca a cualquier artista de tu historial" autocomplete="off" spellcheck="false">
    <ul id="busca-art-l" hidden></ul><p class="sr" role="status" id="busca-art-n"></p>
  </div>`;

export const htmlDia = () => `<div class="dia" id="dia">
    <div class="dia-ir"><button type="button" class="dia-paso" id="dia-antes" aria-label="Día anterior con música">${icon('atras')}</button>
      <label><span class="sr">Elige un día</span><input type="date" id="dia-fecha"></label>
      <button type="button" class="dia-paso" id="dia-despues" aria-label="Día siguiente con música">${icon('atras')}</button></div>
    <div id="dia-que" aria-live="polite"></div>
  </div>`;

export const htmlEtapas = () => `<section class="card" id="etapas-card" data-pest="etapas" aria-labelledby="etapas-h" hidden>
      <div class="sec-head"><div><h2 id="etapas-h">Tus etapas</h2><p id="etapas-p"></p></div>${btnMas('etapas-ver', 'etapas')}</div>
      <ol class="etapas" id="etapas"></ol>
    </section>
    <section class="card" id="aband-card" data-pest="etapas" aria-labelledby="aband-h" hidden>
      <div class="sec-head"><div><h2 id="aband-h">Artistas que abandonaste</h2><p id="aband-p"></p></div>${btnMas('aband-ver', 'aband')}</div>
      <ol class="etapas" id="aband"></ol>
    </section>`;

// ---------- Qué sonó un día ----------

/** El día elegido (días desde 1970): se mantiene al cambiar de pestaña y al llegar escuchas nuevas. */
let diaElegido: number | null = null;
export const elDia = () => diaElegido;
export const olvidarDia = () => { diaElegido = null; };

const aFecha = (dia: number) => new Date(dia * 864e5).toISOString().slice(0, 10);

/** `dias`: los días con música que se pueden elegir, en orden. `alElegir`: para marcarlo en el calendario. */
export function pintarDia(vista: HTMLElement, h: Historial, dias: number[], alElegir: (dia: number) => void) {
  const q = <T extends HTMLElement>(id: string) => vista.querySelector<T>(`#${id}`)!;
  const antes = q<HTMLButtonElement>('dia-antes'), despues = q<HTMLButtonElement>('dia-despues'), cual = q<HTMLInputElement>('dia-fecha');
  if (!dias.length) { q('dia').hidden = true; return; }
  q('dia').hidden = false;
  cual.min = aFecha(dias[0]);
  cual.max = aFecha(dias[dias.length - 1]);
  if (diaElegido !== null && (diaElegido < dias[0] || diaElegido > dias[dias.length - 1])) diaElegido = null;
  const vecino = (paso: -1 | 1) => {
    if (diaElegido === null) return paso < 0 ? dias[dias.length - 1] : undefined;
    return paso < 0 ? dias.filter((d) => d < diaElegido!).pop() : dias.find((d) => d > diaElegido!);
  };
  const pintar = () => {
    antes.disabled = vecino(-1) === undefined;
    despues.disabled = vecino(1) === undefined;
    if (diaElegido === null) {
      cual.value = '';
      q('dia-que').innerHTML = '<p class="dia-pista">Pulsa un día del calendario, o elige la fecha, y verás qué sonó.</p>';
      return;
    }
    // Mientras se escribe la fecha no se toca: se perdería lo tecleado.
    if (cual.value !== aFecha(diaElegido)) cual.value = aFecha(diaElegido);
    q('dia-que').innerHTML = htmlDeUnDia(h, diaElegido);
    const ol = q('dia-que').querySelector<HTMLElement>('ol'), mas = q('dia-que').querySelector<HTMLButtonElement>('.sec-mas');
    if (ol && mas) masEnLista(mas, ol, 'las', 12);
  };
  const ir = (dia: number | undefined) => {
    if (dia === undefined || dia === diaElegido) return;
    diaElegido = dia;
    pintar();
    alElegir(dia);
  };
  antes.onclick = () => ir(vecino(-1));
  despues.onclick = () => ir(vecino(1));
  cual.onchange = () => {
    const d = cual.valueAsNumber / 864e5;
    if (d >= dias[0] && d <= dias[dias.length - 1]) ir(d);
  };
  // El calendario se cambia entero al pintar otro año: se escucha en su figura, que no se mueve.
  q('cal').closest<HTMLElement>('figure')!.onclick = (e) => {
    const c = (e.target as Element).closest<SVGElement>('[data-d]');
    if (c) ir(Number(c.dataset.d));
  };
  pintar();
}

function htmlDeUnDia(h: Historial, dia: number): string {
  const { g } = h, d = unDia(h, dia), cab = `<h3>${esc(mayuscula(diaLargo(dia)))}</h3>`;
  if (!d.ms) return `${cab}<p class="dia-pista">Ese día no sonó nada.</p>`;
  const cortas = !d.cortas ? '' : d.cortas === 1 ? ' Otra no llegó a 30 segundos.' : ` Otras ${num(d.cortas)} no llegaron a 30 segundos.`;
  const sinNombre = d.sinNombreMs >= 60_000 ? ` ${minutos(d.sinNombreMs / 60_000)} los apuntó Spotify sin decir qué sonó.` : '';
  const quien = d.artista >= 0 && d.artistaMs >= 60_000 ? ` Mandó ${abre(g.artistas[d.artista])}, con ${minutos(d.artistaMs / 60_000)}.` : '';
  const filas = d.sono.map((x) => {
    const nombre = g.canciones[x.c], autor = g.artistas[g.artistaDe[x.c]];
    return `<li><span class="t">${hora(x.ini)}</span><span class="cual"><a href="${esc(enlaceDe(h, x.c))}" ${FUERA} title="${esc(nombre)}">${esc(nombre)}</a><span class="por">${abre(autor)}</span></span><span class="d">${x.veces > 1 ? `${x.veces} seguidas` : ''}</span></li>`;
  }).join('');
  return `${cab}<p class="dia-res"><b>${minutos(d.ms / 60_000)}</b> de música${d.reproducciones ? ` y ${cuantos(d.reproducciones, 'reproducción', 'reproducciones')}` : ''}.${quien}${cortas}${sinNombre}</p>${
    filas ? `<ol class="lista-dia" id="dia-l">${filas}</ol><button class="sec-mas" type="button" aria-controls="dia-l" aria-expanded="false" hidden></button>` : ''}`;
}

// ---------- Tus etapas y artistas que abandonaste ----------

/** Con un año elegido, las etapas que tocan ese año y los que dejaste de poner ese año. */
export function pintarEtapas(vista: HTMLElement, h: Historial, anio: number | null) {
  const q = <T extends HTMLElement>(id: string) => vista.querySelector<T>(`#${id}`)!;
  const { g } = h;
  // De la más reciente a la más antigua. Con una sola no hay etapas que contar.
  const todas = etapas(h), xs = todas.filter((e) => anio === null || (Math.floor(e.desde / 12) <= anio && Math.floor(e.hasta / 12) >= anio)).reverse();
  q('etapas-card').hidden = todas.length < 2 || !xs.length;
  if (!q('etapas-card').hidden) {
    q('etapas-p').textContent = anio === null
      ? `Quién mandó en cada época: ${todas.length} etapas desde ${mesDe(todas[0].desde)}.`
      : `Quién mandó en cada época, en las que tocan ${anio}.`;
    const mayor = Math.max(...todas.map((e) => e.hasta - e.desde + 1)), fin = todas[todas.length - 1];
    q('etapas').innerHTML = xs.map((e) => {
      const n = e.hasta - e.desde + 1, pct = e.totalMs ? Math.round((e.ms / e.totalMs) * 100) : 0;
      const cuando = n === 1 ? mayuscula(mesCorto(e.desde)) : `${mayuscula(mesCorto(e.desde))} – ${e === fin ? 'ahora' : mesCorto(e.hasta)}`;
      const himno = e.c >= 0 ? ` La que más pusiste, «${esc(g.canciones[e.c])}»: ${cuantos(e.veces, 'vez', 'veces')}.` : '';
      return `<li>${hueco(g.artistas[e.a], idParaFoto(h, e.a), 72)}<div><span class="cuando">${cuando} · ${meses(n)}</span><b>${abre(g.artistas[e.a])}</b>
        <span class="barra" aria-hidden="true"><i style="width:${((n / mayor) * 100).toFixed(1)}%"></i></span>
        <span>${minutos(e.ms / 60_000)}, ${pct < 1 ? 'menos del 1' : `el ${pct}`} % de lo que sonó.${himno}</span></div></li>`;
    }).join('');
    masEnLista(q('etapas-ver'), q('etapas'), 'las', 6);
    traerFotos(q('etapas'));
  }

  const idos = abandonados(h).filter((x) => anio === null || new Date(x.dia * 864e5).getUTCFullYear() === anio);
  q('aband-card').hidden = !idos.length;
  if (!idos.length) return;
  const mesesSin = Math.round(ABANDONO.dias / 30), ultimoDia = h.dia[h.dia.length - 1];
  q('aband-p').textContent = anio === null
    ? `Les diste más de ${ABANDONO.minutos} minutos y llevan más de ${mesesSin} meses sin sonar.`
    : `Les diste más de ${ABANDONO.minutos} minutos y no han vuelto a sonar desde ${anio}.`;
  q('aband').innerHTML = idos.slice(0, 30).map((x) =>
    `<li>${hueco(g.artistas[x.a], idParaFoto(h, x.a), 72)}<div><span class="cuando">Hace ${meses(Math.max(1, Math.floor((ultimoDia - x.dia) / 30.44)))}</span><b>${abre(g.artistas[x.a])}</b>
      <span>${minutos(x.ms / 60_000)} en total; su mejor año, ${x.anio}. Lo último, «${esc(g.canciones[x.c])}», el ${fecha(x.t)}.</span></div></li>`).join('');
  masEnLista(q('aband-ver'), q('aband'), 'los', 6);
  traerFotos(q('aband'));
}

// ---------- La ficha de un artista ----------

function abrirFicha(h: Historial, nombre: string) {
  const a = indiceDe(h, nombre), f = a >= 0 ? fichaDe(h, a) : null;
  if (!f || document.querySelector('.ficha-dlg')) return;
  const { g } = h, porAnio = f.unidad === 'anio', quien = g.artistas[a], id = idParaFoto(h, a);
  const cancion = (x: { c: number }) => `<a href="${esc(enlaceDe(h, x.c))}" ${FUERA}>${esc(g.canciones[x.c])}</a>`;
  const dlg = document.createElement('dialog'), volver = document.activeElement as HTMLElement | null;
  dlg.className = 'ficha-dlg';
  dlg.setAttribute('aria-labelledby', 'ficha-h');
  const titulo = `Minutos de ${quien} por ${porAnio ? 'año' : 'mes'}`, nombreDe = (k: number) => (porAnio ? String(k) : mayuscula(mesDe(k)));
  dlg.innerHTML = `<div class="ficha-in">
    <button type="button" class="ficha-x" aria-label="Cerrar">${icon('cerrar')}</button>
    <header>${hueco(quien, id, 112)}<div><h2 id="ficha-h">${esc(quien)}</h2>
      <p>Tu nº ${num(f.puesto)} de siempre: ${minutos(f.ms / 60_000)} y ${cuantos(f.veces, 'reproducción', 'reproducciones')}.</p></div></header>
    <dl class="ficha-datos">
      <div><dt>Primera escucha</dt><dd><b>${fecha(f.primera.t)}</b><span>${cancion(f.primera)}, a las ${hora(f.primera.t)}</span></dd></div>
      <div><dt>Mejor mes</dt><dd><b>${mayuscula(mesDe(f.mejorMes.clave))}</b><span>${minutos(f.mejorMes.ms / 60_000)}, tu nº ${num(f.mejorMes.puesto)} de ese mes</span></dd></div>
      <div><dt>Última escucha</dt><dd><b>${fecha(f.ultima.t)}</b><span>${cancion(f.ultima)}</span></dd></div>
    </dl>
    <h3>${porAnio ? 'Año a año' : 'Mes a mes'}</h3>
    <figure class="chart"><div class="columnas"></div><figcaption>${porAnio ? 'Minutos de cada año.' : 'Minutos de cada mes.'}</figcaption>${
      tabla(titulo, [porAnio ? 'Año' : 'Mes', 'Minutos', 'Puesto'], f.periodos.map((p) => [nombreDe(p.clave), num(p.ms / 60_000), p.puesto ? `nº ${num(p.puesto)}` : '—']))}</figure>
    ${f.canciones.length ? `<h3>Lo que más le has puesto</h3><ol class="ficha-can">${f.canciones.map((x) =>
      `<li>${cancion(x)}<span>${cuantos(x.veces, 'vez', 'veces')}</span></li>`).join('')}</ol>` : ''}
    <a class="btn btn-ink" id="ficha-spotify" href="${esc(enlaceBusqueda(quien))}" ${FUERA}>ABRIR EN SPOTIFY</a></div>`;
  document.body.append(dlg);
  dlg.querySelector('.ficha-x')!.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); volver?.focus(); });
  dlg.showModal();
  const n = f.periodos.length, max = f.periodos.reduce((m, p, i, xs) => (p.ms > xs[m].ms ? i : m), 0);
  columnas(dlg.querySelector<HTMLElement>('.columnas')!, f.periodos.map((p) => ({
    valor: p.ms / 60_000, tip: `${minutos(p.ms / 60_000)}|${nombreDe(p.clave)}${p.puesto ? `, tu nº ${num(p.puesto)}` : ''}`,
  })), {
    alto: 170, titulo, cifras: new Set([max]), formato: num,
    etiqueta: (i) => {
      const k = f.periodos[i].clave;
      return porAnio ? `'${String(k).slice(2)}` : n <= 13 || k % 3 === 0 ? MESES[k % 12].slice(0, 3) : '';
    },
    marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--text)', linea: 'var(--line)',
  });
  traerFotos(dlg);
  void fichaArtista(quien, id).then((x) => { dlg.querySelector<HTMLAnchorElement>('#ficha-spotify')!.href = x.url; });
  ajustarTextos(dlg);
}

/** Lo que se pulsa: los artistas (también las fotos del cartel) abren su ficha, y el buscador. */
export function activarIdeas(vista: HTMLElement, historial: () => Historial | null) {
  const abrir = (nombre: string) => { const h = historial(); if (h) abrirFicha(h, nombre); };
  // En las tarjetas de esta página, que se crean de nuevo con cada pintada (la vista se reutiliza).
  for (const id of ['cartel', 'cal-card', 'etapas-card', 'aband-card']) {
    vista.querySelector(`#${id}`)!.addEventListener('click', (ev) => {
      const e = ev as MouseEvent, el = e.target as HTMLElement;
      const b = el.closest<HTMLElement>('[data-ficha]');
      if (b) { abrir(b.dataset.ficha!); return; }
      // Las fotos y la lista del cartel son enlaces a Spotify: un clic normal abre la ficha (que lleva ese enlace);
      // con Ctrl, Mayús o el botón central, el enlace de siempre.
      const li = el.closest<HTMLElement>('#cartel li[data-k^="a"]'), enlace = el.closest('a');
      if (!li || !enlace || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      enlace.focus();
      abrir(enlace.title);
    });
  }
  const input = vista.querySelector<HTMLInputElement>('#busca-art')!, ul = vista.querySelector<HTMLElement>('#busca-art-l')!;
  const cuantosHay = vista.querySelector<HTMLElement>('#busca-art-n')!;
  input.addEventListener('input', () => {
    const h = historial(), texto = input.value.trim();
    ul.hidden = !texto || !h;
    cuantosHay.textContent = '';
    if (!texto || !h) return;
    const xs = buscarArtistas(h, texto);
    cuantosHay.textContent = xs.length ? cuantos(xs.length, 'artista', 'artistas') : 'Ninguno';
    ul.innerHTML = xs.length
      ? xs.map((x) => `<li><button type="button" data-ficha="${esc(h.g.artistas[x.a])}" aria-haspopup="dialog"><span>${esc(h.g.artistas[x.a])}</span><span class="d">${minutos(x.ms / 60_000)}</span></button></li>`).join('')
      : '<li class="vacio">No hay nadie con ese nombre en tu historial.</li>';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    // Sin esto, el mismo Intro pulsaría el botón de cerrar de la ficha, que coge el foco al abrirse.
    e.preventDefault();
    ul.querySelector<HTMLElement>('[data-ficha]')?.click();
  });
}
