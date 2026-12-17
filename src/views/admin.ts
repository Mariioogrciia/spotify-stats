// Panel de administración (#admin): quién usa la nube de Escuchas y, al pinchar en alguien (#admin/<hash>), sus cifras.
// Se llega desde el menú de tu cuenta (solo sale si la nube dice que eres admin) o escribiendo la dirección. El servidor
// (api/admin.ts) solo contesta a las cuentas de Spotify de ADMIN_IDS; a las demás les dice su id, y aquí se enseña.
import { getAccessToken } from '../auth';
import { conDiario } from '../diario';
import { barras, columnas, DIAS, leyendaCalor, mapaDeCalor, minutos, num, tabla } from '../graficos';
import { preparar, resumir, type Historial, type Resumen } from '../history';
import { desempaquetar, URL_ADMIN, type Paquete } from '../nube';
import { activarPestanas, htmlPestanas, htmlSiguiente, type Pestanas } from '../pestanas';
import { esc } from '../ui';
import { foto, FUERA } from './piezas';

interface Perfil { id: string; nombre: string; foto: string; pais: string; plan: string; alta: number; visto: number; abierto?: number }
interface Fondo { alta: number; visto: number; total: number; caducada: boolean }
/** Sus últimos 30 días, sacados en la nube (api/_resumen.ts): la lista no baja el historial de nadie. */
interface ResumenNube { dias: number[]; artistas: { n: string; ms: number }[]; escuchas: number; desde: number | null }
/** Cada vez que alguien despertó al reloj del segundo plano (api/recoger.ts): si dio vuelta y cuántas apuntó. */
interface Llamada { t: number; de: string; vuelta: boolean; nuevas?: number; cuentas?: number; fallos?: number }
interface Usuario { hash: string; tam: number; subido: number; perfil: Perfil | null; fondo?: Fondo | null; resumen?: ResumenNube | null }
/** Lo de cada uno, ya preparado para sacar cifras. */
interface Datos { p: Paquete; h: Historial; r: Resumen }

let turno = 0;
/** La lista y los ficheros ya bajados, para ir y volver sin pedirlos otra vez. */
let lista: Usuario[] | null = null;
let reloj: Llamada[] = [];
const datos = new Map<string, Promise<Datos | null>>();

class NoAdmin extends Error { constructor(readonly tuId: string) { super('No admin'); } }

async function pedir(q = ''): Promise<Response> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sin sesión');
  const r = await fetch(`${URL_ADMIN}${q}`, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 403) throw new NoAdmin(((await r.json().catch(() => ({}))) as { tuId?: string }).tuId ?? '');
  if (!r.ok) throw new Error(`La nube contesta ${r.status}`);
  return r;
}

// ---------- El botón del menú: solo para el admin ----------

// v2: la primera versión guardó «no» a quien abrió la web antes de desplegar la nube con ?yo=1.
const CLAVE_ADMIN = 'ss.admin2';
/** Si esta cuenta es admin. Se pregunta a la nube una vez por sesión del navegador; mientras, vale lo de la última vez. */
export function soyAdmin(cuenta: string, alSaber: (si: boolean) => void) {
  let guardado: { c: string; si: boolean } | null = null;
  try { guardado = JSON.parse(localStorage.getItem(CLAVE_ADMIN) ?? 'null'); } catch { /* nada guardado */ }
  if (guardado?.c === cuenta) alSaber(guardado.si);
  if (sessionStorage.getItem(CLAVE_ADMIN) === cuenta) return;
  // Si la nube aún no sabe de ?yo=1 y devuelve la lista entera, también es que eres admin.
  pedir('?yo=1').then((r) => r.json() as Promise<{ admin?: boolean; usuarios?: unknown }>).then((d) => d.admin === true || Array.isArray(d.usuarios), () => null).then((si) => {
    if (si === null) return; // sin red o la nube caída: se queda como estaba
    sessionStorage.setItem(CLAVE_ADMIN, cuenta);
    localStorage.setItem(CLAVE_ADMIN, JSON.stringify({ c: cuenta, si }));
    alSaber(si);
  });
}

// ---------- Formatos ----------

const cabecera = (titulo: string, sub: string) =>
  `<div class="title-row"><div class="title-txt"><h1>${esc(titulo)}</h1><p class="sub">${sub}</p></div></div>`;
