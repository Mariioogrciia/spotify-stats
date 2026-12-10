import '@fontsource-variable/big-shoulders-display';
import './css/base.css';
import './css/sonando.css';
import './css/panel.css';
import './css/app.css';
import './css/wrapped.css';
import { ApiError, getMe } from './api';
import { getAccessToken, handleRedirect, hasClientId, haySesion, login, logout, SinConexion } from './auth';
import { apuntarRecientes, seguirApuntando } from './diario';
import { ajustarTextos } from './fit';
import { alVolverDeSpotify, urlDeArranque } from './nativo';
import { colorDeBarra, seguirAlSistema } from './paleta';
import { marcarPestana, pintarShell, quitarShell } from './shell';
import { montarSonando, pararSonando } from './sonando';
import { clearCache, state, TABS, type Tab } from './store';
import { ocultarTip } from './graficos';
import { pintarArtistas } from './views/artistas';
import { pintarBiblioteca } from './views/biblioteca';
import { pintarCanciones } from './views/canciones';
import { pintarCompat } from './views/compat';
import { pintarEntrar } from './views/entrar';
import { pintarHistorial } from './views/historial';
import { pintarInicio } from './views/inicio';
import { pintarRecientes } from './views/recientes';

const app = document.querySelector<HTMLDivElement>('#app')!;
let vista: HTMLElement | null = null;

/** La pestaña y, en la Biblioteca, la playlist abierta (#biblioteca/<id>). */
function leerHash(): { tab: Tab; sub: string } {
  const [h, ...resto] = location.hash.slice(1).split('/');
  // Compatibilidad no es una pestaña de la barra: se llega desde Inicio o con el enlace de un amigo.
  if (h === 'compatibilidad') return { tab: 'compatibilidad', sub: resto.join('/') };
  if (!TABS.some(([id]) => id === h)) return { tab: 'inicio', sub: '' };
  let sub = '';
  try { sub = h === 'biblioteca' ? decodeURIComponent(resto.join('/')) : ''; } catch { sub = ''; }
  return { tab: h as Tab, sub };
}

/** Sin sesión: la portada para entrar, con el aviso de lo que haya pasado. */
function entrar(error?: unknown) {
  pararSonando();
  quitarShell();
  vista = null;
  state.user = null;
  document.title = 'Escuchas';
  // Si la sesión sigue guardada, el fallo fue pasajero: se ofrece volver a probar en vez de entrar otra vez.
  pintarEntrar(app, { conClientId: hasClientId(), error, reintentar: !!error && haySesion() });
  ajustarTextos(app);
}

function salir() {
  logout();
  clearCache();
  entrar();
}

function caducada() {
  logout();
  clearCache();
  entrar(new ApiError(401, 'Sesión caducada'));
}

function pintarVista(enfocar: boolean) {
  if (!vista) return;
  const tab = state.tab;
  marcarPestana(tab);
  window.scrollTo({ top: 0 });
  ocultarTip();
  const con = { alCaducar: caducada };
  if (tab === 'inicio') pintarInicio(vista, con);
  else if (tab === 'artistas') pintarArtistas(vista, con);
  else if (tab === 'canciones') pintarCanciones(vista, con);
  else if (tab === 'recientes') pintarRecientes(vista, con);
  else if (tab === 'biblioteca') pintarBiblioteca(vista, con, state.sub);
  else if (tab === 'compatibilidad') pintarCompat(vista, con, state.sub);
  else pintarHistorial(vista);
  const nombre = TABS.find(([id]) => id === tab)?.[1] ?? 'Compatibilidad';
  document.title = tab === 'inicio' ? 'Escuchas' : `${nombre} · Escuchas`;
  if (enfocar) vista.focus({ preventScroll: true });
  ajustarTextos(vista);
}

/** `vuelta`: en la app, la dirección con la que Spotify devolvió la entrada. */
async function arrancar(vuelta?: string) {
  try {
    await handleRedirect(vuelta ?? (await urlDeArranque()));
    // Tras volver de Spotify, la dirección ya dice a qué pestaña se vuelve.
    ({ tab: state.tab, sub: state.sub } = leerHash());
    const habia = haySesion();
    if (!(await getAccessToken())) { entrar(habia ? new ApiError(401, 'Sesión caducada') : undefined); return; }
    state.user = await getMe();
  } catch (e) {
    // Sin acceso (403) o sesión no válida (401): se borra para poder entrar con otra cuenta.
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) logout();
    entrar(e instanceof SinConexion ? new ApiError(0, 'Sin conexión') : e);
    return;
  }
  const { vista: v, tarjeta, barra } = pintarShell(app, state.user!, { salir });
  vista = v;
  montarSonando(tarjeta, barra, { alCaducar: caducada });
  pintarVista(false);
  // Después de pintar: si la pestaña es Recientes, comparten la misma petición.
  apuntarRecientes();
}

addEventListener('hashchange', () => {
  const { tab, sub } = leerHash();
  if (tab === state.tab && sub === state.sub && location.hash) return;
  state.tab = tab;
  state.sub = sub;
  pintarVista(true);
});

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

seguirAlSistema();
seguirApuntando();
colorDeBarra();
alVolverDeSpotify((url) => void arrancar(url));
void arrancar();
