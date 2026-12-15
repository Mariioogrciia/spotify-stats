// «Sonando ahora» con lo que suena de verdad: tarjeta fija en escritorio y barra con panel en el móvil.
// Datos: /me/player/currently-playing, /me/player/queue («Después») y /me/player/recently-played
// (lo que sonó antes, y lo que se enseña cuando no suena nada).
// Normas de Spotify: la portada no se recorta, no se tapa ni se anima; la barra de progreso es solo
// informativa (sin tirador); siempre hay logo de Spotify y enlace para abrirlo.
import { atencion, despertar } from './atento';
import { ApiError, gastadasHoy, getNowPlaying, getPlayer, getQueue, getRecent, type Episode, type NowPlaying, type Image, type Track } from './api';
import { abrirLateral, lateralSegun, plegarLateral } from './lateral';
import { fotoCuandoSeVea } from './perezosa';
import logoBlanco from './assets/spotify-logo-blanco.svg';
import { tienePermiso } from './auth';
import { coloresDe, FONDO_SPOTIFY, type Colores } from './color';
import { alSonar, olvidarEnVivo } from './envivo';
import { esc, fmtClock, haceCuanto, icon, pickImage } from './ui';

interface Pieza { id: string; nombre: string; artistas: string; url: string; ms: number; imgs: Image[] }
type Modo = 'cargando' | 'ahora' | 'ultimo' | 'nada';

const SPOTIFY = 'https://open.spotify.com/';

function pieza(x: Track | Episode): Pieza {
  if (x.type === 'episode') {
    return { id: x.id, nombre: x.name, artistas: x.show?.name ?? '', url: x.external_urls?.spotify || SPOTIFY, ms: x.duration_ms, imgs: x.images?.length ? x.images : x.show?.images ?? [] };
  }
  return {
    id: x.id ?? `${x.name}·${x.duration_ms}`, nombre: x.name, artistas: x.artists.map((a) => a.name).join(', '),
    url: x.external_urls?.spotify || SPOTIFY, ms: x.duration_ms, imgs: x.album?.images ?? [],
  };
}
// Lo último que se vio sonando (o en pausa). En el móvil, al pausar y cambiar de app, Spotify deja enseguida de
// dar la canción (204) y recently-played solo apunta las que acaban: sin esto se vería la anterior a la pausada.
interface Recuerdo { p: Pieza; pos: number; sonaba: boolean; visto: number }
const CLAVE = 'escuchas-pausada';
function leerRecuerdo(): Recuerdo | null {
  try { return JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Recuerdo | null; } catch { return null; }
}
function guardarRecuerdo(r: Recuerdo) {
  try { localStorage.setItem(CLAVE, JSON.stringify(r)); } catch { /* sin sitio: da igual */ }
}

const masPequena = (imgs: Image[]) => [...imgs].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0]?.url ?? '';

// ---- Estado ----
let roots: HTMLElement[] = [];
let modo: Modo = 'cargando';
let actual: Pieza | null = null;
let cuando = '';                 // played_at de lo último que sonó (modo «ultimo»)
let sonando = false;
let pos = 0, medido = 0;         // progreso en ms y cuándo se midió (performance.now)
let lista: { p: Pieza; der: string }[] = [];
let listaEsCola = false;
let colaOk = true;
let colaAt = -Infinity;           // cuándo se pidió la cola por última vez (performance.now)
let forzarCola = false;          // al volver a la pestaña o a la app: la cola se pide aunque no haya cambiado la canción
let consultadoAt = -Infinity;
let playerOk = true;
let antes: { p: Pieza; at: string }[] = [];
let antesAt = -Infinity;
let timer = 0, raf = 0, vivo = false, segundo = -1;
let alCaducar = () => {};
let quitar: AbortController | null = null;
let el = { fills: [] as HTMLElement[], pistas: [] as HTMLElement[], tiempos: [] as HTMLElement[], transcurrido: [] as HTMLElement[] };

