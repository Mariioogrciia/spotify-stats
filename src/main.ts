import { elegirPestana } from './pestanas';
import '@fontsource-variable/big-shoulders-display';
import '@fontsource-variable/inter';
import './css/base.css';
import './css/sonando.css';
import './css/panel.css';
import './css/app.css';
import './css/wrapped.css';
import './css/amigos.css';
import './css/ideas.css';
import './css/ancho.css';
import './css/bordes.css';
import { ApiError, getMe, soltarFreno, type User } from './api';
import { getAccessToken, handleRedirect, tieneLlaveFondo, hasClientId, haySesion, login, logout, SinConexion } from './auth';
import { apuntarRecientes, seguirApuntando } from './diario';
import { ajustarTextos } from './fit';
import { marca } from './logo';
import { alVolverDeSpotify, esNativa, urlDeArranque } from './nativo';
import { sincronizar, sincronizarLuego } from './nube';
import { activarSolo, entregarLlave } from './fondo';
import { colorDeBarra, seguirAlSistema } from './paleta';
import { marcarPestana, pintarShell, quitarShell } from './shell';
import { montarSonando, pararSonando } from './sonando';
import { plegarAlBajar } from './plegar';
import { conFlip } from './flip';
import { seguirTops } from './frescos';
import { clearCache, state, TABS, type Tab } from './store';
import { ocultarTip } from './graficos';
import { pintarAdmin, soyAdmin } from './views/admin';
import { pintarArtistas } from './views/artistas';
import { pintarBiblioteca } from './views/biblioteca';
import { pintarCanciones } from './views/canciones';
import { miTarjeta, pintarCompat } from './views/compat';
import { pintarAmigos } from './views/amigos';
import { subirTarjeta, tocaSubir } from './amigos';
import { pintarClave } from './views/clave';
import { pintarEntrar } from './views/entrar';
import { pintarHistorial } from './views/historial';
import { pieAutor } from './autor';
import { pintarInicio } from './views/inicio';
import { pintarRecientes } from './views/recientes';

const app = document.querySelector<HTMLDivElement>('#app')!;
let vista: HTMLElement | null = null;

/** La pestaña y, en la Biblioteca, la playlist abierta (#biblioteca/<id>). */
function leerHash(): { tab: Tab; sub: string } {
  const [h, ...resto] = location.hash.slice(1).split('/');
  // Compatibilidad no es una pestaña de la barra: se llega desde Inicio o con el enlace de un amigo.
  if (h === 'compatibilidad') return { tab: 'compatibilidad', sub: resto.join('/') };
  // El enlace de amigo de otro (#amigo/<código>): se abre en Amigos, que pregunta si quieres añadirle.
  if (h === 'amigo') return { tab: 'amigos', sub: (resto[0] ?? '').toLowerCase() };
  // El panel de administración tampoco: solo se llega escribiendo #admin (y solo deja entrar a quien está en ADMIN_IDS).
  if (h === 'admin') return { tab: 'admin', sub: resto.join('/') };
  if (!TABS.some(([id]) => id === h)) return { tab: 'inicio', sub: '' };
  let sub = '';
  try { sub = h === 'biblioteca' ? decodeURIComponent(resto.join('/')) : ''; } catch { sub = ''; }
  // #historial/comparar, #canciones/olvidadas… (cualquier pestaña de dentro de una página): se abre en esa pestaña.
  if (h !== 'biblioteca' && resto[0]) { elegirPestana(h, resto[0]); sub = resto[0]; }
  return { tab: h as Tab, sub };
}

/** Mientras se arranca (vuelta de Spotify, /me): los cambios de dirección no repintan la portada. */
let arrancando = false;
/** La portada enseña que Spotify ha cortado el grifo: al acabar el plazo se vuelve a arrancar sola. */
let errorDeCuota = false;

/**
 * Sin sesión: la portada para entrar, con el aviso de lo que haya pasado. Con #tu-clave, cómo traer tu propio
 * Client ID; con #historial, el historial con solo tu zip, sin entrar.
 */
function entrar(error?: unknown) {
  errorDeCuota = error instanceof ApiError && error.status === 429 && haySesion();
  pararSonando();
  quitarShell();
  vista = null;
  state.user = null;
  document.title = 'Escuchas';
  const [h, ...resto] = location.hash.slice(1).split('/');
  if (!error && h === 'tu-clave') {
    document.title = 'Tu propia clave · Escuchas';
    pintarClave(app, resto.join('/'), {
      alGuardar: () => {
        // Se vuelve a la portada de la app, no a esta pantalla.
        history.replaceState(null, '', location.pathname + location.search);
        login().catch((err) => entrar(err));
      },
    });
    ajustarTextos(app);
    return;
  }
  if (!error && h === 'historial') { if (resto[0]) elegirPestana(h, resto[0]); soloZip(); return; }
  // Si la sesión sigue guardada, el fallo fue pasajero: se ofrece volver a probar en vez de entrar otra vez.
  pintarEntrar(app, { conClientId: hasClientId(), error, reintentar: !!error && haySesion() });
  ajustarTextos(app);
}

