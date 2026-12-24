// Amigos: tu pandilla dentro de Escuchas. Arriba, la clasificación de minutos de la semana (un podio); luego tus
// amigos en fila y, del que elijas, vuestro cara a cara: minutos día a día, compatibilidad, lo que tenéis en común,
// quién gana en cada cosa y qué podéis descubrir el uno del otro. Abajo, cómo añadir a alguien (tu enlace y tu QR) y
// qué ven tus amigos de ti. #amigo/<código> es el enlace de otro: pregunta si quieres pedirle ser su amigo.
import { claveNombre } from '../nombre';
import { artistasOidos } from '../conocidos';
import { racha } from '../racha';
import {
  aceptar, codigoNuevo, enApp, enlaceAmigo, misAmigos, pedirAmistad, quienEs, quitar, recordados, rechazar, SinNube, subirTarjeta,
  verMinutos, type Amigo, type MisAmigos, type Semana,
} from '../amigos';
import { comparar, decodificar, frase, rellenarGeneros, type Comparacion, type Tarjeta } from '../compat';
import { activarCrear, botonCrear } from '../crear';
import { generosDe } from '../generos';
import { state } from '../store';
import type { Artist } from '../api';
import { esc, icon, pickImage, primerNombre } from '../ui';
import { miTarjeta, qrSvg } from './compat';
import { conAviso, credito, foto, FUERA, siFalla, topArtistas } from './piezas';

const SPOTIFY = 'https://open.spotify.com/';
const ELEGIDO = 'ss.amigos.elegido';
const clave = claveNombre;
let turno = 0;

/** «11 h 30 min», «45 min». */
export function fmtMin(m: number): string {
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h ? (r ? `${h} h ${String(r).padStart(2, '0')} min` : `${h} h`) : `${r} min`;
}
const hora = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const nombreCorto = (n: string) => n.trim().split(/\s+/)[0] || n;
const inicial = (n: string) => esc([...n.trim()][0]?.toLocaleUpperCase('es') ?? '?');

/** La cara de alguien: su foto o su inicial en un círculo de color (cada uno el suyo). */
function cara(nombre: string, fotoUrl: string, tam: number, color: number, cls = ''): string {
  return `<span class="am-cara ${cls}" style="--t:${tam}px" data-c="${color % 5}">${fotoUrl
    ? `<img src="${esc(fotoUrl)}" alt="" width="${tam}" height="${tam}" loading="lazy">` : inicial(nombre)}</span>`;
}

interface Persona { id: string; nombre: string; foto: string; semana: Semana | null; color: number; yo: boolean }

