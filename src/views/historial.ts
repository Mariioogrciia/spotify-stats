// Historial: lo que cuenta tu historial descargado de Spotify, de toda la vida o de un año. Sin historial, cómo pedirlo
// y dónde subirlo. Las cifras salen de tus ficheros, leídos y guardados solo en este navegador; a Spotify solo se le
// piden fotos, portadas y enlaces (y si no responde, la pestaña funciona igual, sin fotos).
import { activarPestanas, htmlPestanas, htmlSiguiente, type Pestanas } from '../pestanas';
import { anioCancion, enlaceBusqueda, enlaceCancion, fichaArtista, fichaCancion, type Ficha } from '../fichas';
import { haySesion } from '../auth';
import { cargarDiario, borrarDiario, conDiario, versionDiario } from '../diario';
import { borrarDeLaNube, hayNube, sincronizarLuego } from '../nube';
import { pintarFondo } from '../fondo';
import { msAhora, sinApuntar, sonandoAhora } from '../envivo';
import { ajustarTextos } from '../fit';
import { conFlip, reponerFlechas } from '../flip';
import { logros } from '../logros';
import { rachaDe } from '../racha';
import { abrirWrapped } from '../wrapped';
import { anioCorto, barras, calendario, carrera, COLORES_SERIE, columnas, DIAS, leyendaCalor, mapaDeCalor, minutos, num, tabla } from '../graficos';
import {
  APARATOS, borrarHistorial, cargarHistorial, FIN, INICIO, guardarHistorial, juntar, leerSubida, preparar, resumir, talDiaComoHoy, type Guardado, type Historial,
  type Apunte, type Lectura, type Resumen,
} from '../history';
import { state } from '../store';
import { conPunto, cuantos, esc, icon } from '../ui';
import { credito, esperarNube, explicacion, foto, FUERA, movimiento, mv, rk, tile, verTodo } from './piezas';
import { comparar, type Unidad } from '../comparar';
import { activarIdeas, elDia, htmlBuscador, htmlDia, htmlEtapas, olvidarDia, pintarDia, pintarEtapas } from './ideas';

const PRIVACIDAD = 'https://www.spotify.com/es/account/privacy/';
const ACEPTA = '.zip,.json,application/zip,application/json';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Lo leído de este navegador para la cuenta con la que se ha entrado: lo descargado (`base`), el diario de la app
 * (`apuntes`, en la versión `version`) y los dos juntos (`h`, null si no hay nada).
 */
interface Cargado { cuenta: string; base: Guardado | null; apuntes: Apunte[]; version: number; h: Historial | null; delDiario: number; desdeDiario: number }
let cargado: Cargado | null = null;
// Lo subido del zip llegó de la nube (lo subiste en otro dispositivo): se vuelve a leer y, si lo estás mirando, se pinta.
addEventListener('historial-nube', (e) => {
  if (cargado?.cuenta !== (e as CustomEvent<string>).detail) return;
  cargado = null;
  const vista = document.querySelector<HTMLElement>('#vista');
  if (vista && enHistorial(vista) && !ocupado) pintarHistorial(vista);
});

function montar(cuenta: string, base: Guardado | null, apuntes: Apunte[], version: number): Cargado {
  const { g, delDiario, desdeDiario } = conDiario(base, apuntes);
  return { cuenta, base, apuntes, version, h: g && g.t.length ? preparar(g) : null, delDiario, desdeDiario };
}
/** El año elegido (null: todo). Se mantiene al ir a otra pestaña y volver. */
let anioElegido: number | null = null;
let turno = 0;
let ocupado = false;
let soltarAqui: AbortController | null = null;
/** El reloj que suma en directo a la cifra de minutos lo que suena ahora. */
let reloj = 0;
/** Lo pintado del año elegido, para volver a pintar el cartel en directo (minutos que suben, puestos que cambian). */
let pintado: { r: Resumen; h: Historial; ver: Ver; firma: string; inicial: boolean; horas: string } | null = null;

/** Qué hay que subir y cada cuánto (en la pantalla de subir). */
const QUE_SUBIR = explicacion('Qué tienes que subir', [
  'El zip del <strong>«Historial de reproducción ampliado»</strong> (my_spotify_data.zip, con ficheros Streaming_History_Audio_…). Es el bueno: trae todo desde el primer día y cómo escuchas (en qué aparato, aleatorio, saltadas, sin conexión).',
  'Basta con <strong>subirlo una vez</strong>: desde ahí, tu diario de escuchas va sumando lo que escuchas después.',
  'Vuelve a pedirlo y subirlo de vez en cuando si quieres recuperar lo que el diario no pilló (más de 50 canciones sin abrir la app) o poner al día «Cómo escuchas», que solo sale de la descarga.',
]);

/** Qué es el historial: lo descargado, el diario de la app y lo que no llega a apuntarse. */
const EXPLICA = explicacion('De dónde sale tu historial', [
  'Junta dos cosas: <strong>tu descarga de datos de Spotify</strong>, que lo trae todo hasta el día en que la pediste, y <strong>tu diario de escuchas</strong>: Spotify solo da las 50 últimas, así que la app las va guardando cada vez que la abres y mientras la tienes abierta.',
  'Si entre una vez y otra escuchas <strong>más de 50 canciones</strong>, las de en medio no llegan al diario. Para recuperarlas (y poner al día «Cómo escuchas», que solo sale de la descarga), vuelve a pedir tu descarga de datos y súbela con «Actualizar datos».',
  'El diario y tu descarga se guardan <strong>en este navegador y en la nube de Escuchas</strong>, para verlos igual en todos tus dispositivos. El dueño de la app puede ver lo que hay en la nube. «Borrar mi historial» lo quita de los dos sitios. Más en <a href="privacidad.html">Privacidad</a>.',
  'Lo que suena ahora <strong>se suma en directo</strong> a tus minutos, sin recargar la página.',
  '<strong>Menos de 30 s</strong> son las que no llegan a sonar 30 segundos, las quites tú o no; en «Cómo», <strong>Las pasas</strong> son las que cortas con el botón de siguiente, suenen lo que suenen. Spotify no las da en tus últimas escuchas, así que el diario solo cuenta las cortas que pasas <strong>con la app abierta</strong> (si pasas varias muy seguidas, alguna se puede escapar). La descarga de datos sí las trae todas.',
], true);

// ---- Fechas en cristiano ----
const fecha = (ms: number, conAnio = true) =>
  new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) });
/** Un día contado desde 1970 (ya en hora local). */
const fechaDia = (dia: number, conAnio = true) =>
  new Date(dia * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) });
const hora = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** «2024» o «marzo de 2024». */
const nombrePeriodo = (r: Resumen, clave: number) => (r.unidad === 'anio' ? String(clave) : `${MESES[clave % 12]} de ${Math.floor(clave / 12)}`);
/** «a, b y c», o los tres primeros y cuántos más. */
const lista = (xs: string[]) =>
  xs.length <= 3 ? xs.join(', ').replace(/, ([^,]*)$/, ' y $1') : `${xs.slice(0, 3).join(', ')} y ${xs.length - 3} más`;

const cuentaActual = () => state.user?.account_id || state.user?.id || 'sin-cuenta';
const enHistorial = (vista: HTMLElement) => vista.isConnected && state.tab === 'historial';

export function pintarHistorial(vista: HTMLElement) {
  const cuenta = cuentaActual();
  escucharSoltar(vista, cuenta);
  const v = versionDiario();
  if (cargado?.cuenta === cuenta && cargado.version === v) { pintar(vista, cuenta); return; }
  const yo = ++turno;
  vista.innerHTML = `${cabeceraVacia()}<section class="card hero hero-num hero-ligero" aria-busy="true"><div class="hero-text" aria-hidden="true"><span class="sk sk-nm"></span><span class="sk sk-l"></span><span class="sk sk-l corta"></span></div></section>`;
  // Si ya se había leído lo descargado, solo cambia el diario: lo subido sin poder guardarse no se pierde.
  const base = cargado?.cuenta === cuenta ? Promise.resolve(cargado.base) : cargarHistorial(cuenta);
  // Sin IndexedDB (algunos modos privados) se puede subir igual; solo que no se queda guardado.
  Promise.all([base.catch(() => null), cargarDiario(cuenta).catch(() => [] as Apunte[])])
    .then(([g, apuntes]) => {
      cargado = montar(cuenta, g, apuntes, v);
      if (yo === turno && enHistorial(vista)) pintar(vista, cuenta);
    });
}

function pintar(vista: HTMLElement, cuenta: string, mensaje = '') {
  const h = cargado?.cuenta === cuenta ? cargado.h : null;
  if (h) pintarDatos(vista, cuenta, h, mensaje);
  else pintarSubida(vista, cuenta, mensaje);
  ajustarTextos(vista);
}

const cabeceraVacia = () =>
  '<div class="title-row"><div class="title-txt"><h1>Tu historial</h1><p class="sub">Todo lo que has escuchado en Spotify, desde el primer día.</p></div></div>';

// ---------- Sin historial: cómo pedirlo y dónde subirlo ----------

function pintarSubida(vista: HTMLElement, cuenta: string, mensaje: string) {
  ++turno;
  vista.innerHTML = `${cabeceraVacia()}
    <section class="card subir" aria-labelledby="subir-h">
      <div>
        <h2 id="subir-h">Sube tu descarga de datos</h2>
        <ol class="pasos">
          <li>En la <a href="${PRIVACIDAD}" ${FUERA}>privacidad de tu cuenta de Spotify ${icon('out')}</a>, marca «Historial de reproducción ampliado» y pide los datos. Tarda hasta 30 días en llegar.</li>
          <li>Si no quieres esperar tanto, pide también los «Datos de la cuenta»: llegan antes y traen tu último año.</li>
          <li>Cuando te llegue el correo, descarga el zip y súbelo aquí tal cual. Si después llega el otro, súbelo también: se juntan.</li>
        </ol>
        ${QUE_SUBIR}
        <p class="privado">${icon('candado')}<span>${state.user ? 'Se lee en este navegador y se guarda también en la nube de Escuchas, para tenerlo en todos tus dispositivos; el dueño de la app puede verlo.' : 'Se lee y se guarda solo en este navegador: sin entrar con Spotify, tu historial no sale de aquí.'} Del zip solo se abren los ficheros de tus escuchas.</span></p>
        ${state.user ? `<p class="privado">${icon('clock')}<span>Mientras tanto, la app apunta lo que escuchas cada vez que la abres (Spotify solo da tus 50 últimas canciones): en cuanto haya algo, sale aquí. Ese diario también va a la nube de Escuchas.</span></p><div class="borrar" id="fondo-zona" hidden></div>` : ''}
      </div>
      <div class="subir-zona">
        <label class="soltar" id="soltar">
          <input class="sr" type="file" id="fichero" accept="${ACEPTA}" multiple aria-label="Elegir el zip o los .json de tu historial" aria-describedby="soltar-pista">
          ${icon('subir', 'ico soltar-ico')}
          <b aria-hidden="true">Arrastra aquí tu zip</b>
          <span id="soltar-pista">my_spotify_data.zip, o los .json que trae dentro</span>
          <span class="btn btn-ink" aria-hidden="true">ELEGIR FICHEROS</span>
        </label>
        <div class="estado" id="estado" role="status">${mensaje}</div>
      </div>
    </section>
    ${credito()}`;
  const input = vista.querySelector<HTMLInputElement>('#fichero')!;
  input.addEventListener('change', () => { void procesar(vista, cuenta, [...(input.files ?? [])]); input.value = ''; });
  const fondo = vista.querySelector<HTMLElement>('#fondo-zona');
  if (fondo) void pintarFondo(fondo);
}