const cargando = () => '<section class="card" aria-busy="true"><p class="sub">Cargando…</p></section>';
const fecha = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const fechaHora = (ms: number) => new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fechaDia = (dia: number) => new Date(dia * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const tam = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const horas = (ms: number) => `${num(ms / 3_600_000)} h`;
const stat = (l: string, v: string) => `<div class="stat"><span class="l">${esc(l)}</span><span class="v">${esc(v)}</span></div>`;
const nombreDe = (u: Usuario) => u.perfil?.nombre || `Sin nombre aún (${u.hash.slice(0, 8)})`;
const fotoDe = (u: Usuario, css: number) => foto(u.perfil?.foto ? [{ url: u.perfil.foto, width: css, height: css }] : undefined, css, { icono: 'mic' });
function hace(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 3600) return s < 120 ? 'hace nada' : `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}
const segundoPlano = (u: Usuario) =>
  !u.fondo ? 'Segundo plano: no' : u.fondo.caducada ? 'Segundo plano: caducado' : `Segundo plano: sí (${num(u.fondo.total)} apuntadas)`;
/** Cuándo usó la app por última vez: al abrirla (se apunta con una hora de margen) o al subir algo. */
const ultimaVez = (u: Usuario) => Math.max(u.perfil?.abierto ?? 0, u.perfil?.visto ?? 0);

/** Hoy en días desde 1970 (fecha local), como `Historial.dia`. */
const hoy = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
/** Minutos de cada uno de los últimos `n` días, del más antiguo a hoy. */
function porDia(h: Historial, n: number): number[] {
  const fin = hoy(), xs = new Array<number>(n).fill(0);
  for (let i = h.g.t.length - 1; i >= 0; i--) {
    const k = h.dia[i] - (fin - n + 1);
    if (k < 0) break;
    if (k < n) xs[k] += h.g.ms[i] / 60000;
  }
  return xs;
}

const COLS = { marca: 'var(--ink)', eje: 'var(--text-2)', valor: 'var(--ink)', linea: 'var(--line)' };
function columnasDias(el: HTMLElement, xs: number[], titulo: string) {
  const n = xs.length, dia0 = hoy() - n + 1;
  const max = xs.reduce((m, v, i) => (v > xs[m] ? i : m), 0);
  columnas(el, xs.map((v, i) => ({ valor: v, tip: `${minutos(v)}|${fechaDia(dia0 + i)}` })), {
    alto: 170, titulo, etiqueta: (i) => (i === 0 || i === n - 1 || i === Math.floor(n / 2) ? fechaDia(dia0 + i) : ''),
    cifras: new Set(xs[max] > 0 ? [max] : []), formato: num, ...COLS,
  });
}

/** Baja y prepara lo de una cuenta (una vez). null si su nube está vacía o no se pudo leer. */
function cargar(u: Usuario): Promise<Datos | null> {
  let d = datos.get(u.hash);
  if (!d) {
    d = pedir(`?u=${u.hash}`).then((r) => r.blob()).then(desempaquetar).then((p) => {
      if (!p) return null;
      const { g } = conDiario(p.historial, p.diario);
      if (!g || !g.t.length) return null;
      const h = preparar(g);
      return { p, h, r: resumir(h, null) };
    }, (e) => { if (e instanceof NoAdmin) throw e; return null; });
    datos.set(u.hash, d);
  }
  return d;
}

// ---------- Pintar ----------

export function pintarAdmin(vista: HTMLElement, sub: string) {
  const yo = ++turno;
  const vigente = () => yo === turno && vista.isConnected;
  vista.innerHTML = cabecera('Administración', 'La gente que guarda su historial en la nube de Escuchas.') + cargando();
  const fallo = (e: unknown) => {
    if (!vigente()) return;
    vista.innerHTML = e instanceof NoAdmin
      ? `${cabecera('Solo para el administrador', 'Esta página no es para tu cuenta.')}<section class="card"><p>Tu id de Spotify es <b><code>${esc(e.tuId)}</code></b>. Si eres el dueño de Escuchas, ponlo en <code>ADMIN_IDS</code> del proyecto <code>escuchas-nube</code> en Vercel.</p></section>`
      : `${cabecera('Administración', 'No se ha podido hablar con la nube.')}<section class="card"><p>${esc(e instanceof Error ? e.message : String(e))}</p><p><a class="btn btn-ink" href="#admin">VOLVER A PROBAR</a></p></section>`;
    if (!(e instanceof NoAdmin)) lista = null;
  };
  const conLista = lista ? Promise.resolve(lista) : pedir(`?tz=${new Date().getTimezoneOffset()}`).then((r) => r.json() as Promise<{ usuarios: Usuario[]; reloj?: Llamada[] }>).then((d) => { reloj = d.reloj ?? []; return (lista = d.usuarios); });
  conLista.then((us) => {
    if (!vigente()) return;
    if (!sub) { pintarLista(vista, us, vigente); return; }
    const u = us.find((x) => x.hash === sub);
    if (!u) { location.hash = '#admin'; return; }
    void pintarUsuario(vista, u, vigente).catch(fallo);
  }, fallo);
}

// ---------- La lista: buscar, ordenar y de 20 en 20 ----------

type Orden = 'uso' | 'min' | 'nombre' | 'alta' | 'tam';
const ORDENES: [Orden, string][] = [['uso', 'Última vez que usó la app'], ['min', 'Minutos de esta semana'], ['nombre', 'Nombre'], ['alta', 'Los más nuevos'], ['tam', 'Espacio en la nube']];
const POR_PAGINA = 20;
/** Lo elegido en la lista, para que al volver de una ficha siga igual. */
const filtro = { q: '', orden: 'uso' as Orden, pagina: 0 };

/** Minutos de los últimos 7 días (de lo que da la nube). */
const min7 = (u: Usuario) => (u.resumen?.dias ?? []).slice(-7).reduce((a, b) => a + b, 0);
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function ordenar(us: Usuario[]): Usuario[] {
  const q = sinTildes(filtro.q.trim());
  const xs = q ? us.filter((u) => sinTildes(`${nombreDe(u)} ${u.perfil?.id ?? ''}`).includes(q)) : [...us];
  const por: Record<Orden, (a: Usuario, b: Usuario) => number> = {
    uso: (a, b) => ultimaVez(b) - ultimaVez(a) || b.subido - a.subido,
    min: (a, b) => min7(b) - min7(a),
    nombre: (a, b) => nombreDe(a).localeCompare(nombreDe(b), 'es'),
    alta: (a, b) => (b.perfil?.alta ?? 0) - (a.perfil?.alta ?? 0),
    tam: (a, b) => b.tam - a.tam,
  };
  return xs.sort(por[filtro.orden]);
}

/** Una fila: nombre arriba y debajo, en líneas que pueden partirse, todo lo demás (en el móvil no se monta nada). */
const filaUsuario = (u: Usuario) => `<li><a class="adm-u" href="#admin/${u.hash}">${fotoDe(u, 48)}<span class="adm-u-t"><b>${esc(nombreDe(u))}</b>
  <span>${u.perfil ? `${esc(u.perfil.id)} · desde el ${fecha(u.perfil.alta)}` : 'Aún sin ficha'}</span>
  <span>${ultimaVez(u) ? `Usó la app ${hace(ultimaVez(u))} · ` : ''}nube: ${fechaHora(u.subido)} · ${tam(u.tam)}</span>
  <span>${esc(segundoPlano(u))}</span></span>
  <span class="adm-u-min"><b>${u.resumen ? num(min7(u)) : '—'}</b><small>min · 7 días</small></span></a></li>`;

function pintarLista(vista: HTMLElement, us: Usuario[], _vigente: () => boolean) {
  const total = us.reduce((s, u) => s + u.tam, 0);
  const semana = us.filter((u) => Date.now() - ultimaVez(u) < 7 * 864e5).length;
  const enFondo = us.filter((u) => u.fondo && !u.fondo.caducada).length;
  vista.innerHTML = `${cabecera('Administración', 'La gente que guarda su historial en la nube de Escuchas.')}
    <div class="stats">${stat('Usuarios', num(us.length))}${stat('Usaron la app esta semana', num(semana))}${stat('Con segundo plano', num(enFondo))}${stat('Espacio usado', tam(total))}</div>
    ${enFondo ? pintarReloj(reloj) : ''}
    <section class="card" aria-labelledby="adm-h">
      <div class="sec-head"><div><h2 id="adm-h">Usuarios</h2><p>Sin el segundo plano, la nube de cada uno solo se pone al día cuando abre la app (y Spotify solo da sus 50 últimas canciones). Con él, la nube apunta lo que escucha cada hora aunque no la abra.</p></div>
        <button class="more" type="button" id="adm-rec">Recargar</button></div>
      ${us.length ? `<div class="adm-filtros">
        <input type="search" id="adm-q" placeholder="Buscar por nombre o id" aria-label="Buscar usuario" autocomplete="off" value="${esc(filtro.q)}">
        <label><span class="sr">Ordenar por</span><select id="adm-orden">${ORDENES.map(([k, l]) => `<option value="${k}"${k === filtro.orden ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <p class="sub adm-cuantos" id="adm-cuantos" aria-live="polite"></p>
      <ol class="adm-us" id="adm-us"></ol>
      <nav class="adm-pag" id="adm-pag" aria-label="Páginas de usuarios"></nav>` : '<p class="vacio">Todavía no hay nadie en la nube.</p>'}
    </section>
    <section class="card" id="adm-todos"></section>`;
  vista.querySelector('#adm-rec')?.addEventListener('click', () => { lista = null; datos.clear(); pintarAdmin(vista, ''); });
  pintarTodos(vista.querySelector<HTMLElement>('#adm-todos')!, us);
  if (!us.length) return;
  const ol = vista.querySelector<HTMLOListElement>('#adm-us')!, pag = vista.querySelector<HTMLElement>('#adm-pag')!;
  const cuantosEl = vista.querySelector<HTMLElement>('#adm-cuantos')!;
  const pintarPagina = () => {
    const xs = ordenar(us), paginas = Math.max(1, Math.ceil(xs.length / POR_PAGINA));
    filtro.pagina = Math.min(filtro.pagina, paginas - 1);
    const de = filtro.pagina * POR_PAGINA;
    cuantosEl.textContent = filtro.q ? `${num(xs.length)} de ${num(us.length)}` : '';
    ol.innerHTML = xs.length ? xs.slice(de, de + POR_PAGINA).map(filaUsuario).join('') : '<li class="vacio">Nadie se llama así.</li>';
    ol.start = de + 1;
    pag.innerHTML = paginas < 2 ? '' : `<button class="more" type="button" data-p="-1"${filtro.pagina ? '' : ' disabled'}>‹ Anteriores</button>
      <span>${num(de + 1)}–${num(Math.min(de + POR_PAGINA, xs.length))} de ${num(xs.length)}</span>
      <button class="more" type="button" data-p="1"${filtro.pagina < paginas - 1 ? '' : ' disabled'}>Siguientes ›</button>`;
  };
  vista.querySelector<HTMLInputElement>('#adm-q')!.addEventListener('input', (e) => { filtro.q = (e.target as HTMLInputElement).value; filtro.pagina = 0; pintarPagina(); });
  vista.querySelector<HTMLSelectElement>('#adm-orden')!.addEventListener('change', (e) => { filtro.orden = (e.target as HTMLSelectElement).value as Orden; filtro.pagina = 0; pintarPagina(); });
  pag.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-p]');
    if (!b) return;
    filtro.pagina += Number(b.dataset.p);
    pintarPagina();
    vista.querySelector('#adm-h')?.scrollIntoView({ block: 'start' });
  });
  pintarPagina();
}