/** El Historial sin cuenta: subes tu zip y ves lo que sale, sin entrar con Spotify (con las portadas de las canciones por el oEmbed de Spotify; los artistas, sin foto). */
function soloZip() {
  app.innerHTML = `
    <header class="top"><a class="brand" href="#">${marca}</a><span class="spacer"></span>
      <a class="btn btn-ink solo-zip-entrar" href="#">ENTRAR CON SPOTIFY</a></header>
    <main><div class="layout solo-zip"><div class="content" id="vista" tabindex="-1"></div>${pieAutor()}</div></main>`;
  state.tab = 'historial';
  state.sub = '';
  document.title = 'Historial · Escuchas';
  const v = app.querySelector<HTMLElement>('#vista')!;
  pintarHistorial(v);
  ajustarTextos(v);
}

function salir() {
  logout();
  try { localStorage.removeItem(CLAVE_YO); } catch { /* nada */ }
  clearCache();
  entrar();
}

function caducada() {
  logout();
  clearCache();
  entrar(new ApiError(401, 'Sesión caducada'));
}

function pintarVista(enfocar: boolean, suave = false) {
  if (!vista) return;
  const tab = state.tab;
  marcarPestana(tab);
  if (!suave) window.scrollTo({ top: 0 });
  // Repintada en directo: sin la entrada animada de cada tarjeta (parpadearía toda la página).
  vista.classList.toggle('quieto', suave);
  ocultarTip();
  const con = { alCaducar: caducada };
  if (tab === 'inicio') pintarInicio(vista, con);
  else if (tab === 'artistas') pintarArtistas(vista, con);
  else if (tab === 'canciones') pintarCanciones(vista, con);
  else if (tab === 'recientes') pintarRecientes(vista, con);
  else if (tab === 'biblioteca') pintarBiblioteca(vista, con, state.sub);
  else if (tab === 'compatibilidad') pintarCompat(vista, con, state.sub);
  else if (tab === 'amigos') pintarAmigos(vista, con, state.sub);
  else if (tab === 'admin') pintarAdmin(vista, state.sub);
  else pintarHistorial(vista);
  const nombre = TABS.find(([id]) => id === tab)?.[1] ?? (tab === 'admin' ? 'Administración' : 'Compatibilidad');
  document.title = tab === 'inicio' ? 'Escuchas' : `${nombre} · Escuchas`;
  if (enfocar) vista.focus({ preventScroll: true });
  ajustarTextos(vista);
}

// Quién eres (/me), recordado en este dispositivo: si Spotify ha cortado el grifo (429) al arrancar, se entra igual con
// lo recordado y se ve lo guardado (Historial, la nube); cada sección dice cuándo vuelve lo de Spotify.
const CLAVE_YO = 'ss.yo.v1';
async function yo(): Promise<User> {
  try {
    const u = (await getMe())!;
    try { localStorage.setItem(CLAVE_YO, JSON.stringify(u)); } catch { /* sin sitio */ }
    return u;
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 429)) throw e;
    let u: User | null = null;
    try { u = JSON.parse(localStorage.getItem(CLAVE_YO) ?? 'null') as User | null; } catch { /* nada */ }
    if (!u?.id) throw e;
    return u;
  }
}