/** Soltar ficheros en cualquier sitio de la pestaña los sube (y el navegador no se va a abrirlos). */
function escucharSoltar(vista: HTMLElement, cuenta: string) {
  soltarAqui?.abort();
  const ac = (soltarAqui = new AbortController()), signal = ac.signal;
  const conFicheros = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const zona = () => vista.querySelector<HTMLElement>('#soltar');
  addEventListener('dragover', (e) => {
    if (!enHistorial(vista)) { ac.abort(); return; }
    if (!conFicheros(e)) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'copy';
    const z = zona();
    z?.classList.toggle('encima', e.target instanceof Node && z.contains(e.target));
  }, { signal });
  // Si el diario apunta algo nuevo mientras miras la pestaña (y no estás subiendo nada), se vuelve a pintar.
  addEventListener('diario', (e) => {
    if (!enHistorial(vista)) { ac.abort(); return; }
    if ((e as CustomEvent<string>).detail !== cuenta || ocupado) return;
    // Con tus datos a la vista, solo se pone al día la cifra de minutos (sin mover la página); el resto, al volver.
    if (cargado?.cuenta === cuenta && cargado.h && vista.querySelector('#hero')) void ponerAlDia(vista, cuenta);
    else pintarHistorial(vista);
  }, { signal });
  addEventListener('envivo', () => {
    if (!enHistorial(vista)) { ac.abort(); return; }
    contarEnDirecto(vista);
  }, { signal });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) zona()?.classList.remove('encima'); }, { signal });
  addEventListener('drop', (e) => {
    if (!enHistorial(vista) || !conFicheros(e)) return;
    e.preventDefault();
    zona()?.classList.remove('encima');
    void procesar(vista, cuenta, [...e.dataTransfer!.files]);
  }, { signal });
}

// ---------- Leer, juntar y guardar lo subido ----------

const avisoSubida = (titulo: string, texto: string) =>
  `<div class="aviso">${icon('alerta')}<b>${esc(titulo)}</b><p>${esc(texto)}</p></div>`;
const hecho = (texto: string) => `<p class="ok">${icon('check')}<span>${esc(texto)}</span></p>`;

/** Qué decir si de lo subido no ha salido ninguna escucha. */
function sinEscuchas(l: Lectura): string {
  const descomprimir = 'Descomprímelo en tu ordenador y sube los .json que trae dentro.';
  if (l.zip?.motivo === 'navegador') return avisoSubida('Tu navegador no sabe abrir el zip', descomprimir);
  if (l.zip) return avisoSubida('No se puede abrir este zip', `${l.zip.motivo === 'zip' ? 'Parece incompleto o dañado. ' : ''}${descomprimir}`);
  if (l.fallidos.length) return avisoSubida('No se han podido leer', `${lista(l.fallidos)}: no tienen el formato del historial de Spotify.`);
  if (l.leidos.length) return avisoSubida('Ahí no hay escuchas', `${lista(l.leidos)} no traen ninguna escucha.`);
  return avisoSubida('Ahí no está tu historial',
    'Sube el zip tal como te lo manda Spotify (my_spotify_data.zip) o los .json de tu historial: Streaming_History_Audio_… si es el ampliado, StreamingHistory_music_… si son los datos de la cuenta.');
}

/** Lo que ha pasado al subir: cuánto hay nuevo y lo que no se ha podido leer o guardar. */
function listo(antes: Guardado | null, g: Guardado, l: Lectura, seGuardo: boolean): string {
  const desde = fecha(g.t[0] * 1000 - g.ms[0]), hasta = fecha(g.t[g.t.length - 1] * 1000);
  const nuevas = g.t.length - (antes?.t.length ?? 0);
  const igual = antes && nuevas === 0 && antes.t[0] === g.t[0] && antes.t[antes.t.length - 1] === g.t[g.t.length - 1];
  let txt = !antes ? `Listo: ${cuantos(g.t.length, 'escucha', 'escuchas')}, del ${desde} al ${hasta}.`
    : igual ? `No había nada nuevo: tu historial ya iba del ${desde} al ${hasta}.`
      : nuevas > 0 ? `Listo: ${cuantos(nuevas, 'escucha nueva', 'escuchas nuevas')}. Tu historial va del ${desde} al ${hasta}.`
        : `Listo: tu historial va ahora del ${desde} al ${hasta}.`;
  if (l.fallidos.length) txt += ` No se ha podido leer: ${lista(l.fallidos)}.`;
  if (l.ignorados.length) txt += ` Lo que no era del historial ni se ha abierto: ${lista(l.ignorados)}.`;
  if (!seGuardo) txt += ' Ojo: este navegador no deja guardarlo, así que la próxima vez tendrás que subirlo otra vez.';
  return hecho(txt);
}

async function procesar(vista: HTMLElement, cuenta: string, ficheros: File[]) {
  if (ocupado || !ficheros.length) return;
  ocupado = true;
  const estado = () => vista.querySelector<HTMLElement>('#estado');
  const poner = (html: string) => { const e = estado(); if (e) e.innerHTML = html; };
  const bloquear = (si: boolean) => {
    vista.querySelector<HTMLElement>('#soltar')?.setAttribute('aria-disabled', String(si));
    vista.querySelectorAll<HTMLInputElement | HTMLButtonElement>('#fichero, #upd').forEach((x) => { x.disabled = si; });
  };
  bloquear(true);
  const avance = (hechos: number, total: number) =>
    poner(`<span>${total ? `Leyendo tu historial: ${hechos} de ${cuantos(total, 'fichero', 'ficheros')}…` : 'Abriendo lo que has subido…'}</span><progress max="${Math.max(1, total)}" value="${hechos}"></progress>`);
  try {
    avance(0, 0);
    const l = await leerSubida(ficheros, avance);
    if (!l.musica.length) {
      poner(l.pods.length ? avisoSubida('Ahí solo hay pódcast', 'Esta pestaña cuenta tu música: sube también los ficheros de tus canciones.') : sinEscuchas(l));
      return;
    }
    poner('<span>Juntándolo todo…</span><progress></progress>');
    await new Promise((r) => setTimeout(r));
    const antes = cargado?.cuenta === cuenta ? cargado.base : null;
    const g = juntar(antes, l);
    let seGuardo = true;
    try { await guardarHistorial(cuenta, g); } catch { seGuardo = false; }
    if (seGuardo) { sincronizarLuego(cuenta); dispatchEvent(new CustomEvent('historial-subido', { detail: cuenta })); }
    cargado = montar(cuenta, g, cargado?.cuenta === cuenta ? cargado.apuntes : [], cargado?.cuenta === cuenta ? cargado.version : versionDiario());
    if (enHistorial(vista)) {
      pintar(vista, cuenta, listo(antes, g, l, seGuardo));
      window.scrollTo({ top: 0 });
      vista.focus({ preventScroll: true });
    }
  } catch (e) {
    poner(avisoSubida('Algo ha fallado al leerlo', e instanceof Error ? e.message : String(e)));
  } finally {
    ocupado = false;
    bloquear(false);
  }
}

// ---------- Con historial ----------

const PESTANAS: Pestanas = [['resumen', 'Resumen'], ['artistas', 'Artistas'], ['etapas', 'Etapas'], ['canciones', 'Canciones'], ['comparar', 'Comparar'], ['cuando', 'Cuándo'], ['como', 'Cómo'], ['logros', 'Logros'], ['podcast', 'Pódcast']];