// ---- Marcado ----
const EQ = '<span class="np-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
const LOGO = `<img class="np-logo" src="${logoBlanco}" alt="Spotify" width="84" height="23">`;
const pista = (cls: string) => `<div class="np-track ${cls}" role="progressbar" aria-label="Progreso de la canción" aria-valuemin="0"><i class="np-fill"></i></div>`;
const completa = () => `
  <img class="np-big" alt="" width="328" height="328">
  <div class="np-hueco" aria-hidden="true">${icon('note')}</div>
  <div class="np-p-text">
    <div class="np-p-head"><h2 class="np-p-title"></h2>${EQ}</div>
    <p class="np-p-artist"></p>
    <p class="np-nota"></p>
  </div>
  ${pista('np-track-lg')}
  <div class="np-times"><span class="np-el"></span><span class="np-du"></span></div>
  <div class="np-foot"><a class="np-open np-open-btn" href="${SPOTIFY}" target="_blank" rel="noopener">ABRIR SPOTIFY ${icon('out')}</a>${LOGO}</div>
  <h3 class="np-h3"></h3><ol class="np-list np-queue"></ol>`;

const todos = <T extends Element = HTMLElement>(sel: string) => roots.flatMap((r) => [...r.querySelectorAll<T>(sel)]);
const texto = (sel: string, t: string) => todos(sel).forEach((n) => { n.textContent = t; });

export function montarSonando(card: HTMLElement, bar: HTMLElement, opts: { alCaducar: () => void }) {
  pararSonando();
  olvidarEnVivo();
  quitar = new AbortController();
  const { signal } = quitar;
  alCaducar = opts.alCaducar;
  roots = [card, bar];
  modo = 'cargando'; actual = null; cuando = ''; sonando = false; lista = []; listaEsCola = false;
  antes = []; antesAt = -Infinity; segundo = -1; colaAt = -Infinity; forzarCola = false;
  colaOk = playerOk = tienePermiso('user-read-playback-state');

  card.innerHTML = `<button class="np-plegar" type="button" aria-label="Plegar el reproductor" title="Plegar abajo">${icon('down')}</button>${completa()}`;
  bar.innerHTML = `
    <div class="np-bar">
      <button class="np-toggle" type="button" aria-expanded="false" aria-controls="np-panel">
        <img class="np-cover" alt="" width="56" height="56">
        <span class="np-meta"><span class="np-title-row"><b class="np-title"></b>${EQ}</span><span class="np-artist"></span></span>
      </button>
      <div class="np-prog">${pista('')}<span class="np-time"></span></div>
      <div class="np-next"></div>
      <a class="np-open" href="${SPOTIFY}" target="_blank" rel="noopener">ABRIR SPOTIFY ${icon('out')}</a>
      ${LOGO}
      <button class="np-desplegar" type="button" aria-label="Abrir el reproductor al lado" title="Abrir al lado">${icon('less')}</button>
    </div>
    <div class="np-panel" id="np-panel" role="dialog" aria-label="Sonando ahora" hidden>
      <button class="np-close" type="button" aria-label="Cerrar">${icon('down')}</button>
      ${completa()}
    </div>`;
  for (const r of roots) { r.dataset.modo = modo; r.setAttribute('aria-label', 'Sonando ahora'); }

  // Panel de la barra (móvil): se abre al tocar la canción y se cierra con la flecha o con Escape.
  const panel = bar.querySelector<HTMLElement>('.np-panel')!, tg = bar.querySelector<HTMLButtonElement>('.np-toggle')!;
  const abrir = (on: boolean) => { panel.hidden = !on; tg.setAttribute('aria-expanded', String(on)); bar.classList.toggle('open', on); if (on) ajustarCola(); };
  tg.addEventListener('click', () => abrir(panel.hidden), { signal });
  bar.querySelector('.np-close')!.addEventListener('click', () => { abrir(false); tg.focus(); }, { signal });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { abrir(false); tg.focus(); } }, { signal });

  // En escritorio, la tarjeta de al lado se pliega a la barra de abajo y vuelve (src/lateral.ts).
  card.querySelector('.np-plegar')!.addEventListener('click', () => { plegarLateral(); bar.querySelector<HTMLElement>('.np-desplegar')?.focus(); }, { signal });
  bar.querySelector('.np-desplegar')!.addEventListener('click', () => { abrir(false); abrirLateral(); card.querySelector<HTMLElement>('.np-plegar')?.focus(); requestAnimationFrame(ajustarCola); }, { signal });
  lateralSegun(modo);

  // La cola de la tarjeta enseña las canciones que caben enteras: se recalcula si cambia el alto.
  const ro = new ResizeObserver(() => ajustarCola());
  card.querySelectorAll('.np-queue').forEach((ol) => ro.observe(ol));
  signal.addEventListener('abort', () => ro.disconnect());
  void document.fonts.ready.then(ajustarCola);

  // Con la pestaña del navegador escondida no se pregunta a Spotify; al volver, se pregunta en el acto
  // (y se vuelve a pedir la cola: lo normal es haber ido a Spotify a añadir canciones).
  const volver = () => { forzarCola = true; void consultar(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.clearTimeout(timer);
    else volver();
  }, { signal });
  // Al volver a la ventana sin que la pestaña se haya escondido (Spotify de escritorio al lado, por ejemplo).
  addEventListener('focus', () => { if (!document.hidden && performance.now() - consultadoAt > 3_000) volver(); }, { signal });
  // Tras un rato sin tocarla, la app deja de preguntar; al volver a tocarla, se pregunta en el acto.
  signal.addEventListener('abort', despertar(() => { if (!document.hidden && performance.now() - consultadoAt > 3_000) volver(); }));

  el = { fills: todos('.np-fill'), pistas: todos('.np-track'), tiempos: todos('.np-time'), transcurrido: todos('.np-el') };
  vivo = true;
  void consultar();
  raf = requestAnimationFrame(bucle);
}