/** `vuelta`: en la app, la dirección con la que Spotify devolvió la entrada. */
async function arrancar(vuelta?: string) {
  arrancando = true;
  try {
    await handleRedirect(vuelta ?? (await urlDeArranque()));
    // Tras volver de Spotify, la dirección ya dice a qué pestaña se vuelve.
    ({ tab: state.tab, sub: state.sub } = leerHash());
    const habia = haySesion();
    if (!(await getAccessToken())) { entrar(habia ? new ApiError(401, 'Sesión caducada') : undefined); return; }
    state.user = await yo();
    // La primera vez que entra esta cuenta aquí, se activa solo contar en segundo plano (un rebote por Spotify). En la
    // web la página se va; en la app se abre fuera y esto sigue pintándose detrás.
    if (!tieneLlaveFondo() && (await activarSolo(cuentaNube())) && !esNativa) return;
  } catch (e) {
    // Sin acceso (403) o sesión no válida (401): se borra para poder entrar con otra cuenta.
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) logout();
    entrar(e instanceof SinConexion ? new ApiError(0, 'Sin conexión') : e);
    return;
  } finally {
    arrancando = false;
  }
  const { vista: v, tarjeta, barra } = pintarShell(app, state.user!, { salir });
  vista = v;
  montarSonando(tarjeta, barra, { alCaducar: caducada });
  pintarVista(false);
  // Después de pintar: si la pestaña es Recientes, comparten la misma petición.
  apuntarRecientes();
  conNube();
  // El botón del panel de administración, en el menú de tu cuenta: solo si la nube dice que eres admin.
  soyAdmin(cuentaNube(), (si) => { const a = app.querySelector<HTMLElement>('.cuenta-admin'); if (a) a.hidden = !si; });
  // Con amigos, tu tarjeta de gustos se pone al día en la nube de vez en cuando (si no, se sube al abrir Amigos).
  if (state.tab !== 'amigos' && tocaSubir()) setTimeout(() => { void miTarjeta().then(subirTarjeta).catch(() => {}); }, 20_000);
  // Si se vuelve de dar el permiso del segundo plano, se le entrega a la nube y luego se trae lo que apuntó.
  void entregarLlave().then((ok) => { if (ok) { ultimaNube = -Infinity; conNube(); } });
}

// La nube: al abrir y al volver a la app se trae lo de tus otros dispositivos; lo que se apunta aquí, se sube.
const cuentaNube = () => state.user?.account_id || state.user?.id || '';
let ultimaNube = -Infinity;
function conNube() {
  if (performance.now() - ultimaNube < 60_000) return;
  ultimaNube = performance.now();
  void sincronizar(cuentaNube());
}
addEventListener('diario', (e) => { if ((e as CustomEvent<string>).detail === cuentaNube()) sincronizarLuego(cuentaNube()); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.user) conNube(); });

// Spotify vuelve a dejar preguntar: la portada (si se quedó en el aviso) vuelve a arrancar y la pestaña abierta se
// repinta sin subir arriba.
addEventListener('cuota-libre', () => {
  if (arrancando) return;
  if (!vista) { if (errorDeCuota) void arrancar(); return; }
  const y = scrollY;
  pintarVista(false, true);
  scrollTo({ top: y });
});

addEventListener('hashchange', () => {
  // Sin sesión, la dirección elige entre la portada, «Tu propia clave» y el Historial solo con el zip.
  if (!vista) { if (!arrancando && !state.user) entrar(); return; }
  const { tab, sub } = leerHash();
  if (tab === state.tab && sub === state.sub && location.hash) return;
  state.tab = tab;
  state.sub = sub;
  pintarVista(true);
});

// Cualquier «Volver a probar» (de la portada o de una sección) pregunta de verdad, aunque Spotify hubiera frenado.
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-action="reintentar"]')) soltarFreno();
}, { capture: true });

app.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-action="login"]')) { login().catch((err) => entrar(err)); return; }
  // «Volver a probar» de la portada (las secciones de Inicio llevan el suyo).
  const otra = vista ? null : t.closest<HTMLButtonElement>('[data-action="reintentar"]');
  if (otra) { otra.disabled = true; otra.textContent = 'PROBANDO…'; void arrancar(); }
});

// Los textos que tienen que caber se recalculan al cambiar el ancho y cuando llega la fuente.
let pendiente = 0;
addEventListener('resize', () => {
  cancelAnimationFrame(pendiente);
  pendiente = requestAnimationFrame(() => ajustarTextos());
});
document.fonts.addEventListener('loadingdone', () => ajustarTextos());
addEventListener('lateral', () => requestAnimationFrame(() => ajustarTextos()));

seguirAlSistema();
seguirApuntando();
seguirTops();
plegarAlBajar();
// Tops nuevos de Spotify con la pestaña abierta: se vuelve a pintar sin subir arriba, con lo que se había abierto
// («Ver los 50») otra vez abierto, y cada artista o canción se desliza a su puesto nuevo.
addEventListener('tops', () => {
  if (!vista || !['inicio', 'artistas', 'canciones'].includes(state.tab)) return;
  const v = vista, y = scrollY, abiertos = [...v.querySelectorAll<HTMLButtonElement>('button[id][aria-expanded="true"]')].map((b) => b.id);
  v.style.minHeight = `${v.offsetHeight}px`;
  conFlip(v, () => {
    pintarVista(false, true);
    for (const id of abiertos) {
      const b = v.querySelector<HTMLButtonElement>(`#${id}`);
      if (b && b.getAttribute('aria-expanded') !== 'true') b.click();
    }
    scrollTo({ top: y });
  });
  setTimeout(() => { v.style.minHeight = ''; }, 1500);
});
colorDeBarra();
alVolverDeSpotify((url) => void arrancar(url));
void arrancar();