const QUIEN: Record<string, string> = { vercel: 'el cron de Vercel', github: 'GitHub', app: 'alguien al abrir la app', otro: 'a mano' };
/**
 * El reloj del segundo plano: las últimas 24 horas, una casilla por hora (llena si la nube dio vuelta en esa hora), y
 * quién lo despertó. Para ver de un vistazo si de verdad recoge cada hora.
 */
function pintarReloj(xs: Llamada[]): string {
  const ahora = Date.now(), hora = 3_600_000;
  const vueltas = xs.filter((x) => x.vuelta);
  const ultima = vueltas.at(-1);
  const dia = xs.filter((x) => ahora - x.t < 24 * hora);
  const casillas = Array.from({ length: 24 }, (_, i) => {
    const desde = ahora - (24 - i) * hora, en = vueltas.filter((x) => x.t >= desde && x.t < desde + hora);
    const h = new Date(desde + hora).getHours();
    const t = en.length ? `${h}:00 · ${en.map((x) => `${QUIEN[x.de] ?? x.de}: ${num(x.nuevas ?? 0)} nuevas`).join(', ')}` : `${h}:00 · sin vuelta`;
    return `<li class="${en.length ? 'si' : 'no'}" title="${esc(t)}"><span class="sr">${esc(t)}</span></li>`;
  }).join('');
  const horasCon = Array.from({ length: 24 }, (_, i) => vueltas.some((x) => x.t >= ahora - (24 - i) * hora && x.t < ahora - (23 - i) * hora)).filter(Boolean).length;
  const porQuien = Object.entries(dia.reduce<Record<string, number>>((m, x) => ((m[x.de] = (m[x.de] ?? 0) + 1), m), {}))
    .sort((a, b) => b[1] - a[1]).map(([k, n]) => `${QUIEN[k] ?? k} ${num(n)}`).join(' · ');
  const nuevas = dia.reduce((s, x) => s + (x.nuevas ?? 0), 0);
  return `<section class="card adm-reloj" aria-labelledby="adm-reloj-h">
    <div class="sec-head"><div><h2 id="adm-reloj-h">Reloj del segundo plano</h2><p>${xs.length
      ? `Última vuelta ${ultima ? `${hace(ultima.t)} (${esc(fechaHora(ultima.t))}), por ${esc(QUIEN[ultima.de] ?? ultima.de)}: ${num(ultima.nuevas ?? 0)} canciones nuevas` : ': ninguna apuntada todavía'}.`
      : 'Aún no hay nada apuntado: la bitácora empieza con la próxima vuelta.'}</p></div></div>
    ${xs.length ? `<ol class="adm-horas" aria-label="Las últimas 24 horas, una casilla por hora">${casillas}</ol>
    <p class="sub">En 24 horas: vuelta en ${num(horasCon)} de 24 horas, ${num(nuevas)} canciones apuntadas.${porQuien ? ` Toques: ${esc(porQuien)}.` : ''}</p>` : ''}
  </section>`;
}