export function pararSonando() {
  vivo = false;
  window.clearTimeout(timer);
  cancelAnimationFrame(raf);
  quitar?.abort();
  quitar = null;
}

// ---- Datos ----
// Cada cuánto se pregunta a Spotify depende de si alguien mira (src/atento.ts):
//  - activo: sonando, al acabar la canción con un tope de 30 s; en pausa o sin nada, cada minuto; la cola, al cambiar
//    de canción, al volver a la app y cada 3 minutos.
//  - al lado (sin foco o sin tocar desde hace 3 min): solo al acabar cada canción (tope de 4 min); en pausa, cada 5 min.
//  - dormido (escondida o sin tocar desde hace 20 min): nada, hasta que se vuelva a tocar.
// Si este dispositivo ya lleva muchas peticiones hoy, todo va el doble de despacio.
const SONANDO_CADA = 30_000, PAUSA_CADA = 60_000, COLA_CADA = 3 * 60_000;
const SONANDO_AL_LADO = 4 * 60_000, PAUSA_AL_LADO = 5 * 60_000, MUCHAS_HOY = 2500;
/** Cuándo volver a preguntar: `restante` es lo que le queda a la canción (null si no suena nada). */
function cuandoVolver(restante: number | null): number | null {
  const a = atencion();
  if (a === 'dormido') return null;
  const lento = gastadasHoy() > MUCHAS_HOY ? 2 : 1;
  if (restante === null) return (a === 'activo' ? PAUSA_CADA : PAUSA_AL_LADO) * lento;
  const fin = Math.max(2_000, restante + 1_500);
  return Math.min(fin, (a === 'activo' ? SONANDO_CADA : SONANDO_AL_LADO) * lento);
}
async function cargarCola(): Promise<Pieza[]> {
  if (!colaOk) return [];
  colaAt = performance.now();
  try {
    return ((await getQueue())?.queue ?? []).map(pieza);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) throw e;
    // Sin permiso para la cola (403/404): no se vuelve a pedir y se enseña lo que sonó antes.
    // Cuota o un fallo pasajero: se deja como estaba y se reintenta en la siguiente vuelta.
    if (!(e instanceof ApiError) || e.status === 403 || e.status === 404) colaOk = false;
    return [];
  }
}