function pintarDatos(vista: HTMLElement, cuenta: string, h: Historial, mensaje: string) {
  if (anioElegido !== null && !h.anios.includes(anioElegido)) anioElegido = null;
  const g = h.g, c = cargado!;
  const desde = `Desde el ${fecha(g.t[0] * 1000 - g.ms[0])}`;
  const sub = h.soloDiario ? `${desde} · Tu diario de escuchas`
    : `${desde} · Subido el ${fecha(g.subido)}${c.delDiario ? ` · Y ${cuantos(c.delDiario, 'escucha', 'escuchas')} de tu diario` : ''}`;
  vista.innerHTML = `
    <div class="title-row">
      <div class="title-txt"><h1>Tu historial</h1><p class="sub">${esc(sub)}</p>
        <div class="estado" id="estado" role="status">${mensaje}</div></div>
      <button class="btn btn-ink" type="button" id="upd">${icon('subir')} ${h.soloDiario ? 'SUBIR TU DESCARGA' : 'ACTUALIZAR DATOS'}</button>
      <input type="file" id="fichero" accept="${ACEPTA}" multiple hidden>
    </div>
    ${EXPLICA}
    ${h.anios.length > 1 ? `<div class="chips anios" role="group" aria-label="Año" id="anios">${[null, ...h.anios].map((y) =>
      `<button type="button" data-anio="${y ?? 'todo'}" aria-pressed="${y === anioElegido}">${y ?? 'Todo'}</button>`).join('')}</div>` : ''}
    ${htmlPestanas('historial', PESTANAS, 'Qué parte de tu historial', true)}
    <section class="card hero hero-num hero-ligero" id="hero" data-pest="resumen" aria-label="Tus minutos"></section>
    <div class="stats" id="stats" data-pest="resumen"></div>
    <section class="card espera" id="espera-card" data-pest="resumen" hidden aria-labelledby="espera-h"><div><h2 id="espera-h"></h2><p id="espera-p"></p></div></section>
    <section class="card wr-entrada" id="wr-card" data-pest="resumen" aria-labelledby="wr-h"><div><h2 id="wr-h"></h2><p>En historias, una cifra por pantalla, y al final un cartel para guardar y compartir.</p></div>
      <button class="btn btn-ink" type="button" id="wr-abrir">VER TU WRAPPED</button></section>
    <section class="card" id="cartel" data-pest="artistas">
      <div class="sec-head"><div><h2 id="cartel-h">Tu cartel histórico</h2><p>Los artistas a los que más minutos has dado, con sus minutos.</p></div><button class="more" type="button" id="ver-art" aria-controls="art-100" aria-expanded="false" hidden></button></div>
      ${htmlBuscador()}
      <ol class="tiles big" id="t1"></ol>
      <ol class="tiles small" id="t2"></ol>
      <ol class="lista100" id="art-100" hidden></ol>
    </section>
    ${htmlEtapas()}
    <section class="card" id="cmp-card" data-pest="comparar" aria-labelledby="cmp-h">
      <div class="sec-head"><div><h2 id="cmp-h">Este mes frente al anterior</h2><p id="cmp-p"></p></div>
        <div class="seg seg-mini" role="group" aria-label="Comparar" id="cmp-seg">${([['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']] as const).map(([k, l]) =>
          `<button type="button" data-u="${k}" aria-pressed="${k === unidadCmp}">${l}</button>`).join('')}</div></div>
      <div class="stats cmp-stats" id="cmp-stats"></div>
      <div class="cmp-listas"><div><h3 class="cmp-t">Tus artistas</h3><ol class="cmp-l" id="cmp-art"></ol></div><div><h3 class="cmp-t">Tus canciones</h3><ol class="cmp-l" id="cmp-can"></ol></div></div>
    </section>
    <section class="card" id="calor-card" data-pest="cuando">
      <div class="sec-head"><div><h2>Cuándo escuchas</h2><p id="pico"></p></div></div>
      <figure class="chart calor"><div id="calor"></div>${leyendaCalor()}<figcaption>Minutos por día de la semana y hora.</figcaption><div id="calor-tabla"></div></figure>
    </section>
    <section class="card" id="horas-card" data-pest="cuando">
      <div class="sec-head"><div><h2>A qué hora escuchas</h2><p id="horas-p"></p></div></div>
      <figure class="chart" id="horas"></figure>
    </section>
    <section class="card" id="cal-card" data-pest="cuando">
      <div class="sec-head"><div><h2 id="cal-h"></h2><p id="cal-p"></p></div></div>
      <figure class="chart cal"><div id="cal"></div>${leyendaCalor()}<figcaption id="cal-cap"></figcaption><div id="cal-tabla"></div></figure>
      ${htmlDia()}
    </section>
    <section class="card" id="carrera-card" data-pest="artistas" hidden>
      <div class="sec-head"><div><h2>La carrera de tus artistas</h2><p id="carrera-p"></p></div></div>
      <ul class="leyenda" id="carrera-ley"></ul>
      <figure class="chart"><div id="carrera"></div><div id="carrera-tabla"></div></figure>
    </section>
    <section class="card" id="como" data-pest="como" hidden>
      <div class="sec-head"><div><h2>Cómo escuchas</h2><p id="como-p"></p></div></div>
      <div class="como-dos" id="como-dos"></div>
    </section>
    <div class="two">
      <section class="card" data-pest="canciones">
        <div class="sec-head"><div><h2>Tus himnos</h2><p>Las que más veces has puesto.</p></div><button class="more" type="button" id="ver-can" aria-controls="can-100" aria-expanded="false" hidden></button></div>
        <ol class="setlist fill" id="himnos"></ol>
      </section>
      <section class="card" id="facts-card" data-pest="como">
        <div class="sec-head"><div><h2>Curiosidades</h2><p>Lo que cuentan tus datos.</p></div></div>
        <ul class="facts fill" id="facts"></ul>
      </section>
    </div>
    <div class="two" id="par-desc">
      <section class="card" id="desc-card" data-pest="artistas">
        <div class="sec-head"><div><h2>Descubrimientos</h2><p id="desc-p"></p></div></div>
        <div id="desc"></div>
      </section>
      <section class="card" id="rec-card" data-pest="como">
        <div class="sec-head"><div><h2>Tus récords</h2><p>Tus días y tus ratos más largos.</p></div></div>
        <ul class="facts" id="records"></ul>
      </section>
    </div>
    <section class="card" id="edad-card" data-pest="canciones" hidden>
      <div class="sec-head"><div><h2>La edad de tu música</h2><p id="edad-p"></p></div></div>
      <figure class="chart" id="edad"></figure>
    </section>
    <section class="card" id="logros-card" data-pest="logros">
      <div class="sec-head"><div><h2>Tus logros</h2><p id="logros-p"></p></div></div>
      <ul class="logros" id="logros"></ul>
    </section>
    <section class="card" id="pod-card" data-pest="podcast" hidden>
      <div class="sec-head"><div><h2>Tus pódcast</h2><p id="pod-p"></p></div></div>
      <div id="pod"></div>
    </section>
    <section class="card" id="can-100" data-pest="canciones" hidden>
      <div class="sec-head"><div><h2 id="can-100-h"></h2><p>Por las veces que las has puesto, contando las que sonaron al menos 30 segundos.</p></div></div>
      <ol class="lista100" id="can-100-l"></ol>
    </section>
    ${htmlSiguiente()}
    <div class="borrar" id="fondo-zona" hidden></div>
    <div class="borrar" id="borrar-zona"></div>
    ${credito()}`;
  activarPestanas(vista, 'historial', PESTANAS);
  activarIdeas(vista, () => (cargado?.cuenta === cuenta ? cargado.h : h));

  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const input = q('fichero') as HTMLInputElement;
  q('upd').addEventListener('click', () => input.click());
  input.addEventListener('change', () => { void procesar(vista, cuenta, [...(input.files ?? [])]); input.value = ''; });

  const ver = { art: verTodo(q('ver-art') as HTMLButtonElement, q('art-100'), 'los'), can: verTodo(q('ver-can') as HTMLButtonElement, q('can-100'), 'las') };
  // La lista de las 100 va en su propia tarjeta, debajo de la pareja: al abrirla, se acerca a la vista.
  q('ver-can').addEventListener('click', () => {
    if (!q('can-100').hidden) q('can-100').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  q('anios')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-anio]');
    if (!b) return;
    const y = b.dataset.anio === 'todo' ? null : Number(b.dataset.anio);
    if (y === anioElegido) return;
    anioElegido = y;
    q('anios').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarAnio(vista, cargado?.cuenta === cuenta && cargado.h ? cargado.h : h, ver);
  });

  q('cmp-seg').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-u]');
    if (!b || b.dataset.u === unidadCmp) return;
    unidadCmp = b.dataset.u as Unidad;
    q('cmp-seg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarComparar(vista, cargado?.cuenta === cuenta && cargado.h ? cargado.h : h);
  });
  pintarComparar(vista, h);
  pintarBorrar(vista, cuenta);
  if (state.user) void pintarFondo(q('fondo-zona'));
  pintarLogros(vista, h);
  pintarAnio(vista, h, ver);
}

// ---- Comparar periodos (src/comparar.ts): siempre frente a hoy, sin mirar el año elegido arriba. ----
let unidadCmp: Unidad = 'mes';
const NOMBRE_U: Record<Unidad, [string, string]> = { semana: ['Esta semana', 'la semana pasada'], mes: ['Este mes', 'el mes pasado'], anio: ['Este año', 'el año pasado'] };