export function pintarAmigos(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }, codigo: string) {
  const yo = ++turno;
  vista.innerHTML = `
    <div class="title-row"><div><h1>Amigos</h1><p class="sub">Tu pandilla en Escuchas: quién escucha más esta semana y cuánto os parecéis.</p></div>
      <button class="btn btn-ink" type="button" id="am-ir-anadir">+ AÑADIR AMIGO</button></div>
    <div id="am-invita"></div>
    <div id="am-pend"></div>
    <div id="am-cuerpo" class="am-cuerpo"><section class="card hero" aria-busy="true"><div class="hero-text" aria-hidden="true"><span class="sk sk-nm"></span><span class="sk sk-l"></span></div></section></div>
    <section class="card am-anadir" id="am-anadir" aria-labelledby="am-anadir-h">
      <div class="sec-head"><div><h2 id="am-anadir-h">Añadir amigo</h2><p>Manda tu enlace o enséñale tu QR. Cuando lo abra con su cuenta y le aceptes, os veréis aquí los dos.</p></div></div>
      <div class="am-anadir-g">
        <div class="am-qr" id="am-qr" aria-busy="true"></div>
        <div class="am-enlace">
          <p class="am-url" id="am-url">…</p>
          <div class="actions"><button class="btn btn-ink" type="button" id="am-compartir" disabled>COMPARTIR</button>
            <button class="btn btn-line" type="button" id="am-copiar" disabled>COPIAR</button></div>
          <p class="estado" id="am-enlace-estado" role="status"></p>
          <p class="am-nota">El enlace no caduca. Si se lo has mandado a quien no querías, <button class="am-link" type="button" id="am-otro">cámbialo</button>: tus amigos siguen siéndolo.</p>
        </div>
        <div class="am-ven">
          <h3>Qué ven tus amigos</h3>
          <p class="am-nota">Se guarda en la nube de Escuchas (la de tu historial) y solo lo ven tus amigos. Si borras tus datos de la nube, esto también se borra.</p>
          <label class="am-sw"><span><b>Tus tops de 6 meses</b><small>Para la compatibilidad y lo que tenéis en común.</small></span><input type="checkbox" checked disabled></label>
          <label class="am-sw"><span><b>Tus minutos de cada semana</b><small>Para la clasificación y los duelos.</small></span><input type="checkbox" id="am-minutos" disabled></label>
        </div>
      </div>
    </section>
    ${credito()}`;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => vista.querySelector<T>(`#${id}`)!;
  const vigente = () => yo === turno && vista.isConnected;
  q('am-ir-anadir').addEventListener('click', () => q('am-anadir').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));

  // Tu tarjeta: se hace una vez (tops de 6 meses + géneros) y sirve para subirla y para compararte.
  const mia = miTarjeta();
  mia.then((t) => subirTarjeta(t)).catch(() => { /* sin tops o sin nube: la compatibilidad lo dirá */ });

  const repintar = async () => {
    let d: MisAmigos;
    try { d = await misAmigos(); } catch (e) {
      if (!vigente()) return;
      const antes = recordados();
      if (antes) { pintarTodo(antes, true); return; }
      q('am-cuerpo').innerHTML = `<section class="card"><div class="aviso">${icon('alerta')}<b>No se puede hablar con la nube</b><p>Amigos vive en la nube de Escuchas. ${e instanceof SinNube ? 'Prueba otra vez en un rato.' : ''}</p><button class="btn btn-line" type="button" id="am-reintentar">VOLVER A PROBAR</button></div></section>`;
      q('am-reintentar').addEventListener('click', () => void repintar());
      return;
    }
    // Tu racha, de tu historial entero (la misma de Logros): la nube puede no tener aún lo último de este dispositivo.
    const r = await racha().catch(() => null);
    if (d.semana && r) d.semana.racha = Math.max(d.semana.racha, r.actual);
    if (vigente()) pintarTodo(d, false);
  };
  // Lo subido del zip llega de la nube después (un dispositivo nuevo): tu racha y lo que ya conoces cambian.
  const alLlegar = () => { removeEventListener('historial-nube', alLlegar); if (vigente()) void repintar(); };
  addEventListener('historial-nube', alLlegar);

  const pintarTodo = (d: MisAmigos, viejo: boolean) => {
    pintarAnadir(d);
    pintarPendientes(d);
    pintarCuerpo(d, viejo);
  };

  // ---- Tu enlace, tu QR y lo que ven tus amigos ----
  let codigoPintado = '';
  const pintarAnadir = (d: MisAmigos) => {
    const sw = q<HTMLInputElement>('am-minutos');
    sw.checked = d.minutos;
    sw.disabled = false;
    if (d.codigo === codigoPintado) return;
    codigoPintado = d.codigo;
    const url = enlaceAmigo(d.codigo);
    q('am-url').textContent = url.replace(/^https?:\/\//, '');
    void qrSvg(url, 'Código QR de tu enlace de amigo').then((svg) => { if (vigente()) { q('am-qr').innerHTML = svg; q('am-qr').removeAttribute('aria-busy'); } });
    const compartir = q<HTMLButtonElement>('am-compartir'), copiar = q<HTMLButtonElement>('am-copiar');
    compartir.disabled = copiar.disabled = false;
    if (!navigator.share) compartir.hidden = true;
    compartir.onclick = () => { navigator.share({ title: 'Mi enlace de Escuchas', text: `Añádeme en Escuchas y comparamos lo que escuchamos: ${url}` }).catch(() => {}); };
    copiar.onclick = async () => {
      try { await navigator.clipboard.writeText(url); q('am-enlace-estado').textContent = 'Enlace copiado.'; }
      catch { q('am-enlace-estado').textContent = url; }
    };
  };
  q<HTMLInputElement>('am-minutos').addEventListener('change', async (e) => {
    const sw = e.target as HTMLInputElement;
    sw.disabled = true;
    try { await verMinutos(sw.checked); q('am-enlace-estado').textContent = sw.checked ? 'Tus amigos ven tus minutos.' : 'Tus minutos ya no se ven.'; }
    catch { sw.checked = !sw.checked; q('am-enlace-estado').textContent = 'No se ha podido cambiar. Prueba otra vez.'; }
    sw.disabled = false;
    void repintar();
  });
  let seguro = false;
  q('am-otro').addEventListener('click', async () => {
    if (!seguro) { seguro = true; q('am-enlace-estado').textContent = 'El enlace de ahora dejará de valer. Pulsa «cámbialo» otra vez para hacerlo.'; return; }
    seguro = false;
    try { await codigoNuevo(); q('am-enlace-estado').textContent = 'Enlace nuevo listo. El de antes ya no vale.'; void repintar(); }
    catch { q('am-enlace-estado').textContent = 'No se ha podido cambiar. Prueba otra vez.'; }
  });

  // ---- Peticiones que te han llegado ----
  const pintarPendientes = (d: MisAmigos) => {
    const el = q('am-pend');
    if (!d.pendientes.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<section class="card am-pendientes" aria-labelledby="am-pend-h"><div class="sec-head"><div><h2 id="am-pend-h">Quieren ser tus amigos</h2><p>Abrieron tu enlace. Si aceptas, os veréis los minutos y la compatibilidad.</p></div></div>
      <ul class="am-lista">${d.pendientes.map((p, i) => `<li>${cara(p.nombre, p.foto, 44, i + 2)}<b>${esc(p.nombre)}</b>
        <span class="am-acc"><button class="btn btn-paper" type="button" data-aceptar="${esc(p.id)}">ACEPTAR</button><button class="btn btn-line" type="button" data-rechazar="${esc(p.id)}">NO</button></span></li>`).join('')}</ul></section>`;
    el.querySelectorAll<HTMLButtonElement>('button[data-aceptar],button[data-rechazar]').forEach((b) => b.addEventListener('click', async () => {
      el.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      try {
        if (b.dataset.aceptar) { await aceptar(b.dataset.aceptar); localStorage.setItem(ELEGIDO, b.dataset.aceptar); }
        else await rechazar(b.dataset.rechazar!);
      } catch { /* se repinta igual */ }
      void repintar();
    }));
  };

  // ---- Podio, fila de amigos y cara a cara ----
  const pintarCuerpo = (d: MisAmigos, viejo: boolean) => {
    const el = q('am-cuerpo');
    if (!d.amigos.length) {
      el.innerHTML = `<section class="card am-vacio"><div class="aviso">${icon('corazon')}<b>Aún no tienes amigos en Escuchas</b><p>Mándale tu enlace a alguien (abajo). Cuando lo abra y le aceptes, aquí veréis quién escucha más y cuánto os parecéis.</p></div></section>`;
      return;
    }
    const personas: Persona[] = [
      { id: '', nombre: 'Tú', foto: pickImage(state.user?.images, 72), semana: d.minutos ? d.semana : null, color: 0, yo: true },
      ...d.amigos.map((a, i) => ({ id: a.id, nombre: nombreCorto(a.nombre), foto: a.foto, semana: a.semana, color: i + 1, yo: false })),
    ];
    let elegido = localStorage.getItem(ELEGIDO) ?? '';
    if (!d.amigos.some((a) => a.id === elegido)) elegido = d.amigos[0].id;
    el.innerHTML = `${podio(personas, d.minutos)}
      <div class="am-fila" role="group" aria-label="Elige a un amigo">${personas.filter((p) => !p.yo).map((p) =>
        `<button type="button" class="am-elige" data-id="${esc(p.id)}" aria-pressed="${p.id === elegido}">${cara(p.nombre, p.foto, 56, p.color)}<span>${esc(p.nombre)}</span></button>`).join('')}
        <button type="button" class="am-elige am-mas" id="am-mas">${'<span class="am-cara am-cara-mas" style="--t:56px">+</span>'}<span>Añadir</span></button></div>
      <div id="am-duelo" aria-live="polite"></div>
      ${viejo ? '<p class="estado">Sin conexión con la nube: esto es lo último que se vio.</p>' : ''}`;
    q('am-mas').addEventListener('click', () => q('am-ir-anadir').click());
    const elegir = (id: string) => {
      localStorage.setItem(ELEGIDO, id);
      el.querySelectorAll<HTMLButtonElement>('.am-elige[data-id]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
      const a = d.amigos.find((x) => x.id === id)!;
      void duelo(q('am-duelo'), a, personas.find((p) => p.id === id)!, personas[0], d, mia, vigente, alCaducar, () => void repintar());
    };
    el.querySelectorAll<HTMLButtonElement>('.am-elige[data-id]').forEach((b) => b.addEventListener('click', () => elegir(b.dataset.id!)));
    elegir(elegido);
  };

  // ---- El enlace de otro (#amigo/<código>) ----
  if (codigo) void invitacion(q('am-invita'), codigo, vigente, () => void repintar());
  // Lo recordado, al momento; lo de la nube, cuando llegue.
  const antes = recordados();
  if (antes) pintarTodo(antes, false);
  void repintar();
  mia.catch((e) => { if (vigente()) siFalla(e, alCaducar, () => {}); });
}

/** El podio de la semana (los tres que más minutos llevan) y el resto debajo. */
function podio(personas: Persona[], yoEnsenio: boolean): string {
  const con = personas.filter((p) => p.semana).sort((a, b) => b.semana!.min - a.semana!.min);
  if (con.length < 2) {
    const falta = !yoEnsenio ? 'Has escondido tus minutos: actívalos abajo para entrar en la clasificación.' : 'Cuando tus amigos lleven minutos esta semana (y los dejen ver), aquí sale quién escucha más.';
    return `<section class="card am-podio am-podio-vacio"><span class="am-kick">Clasificación de la semana</span><p>${falta}</p></section>`;
  }
  const top = con.slice(0, 3), orden = top.length === 3 ? [top[1], top[0], top[2]] : [top[1], top[0]];
  const alto = (pos: number) => [190, 150, 120][pos - 1];
  const yoP = con.findIndex((p) => p.yo);
  let frasePodio = '';
  if (yoP === 0) frasePodio = `Vas primero: le sacas ${fmtMin(con[0].semana!.min - con[1].semana!.min)} a ${esc(con[1].nombre)}.`;
  else if (yoP > 0) {
    const dif = con[yoP - 1].semana!.min - con[yoP].semana!.min;
    frasePodio = `${esc(con[yoP - 1].nombre)} te saca ${fmtMin(dif)}. ${dif <= 60 ? 'Con un disco más le pillas.' : `Unas ${Math.ceil(dif / 3.5)} canciones y le pillas.`}`;
  }
  return `<section class="am-podio" aria-labelledby="am-podio-h">
    <h2 class="am-kick" id="am-podio-h">Clasificación de la semana · minutos</h2>
    <ol class="am-podio-g">${orden.map((p) => {
      const pos = con.indexOf(p) + 1;
      return `<li class="${pos === 1 ? 'oro' : ''}" style="--h:${alto(pos)}px">${cara(p.nombre, p.foto, pos === 1 ? 72 : 56, p.color)}
        <b>${esc(p.nombre)}</b><span>${fmtMin(p.semana!.min)}</span><i aria-label="Puesto ${pos}">${pos}</i></li>`;
    }).join('')}</ol>
    ${con.length > 3 ? `<ol class="am-resto" start="4">${con.slice(3).map((p) => `<li><b>${esc(p.nombre)}</b><span>${fmtMin(p.semana!.min)}</span></li>`).join('')}</ol>` : ''}
    ${frasePodio ? `<p>${frasePodio}</p>` : ''}
  </section>`;
}

/** Con menos días con música que estos, no se habla de «todos los días»; con menos minutos, no se mide quién es más fiel. */
const DIAS_TODOS = 3, MIN_FIEL = 60;
function marcadorDias(gana: number, pierde: number, jugados: number, hoy: number, n: string): string {
  if (!jugados) return 'Aún no hay música esta semana.';
  if (hoy === 0) return `${gana ? 'Hoy vas ganando tú' : pierde ? `Hoy va ganando ${n}` : 'Hoy vais empatados'}. La semana acaba de empezar.`;
  if (jugados >= DIAS_TODOS && gana === jugados) return 'Le ganas todos los días de la semana.';
  if (jugados >= DIAS_TODOS && pierde === jugados) return `${n} te gana todos los días. ¡Dale al play!`;
  const de = `${jugados} ${jugados === 1 ? 'día' : 'días'} con música`;
  return gana ? `Le ganas ${gana} ${gana === 1 ? 'día' : 'días'} de ${jugados}.` : pierde ? `${n} te gana ${pierde} de ${de}.` : 'Vais empatados.';
}

/** Tu cara a cara con un amigo. */
async function duelo(el: HTMLElement, a: Amigo, el1: Persona, tu: Persona, d: MisAmigos, mia: Promise<Tarjeta>, vigente: () => boolean, alCaducar: () => void, repintar: () => void) {
  const n = esc(nombreCorto(a.nombre)), sa = a.semana, st = tu.semana;
  const fila = (p: Persona, s: Semana | null, lado: 'yo' | 'el') => `<div class="am-lado ${lado}">${cara(p.nombre, p.foto, 64, p.color)}<div>
    <span class="am-kick">${esc(p.nombre)}</span><b class="am-min">${s ? fmtMin(s.min) : '—'}</b>
    <small>${s ? `esta semana${s.uno ? ` · nº 1 ${esc(s.uno.nombre)}` : ''}` : lado === 'yo' ? (d.minutos ? 'aún sin escuchas en la nube' : 'tus minutos están escondidos') : a.minutos ? 'aún sin escuchas en la nube' : 'no enseña sus minutos'}</small></div></div>`;
  const barras = st && sa ? (() => {
    const mx = Math.max(1, ...st.dias, ...sa.dias);
    let gana = 0, pierde = 0, jugados = 0;
    const cols = 'LMXJVSD'.split('').map((dia, i) => {
      const futuro = i > st.hoy;
      if (!futuro && (st.dias[i] || sa.dias[i])) { jugados++; if (st.dias[i] > sa.dias[i]) gana++; else if (st.dias[i] < sa.dias[i]) pierde++; }
      return `<li${futuro ? ' class="futuro"' : ''}><span class="am-b yo" style="--v:${st.dias[i] / mx}" title="Tú: ${fmtMin(st.dias[i])}"></span><span class="am-b el" style="--v:${sa.dias[i] / mx}" title="${n}: ${fmtMin(sa.dias[i])}"></span><small>${dia}</small></li>`;
    }).join('');
    return `<ol class="am-dias" aria-label="Minutos de cada día: tú y ${n}">${cols}</ol>
      <p class="am-ley"><i class="yo"></i>Tú <i class="el"></i>${n} · ${marcadorDias(gana, pierde, jugados, st.hoy, n)}</p>`;
  })() : '';
  el.innerHTML = `<section class="am-duelo-hero" aria-label="Tú y ${n}">
      <div class="am-marcador">${fila(tu, st, 'yo')}<div class="am-pct" id="am-pct"><span class="sk sk-nm" aria-hidden="true"></span></div>${fila(el1, sa, 'el')}</div>
      ${barras}
    </section>
    <div class="am-tres" id="am-tres"></div>
    <p class="am-quitar"><button class="am-link" type="button" id="am-quitar">Quitar a ${n} de tus amigos</button><span class="estado" role="status" id="am-quitar-estado"></span></p>`;
  let seguro = false;
  el.querySelector('#am-quitar')!.addEventListener('click', async () => {
    const est = el.querySelector<HTMLElement>('#am-quitar-estado')!;
    if (!seguro) { seguro = true; est.textContent = ` Dejará de ver lo tuyo y tú lo suyo. Pulsa otra vez para quitarle.`; return; }
    try { await quitar(a.id); localStorage.removeItem(ELEGIDO); repintar(); } catch { est.textContent = ' No se ha podido. Prueba otra vez.'; }
  });

  // La compatibilidad, con su tarjeta y la tuya.
  let suya = a.tarjeta ? await decodificar(a.tarjeta) : null;
  let yo: Tarjeta | null = null;
  try { yo = await mia; } catch (e) { if (vigente()) siFalla(e, alCaducar, () => conAviso(el.querySelector('#am-tres')!, e, repintar)); }
  if (!vigente() || !el.isConnected) return;
  const sinG = suya?.a.filter((x) => x[0] && !x[2].length).map((x) => x[0]) ?? [];
  if (suya && sinG.length) suya = rellenarGeneros(suya, await generosDe(sinG));
  const oidos = await artistasOidos();
  if (!vigente() || !el.isConnected) return;
  const c = yo && suya ? comparar(yo, suya, oidos) : null;
  const pctEl = el.querySelector<HTMLElement>('#am-pct');
  if (!pctEl) return;
  pctEl.innerHTML = c ? `<b>${c.pct} %</b><span class="cara-sello">${esc(frase(c.pct))}</span>`
    : `<small>${suya ? 'Sin tus tops no se puede calcular.' : `${n} aún no ha abierto Amigos: vuestra compatibilidad sale cuando lo haga.`}</small>`;
  const tops = await topArtistas('medium_term').catch(() => null);
  if (!vigente() || !el.isConnected) return;
  el.querySelector('#am-tres')!.innerHTML = `${comun(c, tops?.items ?? [])}${duelos(st, sa, n)}${descubrir(c, n)}`;
  const caja = el.querySelector<HTMLElement>('#am-crear');
  if (caja && yo && suya) {
    const a1 = yo.t.map((x) => x[0]).filter(Boolean), b1 = suya.t.map((x) => x[0]).filter(Boolean), ids: string[] = [];
    for (let i = 0; i < Math.max(a1.length, b1.length) && ids.length < 40; i++) { if (a1[i]) ids.push(a1[i]); if (b1[i]) ids.push(b1[i]); }
    activarCrear(caja, () => ({ nombre: `${primerNombre(state.user) || 'Tú'} y ${nombreCorto(a.nombre)} · Escuchas`, descripcion: `Lo que más escucháis ${primerNombre(state.user) || 'tú'} y ${nombreCorto(a.nombre)}, una y una. Hecha con Escuchas.`, ids }));
  }
}

function comun(c: Comparacion | null, mios: Artist[]): string {
  const fotos = new Map<string, Artist>();
  for (const x of mios) { fotos.set(x.id, x); fotos.set(clave(x.name), x); }
  const art = (id: string, nombre: string) => `<a href="${esc(id ? `${SPOTIFY}artist/${id}` : `${SPOTIFY}search/${encodeURIComponent(nombre)}`)}" ${FUERA}>${esc(nombre)}</a>`;
  const cuerpo = !c ? '<p class="vacio">Sale cuando tengáis los dos la tarjeta de gustos.</p>'
    : c.artistas.length ? `<ul class="am-comun">${c.artistas.slice(0, 5).map((x) => `<li>${foto((fotos.get(x.id) ?? fotos.get(clave(x.nombre)))?.images, 48, { icono: 'mic' })}<div><b>${art(x.id, x.nombre)}</b><small>Tu nº ${x.tuPuesto} · Su nº ${x.suPuesto}</small></div></li>`).join('')}</ul>
      ${c.generos.length ? `<p class="compat-gen am-gen">${c.generos.slice(0, 4).map((g) => `<span>${esc(g)}</span>`).join('')}</p>` : ''}`
    : '<p class="vacio">Ningún artista en común en vuestros tops. Mirad «Para descubrir».</p>';
  return `<section class="card"><div class="sec-head"><div><h2>En común</h2><p>Artistas que estáis los dos (últimos 6 meses).</p></div></div>${cuerpo}</section>`;
}

/** Quién gana en cada cosa esta semana. */
function duelos(st: Semana | null, sa: Semana | null, n: string): string {
  if (!st || !sa) return `<section class="card"><div class="sec-head"><div><h2>Duelos</h2><p>Quién gana en cada cosa esta semana.</p></div></div><p class="vacio">Hacen falta los minutos de los dos (en la nube, y que los dejéis ver).</p></section>`;
  type D = [string, number | null, number | null, (v: number) => string, boolean?];
  const desde5 = (m: number | null) => (m === null ? null : (m - 300 + 1440) % 1440);
  const fiables = Math.min(st.min, sa.min) >= MIN_FIEL;
  const filas: D[] = [
    ['Más minutos', st.min, sa.min, fmtMin],
    ['Más artistas distintos', st.artistas, sa.artistas, (v) => String(v)],
    // Con dos canciones, cualquiera es «100 % fiel»: hace falta al menos una hora de música de cada uno.
    ['Más fiel a su nº 1', st.uno && fiables ? Math.round(100 * st.uno.parte) : null, sa.uno && fiables ? Math.round(100 * sa.uno.parte) : null, (v) => `${v} %`],
    ['Más días seguidos con música', st.racha, sa.racha, (v) => `${v} ${v === 1 ? 'día' : 'días'}`],
    ['Quién madruga más', desde5(st.madruga), desde5(sa.madruga), (v) => hora((v + 300) % 1440), true],
    ['Quién trasnocha más', desde5(st.trasnocha), desde5(sa.trasnocha), (v) => hora((v + 300) % 1440)],
  ];
  const li = filas.filter(([, x, y]) => x !== null && y !== null && (x || y)).map(([t, x, y, f, menos]) => {
    const gana = x === y ? 'empate' : (menos ? x! < y! : x! > y!) ? 'yo' : 'el';
    return `<li><div><b>${t}</b><small>Tú ${f(x!)} · ${n} ${f(y!)}</small></div><span class="am-gana ${gana}">${gana === 'yo' ? 'Tú' : gana === 'el' ? n : 'Empate'}</span></li>`;
  }).join('');
  return `<section class="card"><div class="sec-head"><div><h2>Duelos</h2><p>Quién gana en cada cosa esta semana.</p></div></div>
    ${li ? `<ul class="am-duelos">${li}</ul>` : '<p class="vacio">Aún no hay escuchas esta semana.</p>'}</section>`;
}

function descubrir(c: Comparacion | null, n: string): string {
  const lista = (xs: { id: string; nombre: string }[]) => xs.length ? xs.slice(0, 4).map((x) => `<a href="${esc(x.id ? `${SPOTIFY}artist/${x.id}` : `${SPOTIFY}search/${encodeURIComponent(x.nombre)}`)}" ${FUERA}>${esc(x.nombre)}</a>`).join(' · ') : 'Nada: os lo sabéis todo.';
  return `<section class="card"><div class="sec-head"><div><h2>Para descubrir</h2><p>Lo suyo que tú no has escuchado, y lo tuyo que no está en su top.</p></div></div>
    ${c ? `<h3 class="compat-h3">De ${n}, para ti</h3><p class="am-desc">${lista(c.paraTi)}</p><h3 class="compat-h3">Tuyo, para ${n}</h3><p class="am-desc">${lista(c.paraEl)}</p>
      ${botonCrear('am-crear', 'CREAR PLAYLIST DE LOS DOS')}` : '<p class="vacio">Sale cuando tengáis los dos la tarjeta de gustos.</p>'}</section>`;
}

/** El enlace de otro: de quién es y, si quieres, pedirle ser su amigo. */
async function invitacion(el: HTMLElement, codigo: string, vigente: () => boolean, repintar: () => void) {
  const fuera = () => history.replaceState(null, '', `${location.pathname}${location.search}#amigos`);
  let q: Awaited<ReturnType<typeof quienEs>> | undefined;
  try { q = await quienEs(codigo); } catch { q = undefined; }
  if (!vigente()) return;
  const caja = (html: string) => { el.innerHTML = `<section class="card am-invita" role="status">${html}</section>`; };
  if (q === undefined) { caja(`<div class="aviso">${icon('alerta')}<b>No se puede hablar con la nube</b><p>Vuelve a abrir el enlace en un rato.</p></div>`); return; }
  if (!q) { caja(`<div class="aviso">${icon('alerta')}<b>Este enlace de amigo ya no vale</b><p>Puede que lo haya cambiado. Pídele el nuevo.</p></div>`); fuera(); return; }
  if (q.yo) { caja('<p><b>Este es tu propio enlace.</b> Mándaselo a tus amigos para que te añadan.</p>'); fuera(); return; }
  if (q.amigos) { caja(`<p><b>${esc(q.nombre)} y tú ya sois amigos.</b> Mira abajo cómo vais.</p>`); fuera(); return; }
  caja(`${cara(q.nombre, q.foto, 64, 2)}<div><b>${esc(q.nombre)} te ha pasado su enlace</b><p>Si le añades, os veréis los minutos de la semana y cuánto os parecéis. Le llegará tu petición.</p></div>
    <div class="actions"><button class="btn btn-ink" type="button" id="am-pedir">AÑADIR A ${esc(nombreCorto(q.nombre).toLocaleUpperCase('es'))}</button><button class="btn btn-line" type="button" id="am-no">AHORA NO</button>${enApp(codigo) ? `<a class="btn btn-line" href="${enApp(codigo)}">ABRIR EN LA APP</a>` : ''}</div>`);
  el.querySelector('#am-no')!.addEventListener('click', () => { el.innerHTML = ''; fuera(); });
  el.querySelector<HTMLButtonElement>('#am-pedir')!.addEventListener('click', async (e) => {
    (e.currentTarget as HTMLButtonElement).disabled = true;
    try {
      const r = await pedirAmistad(codigo);
      caja(r.estado === 'amigos' ? `<p><b>¡Ya sois amigos!</b> Mira abajo cómo vais ${esc(nombreCorto(q!.nombre))} y tú.</p>`
        : `<p><b>Petición mandada.</b> Cuando ${esc(nombreCorto(q!.nombre))} te acepte, os veréis aquí.</p>`);
      fuera();
      repintar();
    } catch {
      caja(`<div class="aviso">${icon('alerta')}<b>No se ha podido mandar</b><p>Prueba otra vez en un rato.</p></div>`);
    }
  });
}