async function cargarAntes(forzar: boolean) {
  if (forzar || performance.now() - antesAt > 60_000) {
    antes = ((await getRecent(20))?.items ?? []).map((h) => ({ p: pieza(h.track), at: h.played_at }));
    antesAt = performance.now();
  }
  return antes;
}

async function consultar() {
  window.clearTimeout(timer);
  // Con la pestaña escondida no se pregunta nada (ni al montar, ni si llega el aviso de cuota libre):
  // al volver, visibilitychange pregunta en el acto.
  if (!vivo || document.hidden) return;
  consultadoAt = performance.now();
  const refrescarCola = forzarCola;
  forzarCola = false;
  let luego: number | null = PAUSA_CADA;
  try {
    const vale = (x: NowPlaying | null) => !!x?.item && x.currently_playing_type !== 'ad';
    let np = await getNowPlaying();
    if (!vivo) return;
    // Sin nada en currently-playing: el estado del reproductor a veces aún tiene la canción en pausa.
    if (!np && playerOk) {
      try { np = await getPlayer(); } catch (e) {
        if (e instanceof ApiError && e.status === 401) throw e;
        playerOk = false;
      }
      if (!vivo) return;
    }
    let fuente: { p: Pieza; sonando: boolean; pos: number; deMemoria: boolean } | null = null;
    if (np && vale(np)) {
      fuente = { p: pieza(np.item!), sonando: np.is_playing, pos: np.progress_ms ?? 0, deMemoria: false };
      guardarRecuerdo({ p: fuente.p, pos: fuente.pos, sonaba: fuente.sonando, visto: Date.now() });
    } else if (np?.currently_playing_type !== 'ad') {
      // Ni eso: la última que se vio, en pausa, salvo que en recently-played haya algo que sonó después.
      const r = leerRecuerdo();
      if (r?.p) {
        const a = await cargarAntes(modo !== 'ultimo' && modo !== 'ahora');
        if (!vivo) return;
        const ultima = a[0] ? Date.parse(a[0].at) : 0;
        if (r.visto > ultima) {
          const t = r.sonaba ? r.pos + (Date.now() - r.visto) : r.pos;
          fuente = { p: r.p, sonando: false, pos: Math.max(0, Math.min(r.p.ms, t)), deMemoria: true };
        }
      }
    }
    // Para los minutos en directo de Recientes e Historial: solo canciones de verdad, no lo recordado.
    const it = np && vale(np) ? np.item! : null;
    alSonar(it && it.type !== 'episode' && fuente && !fuente.deMemoria ? it : null, fuente?.pos ?? 0, !!fuente?.sonando);
    if (fuente) {
      const p = fuente.p;
      const cambio = modo !== 'ahora' || p.id !== actual?.id;
      sonando = fuente.sonando;
      pos = fuente.pos;
      medido = performance.now();
      if (cambio) {
        const cola = fuente.deMemoria ? [] : await cargarCola();
        listaEsCola = cola.length > 0;
        lista = listaEsCola
          ? cola.map((x) => ({ p: x, der: fmtClock(x.ms) }))
          : (await cargarAntes(true)).map(({ p: x, at }) => ({ p: x, der: haceCuanto(at) }));
        if (!vivo) return;
        modo = 'ahora';
        actual = p;
        pintar(true);
      } else {
        actual = p;
        pintarEstado();
        // La misma canción, pero la cola puede haber cambiado (canciones añadidas o quitadas en Spotify):
        // se vuelve a pedir cada minuto, o en el acto al volver a la pestaña. Solo se repinta si cambió algo.
        if (!fuente.deMemoria && colaOk && (refrescarCola || (atencion() === 'activo' && performance.now() - colaAt > COLA_CADA))) {
          const cola = await cargarCola();
          if (!vivo) return;
          if (cola.length) {
            const firma = (l: Pieza[]) => l.map((x) => x.id).join('|');
            if (!listaEsCola || firma(cola) !== firma(lista.map((x) => x.p))) {
              listaEsCola = true;
              lista = cola.map((x) => ({ p: x, der: fmtClock(x.ms) }));
              pintarLista();
            }
          }
        }
      }
      // Se vuelve a mirar al acabar la canción (o cada 20 s, por si la cambian a mano: así se ven también las saltadas).
      // Antes era cada 8 s y, con varias personas escuchando a la vez, se comía la cuota de Spotify.
      luego = cuandoVolver(sonando ? p.ms - pos : null);
    } else {
      const a = await cargarAntes(modo !== 'ultimo');
      if (!vivo) return;
      const u = a[0];
      const nuevo: Modo = u ? 'ultimo' : 'nada';
      const cambio = nuevo !== modo || u?.p.id !== actual?.id;
      modo = nuevo; actual = u?.p ?? null; cuando = u?.at ?? ''; sonando = false; listaEsCola = false;
      lista = a.slice(1).map(({ p: x, at }) => ({ p: x, der: haceCuanto(at) }));
      if (cambio) pintar(true);
      else { pintarEstado(); pintarLista(); }
      luego = cuandoVolver(null);
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { alCaducar(); return; }
    // Cuota, sin conexión o un fallo de Spotify: la tarjeta se queda como estaba y se vuelve a mirar luego.
    if (modo === 'cargando') { modo = 'nada'; actual = null; pintar(false); }
    // Con Spotify frenando (429), no se mira antes de que deje.
    const otra = cuandoVolver(null);
    luego = otra === null ? null : e instanceof ApiError && e.hasta ? Math.max(otra, e.hasta - Date.now() + 1_000) : otra;
  }
  // Dormida (nadie mira): no se programa nada; al volver a tocarla se pregunta en el acto.
  if (vivo && !document.hidden && luego !== null) timer = window.setTimeout(() => void consultar(), luego);
}

// ---- Pintado ----
function pintar(cambio: boolean) {
  const p = actual;
  lateralSegun(modo);
  for (const r of roots) {
    r.dataset.modo = modo;
    r.toggleAttribute('data-sin-portada', !!p && !p.imgs.length);
    r.setAttribute('aria-label', modo === 'ultimo' ? 'Lo último que sonó' : 'Sonando ahora');
  }
  if (!p) {
    texto('.np-title, .np-p-title', 'Nada sonando');
    texto('.np-p-artist', 'Pon algo en Spotify y aparecerá aquí.');
    texto('.np-artist', 'Pon algo en Spotify y aparecerá aquí.');
    texto('.np-nota', '');
    todos<HTMLAnchorElement>('.np-open').forEach((a) => { a.href = SPOTIFY; });
    pintarColores(FONDO_SPOTIFY);
    return;
  }
  todos<HTMLImageElement>('.np-cover').forEach((im) => { im.src = pickImage(p.imgs, 56); });
  // La grande solo se baja si se ve: en el móvil la de la tarjeta no está y la del panel espera a que lo abras.
  todos<HTMLImageElement>('.np-big').forEach((im) => fotoCuandoSeVea(im, pickImage(p.imgs, 340)));
  texto('.np-title, .np-p-title', p.nombre);
  texto('.np-p-artist', p.artistas);
  todos<HTMLAnchorElement>('.np-open').forEach((a) => { a.href = p.url; });
  texto('.np-du', fmtClock(p.ms));
  el.pistas.forEach((n) => n.setAttribute('aria-valuemax', String(Math.round(p.ms / 1000))));
  pintarLista();
  pintarEstado();
  if (cambio && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const r of roots) { r.classList.remove('np-swap'); void r.offsetWidth; r.classList.add('np-swap'); }
  }
  // El color llega cuando se lee la portada. Se pone si sigue sonando algo con esa misma portada (la consulta
  // siguiente crea otra pieza para la misma canción: comparar la pieza haría perder el color).
  const portada = masPequena(p.imgs);
  void coloresDe(portada).then((c) => { if (actual && masPequena(actual.imgs) === portada) pintarColores(c); });
}