function pintarComparar(vista: HTMLElement, h: Historial) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`);
  if (!q('cmp-card')) return;
  if (esperarNube(vista, q('cmp-card')!, () => { const x = cargado?.h; if (x) pintarComparar(vista, x); })) return;
  const g = h.g, c = comparar(g, unidadCmp);
  const [este, aquel] = NOMBRE_U[unidadCmp];
  const antesNombre = unidadCmp === 'mes' ? new Date(c.antes.desde).toLocaleDateString('es-ES', { month: 'long' })
    : unidadCmp === 'anio' ? String(new Date(c.antes.desde).getFullYear()) : aquel;
  q('cmp-h')!.textContent = `${este} frente a ${unidadCmp === 'semana' ? aquel : antesNombre}`;
  const hasta = fecha(c.antes.hasta);
  q('cmp-p')!.textContent = c.hayAntes
    ? `Hasta el mismo punto: ${aquel} cuenta hasta el ${hasta}. Las flechas, frente a su puesto de entonces.`
    : `Aún no tienes datos ${aquel.startsWith('el ') ? `del ${aquel.slice(3)}` : `de ${aquel}`} entero: las flechas saldrán cuando los haya. Sube tu descarga de datos para comparar ya.`;
  const pct = c.antes.ms ? Math.round(((c.ahora.ms - c.antes.ms) / c.antes.ms) * 100) : null;
  const flecha = pct === null || !c.hayAntes ? '' : pct > 0 ? `${icon('up')} ${pct} %` : pct < 0 ? `${icon('dn')} ${-pct} %` : `${icon('same')} igual`;
  q('cmp-stats')!.innerHTML = `<div class="stat"><span class="l">${este}</span><span class="v">${minutos(c.ahora.ms / 60000)}</span></div>
    <div class="stat"><span class="l">${esc(aquel[0].toUpperCase() + aquel.slice(1))}, hasta el mismo punto</span><span class="v">${c.hayAntes ? minutos(c.antes.ms / 60000) : '—'}</span></div>
    ${flecha ? `<div class="stat cmp-dif ${pct! > 0 ? 'sube' : pct! < 0 ? 'baja' : ''}"><span class="l">Diferencia</span><span class="v">${flecha}</span></div>` : ''}`;
  const fila = (nombre: string, debajo: string, url: string, x: (typeof c.artistas)[number], i: number, dato: string) =>
    `<li><span class="n">${i + 1}</span><div><b><a href="${esc(url)}" ${FUERA} title="${esc(nombre)}">${esc(nombre)}</a></b>${debajo ? `<span>${esc(debajo)}</span>` : ''}</div><span class="d">${esc(dato)}</span>${c.hayAntes ? mv(movimiento(i, x.antes)) : ''}</li>`;
  q('cmp-art')!.innerHTML = c.artistas.length
    ? c.artistas.map((x, i) => fila(g.artistas[x.k], '', enlaceBusqueda(g.artistas[x.k]), x, i, minutos(x.ms / 60000))).join('')
    : `<li class="vacio">${esc(este)} aún no has escuchado nada.</li>`;
  q('cmp-can')!.innerHTML = c.canciones.length
    ? c.canciones.map((x, i) => fila(g.canciones[x.k], g.artistas[g.artistaDe[x.k]], enlaceCancion(g.canciones[x.k], g.artistas[g.artistaDe[x.k]], g.ids[x.k] || undefined), x, i, cuantos(x.veces, 'vez', 'veces'))).join('')
    : `<li class="vacio">${esc(este)} aún no has escuchado nada.</li>`;
}

/** Días de historial a partir de los que salen el Wrapped y el calendario. */
const DIAS_MIN = 30;
/** Días a partir de los que salen las tarjetas de costumbres (horas, curiosidades, récords…). */
const DIAS_POCOS = 7;
let poquitos = false;

type Ver = Record<'art' | 'can', ReturnType<typeof verTodo>>;

/** Todo lo que depende del año elegido. */
function pintarAnio(vista: HTMLElement, h: Historial, ver: Ver) {
  const yo = ++turno, r = resumir(h, anioElegido);
  const vigente = () => yo === turno && enHistorial(vista);
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const dias = diasDeDatos(r);
  poquitos = dias < DIAS_POCOS;
  pintarHero(q('hero'), r, h);
  pintado = { r, h, ver, firma: '', inicial: true, horas: '' };
  q('wr-h').textContent = r.anio === null ? 'Tu Wrapped de toda tu vida' : `Tu Wrapped de ${r.anio}`;
  q('wr-abrir').onclick = () => abrirWrapped(r, h, q('wr-abrir'));
  // Con pocos días (p. ej. solo el diario de esta semana), un Wrapped «de toda tu vida» o el calendario del año
  // entero dicen poco: salen a partir de un mes de datos.
  const pocos = (r.hasta - r.desde) / 864e5 < DIAS_MIN;
  q('wr-card').hidden = pocos;
  q('cal-card').hidden = pocos;
  q('stats').innerHTML = cifras(r, poquitos);
  pintarCartel(vista, r, h, vigente, ver.art);
  pintarCuando(vista, r);
  pintarHoras(vista, r);
  pintarComo(vista, r, h);
  pintarHimnos(vista, r, h, vigente, ver.can);
  pintarCuriosidades(q('facts'), r, h, vigente);
  pintarDias(vista, r, h);
  pintarEtapas(vista, h, r.anio);
  pintarCarrera(vista, r, h);
  pintarDescubrimientos(vista, r, h);
  pintarRecords(q('records'), r, h, vigente);
  pintarPodcast(vista, r, h);
  void pintarEdad(vista, r, h, vigente);
  pintarEspera(vista, dias);
  ajustarTextos(vista);
  contarEnDirecto(vista);
}

/** Días de datos del periodo: desde la primera escucha hasta hoy (o hasta la última, en un año que ya acabó). */
function diasDeDatos(r: Resumen) {
  const hasta = r.anio === null || r.anio === new Date().getFullYear() ? Math.max(r.hasta, Date.now()) : r.hasta;
  return r.desde ? (hasta - r.desde) / 864e5 : 0;
}

/**
 * Con menos de una semana de datos (p. ej. solo el diario de estos días), las tarjetas que comparan horas, días o
 * costumbres dicen poco («Menos de 30 s, 1 %»): no salen, y en su lugar se dice cuándo volver.
 */
const POCOS_IDS = ['calor-card', 'horas-card', 'carrera-card', 'como', 'facts-card', 'rec-card', 'desc-card', 'edad-card'];
function pintarEspera(vista: HTMLElement, dias: number) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  q('espera-card').hidden = !poquitos;
  if (!poquitos) return;
  for (const id of POCOS_IDS) q(id).hidden = true;
  // Días completos (de 24 h desde la primera escucha): la gráfica de minutos enseña también el de hoy y el primero a
  // medias, así que se dice «completos» para que cuadre (5 columnas del 10 al 14 son 3 días completos y pico).
  const faltan = Math.max(1, Math.ceil(DIAS_POCOS - dias)), llevas = Math.floor(dias);
  q('espera-h').textContent = `Vuelve en ${cuantos(faltan, 'día', 'días')}`;
  q('espera-p').textContent = `${llevas ? `Llevas ${cuantos(llevas, 'día completo', 'días completos')} de datos` : 'Aún no llevas ni un día completo de datos'}. Con una semana entera saldrán cuándo y a qué hora escuchas, tus curiosidades, tus récords y tus descubrimientos. Si subes tu descarga de datos de Spotify, salen ya.`;
}

/** Lo que suma la cifra grande sin lo de en directo (para el año o para todo). */
let heroMs = 0, heroUltimoMs = 0;

/**
 * Las columnas del bloque de los minutos: por año o por mes y, con menos de tres meses, por día (una sola barra de
 * diciembre no decía nada). Por día, hasta hoy si el periodo llega a hoy, para que lo de en directo caiga en su sitio.
 */
function columnasHero(r: Resumen) {
  const enMeses = r.unidad === 'mes' ? r.periodos.length : Infinity;
  if (enMeses >= 3 || !r.porDia.size) {
    return { titulo: r.unidad === 'anio' ? 'Minutos por año' : r.anio === null ? 'Minutos por mes' : `Minutos por mes de ${r.anio}`,
      cab: r.unidad === 'anio' ? 'Año' : 'Mes', unidad: r.unidad, cols: r.periodos.map((p) => ({ clave: p.clave, ms: p.ms, nombre: nombrePeriodo(r, p.clave) })) };
  }
  const claves = [...r.porDia.keys()], d0 = Math.min(...claves);
  const hoy = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
  const llegaHoy = r.anio === null || r.anio === new Date().getFullYear();
  const d1 = Math.max(...claves, llegaHoy ? hoy : -Infinity);
  const cols = [];
  for (let d = d0; d <= d1; d++) cols.push({ clave: d, ms: r.porDia.get(d) ?? 0, nombre: fechaDia(d) });
  return { titulo: 'Minutos por día', cab: 'Día', unidad: 'dia' as const, cols };
}

function pintarHero(el: HTMLElement, r: Resumen, h: Historial) {
  const ch = columnasHero(r), cols = ch.cols;
  heroMs = r.ms;
  heroUltimoMs = cols[cols.length - 1]?.ms ?? 0;
  const min = r.ms / 60000, dias = min / 1440, ini = new Date(r.desde);
  const cuando = r.anio === null ? `desde ${MESES[ini.getMonth()]} de ${ini.getFullYear()}` : `en ${r.anio}`;
  // Seguidos: en días desde dos y en horas desde hora y media; con menos, ya lo dicen los minutos.
  // Con menos de una semana de datos, «serían 13 horas» no dice nada: no sale.
  const seguidos = poquitos ? '' : dias >= 2 ? ` Si los pusieras seguidos, serían ${num(dias)} días.`
    : min >= 90 ? ` Si los pusieras seguidos, serían ${num(min / 60)} horas.` : '';
  const podcast = r.podcastMs >= 60000 ? ` Aparte, ${cuantos(Math.round(r.podcastMs / 60000), 'minuto', 'minutos')} de pódcast.` : '';
  // Spotify apunta a veces escuchas sin decir qué canción era: cuentan en los minutos, no en los tops.
  const sinNombre = r.sinNombreMs >= 60000 ? ` ${cuantos(Math.round(r.sinNombreMs / 60000), 'minuto', 'minutos')} los apuntó Spotify sin decir qué sonó: cuentan aquí, pero en ningún top.` : '';
  const titulo = ch.titulo;
  const n = cols.length;
  // Con muchas columnas no caben todos los rótulos: un año sí y otro no (o uno de cada cinco), o un mes de cada tres.
  // Por día: el primero, el último y uno por semana en medio (como mucho).
  const etiqueta = (i: number) => {
    const k = cols[i].clave;
    if (ch.unidad === 'anio') return n <= 14 || k % (n <= 28 ? 2 : 5) === 0 ? anioCorto(k) : '';
    if (ch.unidad === 'dia') return i === 0 || i === n - 1 || (n > 14 && i % 7 === 0 && n - 1 - i >= 4) || n <= 7 ? fechaDia(k, false).replace(/ de /, ' ').replace(/^(\d+ \S{3})\S*/, '$1') : '';
    return n <= 13 || (k % 12) % 3 === 0 ? MESES[k % 12].slice(0, 3) : '';
  };
  el.innerHTML = `<div class="hero-text"><span class="hero-eti">${icon('chart')} Tus minutos</span><span class="fig" data-fit="88" id="hero-min">${num(min)}</span>
      <p><strong>Minutos de música</strong> ${cuando}.${seguidos}${podcast}${sinNombre}</p>${
      h.ampliado ? '' : h.soloDiario
        ? '<p class="hero-nota">Es tu diario: lo que la app ha ido apuntando desde que vinculaste tu cuenta. Sube tu descarga de datos para verlo desde el primer día.</p>'
        : '<p class="hero-nota">Es tu último año, el de los datos de la cuenta. Con el historial ampliado lo verías desde el primer día.</p>'}</div>
    <figure class="chart"><div class="columnas"></div><figcaption>${esc(r.anio === null ? `${titulo}.` : `${titulo}, del ${fecha(r.desde)} al ${fecha(r.hasta)}.`)}</figcaption>
      ${tabla(titulo, [ch.cab, 'Minutos'], cols.map((p) => [p.nombre, num(p.ms / 60000)]))}</figure>`;
  const max = cols.reduce((m, p, i, a) => (p.ms > a[m].ms ? i : m), 0);
  columnas(el.querySelector<HTMLElement>('.columnas')!, cols.map((p) => ({ valor: p.ms / 60000, tip: `${minutos(p.ms / 60000)}|${p.nombre}` })), {
    alto: 190, titulo, etiqueta, cifras: new Set([max]), formato: num,
    marca: 'var(--on-paper)', eje: 'var(--on-paper-2)', valor: 'var(--on-paper)', linea: 'color-mix(in srgb, var(--on-paper) 35%, transparent)',
  });
}

/** Reproducciones, canciones y artistas distintos y el % que no llega a 30 s (no son «Las pasas»: esas las quitas tú). */
const cifras = (r: Resumen, pocos = false) => ([
  ['Reproducciones', num(r.reproducciones)], ['Canciones distintas', num(r.canciones)], ['Artistas distintos', num(r.artistas)],
  ...(pocos ? [] : [['Menos de 30 s', `${r.entradas ? Math.round((r.saltadas / r.entradas) * 100) : 0} %`]]),
] as const).map(([l, v]) => `<div class="stat"><span class="l">${l}</span><span class="v">${v}</span></div>`).join('');

/** El diario ha apuntado algo con la pestaña abierta: se vuelve a leer y se repinta solo la cifra de minutos. */
async function ponerAlDia(vista: HTMLElement, cuenta: string) {
  const v = versionDiario();
  const apuntes = await cargarDiario(cuenta).catch(() => null);
  if (!apuntes || !cargado || cargado.cuenta !== cuenta || !enHistorial(vista)) return;
  cargado = montar(cuenta, cargado.base, apuntes, v);
  const h = cargado.h, hero = vista.querySelector<HTMLElement>('#hero');
  if (!h || !hero || (anioElegido !== null && !h.anios.includes(anioElegido))) { pintar(vista, cuenta); return; }
  const r = resumir(h, anioElegido);
  pintarHero(hero, r, h);
  // Las cifras de debajo también: una canción saltada se nota enseguida en el % de saltadas.
  const stats = vista.querySelector<HTMLElement>('#stats');
  if (stats) stats.innerHTML = cifras(r, poquitos);
  ajustarTextos(hero);
  pintarComparar(vista, h);
  // Y los himnos (una canción más que llega a 30 s puede adelantar a otra), deslizándose a su puesto nuevo.
  if (pintado) {
    // El cartel y las horas se vuelven a pintar en contarEnDirecto, animados (con flechas si alguien cambia de puesto).
    pintado = { ...pintado, r, h, firma: '', horas: '' };
    const yo = turno, vigente = () => yo === turno && enHistorial(vista), ver = pintado.ver;
    const himnos = vista.querySelector<HTMLElement>('#himnos')?.closest('section');
    if (himnos) conFlip(himnos, () => pintarHimnos(vista, r, h, vigente, ver.can));
    pintarHoras(vista, r);
  }
  contarEnDirecto(vista);
}

/** Índice de cada artista por su nombre (para sumarle lo que suena ahora). */
const indices = new WeakMap<Historial, Map<string, number>>();
function indiceArtistas(h: Historial) {
  let m = indices.get(h);
  if (!m) { m = new Map(h.g.artistas.map((n, i) => [n, i])); indices.set(h, m); }
  return m;
}

/**
 * El cartel con los minutos de lo que suena (y lo que aún no está apuntado) sumados a cada artista: sube de minuto
 * en minuto y, si adelanta a otro, se ve cómo le pasa. Solo se vuelve a pintar cuando cambia algún minuto o puesto.
 */
function cartelEnVivo(vista: HTMLElement, porArtista: Map<number, number>, vivoDe: Set<number>, mas: number) {
  const p = pintado, cartel = vista.querySelector<HTMLElement>('#cartel');
  if (!p || !cartel) return;
  const suma = (a: number) => (porArtista.get(a) ?? 0) + (vivoDe.has(a) ? mas : 0);
  const lista = p.r.topArtistas.map((x) => ({ ...x, ms: x.ms + suma(x.a) }));
  // Un artista que aún no estaba en tu top 100 y entra con lo de hoy.
  for (const [a] of porArtista) if (!lista.some((x) => x.a === a)) lista.push({ a, ms: suma(a), c: -1 });
  lista.sort((x, y) => y.ms - x.ms);
  const top = lista.slice(0, 100);
  const firma = top.map((x) => `${x.a}:${Math.round(x.ms / 60000)}`).join(',');
  if (firma === p.firma) return;
  const primera = p.inicial;
  p.firma = firma;
  p.inicial = false;
  // Recién pintado por pintarAnio: si no hay nada que sumar, ya está bien como está.
  if (primera && !porArtista.size) return;
  const yo = turno, vigente = () => yo === turno && enHistorial(vista);
  const pinta = () => pintarCartel(vista, { ...p.r, topArtistas: top }, p.h, vigente, p.ver.art);
  if (primera) pinta(); else conFlip(cartel, pinta);
}

const franja = (h: number) => `de ${h}:00 a ${(h + 1) % 24}:00`;
const COLORES_HORAS = { marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--ink)', linea: 'var(--line)' };

/**
 * A qué hora escuchas, con todo tu historial (o el año elegido): los minutos de cada hora del día, sumando todos los
 * días. Como en Recientes, pero no cambia con las 50 últimas: solo va sumando, también lo que suena ahora.
 */
function pintarHoras(vista: HTMLElement, r: Resumen, extra: number[] = []) {
  const fig = vista.querySelector<HTMLElement>('#horas'), p = vista.querySelector<HTMLElement>('#horas-p');
  if (!fig || !p) return;
  const porHora = Array.from({ length: 24 }, (_, x) => (r.calor.reduce((k, dia) => k + dia[x], 0) + (extra[x] ?? 0)) / 60000);
  const hMax = porHora.indexOf(Math.max(...porHora));
  const cuando = r.anio === null ? `desde ${new Date(r.desde).getFullYear()}` : `en ${r.anio}`;
  p.textContent = `Tu hora fuerte: ${franja(hMax)}, con ${num(porHora[hMax])} min ${cuando}. Va sumando lo que escuchas.`;
  const titulo = 'Minutos por hora del día, en todo tu historial';
  fig.innerHTML = `<div class="columnas"></div><figcaption>Minutos de música en cada hora del día, sumando todos los días.</figcaption>${
    tabla(titulo, ['Hora', 'Minutos'], porHora.flatMap((m, x) => (m > 0 ? [[`${x}:00`, `${num(m)} min`]] : [])))}`;
  columnas(fig.querySelector<HTMLElement>('.columnas')!, porHora.map((m, x) => ({ valor: m, tip: `${num(m)} min|${franja(x)[0].toUpperCase()}${franja(x).slice(1)}` })), {
    alto: 170, titulo, etiqueta: (x) => (x % 6 ? '' : `${x} h`), cifras: new Set([hMax]), formato: (v) => `${num(v)} min`, ...COLORES_HORAS,
  });
}

/** Las horas con lo que aún no está apuntado: se vuelve a pintar solo cuando cambia algún minuto. */
function horasEnVivo(vista: HTMLElement, porHora: number[], mas: number) {
  const p = pintado;
  if (!p) return;
  const extra = porHora.slice();
  extra[new Date().getHours()] += mas;
  const firma = extra.map((m, x) => Math.round((p.r.calor.reduce((k, dia) => k + dia[x], 0) + m) / 60000)).join(',');
  if (firma === p.horas) return;
  const primera = !p.horas;
  p.horas = firma;
  if (primera && !extra.some(Boolean)) return;
  pintarHoras(vista, p.r, extra);
}

/**
 * Suma a la cifra de minutos lo que ha sonado y aún no está en el diario: lo que acaba de terminar y la canción de
 * ahora, que va subiendo cada segundo. Solo en «Todo» o en el año en curso.
 */
function contarEnDirecto(vista: HTMLElement) {
  clearInterval(reloj);
  const fig = vista.querySelector<HTMLElement>('#hero-min');
  if (!fig || !cargado?.h || (anioElegido !== null && anioElegido !== new Date().getFullYear())) return;
  const g = cargado.base, ap = cargado.apuntes;
  const finBase = g && g.t.length ? g.t[g.t.length - 1] * 1000 : -Infinity;
  const apuntadas = [{ id: '', fin: finBase }, ...ap.slice(-60).map((x) => ({ id: x.id || `${x.n}·${x.d}`, fin: x.f }))];
  const falta = sinApuntar(apuntadas);
  const extra = falta.reduce((k, o) => k + o.ms, 0), base = msAhora(), total = heroMs;
  // Lo que falta por apuntar, por artista.
  const h = cargado.h, idx = indiceArtistas(h);
  const porArtista = new Map<number, number>();
  const vivoDe = new Set<number>();
  for (const o of falta) {
    // Todos los artistas de la canción, también los que colaboran (como en el diario).
    for (const x of o.t.artists) {
      const a = idx.get(x.name);
      if (a === undefined) continue;
      porArtista.set(a, (porArtista.get(a) ?? 0) + o.ms);
      if (o.vivo) vivoDe.add(a);
    }
  }
  // Y por hora del día: cada escucha sin apuntar en la hora en que empezó; lo que va sonando, en la hora de ahora.
  const porHora = new Array<number>(24).fill(0);
  for (const o of falta) if (!o.vivo) porHora[new Date(o.ini).getHours()] += o.ms;
  const vivo = falta.find((o) => o.vivo);
  if (vivo) porHora[new Date().getHours()] += vivo.ms;
  const tic = () => {
    if (!fig.isConnected) { clearInterval(reloj); return; }
    const mas = Math.max(0, msAhora() - base);
    const t = num((total + extra + mas) / 60000);
    if (fig.textContent !== t) { fig.textContent = t; ajustarTextos(fig.parentElement!); }
    // La tabla de debajo, igual: lo de en directo cae en el último mes (o año). Si no, decía 436 y la cifra 437.
    const celda = fig.closest('.hero')?.querySelector<HTMLElement>('.tabla tbody tr:last-child td:last-child');
    const u = num((heroUltimoMs + extra + mas) / 60000);
    if (celda && celda.textContent !== u) celda.textContent = u;
    cartelEnVivo(vista, porArtista, vivoDe, mas);
    horasEnVivo(vista, porHora, mas);
  };
  tic();
  if (sonandoAhora()) reloj = window.setInterval(tic, 1000);
}

/**
 * Pinta cada elemento con un hueco de carga donde irá su foto y lo vuelve a pintar cuando llega de Spotify.
 * `ficha` null: ese elemento no lleva foto.
 */
function progresivo<T>(cont: HTMLElement, items: T[], html: (x: T, i: number, f?: Ficha) => string, ficha: (x: T) => Promise<Ficha> | null, vigente: () => boolean) {
  cont.innerHTML = items.map((x, i) => html(x, i)).join('');
  items.forEach((x, i) => {
    void ficha(x)?.then((f) => {
      const viejo = cont.children[i];
      if (!vigente() || !viejo) return;
      const conFoco = viejo.contains(document.activeElement);
      viejo.outerHTML = html(x, i, f);
      // Si acababa de subir o bajar de puesto, la flecha sigue (la foto llega después de animar).
      reponerFlechas(cont.closest('section') ?? cont);
      if (conFoco) cont.children[i]?.querySelector<HTMLElement>('a')?.focus();
      ajustarTextos(cont);
    });
  });
}

/** Las dos listas emparejadas (himnos y curiosidades) reparten su alto entre las filas que tienen: sin huecos al final. */
const filas = (el: HTMLElement, n: number) => { el.style.gridTemplateRows = `repeat(${Math.max(1, n)}, minmax(0, 1fr))`; };

/** Una fila de las listas largas (hasta 100), sin foto. */
const fila100 = (n: number, nombre: string, url: string, por: string, cifra: string) =>
  `<li><span class="n">${n}</span><span class="cual"><a href="${esc(url)}" ${FUERA} title="${esc(nombre)}">${esc(nombre)}</a>${
    por ? `<span class="por" title="${esc(por)}">${esc(por)}</span>` : ''}</span><span class="d">${esc(cifra)}</span></li>`;

function pintarCartel(vista: HTMLElement, r: Resumen, h: Historial, vigente: () => boolean, ver: Ver['art']) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const g = h.g, arts = r.topArtistas;
  q('cartel-h').textContent = r.anio === null ? 'Tu cartel histórico' : `Tu cartel de ${r.anio}`;
  type A = (typeof arts)[number];
  const mins = (x: A) => `${num(x.ms / 60000)} min`;
  // Del 4 al 9 las fotos son pequeñas y «18.490 min» no cabía: solo la cifra (lo de arriba ya dice que son minutos).
  const corto = (x: A) => num(x.ms / 60000);
  const html = (desde: number) => (x: A, k: number, f?: Ficha) => {
    const nombre = g.artistas[x.a], i = desde + k, tam = i < 3 ? 'big' : 'small', por = i < 3 ? mins(x) : corto(x);
    if (f) return tile({ url: f.url, imgs: f.imgs, nombre, por, icono: 'mic' }, i, tam).replace('<li>', `<li data-k="a${x.a}">`);
    return `<li data-k="a${x.a}"><a href="${esc(enlaceBusqueda(nombre))}" ${FUERA} title="${esc(nombre)}"><span class="sk sk-tile" aria-hidden="true"></span><span class="cap"><span class="rk">${rk(i)}</span><span><span class="nm">${esc(nombre)}</span><span class="by">${por}</span></span></span></a></li>`;
  };
  const ficha = (x: A) => fichaArtista(g.artistas[x.a], x.c >= 0 ? g.ids[x.c] : undefined);
  progresivo(q('t1'), arts.slice(0, 3), html(0), ficha, vigente);
  progresivo(q('t2'), arts.slice(3, 9), html(3), ficha, vigente);
  q('t2').hidden = arts.length <= 3;
  const resto = arts.slice(9);
  q('art-100').style.setProperty('--filas', String(Math.ceil(resto.length / 2)));
  q('art-100').innerHTML = resto.map((x, k) => fila100(k + 10, g.artistas[x.a], enlaceBusqueda(g.artistas[x.a]), '', mins(x)).replace('<li>', `<li data-k="a${x.a}">`)).join('');
  ver(arts.length, resto.length > 0);
}

function pintarCuando(vista: HTMLElement, r: Resumen) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const min = r.calor.map((fila) => fila.map((v) => v / 60000));
  let pd = 0, ph = 0;
  min.forEach((fila, d) => fila.forEach((v, x) => { if (v > min[pd][ph]) { pd = d; ph = x; } }));
  const dia = DIAS[pd].toLowerCase();
  q('pico').textContent = `${r.anio === null ? `Desde ${new Date(r.desde).getFullYear()}` : `En ${r.anio}`}. Tu momento fuerte: los ${dia.endsWith('s') ? dia : `${dia}s`}, de ${ph}:00 a ${ph + 1}:00.`;
  // Un sitio nuevo para el mapa: el anterior deja de redibujarse con los datos del año de antes.
  const sitio = document.createElement('div');
  sitio.id = 'calor';
  q('calor').replaceWith(sitio);
  mapaDeCalor(sitio, min, 'Minutos por día de la semana y hora');
  q('calor-tabla').innerHTML = tabla('Minutos por día de la semana y hora', ['Día', ...Array.from({ length: 24 }, (_, x) => `${x} h`)],
    min.map((fila, d) => [DIAS[d], ...fila.map((v) => num(v))]));
}

/** Aleatorio, sin conexión y cómo empiezan y acaban las canciones: solo lo trae el historial ampliado. */
function pintarComo(vista: HTMLElement, r: Resumen, h: Historial) {
  const card = vista.querySelector<HTMLElement>('#como')!, p = vista.querySelector<HTMLElement>('#como-p')!, dos = vista.querySelector<HTMLElement>('#como-dos')!;
  card.hidden = !h.ampliado;
  if (!h.ampliado) return;
  const c = r.como;
  if (!c) {
    p.textContent = 'Vuelve a subir el zip de tu historial ampliado para verlo: antes no se guardaba.';
    dos.innerHTML = '';
    return;
  }
  const pct = (n: number, de: number) => (de ? Math.round((n / de) * 100) : 0);
  const off = pct(c.offlineMs, c.ms);
  p.textContent = `En aleatorio, el ${pct(c.aleatorio, c.n)} % de las veces.${off ? ` Sin conexión, el ${off} % de los minutos.` : ' Siempre con conexión.'}`;
  const filas = (nombres: readonly string[], xs: number[]) => nombres.map((nombre, i) => ({ nombre, valor: pct(xs[i], c.n) })).filter((x) => x.valor > 0);
  const unidad = (n: number) => `${n} % de las veces`;
  // Los aparatos, de más a menos minutos. Lo subido antes de guardarlos no los trae.
  const conAparato = c.aparatos.reduce((s, ms, i) => (i ? s + ms : s), 0);
  const aparatos = APARATOS.map((nombre, i) => ({ nombre, valor: i ? pct(c.aparatos[i], conAparato) : 0, ms: c.aparatos[i] })).filter((x) => x.valor > 0).sort((a, b) => b.ms - a.ms);
  const donde = aparatos.length ? barras(aparatos, (n) => `${n} % de los minutos`, true) : '<p>Vuelve a subir el zip de tu historial ampliado para verlo: antes no se guardaba.</p>';
  dos.innerHTML = `<div><h3 class="como-t">Dónde suena <span>% de los minutos</span></h3>${donde}</div>
    <div><h3 class="como-t">Cómo acaban <span>% de las veces</span></h3>${barras(filas(FIN, c.fin), unidad, true)}</div>
    <div><h3 class="como-t">Cómo empiezan <span>% de las veces</span></h3>${barras(filas(INICIO, c.inicio), unidad, true)}</div>`;
}

function pintarHimnos(vista: HTMLElement, r: Resumen, h: Historial, vigente: () => boolean, ver: Ver['can']) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const g = h.g, top = r.topCanciones;
  type C = (typeof top)[number];
  const datos = (c: number) => ({ nombre: g.canciones[c], artista: g.artistas[g.artistaDe[c]], id: g.ids[c] || undefined });
  const html = (x: C, i: number, f?: Ficha) => {
    const { nombre, artista, id } = datos(x.c);
    return `<li><span class="n">${i + 1}</span>${f ? foto(f.imgs, 48) : '<span class="sk sk-cover" aria-hidden="true"></span>'}<div><b><a href="${esc(f?.url ?? enlaceCancion(nombre, artista, id))}" ${FUERA} title="${esc(nombre)}">${esc(nombre)}</a></b><span class="meta"><span title="${esc(artista)}">${esc(artista)}</span></span></div><span class="d">${cuantos(x.veces, 'vez', 'veces')}</span></li>`;
  };
  filas(q('himnos'), Math.min(5, top.length));
  if (top.length) progresivo(q('himnos'), top.slice(0, 5), html, (x) => { const d = datos(x.c); return fichaCancion(d.nombre, d.artista, d.id); }, vigente);
  else q('himnos').innerHTML = '<li class="vacio">Ninguna canción llegó a sonar 30 segundos.</li>';
  q('can-100-h').textContent = `Tus ${top.length} himnos`;
  q('can-100-l').style.setProperty('--filas', String(Math.ceil(top.length / 2)));
  q('can-100-l').innerHTML = top.map((x, k) => {
    const { nombre, artista, id } = datos(x.c);
    return fila100(k + 1, nombre, enlaceCancion(nombre, artista, id), artista, cuantos(x.veces, 'vez', 'veces'));
  }).join('');
  ver(top.length, top.length > 5);
}

/** Una curiosidad: con un icono o con la foto (o portada) de quien sale en ella, y su nombre enlazado a Spotify. */
interface Curiosidad { titulo: string; texto: string; icono?: string; artista?: { a: number; c: number }; cancion?: number }

function pintarCuriosidades(ul: HTMLElement, r: Resumen, h: Historial, vigente: () => boolean) {
  const g = h.g, xs: Curiosidad[] = [];
  if (r.racha) {
    const { dias, desde, hasta } = r.racha, mismoAnio = new Date(desde * 864e5).getUTCFullYear() === new Date(hasta * 864e5).getUTCFullYear();
    xs.push({ icono: 'fuego', titulo: `${num(dias)} días seguidos`, texto: `Tu racha más larga. Del ${fechaDia(desde, !mismoAnio)} al ${fechaDia(hasta)}, sin fallar ni uno.` });
  }
  if (r.mejor) {
    const { clave, ms, antes } = r.mejor, min = ms / 60000, porAnio = r.unidad === 'anio';
    xs.push({
      icono: 'chart',
      titulo: porAnio ? `${clave}, tu mejor año` : `${mayuscula(MESES[clave % 12])}${r.anio === null ? ` de ${Math.floor(clave / 12)}` : ''}, tu mejor mes`,
      texto: antes ? `${num(min)} minutos, ${num(min - antes / 60000)} más que ${porAnio ? 'el año anterior' : 'el mes anterior'}.`
        : `${num(min)} minutos: ningún otro ${porAnio ? 'año' : 'mes'} llega.`,
    });
  }
  if (r.fiel) {
    const { a, c, en, de, primero } = r.fiel, parte = en / de, porAnio = r.unidad === 'anio';
    xs.push({
      artista: { a, c },
      titulo: `${g.artistas[a]}, ${parte === 1 ? 'siempre' : parte >= 0.6 ? 'casi siempre' : 'el que más vuelve'}`,
      texto: parte === 1
        ? (porAnio ? `En tu top 5 todos los años desde ${primero}.` : `En tu top 5 todos los meses${r.anio === null ? '' : ` de ${r.anio}`}.`)
        : `En tu top 5 en ${en} de ${porAnio ? `tus ${de} años` : `${de} meses`}.`,
    });
  }
  if (r.saltada) {
    const { c, veces, enTop } = r.saltada;
    xs.push({ cancion: c, titulo: g.canciones[c], texto: `La que más saltas: ${num(veces)} veces.${enTop ? ' Y aun así está en tu top.' : ''}` });
  }
  if (r.primera) {
    const { c, t } = r.primera;
    xs.push({
      cancion: c, titulo: g.canciones[c],
      texto: r.anio === null ? `Tu primera canción del historial: ${fecha(t)}, a las ${hora(t)}.` : `Tu primera canción de ${r.anio}: ${fecha(t, false)}, a las ${hora(t)}.`,
    });
  }
  // Tal día como hoy: solo mirando todo el historial (en un año suelto no tiene sentido).
  const td = r.anio === null ? talDiaComoHoy(h) : null;
  if (td) {
    const { hace, dia, c, veces, ms } = td;
    xs.push({
      cancion: c, titulo: g.canciones[c],
      texto: `Tal día como hoy, hace ${hace === 1 ? 'un año' : `${hace} años`} (${fechaDia(dia)}): la pusiste ${veces === 1 ? 'una vez' : `${num(veces)} veces`}, con ${minutos(ms / 60000)} de música ese día.`,
    });
  }
  filas(ul, xs.length);
  if (xs.length) pintarLista(ul, xs, h, vigente);
  else ul.innerHTML = '<li class="vacio">Aún hay pocas escuchas para sacar curiosidades.</li>';
}

/** Pinta una lista de curiosidades (o récords): con su icono, o con la foto de quien sale cuando llega. */
function pintarLista(ul: HTMLElement, xs: Curiosidad[], h: Historial, vigente: () => boolean) {
  const g = h.g, autor = (c: number) => g.artistas[g.artistaDe[c]];
  const enlace = (x: Curiosidad) =>
    x.artista ? enlaceBusqueda(g.artistas[x.artista.a]) : x.cancion !== undefined ? enlaceCancion(g.canciones[x.cancion], autor(x.cancion), g.ids[x.cancion] || undefined) : '';
  const html = (x: Curiosidad, _i: number, f?: Ficha) => {
    const media = x.icono ? `<span class="badge" aria-hidden="true">${icon(x.icono)}</span>`
      : f ? foto(f.imgs, 56, { icono: x.artista ? 'mic' : 'note' }) : '<span class="sk sk-cover" aria-hidden="true"></span>';
    const url = f?.url ?? enlace(x);
    return `<li>${media}<div><b>${url ? `<a href="${esc(url)}" ${FUERA}>${esc(x.titulo)}</a>` : esc(x.titulo)}</b><span>${esc(x.texto)}</span></div></li>`;
  };
  const ficha = (x: Curiosidad) =>
    x.artista ? fichaArtista(g.artistas[x.artista.a], x.artista.c >= 0 ? g.ids[x.artista.c] : undefined)
      : x.cancion !== undefined ? fichaCancion(g.canciones[x.cancion], autor(x.cancion), g.ids[x.cancion] || undefined) : null;
  progresivo(ul, xs, html, ficha, vigente);
}

/** Duración legible: «3 h y 20 min», «45 min». */
const duracion = (ms: number) => {
  const m = Math.round(ms / 60000), hh = Math.floor(m / 60), mm = m % 60;
  return hh ? `${cuantos(hh, 'hora', 'horas')}${mm ? ` y ${mm} min` : ''}` : minutos(m);
};

/** El calendario y, debajo, qué sonó el día que se pulse. En «Todo», elegir un día de otro año trae su calendario. */
function pintarDias(vista: HTMLElement, r: Resumen, h: Historial) {
  const anioDe = (dia: number) => new Date(dia * 864e5).getUTCFullYear();
  const dias = [...r.porDia].filter(([, ms]) => ms > 0).map(([d]) => d).sort((a, b) => a - b);
  let visto: number | undefined;
  const marcar = (dia: number) => {
    if (anioDe(dia) !== visto) { visto = anioDe(dia); pintarCalendario(vista, r, visto); }
    const cal = vista.querySelector<HTMLElement>('#cal')!;
    cal.dataset.sel = String(dia);
    cal.querySelectorAll<SVGElement>('[data-d]').forEach((c) => c.classList.toggle('sel', c.dataset.d === String(dia)));
  };
  pintarDia(vista, h, dias, marcar);
  const dia = elDia();
  if (dia === null) pintarCalendario(vista, r); else marcar(dia);
}

/** El año día a día: el elegido o, en «Todo», el más reciente (o `otro`). */
function pintarCalendario(vista: HTMLElement, r: Resumen, otro?: number) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const claves = [...r.porDia.keys()], d0 = Math.min(...claves), d1 = Math.max(...claves);
  const anio = r.anio ?? otro ?? new Date(d1 * 864e5).getUTCFullYear();
  const ini = Date.UTC(anio, 0, 1) / 864e5, fin = Date.UTC(anio + 1, 0, 1) / 864e5;
  // Si el año está a medias (el primero o el de ahora), se cuentan solo los días que cubre el historial.
  const primero = Math.max(ini, d0), ultimo = Math.min(fin - 1, d1);
  const porMes = Array.from({ length: 12 }, () => ({ ms: 0, dias: 0 }));
  let conMusica = 0;
  for (const [d, v] of r.porDia) {
    if (d < ini || d >= fin || v <= 0) continue;
    conMusica++;
    const m = new Date(d * 864e5).getUTCMonth();
    porMes[m].ms += v; porMes[m].dias++;
  }
  const total = Math.max(1, ultimo - primero + 1);
  q('cal-h').textContent = r.anio === null ? `Tu ${anio}, día a día` : 'Día a día';
  q('cal-p').textContent = `Con música ${cuantos(conMusica, 'día', 'días')} de ${num(total)}${conMusica === total ? ': todos.' : '.'}`;
  q('cal-cap').textContent = `Minutos de cada día de ${anio}.`;
  const sitio = document.createElement('div');
  sitio.id = 'cal';
  q('cal').replaceWith(sitio);
  calendario(sitio, r.porDia, anio, `Minutos de cada día de ${anio}`, (d) => fechaDia(d), [primero, ultimo]);
  q('cal-tabla').innerHTML = tabla(`Minutos y días con música de cada mes de ${anio}`, ['Mes', 'Minutos', 'Días con música'],
    porMes.map((x, m) => [mayuscula(MESES[m]), num(x.ms / 60000), num(x.dias)]));
}

/** Cómo suben y bajan tus 5 artistas, periodo a periodo (en su top 10). */
function pintarCarrera(vista: HTMLElement, r: Resumen, h: Historial) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const card = q('carrera-card');
  card.hidden = !r.carrera.length;
  if (!r.carrera.length) return;
  const g = h.g, porAnio = r.unidad === 'anio';
  const series = r.carrera.map((x) => ({ nombre: g.artistas[x.a], puestos: x.puestos }));
  q('carrera-p').textContent = `El puesto de tus 5 primeros cada ${porAnio ? 'año' : 'mes'}, mientras están en tu top 10.`;
  q('carrera-ley').innerHTML = series.map((s, k) =>
    `<li><i style="background:${COLORES_SERIE[k]}" aria-hidden="true"></i>${esc(s.nombre)}</li>`).join('');
  const corto = (i: number) => {
    const k = r.periodos[i].clave;
    return porAnio ? String(k) : `${MESES[k % 12].slice(0, 3)}${r.anio === null && k % 12 === 0 ? ` ${String(Math.floor(k / 12)).slice(2)}` : ''}`;
  };
  const sitio = document.createElement('div');
  sitio.id = 'carrera';
  q('carrera').replaceWith(sitio);
  const titulo = `El puesto de tus 5 primeros artistas cada ${porAnio ? 'año' : 'mes'}`;
  carrera(sitio, series, corto, (i) => nombrePeriodo(r, r.periodos[i].clave), titulo);
  q('carrera-tabla').innerHTML = tabla(titulo, [porAnio ? 'Año' : 'Mes', ...series.map((s) => s.nombre)],
    r.periodos.map((p, i) => [nombrePeriodo(r, p.clave), ...series.map((s) => (s.puestos[i] === null ? '—' : `nº ${s.puestos[i]}`))]));
}

/** Artistas que suenan por primera vez en cada periodo y, en un año, los que más minutos se llevaron. */
function pintarDescubrimientos(vista: HTMLElement, r: Resumen, h: Historial) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const g = h.g, porAnio = r.unidad === 'anio';
  // Al principio del historial todo es nuevo: ese primer año (o mes) se deja fuera para que no aplaste a los demás.
  const primerAnio = r.anio !== null && r.anio === h.anios[h.anios.length - 1];
  const porPeriodo = r.anio === null || primerAnio ? r.descubiertos.porPeriodo.slice(1) : r.descubiertos.porPeriodo;
  const total = porPeriodo.reduce((s, x) => s + x.n, 0);
  q('desc-card').hidden = !total;
  q('par-desc').classList.toggle('solo', !total);
  if (!total) return;
  const d = { porPeriodo, top: r.descubiertos.top };
  q('desc-p').textContent = `${cuantos(total, 'artista nuevo', 'artistas nuevos')} ${r.anio !== null && !primerAnio ? `en ${r.anio}` : `desde ${nombrePeriodo(r, porPeriodo[0].clave)}`}: los que nunca habían sonado antes.`;
  const titulo = `Artistas nuevos por ${porAnio ? 'año' : 'mes'}`;
  const top = r.anio !== null && !primerAnio && d.top.length
    ? `<h3 class="como-t">Los que más te han enganchado <span>minutos</span></h3>${barras(d.top.map((x) => ({ nombre: g.artistas[x.a], valor: x.ms / 60000, url: enlaceBusqueda(g.artistas[x.a]) })), (v) => minutos(v))}`
    : '';
  q('desc').innerHTML = `<figure class="chart"><div class="columnas"></div><figcaption>${esc(titulo)}.</figcaption>
    ${tabla(titulo, [porAnio ? 'Año' : 'Mes', 'Artistas nuevos'], d.porPeriodo.map((x) => [nombrePeriodo(r, x.clave), num(x.n)]))}</figure>${top}`;
  const n = d.porPeriodo.length, max = d.porPeriodo.reduce((m, x, i, a) => (x.n > a[m].n ? i : m), 0);
  columnas(q('desc').querySelector<HTMLElement>('.columnas')!, d.porPeriodo.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'artista', 'artistas')}|${nombrePeriodo(r, x.clave)}` })), {
    alto: 160, titulo, cifras: new Set([max]), formato: num,
    etiqueta: (i) => {
      const k = d.porPeriodo[i].clave;
      if (porAnio) return n <= 14 || k % (n <= 28 ? 2 : 5) === 0 ? anioCorto(k) : '';
      return n <= 13 ? MESES[k % 12].charAt(0).toUpperCase() : (k % 12) % 3 === 0 ? MESES[k % 12].slice(0, 3) : '';
    },
    marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--text)', linea: 'var(--line)',
  });
}