/** Las gráficas de todos, con lo que ya resume la nube: minutos de cada persona, día a día y los artistas de todos. */
function pintarTodos(el: HTMLElement, us: Usuario[]) {
  const conDatos = us.filter((u): u is Usuario & { resumen: ResumenNube } => !!u.resumen && u.resumen.dias.some((v) => v > 0));
  const titulo = '<div class="sec-head"><div><h2>Todos juntos</h2><p>Lo que ha escuchado toda tu gente en los últimos 30 días.</p></div></div>';
  if (!conDatos.length) { el.innerHTML = `${titulo}<p class="vacio">Nadie ha escuchado nada en 30 días.</p>`; return; }
  const semana = conDatos.map((u) => ({ nombre: nombreDe(u), valor: min7(u), img: u.perfil?.foto ?? '' })).sort((a, b) => b.valor - a.valor);
  const n = conDatos[0].resumen.dias.length;
  const dias = new Array<number>(n).fill(0);
  for (const u of conDatos) u.resumen.dias.forEach((v, i) => { dias[i] += v; });
  // Empieza el primer día en que alguien escuchó algo (como mínimo, una semana): si no, media gráfica sale vacía.
  const desde = Math.min(Math.max(0, dias.findIndex((v) => v > 0)), n - 7);
  const visibles = dias.slice(desde), dia0 = hoy() - n + 1 + desde;
  const art = new Map<string, { n: string; ms: number; gente: number }>();
  for (const u of conDatos) for (const a of u.resumen.artistas) {
    const k = a.n.toLocaleLowerCase('es'), x = art.get(k) ?? { n: a.n, ms: 0, gente: 0 };
    x.ms += a.ms; x.gente++; art.set(k, x);
  }
  const topArt = [...art.values()].sort((a, b) => b.ms - a.ms).slice(0, 10), maxArt = Math.max(1, ...topArt.map((x) => x.ms));
  el.innerHTML = `${titulo}
    <div class="two adm-graf">
      <figure class="chart"><figcaption>Minutos de cada uno en los últimos 7 días.</figcaption>${barras(semana, (v) => minutos(v))}</figure>
      <figure class="chart"><figcaption>Los artistas que más suenan entre todos (30 días).</figcaption>
        <ol class="cont-rank">${topArt.map((x, i) => `<li><span class="n">${i + 1}</span><span class="q"><b title="${esc(x.n)}">${esc(x.n)}</b>${
          x.gente > 1 ? `<span class="by">${num(x.gente)} personas</span>` : ''}<i style="width:${((x.ms / maxArt) * 100).toFixed(1)}%" aria-hidden="true"></i></span><span class="v">${minutos(x.ms / 60000)}</span></li>`).join('')}</ol></figure>
    </div>
    <figure class="chart"><div class="columnas" id="adm-dias"></div><figcaption>Minutos de todos juntos, día a día${desde ? ` (desde el ${fechaDia(dia0)}, el primer día con escuchas)` : ''}.</figcaption>
      ${tabla('Minutos de todos, día a día', ['Día', 'Minutos'], visibles.map((v, i) => [fechaDia(dia0 + i), num(v)]))}</figure>`;
  columnasDias(el.querySelector<HTMLElement>('#adm-dias')!, visibles, 'Minutos de todos, día a día');
}

