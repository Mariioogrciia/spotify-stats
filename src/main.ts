import './style.css';
import { getAccessToken, handleRedirect, hasClientId, login, logout } from './auth';
import { ApiError, getMe } from './api';
import { clearCache, clearTimers, state, type Tab } from './store';
import { esc, icon, img } from './ui';
import { errorBox } from './views/common';
import { clearHistory, renderHistory } from './views/history';
import { renderHome } from './views/home';
import { loginView } from './views/login';
import { renderRecent } from './views/recent';
import { renderArtists, renderTracks } from './views/top';

const NAV: [Tab, string, string][] = [
  ['inicio', 'Inicio', 'home'], ['artistas', 'Artistas', 'mic'], ['canciones', 'Canciones', 'note'],
  ['recientes', 'Recientes', 'clock'], ['historial', 'Historial', 'chart'],
];
const app = document.querySelector<HTMLDivElement>('#app')!;
let shellFor: 'in' | 'out' | null = null;

function shell() {
  const u = state.user;
  const items = state.loggedIn ? NAV : NAV.filter(([id]) => id === 'historial');
  app.innerHTML = `
    <div class="ambient" aria-hidden="true"></div>
    <aside class="side">
      <a class="brand" href="#inicio">${'<span class="brand-mark"><i></i><i></i><i></i></span>'}<span>Escuchas</span></a>
      <nav aria-label="Secciones"><ul>${items.map(([id, label, ic]) =>
        `<li><a href="#${id}" data-nav="${id}">${icon(ic)}<span>${label}</span></a></li>`).join('')}</ul></nav>
      <div class="side-foot">${u ? `
        <div class="me">${img(u.images, 'avatar', 64)}<span class="me-name">${esc(u.display_name ?? u.id)}</span></div>
        <button class="btn-icon" data-action="logout" aria-label="Cerrar sesión" title="Cerrar sesión">${icon('out')}</button>`
        : `<button class="btn-primary small" data-action="go-login">Iniciar sesión</button>`}</div>
    </aside>
    <main class="view" id="view" tabindex="-1"></main>`;
  shellFor = state.loggedIn ? 'in' : 'out';
}

function markNav() {
  app.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach((a) => {
    if (a.dataset.nav === state.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function paint(view: HTMLElement) {
  view.innerHTML = '';
  view.scrollTop = 0;
  window.scrollTo({ top: 0 });
  const run = {
    inicio: () => renderHome(view),
    artistas: () => renderArtists(view),
    canciones: () => renderTracks(view),
    recientes: () => renderRecent(view),
    historial: () => renderHistory(view, render),
  }[state.tab];
  run().catch(handleError);
}

function handleError(e: unknown) {
  if (e instanceof ApiError && e.status === 401) {
    logout(); state.loggedIn = false; state.user = null; render(); return;
  }
  const view = document.querySelector<HTMLElement>('#view');
  if (view) view.innerHTML = errorBox(e);
}

function render() {
  clearTimers();
  if (!state.loggedIn && state.tab !== 'historial') {
    shellFor = null;
    app.innerHTML = loginView(hasClientId());
    return;
  }
  if (shellFor !== (state.loggedIn ? 'in' : 'out') || !document.querySelector('#view')) shell();
  markNav();
  const view = document.querySelector<HTMLElement>('#view')!;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    doc.startViewTransition(() => paint(view));
  } else {
    view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
    paint(view);
  }
}

function readHash(): Tab {
  const h = location.hash.slice(1) as Tab;
  return NAV.some(([id]) => id === h) ? h : 'inicio';
}

window.addEventListener('hashchange', () => { state.tab = readHash(); render(); });

app.addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-range],[data-year],[data-action],[data-tab]');
  if (!t) return;
  if (t.dataset.range) { state.range = t.dataset.range as typeof state.range; render(); }
  else if (t.dataset.year) { state.year = t.dataset.year === 'all' ? 'all' : Number(t.dataset.year); render(); }
  else if (t.dataset.tab) { location.hash = t.dataset.tab; }
  else if (t.dataset.action === 'login') void login();
  else if (t.dataset.action === 'go-login') { location.hash = 'inicio'; }
  else if (t.dataset.action === 'logout') {
    logout(); clearCache(); state.loggedIn = false; state.user = null; location.hash = 'inicio'; render();
  } else if (t.dataset.action === 'clear-history') {
    if (confirm('¿Borrar el historial guardado en este navegador?')) void clearHistory().then(render);
  }
});

async function boot() {
  state.tab = readHash();
  try {
    await handleRedirect();
  } catch (e) {
    app.innerHTML = loginView(hasClientId(), errorBox(e));
    return;
  }
  if (await getAccessToken()) {
    try { state.user = await getMe(); state.loggedIn = true; }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) logout();
      else { app.innerHTML = loginView(hasClientId(), errorBox(e)); return; }
    }
  }
  render();
}

void boot();
