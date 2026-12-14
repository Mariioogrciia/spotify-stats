// Panel de administración (#admin): quién usa la nube de Escuchas y, al pinchar en alguien (#admin/<hash>), sus cifras.
// Se llega desde el menú de tu cuenta (solo sale si la nube dice que eres admin) o escribiendo la dirección. El servidor
// (api/admin.ts) solo contesta a las cuentas de Spotify de ADMIN_IDS; a las demás les dice su id, y aquí se enseña.
import { getAccessToken } from '../auth';
import { conDiario } from '../diario';
import { barras, columnas, DIAS, leyendaCalor, mapaDeCalor, minutos, num, tabla } from '../graficos';
import { preparar, resumir, type Historial, type Resumen } from '../history';
import { desempaquetar, URL_ADMIN, type Paquete } from '../nube';
import { esc } from '../ui';
import { foto, FUERA } from './piezas';

interface Perfil { id: string; nombre: string; foto: string; pais: string; plan: string; alta: number; visto: number; abierto?: number }
interface Fondo { alta: number; visto: number; total: number; caducada: boolean }
interface Usuario { hash: string; tam: number; subido: number; perfil: Perfil | null; fondo?: Fondo | null }
/** Lo de cada uno, ya preparado para sacar cifras. */
interface Datos { p: Paquete; h: Historial; r: Resumen }

let turno = 0;
/** La lista y los ficheros ya bajados, para ir y volver sin pedirlos otra vez. */
let lista: Usuario[] | null = null;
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
  const conLista = lista ? Promise.resolve(lista) : pedir().then((r) => r.json() as Promise<{ usuarios: Usuario[] }>).then((d) => (lista = d.usuarios));
  conLista.then((us) => {
    if (!vigente()) return;
    if (!sub) { pintarLista(vista, us, vigente); return; }
    const u = us.find((x) => x.hash === sub);
    if (!u) { location.hash = '#admin'; return; }
    void pintarUsuario(vista, u, vigente).catch(fallo);
  }, fallo);
}

function pintarLista(vista: HTMLElement, us: Usuario[], vigente: () => boolean) {
  const total = us.reduce((s, u) => s + u.tam, 0);
  const semana = us.filter((u) => Date.now() - ultimaVez(u) < 7 * 864e5).length;
  const enFondo = us.filter((u) => u.fondo && !u.fondo.caducada).length;
  vista.innerHTML = `${cabecera('Administración', 'La gente que guarda su historial en la nube de Escuchas.')}
    <div class="stats">${stat('Usuarios', num(us.length))}${stat('Usaron la app esta semana', num(semana))}${stat('Con segundo plano', num(enFondo))}${stat('Espacio usado', tam(total))}</div>
    <section class="card" aria-labelledby="adm-h">
      <div class="sec-head"><div><h2 id="adm-h">Usuarios</h2><p>Sin el segundo plano, la nube de cada uno solo se pone al día cuando abre la app (y Spotify solo da sus 50 últimas canciones). Con él, la nube apunta lo que escucha cada hora aunque no la abra.</p></div>
        <button class="more" type="button" id="adm-rec">Recargar</button></div>
      ${us.length ? `<ol class="setlist adm-lista">${us.map((u, i) => `<li><span class="n">${i + 1}</span>${fotoDe(u, 48)}<div><b><a href="#admin/${u.hash}">${esc(nombreDe(u))}</a></b><span class="meta"><span>${
        u.perfil ? `${esc(u.perfil.id)} · desde el ${fecha(u.perfil.alta)}` : 'Aún sin ficha'} · ${esc(segundoPlano(u))}</span></span></div><span class="d">${
        ultimaVez(u) ? `Usó la app ${hace(ultimaVez(u))}<br>` : ''}Nube: ${fechaHora(u.subido)} · ${tam(u.tam)}</span></li>`).join('')}</ol>` : '<p class="vacio">Todavía no hay nadie en la nube.</p>'}
    </section>
    <section class="card" id="adm-todos" aria-busy="true"><div class="sec-head"><div><h2>Todos juntos</h2><p>Lo que ha escuchado toda tu gente.</p></div></div><p class="sub">Cargando a todos…</p></section>`;
  vista.querySelector('#adm-rec')?.addEventListener('click', () => { lista = null; datos.clear(); pintarAdmin(vista, ''); });
  void Promise.all(us.map(cargar)).then((ds) => { if (vigente()) pintarTodos(vista.querySelector<HTMLElement>('#adm-todos')!, us, ds); }, () => {});
}