/** El día con más música, la sesión más larga y la canción en bucle. */
function pintarRecords(ul: HTMLElement, r: Resumen, h: Historial, vigente: () => boolean) {
  const g = h.g, xs: Curiosidad[] = [];
  if (r.diaRecord) {
    const { dia, ms, c } = r.diaRecord;
    xs.push({ icono: 'fuego', titulo: duracion(ms), texto: `Tu día con más música: el ${fechaDia(dia)}.${c >= 0 ? ` La que más sonó, ${conPunto(g.canciones[c])}` : ''}` });
  }
  if (r.maraton && r.maraton.ms >= 3600_000) {
    const { ms, ini, fin, n } = r.maraton, otroDia = new Date(ini).toDateString() !== new Date(fin).toDateString();
    // Mide de la primera a la última canción, con las pausas cortas dentro: no es «sin parar» (y puede pasar del
    // día con más música, porque cruza la medianoche o cuenta esas pausas).
    xs.push({ icono: 'clock', titulo: `${duracion(ms)} de sesión`, texto: `Tu sesión más larga: el ${fecha(ini)}, de ${hora(ini)} a ${hora(fin)}${otroDia ? ' del día siguiente' : ''}, ${cuantos(n, 'canción', 'canciones')} sin parar más de media hora entre una y otra.` });
  }
  if (r.bucle && r.bucle.veces >= 3) {
    const { c, veces, dia } = r.bucle;
    xs.push({ cancion: c, titulo: g.canciones[c], texto: `En bucle: ${num(veces)} veces seguidas el ${fechaDia(dia)}.` });
  }
  if (xs.length) pintarLista(ul, xs, h, vigente);
  else ul.innerHTML = '<li class="vacio">Aún hay pocas escuchas para sacar récords.</li>';
}

