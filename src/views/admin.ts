// Panel de administración (#admin): quién usa la nube de Escuchas y, al pinchar en alguien (#admin/<hash>), sus cifras.
// No sale en la barra: se llega escribiendo la dirección. El servidor (api/admin.ts) solo contesta a las cuentas de
// Spotify de ADMIN_IDS; a las demás les dice su id, y aquí se enseña para poder darla de alta.
import { getAccessToken } from '../auth';
import { conDiario } from '../diario';
import { barras, num } from '../graficos';
import { preparar, resumir } from '../history';
import { desempaquetar, URL_ADMIN, type Paquete } from '../nube';
import { esc } from '../ui';
import { foto, FUERA } from './piezas';

interface Perfil { id: string; nombre: string; foto: string; pais: string; plan: string; alta: number; visto: number }
interface Usuario { hash: string; tam: number; subido: number; perfil: Perfil | null }

let turno = 0;
/** La lista y los ficheros ya bajados, para ir y volver sin pedirlos otra vez. */
let lista: Usuario[] | null = null;
const paquetes = new Map<string, Paquete | null>();

class NoAdmin extends Error { constructor(readonly tuId: string) { super('No admin'); } }

async function pedir(u?: string): Promise<Response> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sin sesión');
  const r = await fetch(u ? `${URL_ADMIN}?u=${u}` : URL_ADMIN, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 403) throw new NoAdmin(((await r.json().catch(() => ({}))) as { tuId?: string }).tuId ?? '');
  if (!r.ok) throw new Error(`La nube contesta ${r.status}`);
  return r;
}

const cabecera = (titulo: string, sub: string) =>
  `<div class="title-row"><div class="title-txt"><h1>${esc(titulo)}</h1><p class="sub">${sub}</p></div></div>`;
const cargando = () => '<section class="card" aria-busy="true"><p class="sub">Cargando…</p></section>';
const fecha = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const fechaHora = (ms: number) => new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const tam = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const horas = (ms: number) => `${num(ms / 3_600_000)} h`;
const stat = (l: string, v: string) => `<div class="stat"><span class="l">${esc(l)}</span><span class="v">${esc(v)}</span></div>`;
const nombreDe = (u: Usuario) => u.perfil?.nombre || `Sin nombre aún (${u.hash.slice(0, 8)})`;
const fotoDe = (u: Usuario, css: number) => foto(u.perfil?.foto ? [{ url: u.perfil.foto, width: css, height: css }] : undefined, css, { icono: 'mic' });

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
    if (!sub) { pintarLista(vista, us); return; }
    const u = us.find((x) => x.hash === sub);
    if (!u) { location.hash = '#admin'; return; }
    void pintarUsuario(vista, u, vigente).catch(fallo);
  }, fallo);
}

function pintarLista(vista: HTMLElement, us: Usuario[]) {
  const conNombre = us.filter((u) => u.perfil).length;
  const total = us.reduce((s, u) => s + u.tam, 0);
  const activos = us.filter((u) => Date.now() - u.subido < 7 * 864e5).length;
  vista.innerHTML = `${cabecera('Administración', 'La gente que guarda su historial en la nube de Escuchas.')}
    <div class="stats">${stat('Usuarios', num(us.length))}${stat('Activos esta semana', num(activos))}${stat('Con nombre', num(conNombre))}${stat('Espacio usado', tam(total))}</div>
    <section class="card" aria-labelledby="adm-h">
      <div class="sec-head"><div><h2 id="adm-h">Usuarios</h2><p>De la última sincronización a la más antigua. Los «sin nombre» aparecen con el suyo la próxima vez que abran la app.</p></div>
        <button class="more" type="button" id="adm-rec">Recargar</button></div>
      ${us.length ? `<ol class="setlist adm-lista">${us.map((u, i) => `<li><span class="n">${i + 1}</span>${fotoDe(u, 48)}<div><b><a href="#admin/${u.hash}">${esc(nombreDe(u))}</a></b><span class="meta"><span>${
        u.perfil ? `${esc(u.perfil.id)}${u.perfil.pais ? ` · ${esc(u.perfil.pais)}` : ''}${u.perfil.plan ? ` · ${esc(u.perfil.plan)}` : ''} · desde el ${fecha(u.perfil.alta)}` : 'Aún sin ficha'
      }</span></span></div><span class="d">${fechaHora(u.subido)} · ${tam(u.tam)}</span></li>`).join('')}</ol>` : '<p class="vacio">Todavía no hay nadie en la nube.</p>'}
    </section>`;
  vista.querySelector('#adm-rec')?.addEventListener('click', () => { lista = null; paquetes.clear(); pintarAdmin(vista, ''); });
}