const PESTANAS_FICHA: Pestanas = [['resumen', 'Resumen'], ['gustos', 'Sus gustos'], ['cuando', 'Cuándo escucha'], ['ultimas', 'Lo último']];

async function pintarUsuario(vista: HTMLElement, u: Usuario, vigente: () => boolean) {
  const sub = '<a href="#admin">← Todos los usuarios</a>';
  vista.innerHTML = `${cabecera(nombreDe(u), sub)}${cargando()}`;
  const d = await cargar(u);
  if (!vigente()) return;
  const ficha = `<section class="card adm-ficha">${fotoDe(u, 96)}<p>${
    u.perfil ? `<a href="https://open.spotify.com/user/${encodeURIComponent(u.perfil.id)}" ${FUERA}>${esc(u.perfil.id)}</a>${u.perfil.pais ? ` · ${esc(u.perfil.pais)}` : ''}${u.perfil.plan ? ` · ${esc(u.perfil.plan)}` : ''}<br>Usa la nube desde el ${fecha(u.perfil.alta)}` : 'Aún sin ficha: saldrá su nombre la próxima vez que abra la app'
  }<br>${ultimaVez(u) ? `Usó la app ${hace(ultimaVez(u))} · ` : ''}nube al día: ${fechaHora(u.subido)} · ${tam(u.tam)}<br>${esc(segundoPlano(u))}${
    u.fondo && !u.fondo.caducada ? ` · mirado ${hace(u.fondo.visto)}` : ''}</p></section>`;
  if (!d) { vista.innerHTML = `${cabecera(nombreDe(u), sub)}${ficha}<section class="card"><p>Su nube está vacía o no se ha podido leer.</p></section>`; return; }
  const { p, h, r } = d, g = h.g;
  const artista = (c: number) => g.artistas[g.artistaDe[c]];
  const ultimas = [...g.t.keys()].slice(-20).reverse();
  const dias = porDia(h, 30);
  const unidad = r.unidad === 'anio' ? 'año' : 'mes';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const nombrePeriodo = (k: number) => (r.unidad === 'anio' ? String(k) : `${MESES[k % 12]} ${String(Math.floor(k / 12)).slice(2)}`);
  const calor = r.calor.map((fila) => fila.map((v) => v / 60000));
  let pd = 0, ph = 0;
  calor.forEach((fila, x) => fila.forEach((v, y) => { if (v > calor[pd][ph]) { pd = x; ph = y; } }));
  const sueltos: [string, string][] = [['Su hora fuerte', `${DIAS[pd].toLowerCase()} de ${ph}:00 a ${ph + 1}:00`]];
  if (r.racha) sueltos.push(['Racha más larga', `${num(r.racha.dias)} días seguidos`]);
  if (r.diaRecord) sueltos.push(['Su día récord', `${fechaDia(r.diaRecord.dia)}: ${minutos(r.diaRecord.ms / 60000)}`]);
  if (r.maraton) sueltos.push(['Sesión más larga', `${horas(r.maraton.ms)} (${num(r.maraton.n)} canciones)`]);
  if (r.bucle && r.bucle.veces > 2) sueltos.push(['En bucle', `${g.canciones[r.bucle.c]}: ${num(r.bucle.veces)} veces seguidas`]);
  sueltos.push(['Saltadas', `${r.entradas ? Math.round((r.saltadas / r.entradas) * 100) : 0} %`]);
  vista.innerHTML = `${cabecera(nombreDe(u), sub)}${ficha}
    ${htmlPestanas('admin', PESTANAS_FICHA, 'Qué parte de su ficha', true)}
    <div class="stats" data-pest="resumen">${stat('Escuchado', horas(r.ms))}${stat('Reproducciones', num(r.reproducciones))}${stat('Canciones', num(r.canciones))}${stat('Artistas', num(r.artistas))}</div>
    <div class="stats" data-pest="resumen">${stat('Desde', fecha(r.desde))}${stat('Hasta', fecha(r.hasta))}${stat('Del diario', num(p.diario.length))}${stat('Descarga de datos', p.historial ? `${num(p.historial.t.length)} esc.` : 'No')}</div>
    <section class="card" data-pest="resumen"><div class="sec-head"><div><h2>Sus últimos 30 días</h2><p>${minutos(dias.reduce((a, b) => a + b, 0))} en total.</p></div></div>
      <figure class="chart"><div class="columnas" id="adm-dias"></div><figcaption>Minutos de cada día.</figcaption></figure></section>
    <div class="two" data-pest="gustos">
      <section class="card"><div class="sec-head"><div><h2>Sus artistas</h2><p>Los 10 con más minutos.</p></div></div>
        ${barras(r.topArtistas.slice(0, 10).map((x) => ({ nombre: g.artistas[x.a], valor: x.ms / 60000 })), (n) => minutos(n))}</section>
      <section class="card"><div class="sec-head"><div><h2>Sus canciones</h2><p>Las 10 que más ha puesto.</p></div></div>
        ${barras(r.topCanciones.slice(0, 10).map((x) => ({ nombre: `${g.canciones[x.c]} · ${artista(x.c)}`, valor: x.veces })), (n) => `${num(n)} veces`)}</section>
    </div>
    ${r.periodos.length > 1 ? `<section class="card" data-pest="cuando"><div class="sec-head"><div><h2>Por ${unidad}</h2><p>Minutos de cada ${unidad}.</p></div></div>
      <figure class="chart"><div class="columnas" id="adm-per"></div>${tabla(`Minutos por ${unidad}`, [unidad, 'Minutos'], r.periodos.map((x) => [nombrePeriodo(x.clave), num(x.ms / 60000)]))}</figure></section>` : ''}
    <div class="two" data-pest="cuando">
      <section class="card"><div class="sec-head"><div><h2>Cuándo escucha</h2><p>Minutos por día de la semana y hora.</p></div></div>
        <figure class="chart calor"><div id="adm-calor"></div>${leyendaCalor()}</figure></section>
      <section class="card"><div class="sec-head"><div><h2>Datos sueltos</h2><p>Lo que cuenta su historial.</p></div></div>
        <ul class="mini-stats">${sueltos.map(([l, v]) => `<li><span>${esc(l)}</span><b>${esc(v)}</b></li>`).join('')}</ul></section>
    </div>
    <section class="card" data-pest="ultimas"><div class="sec-head"><div><h2>Lo último que ha escuchado</h2><p>Sus 20 últimas escuchas guardadas.</p></div></div>
      <ol class="setlist adm-rec">${ultimas.map((i, k) => `<li><span class="n">${k + 1}</span><div><b>${esc(g.canciones[g.c[i]])}</b><span class="meta"><span>${esc(artista(g.c[i]))}</span></span></div><span class="d">${fechaHora(g.t[i] * 1000)}</span></li>`).join('')}</ol>
    </section>
    ${htmlSiguiente()}`;
  activarPestanas(vista, 'admin', PESTANAS_FICHA);
  columnasDias(vista.querySelector<HTMLElement>('#adm-dias')!, dias, 'Minutos de cada día, últimos 30 días');
  const per = vista.querySelector<HTMLElement>('#adm-per');
  if (per) {
    const n = r.periodos.length, max = r.periodos.reduce((m, x, i, a) => (x.ms > a[m].ms ? i : m), 0);
    columnas(per, r.periodos.map((x) => ({ valor: x.ms / 60000, tip: `${minutos(x.ms / 60000)}|${nombrePeriodo(x.clave)}` })), {
      alto: 170, titulo: `Minutos por ${unidad}`, etiqueta: (i) => (n <= 12 || i % Math.ceil(n / 8) === 0 || i === n - 1 ? nombrePeriodo(r.periodos[i].clave) : ''),
      cifras: new Set([max]), formato: num, ...COLS,
    });
  }
  mapaDeCalor(vista.querySelector<HTMLElement>('#adm-calor')!, calor, 'Minutos por día de la semana y hora');
}