/** Tus logros, de todo el historial (no cambian con el año): primero los que tienes, luego los que tienes más cerca. */
function pintarLogros(vista: HTMLElement, h: Historial) {
  const todo = resumir(h, null), ra = rachaDe(todo);
  const xs = logros(todo).map((x, i) => ({ ...x, i })).sort((a, b) => (b.hecho >= 1 ? 1 : 0) - (a.hecho >= 1 ? 1 : 0) || b.hecho - a.hecho || a.i - b.i);
  const tienes = xs.filter((x) => x.hecho >= 1).length;
  const rachaTxt = ra.actual ? ` Llevas ${ra.actual === 1 ? 'un día' : `${ra.actual} días seguidos`} con música${ra.hoy ? '' : ' (pon algo hoy para no perder la racha)'}.` : '';
  vista.querySelector('#logros-p')!.textContent = `${tienes ? `Tienes ${tienes} de ${xs.length}` : `Aún ninguno de ${xs.length}`}, con todo tu historial.${rachaTxt}`;
  vista.querySelector('#logros')!.innerHTML = xs.map((x) => {
    const si = x.hecho >= 1;
    return `<li class="logro${si ? ' si' : ''}"><span class="badge" aria-hidden="true">${icon(x.icono)}</span><div><b>${esc(x.titulo)}</b><span>${esc(x.meta)}</span>
      <span class="llevas">${si ? `${icon('check')} Conseguido` : esc(x.llevas)}</span>${si ? '' : `<span class="barra" aria-hidden="true"><i style="width:${(x.hecho * 100).toFixed(1)}%"></i></span>`}</div></li>`;
  }).join('');
}