function pintarColores(c: Colores) {
  for (const r of roots) {
    r.style.setProperty('--np-bg', c.bg);
    r.style.setProperty('--np-tint', c.tint);
    r.style.setProperty('--np-line', c.line);
  }
  // El fondo de ambiente de las pantallas anchas (opción d) usa el mismo color.
  document.documentElement.style.setProperty('--amb', c.bg);
}

function pintarEstado() {
  const p = actual;
  if (!p) return;
  const pausa = modo === 'ahora' && !sonando;
  texto('.np-nota', modo === 'ultimo' ? `Sonó ${haceCuanto(cuando)}` : pausa ? 'En pausa' : '');
  texto('.np-artist', modo === 'ultimo' ? `${p.artistas} · ${haceCuanto(cuando)}` : pausa ? `En pausa · ${p.artistas}` : p.artistas);
  todos('.np-eq').forEach((n) => n.classList.toggle('quieto', !sonando));
  segundo = -1;
  pintarProgreso();
}

/** Sin portada (un archivo local, un episodio sin imagen): un hueco del mismo tamaño, nunca una imagen rota. */
const mini = (imgs: Image[]) => {
  const src = pickImage(imgs, 40);
  return src ? `<img src="${esc(src)}" alt="" width="40" height="40" loading="lazy">` : '<span class="np-sin" aria-hidden="true"></span>';
};
const fila = (x: Pieza, der: string) =>
  `<li>${mini(x.imgs)}<div><b><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nombre)}</a></b><span>${esc(x.artistas)}</span></div><em>${esc(der)}</em></li>`;

