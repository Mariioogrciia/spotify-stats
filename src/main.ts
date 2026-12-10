import '@fontsource-variable/big-shoulders-display';
import './css/base.css';
import './css/sonando.css';
import './css/panel.css';
import './css/app.css';
import { ApiError, getMe } from './api';
import { getAccessToken, handleRedirect, hasClientId, haySesion, login, logout, SinConexion } from './auth';
import { ajustarTextos } from './fit';
import { colorDeBarra, seguirAlSistema } from './paleta';
import { marcarPestana, pintarShell, quitarShell } from './shell';
import { montarSonando, pararSonando } from './sonando';
import { clearCache, state, TABS, type Tab } from './store';
import { ocultarTip } from './graficos';
import { pintarArtistas } from './views/artistas';
import { pintarCanciones } from './views/canciones';
import { pintarEntrar } from './views/entrar';
import { pintarHistorial } from './views/historial';
import { pintarInicio } from './views/inicio';
import { pintarRecientes } from './views/recientes';

const app = document.querySelector<HTMLDivElement>('#app')!;
let vista: HTMLElement | null = null;

function leerHash(): Tab {
  const h = location.hash.slice(1);
  return TABS.some(([id]) => id === h) ? (h as Tab) : 'inicio';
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
  else pintarHistorial(vista);
  const nombre = TABS.find(([id]) => id === tab)![1];
  document.title = tab === 'inicio' ? 'Escuchas' : `${nombre} · Escuchas`;
  if (enfocar) vista.focus({ preventScroll: true });
  ajustarTextos(vista);
}

async function arrancar() {
  state.tab = leerHash();
  try {
    await handleRedirect();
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
}

addEventListener('hashchange', () => {
  const tab = leerHash();
  if (tab === state.tab && location.hash) return;
  state.tab = tab;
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
colorDeBarra();
void arrancar();