/**
 * De qué época es lo que más pones: el año del disco de tus 50 canciones más puestas (las que traen id), contando
 * cada vez que sonaron. Se pregunta a Spotify canción a canción y se recuerda; sin sesión o sin respuesta, no sale.
 */
async function pintarEdad(vista: HTMLElement, r: Resumen, h: Historial, vigente: () => boolean) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const card = q('edad-card'), fig = q('edad'), g = h.g;
  const top = r.topCanciones.slice(0, 50).filter((x) => g.ids[x.c]);
  card.hidden = true;
  if (!haySesion() || top.length < 10 || poquitos) return;
  const ys = await Promise.all(top.map((x) => anioCancion(g.ids[x.c])));
  if (!vigente()) return;
  const con = top.map((x, i) => ({ ...x, anio: ys[i] ?? 0 })).filter((x) => x.anio > 0);
  if (con.length < 10) return;
  card.hidden = false;
  const ref = r.anio ?? new Date().getFullYear(), veces = con.reduce((s, x) => s + x.veces, 0);
  const edad = Math.round(con.reduce((s, x) => s + x.veces * Math.max(0, ref - x.anio), 0) / veces);
  const vieja = con.reduce((a, x) => (x.anio < a.anio ? x : a));
  const dec = new Map<number, number>();
  for (const x of con) { const d = Math.floor(x.anio / 10) * 10; dec.set(d, (dec.get(d) ?? 0) + x.veces); }
  const xs: { d: number; n: number }[] = [];
  for (let d = Math.min(...dec.keys()); d <= Math.max(...dec.keys()); d += 10) xs.push({ d, n: dec.get(d) ?? 0 });
  const hace = edad >= 1 ? `hace ${cuantos(edad, 'año', 'años')}` : 'ese mismo año';
  q('edad-p').textContent = `${r.anio === null ? `Lo que más pones salió, de media, ${hace}` : `Lo que más pusiste en ${r.anio} salió, de media, ${edad >= 1 ? `${cuantos(edad, 'año', 'años')} antes` : 'ese mismo año'}`}. La más antigua de tus ${con.length}: ${g.canciones[vieja.c]}, de ${vieja.anio}.`;
  const titulo = 'Veces que pusiste tus canciones más escuchadas, por la década en que salieron';
  fig.innerHTML = `<div class="columnas"></div><figcaption>Veces que las pusiste, según la década en que salieron.</figcaption>${
    tabla(titulo, ['Década', 'Veces'], xs.map((x) => [`Años ${x.d}`, num(x.n)]))}`;
  const max = xs.reduce((m, x, i, a) => (x.n > a[m].n ? i : m), 0);
  columnas(fig.querySelector<HTMLElement>('.columnas')!, xs.map((x) => ({ valor: x.n, tip: `${cuantos(x.n, 'vez', 'veces')}|Años ${x.d}` })), {
    alto: 170, titulo, etiqueta: (i) => String(xs[i].d), cifras: new Set([max]), formato: num,
    marca: 'var(--mark)', eje: 'var(--text-2)', valor: 'var(--text)', linea: 'var(--line)',
  });
}