function pintarLista() {
  const cola = modo === 'ahora' && listaEsCola;
  texto('.np-h3', cola ? 'Después' : 'Antes sonó');
  todos('.np-h3').forEach((h) => { h.hidden = !lista.length; });
  for (const r of roots) {
    r.querySelectorAll('.np-queue').forEach((ol) => {
      ol.innerHTML = lista.slice(0, r.dataset.np === 'card' ? 12 : 4).map(({ p, der }) => fila(p, der)).join('');
    });
  }
  const primero = lista[0];
  todos('.np-next').forEach((n) => {
    n.innerHTML = primero ? `${cola ? 'Después' : 'Antes'}: <b>${esc(primero.p.nombre)} · ${esc(primero.p.artistas)}</b>` : '';
  });
  ajustarCola();
}

/** Deja en la cola de la tarjeta solo las canciones que caben enteras y reparte el hueco entre ellas. */
function ajustarCola() {
  for (const ol of roots[0]?.querySelectorAll<HTMLElement>('.np-queue') ?? []) {
    ol.classList.remove('np-ajustada');
    const items = [...ol.children] as HTMLElement[];
    items.forEach((li) => { li.hidden = false; });
    const fondo = ol.getBoundingClientRect().bottom + 0.5;
    const fuera = items.map((li) => li.getBoundingClientRect().bottom > fondo);
    items.forEach((li, k) => { li.hidden = fuera[k]; });
    ol.classList.add('np-ajustada');
    // Si no cabe ninguna, «Después» no se queda solo. Con visibility y no hidden: no cambia el alto ni vuelve a medir.
    const h3 = ol.previousElementSibling;
    if (h3 instanceof HTMLElement && h3.classList.contains('np-h3')) h3.style.visibility = items.length && fuera.every(Boolean) ? 'hidden' : '';
  }
}

function pintarProgreso() {
  const p = actual;
  if (modo !== 'ahora' || !p) return;
  const t = Math.min(p.ms, sonando ? pos + (performance.now() - medido) : pos);
  const f = p.ms ? t / p.ms : 0;
  el.fills.forEach((n) => { n.style.transform = `scaleX(${f})`; });
  const s = Math.floor(t / 1000);
  if (s === segundo) return;
  segundo = s;
  el.tiempos.forEach((n) => { n.textContent = `${fmtClock(t)} / ${fmtClock(p.ms)}`; });
  el.transcurrido.forEach((n) => { n.textContent = fmtClock(t); });
  el.pistas.forEach((n) => {
    n.setAttribute('aria-valuenow', String(s));
    n.setAttribute('aria-valuetext', `${fmtClock(t)} de ${fmtClock(p.ms)}`);
  });
}

function bucle() {
  if (!vivo) return;
  if (sonando) pintarProgreso();
  raf = requestAnimationFrame(bucle);
}