/** Las gráficas de todos: minutos de cada persona, día a día y los artistas que más suenan entre todos. */
function pintarTodos(el: HTMLElement, us: Usuario[], ds: (Datos | null)[]) {
  el.removeAttribute('aria-busy');
  const conDatos = us.map((u, i) => ({ u, d: ds[i] })).filter((x): x is { u: Usuario; d: Datos } => !!x.d);
  if (!conDatos.length) { el.innerHTML = '<div class="sec-head"><div><h2>Todos juntos</h2></div></div><p class="vacio">Nadie tiene escuchas aún.</p>'; return; }
  const semana = conDatos.map(({ u, d }) => ({ nombre: nombreDe(u), valor: porDia(d.h, 7).reduce((a, b) => a + b, 0), img: u.perfil?.foto ?? '' }))
    .sort((a, b) => b.valor - a.valor);
  const dias = new Array<number>(30).fill(0);
  for (const { d } of conDatos) porDia(d.h, 30).forEach((v, i) => { dias[i] += v; });
  // Artistas de los últimos 30 días, sumando a todos, y cuántas personas los escuchan.
  const desde = hoy() - 29, art = new Map<string, { ms: number; gente: Set<string> }>();
  for (const { u, d } of conDatos) {
    const { g } = d.h;
    for (let i = g.t.length - 1; i >= 0 && d.h.dia[i] >= desde; i--) {
      const a = g.artistas[g.artistaDe[g.c[i]]];
      const x = art.get(a) ?? { ms: 0, gente: new Set<string>() };
      x.ms += g.ms[i]; x.gente.add(u.hash); art.set(a, x);
    }
  }
  const topArt = [...art].sort((a, b) => b[1].ms - a[1].ms).slice(0, 10);
  el.innerHTML = `<div class="sec-head"><div><h2>Todos juntos</h2><p>Lo que ha escuchado toda tu gente.</p></div></div>
    <div class="two adm-graf">
      <figure class="chart"><figcaption>Minutos de cada uno en los últimos 7 días.</figcaption>${barras(semana, (n) => minutos(n))}</figure>
      <figure class="chart"><figcaption>Los artistas que más suenan entre todos (30 días).</figcaption>${
        topArt.length ? barras(topArt.map(([a, x]) => ({ nombre: x.gente.size > 1 ? `${a} · ${x.gente.size} personas` : a, valor: x.ms / 60000 })), (n) => minutos(n)) : '<p class="vacio">Nada en 30 días.</p>'}</figure>
    </div>
    <figure class="chart"><div class="columnas" id="adm-dias"></div><figcaption>Minutos de todos juntos, día a día (30 días).</figcaption>
      ${tabla('Minutos de todos, día a día', ['Día', 'Minutos'], dias.map((v, i) => [fechaDia(hoy() - 29 + i), num(v)]))}</figure>`;
  columnasDias(el.querySelector<HTMLElement>('#adm-dias')!, dias, 'Minutos de todos, día a día');
}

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
    <div class="stats">${stat('Escuchado', horas(r.ms))}${stat('Reproducciones', num(r.reproducciones))}${stat('Canciones', num(r.canciones))}${stat('Artistas', num(r.artistas))}</div>
    <div class="stats">${stat('Desde', fecha(r.desde))}${stat('Hasta', fecha(r.hasta))}${stat('Del diario', num(p.diario.length))}${stat('Descarga de datos', p.historial ? `${num(p.historial.t.length)} esc.` : 'No')}</div>
    <section class="card"><div class="sec-head"><div><h2>Sus últimos 30 días</h2><p>${minutos(dias.reduce((a, b) => a + b, 0))} en total.</p></div></div>
      <figure class="chart"><div class="columnas" id="adm-dias"></div><figcaption>Minutos de cada día.</figcaption></figure></section>
    <div class="two">
      <section class="card"><div class="sec-head"><div><h2>Sus artistas</h2><p>Los 10 con más minutos.</p></div></div>
        ${barras(r.topArtistas.slice(0, 10).map((x) => ({ nombre: g.artistas[x.a], valor: x.ms / 60000 })), (n) => minutos(n))}</section>
      <section class="card"><div class="sec-head"><div><h2>Sus canciones</h2><p>Las 10 que más ha puesto.</p></div></div>
        ${barras(r.topCanciones.slice(0, 10).map((x) => ({ nombre: `${g.canciones[x.c]} · ${artista(x.c)}`, valor: x.veces })), (n) => `${num(n)} veces`)}</section>
    </div>
    ${r.periodos.length > 1 ? `<section class="card"><div class="sec-head"><div><h2>Por ${unidad}</h2><p>Minutos de cada ${unidad}.</p></div></div>
      <figure class="chart"><div class="columnas" id="adm-per"></div>${tabla(`Minutos por ${unidad}`, [unidad, 'Minutos'], r.periodos.map((x) => [nombrePeriodo(x.clave), num(x.ms / 60000)]))}</figure></section>` : ''}
    <div class="two">
      <section class="card"><div class="sec-head"><div><h2>Cuándo escucha</h2><p>Minutos por día de la semana y hora.</p></div></div>
        <figure class="chart calor"><div id="adm-calor"></div>${leyendaCalor()}</figure></section>
      <section class="card"><div class="sec-head"><div><h2>Datos sueltos</h2><p>Lo que cuenta su historial.</p></div></div>
        <ul class="mini-stats">${sueltos.map(([l, v]) => `<li><span>${esc(l)}</span><b>${esc(v)}</b></li>`).join('')}</ul></section>
    </div>
    <section class="card"><div class="sec-head"><div><h2>Lo último que ha escuchado</h2><p>Sus 20 últimas escuchas guardadas.</p></div></div>
      <ol class="setlist adm-rec">${ultimas.map((i, k) => `<li><span class="n">${k + 1}</span><div><b>${esc(g.canciones[g.c[i]])}</b><span class="meta"><span>${esc(artista(g.c[i]))}</span></span></div><span class="d">${fechaHora(g.t[i] * 1000)}</span></li>`).join('')}</ol>
    </section>`;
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