/** Los programas que más suenan: solo si hay pódcast. */
function pintarPodcast(vista: HTMLElement, r: Resumen, h: Historial) {
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const top = r.topShows.filter((x) => x.ms >= 60000);
  q('pod-card').hidden = !top.length;
  if (!top.length) return;
  const mins = `${cuantos(Math.round(r.podcastMs / 60000), 'minuto', 'minutos')} de pódcast${r.anio === null ? '' : ` en ${r.anio}`}`;
  if (top.length === 1) {
    q('pod-p').textContent = `${mins}, casi todos de «${h.g.shows[top[0].s]}».`;
    q('pod').innerHTML = '';
    return;
  }
  q('pod-p').textContent = `${mins}. Los que más te acompañan:`;
  q('pod').innerHTML = barras(top.map((x) => ({ nombre: h.g.shows[x.s], valor: x.ms / 60000, url: enlaceBusqueda(h.g.shows[x.s]) })), (v) => minutos(v));
}

/** Borrar el historial de este navegador, en dos pasos. */
function pintarBorrar(vista: HTMLElement, cuenta: string) {
  const zona = vista.querySelector<HTMLElement>('#borrar-zona')!;
  zona.innerHTML = `<p>${icon('candado')}<span>${state.user ? 'Tu historial está guardado en este navegador y en la nube de Escuchas, donde el dueño de la app puede verlo.' : 'Tu historial está guardado solo en este navegador.'}</span></p>
    <button type="button" class="enlace" id="borrar">${state.user ? 'Borrar mi historial de aquí y de la nube' : 'Borrar mi historial de este navegador'}</button>
    <div class="confirmar" id="confirmar" hidden>
      <p>¿Lo borro? Se quita de la nube y de este dispositivo, también tu diario de escuchas. Si usas Escuchas en otro, bórralo también allí o volverá a subirse. Tus ficheros siguen en tu ordenador por si quieres volver a subirlos.</p>
      <div class="actions"><button class="btn btn-ink" type="button" id="si">SÍ, BORRAR</button><button class="btn btn-line" type="button" id="no">CANCELAR</button></div>
    </div>`;
  const q = (id: string) => zona.querySelector<HTMLButtonElement>(`#${id}`)!;
  const confirmar = zona.querySelector<HTMLElement>('#confirmar')!;
  q('borrar').addEventListener('click', () => { q('borrar').hidden = true; confirmar.hidden = false; q('no').focus(); });
  q('no').addEventListener('click', () => { confirmar.hidden = true; q('borrar').hidden = false; q('borrar').focus(); });
  q('si').addEventListener('click', async () => {
    q('si').disabled = true;
    const fallo = (texto: string) => {
      q('si').disabled = false;
      confirmar.querySelector('p')!.textContent = texto;
    };
    // Primero la nube: si no se puede, no se toca nada aquí (si se borrara solo aquí, volvería al sincronizar).
    try {
      await borrarDeLaNube();
    } catch {
      fallo('No se ha podido borrar de la nube y no se ha tocado nada. Comprueba la conexión y prueba otra vez.');
      return;
    }
    try {
      await borrarHistorial(cuenta);
      await borrarDiario(cuenta);
    } catch {
      // Si ni siquiera se pudo guardar, no hay nada que borrar; si no, se avisa.
      if (await cargarHistorial(cuenta).catch(() => null)) {
        fallo('No se ha podido borrar de este dispositivo. Prueba otra vez o borra los datos de este sitio en tu navegador.');
        return;
      }
    }
    cargado = montar(cuenta, null, [], versionDiario());
    anioElegido = null;
    olvidarDia();
    if (!enHistorial(vista)) return;
    pintar(vista, cuenta, hecho(hayNube() ? 'Borrado: tu historial ya no está ni en este dispositivo ni en la nube.' : 'Borrado: tu historial ya no está en este navegador.'));
    window.scrollTo({ top: 0 });
    vista.focus({ preventScroll: true });
  });
}