async function pintarUsuario(vista: HTMLElement, u: Usuario, vigente: () => boolean) {
  vista.innerHTML = `${cabecera(nombreDe(u), '<a href="#admin">← Todos los usuarios</a>')}${cargando()}`;
  let p = paquetes.get(u.hash);
  if (p === undefined) {
    p = await desempaquetar(await (await pedir(u.hash)).blob()).catch(() => null);
    paquetes.set(u.hash, p);
  }
  if (!vigente()) return;
  const ficha = `<section class="card adm-ficha">${fotoDe(u, 96)}<p>${
    u.perfil ? `<a href="https://open.spotify.com/user/${encodeURIComponent(u.perfil.id)}" ${FUERA}>${esc(u.perfil.id)}</a>${u.perfil.pais ? ` · ${esc(u.perfil.pais)}` : ''}${u.perfil.plan ? ` · ${esc(u.perfil.plan)}` : ''}<br>Usa la nube desde el ${fecha(u.perfil.alta)}` : 'Aún sin ficha: saldrá su nombre la próxima vez que abra la app'
  }<br>Última sincronización: ${fechaHora(u.subido)} · ${tam(u.tam)}</p></section>`;
  const sub = '<a href="#admin">← Todos los usuarios</a>';
  if (!p) { vista.innerHTML = `${cabecera(nombreDe(u), sub)}${ficha}<section class="card"><p>No se ha podido leer su fichero.</p></section>`; return; }
  const { g } = conDiario(p.historial, p.diario);
  if (!g || !g.t.length) { vista.innerHTML = `${cabecera(nombreDe(u), sub)}${ficha}<section class="card"><p>Su nube está vacía.</p></section>`; return; }
  const h = preparar(g), r = resumir(h, null);
  const artista = (c: number) => g.artistas[g.artistaDe[c]];
  const ultimas = [...g.t.keys()].slice(-20).reverse();
  vista.innerHTML = `${cabecera(nombreDe(u), sub)}${ficha}
    <div class="stats">${stat('Escuchado', horas(r.ms))}${stat('Reproducciones', num(r.reproducciones))}${stat('Canciones', num(r.canciones))}${stat('Artistas', num(r.artistas))}</div>
    <div class="stats">${stat('Desde', fecha(r.desde))}${stat('Hasta', fecha(r.hasta))}${stat('Del diario', num(p.diario.length))}${stat('Descarga de datos', p.historial ? `${num(p.historial.t.length)} esc.` : 'No')}</div>
    <div class="two">
      <section class="card"><div class="sec-head"><div><h2>Sus artistas</h2><p>Los 10 con más minutos.</p></div></div>
        ${barras(r.topArtistas.slice(0, 10).map((x) => ({ nombre: g.artistas[x.a], valor: x.ms / 60000 })), (n) => `${num(n)} min`)}</section>
      <section class="card"><div class="sec-head"><div><h2>Sus canciones</h2><p>Las 10 que más ha puesto.</p></div></div>
        ${barras(r.topCanciones.slice(0, 10).map((x) => ({ nombre: `${g.canciones[x.c]} · ${artista(x.c)}`, valor: x.veces })), (n) => `${num(n)} veces`)}</section>
    </div>
    <section class="card"><div class="sec-head"><div><h2>Lo último que ha escuchado</h2><p>Sus 20 últimas escuchas guardadas.</p></div></div>
      <ol class="setlist adm-rec">${ultimas.map((i, k) => `<li><span class="n">${k + 1}</span><div><b>${esc(g.canciones[g.c[i]])}</b><span class="meta"><span>${esc(artista(g.c[i]))}</span></span></div><span class="d">${fechaHora(g.t[i] * 1000)}</span></li>`).join('')}</ol>
    </section>`;
}
