import './style.css';
import { getAccessToken, handleRedirect, hasClientId, login, logout, redirectUri } from './auth';
import {
  ApiError, getAllPlaylists, getFollowed, getMe, getNowPlaying, getRecent, getSavedCount,
  getTopArtists, getTopTracks, type Artist, type TimeRange, type User,
} from './api';
import { clearPlays, computeStats, loadPlays, parseFiles, savePlays, years, type Play } from './history';
import { bars, esc, fmtDate, fmtDuration, fmtNum, img, rankList, stat, timeAgo } from './ui';

type Tab = 'resumen' | 'artistas' | 'canciones' | 'recientes' | 'historial';
const TABS: [Tab, string][] = [
  ['resumen', 'Resumen'], ['artistas', 'Top artistas'], ['canciones', 'Top canciones'],
  ['recientes', 'Recientes'], ['historial', 'Historial completo'],
];
const RANGES: [TimeRange, string][] = [
  ['short_term', 'Último mes'], ['medium_term', 'Últimos 6 meses'], ['long_term', 'Último año'],
];
const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const state = {
  tab: (location.hash.slice(1) as Tab) || 'resumen',
  range: 'short_term' as TimeRange,
  user: null as User | null,
  loggedIn: false,
  plays: null as Play[] | null,
  year: 'all' as number | 'all',
};
const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key) as Promise<T>;
}

const app = document.querySelector<HTMLDivElement>('#app')!;

function shell(content: string): void {
  const u = state.user;
  app.innerHTML = `
    <header class="top">
      <div class="brand">🎧 Mis stats de Spotify</div>
      ${u ? `<div class="me">${img(u.images, 'avatar')}<span>${esc(u.display_name ?? u.id)}</span>
        <button class="ghost" data-action="logout">Salir</button></div>` : ''}
    </header>
    <nav class="tabs" role="tablist">${TABS.map(([id, label]) =>
      `<button role="tab" aria-selected="${state.tab === id}" data-tab="${id}"
        ${!state.loggedIn && id !== 'historial' ? 'disabled' : ''}>${label}</button>`).join('')}</nav>
    <main id="main">${content}</main>
    <footer>Datos de la Web API de Spotify y de tu descarga de datos. Todo se queda en tu navegador.</footer>`;
}

function loading(): string { return '<p class="muted pulse">Cargando…</p>'; }

function errorBox(e: unknown): string {
  if (e instanceof ApiError && e.status === 403)
    return `<p class="error">Spotify no deja a esta app leer esto (403). Con las reglas del modo desarrollo
      algunos datos están limitados, o tu usuario no está añadido en la app del dashboard.</p>`;
  return `<p class="error">${esc(e instanceof Error ? e.message : e)}</p>`;
}

function rangePicker(): string {
  return `<div class="seg">${RANGES.map(([r, l]) =>
    `<button data-range="${r}" aria-pressed="${state.range === r}">${l}</button>`).join('')}</div>`;
}

// ---------------- Pestañas ----------------

async function renderResumen(el: HTMLElement) {
  el.innerHTML = `<section id="now"></section><section id="lib" class="stats"></section>
    <div class="grid2"><section id="ta"></section><section id="tt"></section></div>
    <div class="grid2"><section id="genres"></section><section id="new"></section></div>`;
  const part = async (id: string, fn: () => Promise<string>) => {
    const box = el.querySelector<HTMLElement>(`#${id}`)!;
    box.innerHTML = loading();
    try { box.innerHTML = await fn(); } catch (e) { box.innerHTML = errorBox(e); }
  };
  void part('now', async () => {
    const np = await getNowPlaying();
    if (!np?.item) return `<div class="card muted">Ahora mismo no está sonando nada.</div>`;
    const t = np.item;
    return `<div class="card now">${img(t.album.images, 'cover')}<div>
      <div class="eyebrow">${np.is_playing ? '▶ Sonando ahora' : '⏸ En pausa'}</div>
      <div class="big">${esc(t.name)}</div><div class="muted">${esc(t.artists.map((a) => a.name).join(', '))} · ${esc(t.album.name)}</div>
      <div class="progress"><div style="width:${((np.progress_ms / t.duration_ms) * 100).toFixed(1)}%"></div></div></div></div>`;
  });
  void part('lib', async () => {
    const [saved, playlists, followed] = await Promise.all([
      once('saved', getSavedCount), once('playlists', getAllPlaylists), once('followed', getFollowed),
    ]);
    const mine = playlists.filter((p) => p.owner.id === state.user?.id).length;
    return stat('canciones guardadas', fmtNum(saved?.total ?? 0)) +
      stat('playlists', fmtNum(playlists.length), `${mine} creadas por ti`) +
      stat('artistas que sigues', fmtNum(followed?.artists.total ?? 0));
  });
  void part('ta', async () => {
    const top = await once('ta-short_term', () => getTopArtists('short_term'));
    return `<h2>Tus artistas del mes</h2>` + rankList((top?.items ?? []).slice(0, 5).map((a, i, arr) => ({
      title: a.name, href: a.external_urls.spotify, images: a.images ?? [], value: arr.length - i, label: `#${i + 1}`,
    })));
  });
  void part('tt', async () => {
    const top = await once('tt-short_term', () => getTopTracks('short_term'));
    return `<h2>Tus canciones del mes</h2>` + rankList((top?.items ?? []).slice(0, 5).map((t, i, arr) => ({
      title: t.name, sub: t.artists.map((a) => a.name).join(', '), href: t.external_urls.spotify,
      images: t.album.images, value: arr.length - i, label: `#${i + 1}`,
    })));
  });
  void part('genres', async () => {
    const top = await once('ta-medium_term', () => getTopArtists('medium_term'));
    const g = genreCounts(top?.items ?? []);
    if (!g.length) return `<h2>Tus géneros</h2><p class="muted">Spotify no ha mandado géneros para tus artistas.</p>`;
    return `<h2>Tus géneros (6 meses)</h2>` + rankList(g.slice(0, 10).map(([name, n]) => ({
      title: name, value: n, label: `${n} artista${n > 1 ? 's' : ''}`,
    })));
  });
  void part('new', async () => {
    const [short, long] = await Promise.all([
      once('ta-short_term', () => getTopArtists('short_term')),
      once('ta-long_term', () => getTopArtists('long_term')),
    ]);
    const old = new Set((long?.items ?? []).map((a) => a.id));
    const fresh = (short?.items ?? []).filter((a) => !old.has(a.id)).slice(0, 8);
    return `<h2>Descubrimientos recientes</h2><p class="muted small">En tu top del mes pero no en el del año.</p>` +
      (fresh.length ? `<div class="chips">${fresh.map((a) =>
        `<a class="chip" href="${esc(a.external_urls.spotify)}" target="_blank" rel="noopener">${img(a.images, 'chip-img')}${esc(a.name)}</a>`).join('')}</div>`
        : `<p class="muted">Eres fiel a los de siempre 😄</p>`);
  });
}

function genreCounts(artists: Artist[]): [string, number][] {
  const m = new Map<string, number>();
  for (const a of artists) for (const g of a.genres ?? []) m.set(g, (m.get(g) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

async function renderArtistas(el: HTMLElement) {
  el.innerHTML = rangePicker() + loading();
  const top = await once(`ta-${state.range}`, () => getTopArtists(state.range));
  const items = top?.items ?? [];
  el.innerHTML = rangePicker() + `<div class="cards">${items.map((a, i) => `
    <a class="tile" href="${esc(a.external_urls.spotify)}" target="_blank" rel="noopener">
      ${img(a.images, 'tile-img')}<div class="tile-n">${i + 1}</div>
      <div class="tile-t">${esc(a.name)}</div>
      <div class="tile-s">${esc((a.genres ?? []).slice(0, 2).join(' · '))}</div></a>`).join('')}</div>` +
    (items.length ? '' : '<p class="muted">Todavía no hay datos para este periodo.</p>');
}

async function renderCanciones(el: HTMLElement) {
  el.innerHTML = rangePicker() + loading();
  const top = await once(`tt-${state.range}`, () => getTopTracks(state.range));
  const items = top?.items ?? [];
  const totalMs = items.reduce((s, t) => s + t.duration_ms, 0);
  el.innerHTML = rangePicker() +
    `<p class="muted small">Tus ${items.length} canciones más escuchadas duran ${fmtDuration(totalMs)} seguidas.</p>` +
    rankList(items.map((t, i) => ({
      title: t.name, sub: `${t.artists.map((a) => a.name).join(', ')} · ${t.album.name}`,
      href: t.external_urls.spotify, images: t.album.images, value: items.length - i, label: `#${i + 1}`,
    })));
}

async function renderRecientes(el: HTMLElement) {
  el.innerHTML = loading();
  const rec = await getRecent();
  const items = rec?.items ?? [];
  const ms = items.reduce((s, p) => s + p.track.duration_ms, 0);
  const artists = new Map<string, number>();
  for (const p of items) for (const a of p.track.artists) artists.set(a.name, (artists.get(a.name) ?? 0) + 1);
  const topA = [...artists.entries()].sort((a, b) => b[1] - a[1])[0];
  el.innerHTML = `<div class="stats">
      ${stat('últimas escuchas', String(items.length), 'Spotify solo da las 50 últimas')}
      ${stat('duración', fmtDuration(ms))}
      ${items.length ? stat('desde', timeAgo(items[items.length - 1].played_at)) : ''}
      ${topA ? stat('más repetido', topA[0], `${topA[1]} veces`) : ''}
    </div>
    <ol class="rank plain">${items.map((p) => `<li>${img(p.track.album.images)}
      <div class="rank-main"><div class="rank-t"><a href="${esc(p.track.external_urls.spotify)}" target="_blank" rel="noopener">${esc(p.track.name)}</a></div>
      <div class="rank-s">${esc(p.track.artists.map((a) => a.name).join(', '))}</div></div>
      <span class="rank-v">${timeAgo(p.played_at)}</span></li>`).join('')}</ol>`;
}

async function renderHistorial(el: HTMLElement) {
  if (state.plays === null) state.plays = (await loadPlays().catch(() => undefined)) ?? [];
  const plays = state.plays;
  const upload = `<div class="drop" id="drop">
      <p><strong>Arrastra aquí tus JSON</strong> o <label class="link">elígelos<input type="file" id="files" accept=".json,application/json" multiple hidden /></label></p>
      <p class="muted small">Pídelos en spotify.com → Cuenta → Privacidad → «Descargar tus datos» → <em>Historial de reproducción ampliado</em>
      (tarda unos días). Sube los <code>Streaming_History_Audio_*.json</code>. No salen de tu navegador.</p></div>`;
  if (!plays.length) { el.innerHTML = upload; bindDrop(el); return; }

  const ys = years(plays);
  if (state.year !== 'all' && !ys.includes(state.year)) state.year = 'all';
  const s = computeStats(plays, state.year);
  const hours = s.byHour.map((v) => v);
  const months = state.year === 'all'
    ? aggregateYears(s.byMonth)
    : s.byMonth;
  const monthLabels = months.map((m) => state.year === 'all' ? m.label
    : new Date(m.label + '-01T12:00').toLocaleDateString('es-ES', { month: 'short' }));

  el.innerHTML = `
    <div class="row-between">
      <div class="seg">${(['all', ...ys] as const).map((y) =>
        `<button data-year="${y}" aria-pressed="${state.year === y}">${y === 'all' ? 'Todo' : y}</button>`).join('')}</div>
      <button class="ghost small" data-action="clear-history">Borrar historial</button>
    </div>
    <p class="muted small">Del ${fmtDate(s.from)} al ${fmtDate(s.to)}.</p>
    <div class="stats">
      ${stat('escuchado en total', fmtDuration(s.totalMs), `${fmtNum(Math.round(s.totalMs / 60000))} minutos`)}
      ${stat('música', fmtDuration(s.musicMs))}
      ${s.podcastMs ? stat('podcasts', fmtDuration(s.podcastMs)) : ''}
      ${stat('reproducciones (+30 s)', fmtNum(s.plays))}
      ${stat('canciones distintas', fmtNum(s.uniqueTracks))}
      ${stat('artistas distintos', fmtNum(s.uniqueArtists))}
      ${stat('días escuchando', fmtNum(s.activeDays), `racha máx.: ${s.longestStreak} días`)}
      ${stat('canciones saltadas', `${Math.round(s.skipRate * 100)} %`)}
      ${s.bestDay ? stat('tu día más intenso', fmtDate(s.bestDay.date + 'T12:00'), fmtDuration(s.bestDay.ms)) : ''}
    </div>
    <div class="grid2">
      ${bars(hours, hours.map((_, i) => String(i)), fmtDuration, 'Por hora del día')}
      ${bars(s.byWeekday, WEEKDAYS, fmtDuration, 'Por día de la semana')}
    </div>
    ${bars(months.map((m) => m.ms), monthLabels, fmtDuration, state.year === 'all' ? 'Por año' : 'Por mes')}
    <div class="grid2">
      <section><h2>Top artistas</h2>${rankList(s.topArtists.slice(0, 25).map((r) => ({
        title: r.name, value: r.ms, label: fmtDuration(r.ms) })))}</section>
      <section><h2>Top canciones</h2>${rankList(s.topTracks.slice(0, 25).map((r) => ({
        title: r.name, sub: r.sub, value: r.plays, label: `${fmtNum(r.plays)} veces` })))}</section>
    </div>
    <div class="grid2">
      <section><h2>Top álbumes</h2>${s.topAlbums.length ? rankList(s.topAlbums.slice(0, 15).map((r) => ({
        title: r.name, sub: r.sub, value: r.ms, label: fmtDuration(r.ms) }))) : '<p class="muted">Sin datos de álbum.</p>'}</section>
      ${s.topPodcasts.length ? `<section><h2>Top podcasts</h2>${rankList(s.topPodcasts.slice(0, 15).map((r) => ({
        title: r.name, value: r.ms, label: fmtDuration(r.ms) })))}</section>` : ''}
    </div>
    <details class="more"><summary>Añadir más ficheros</summary>${upload}</details>`;
  bindDrop(el);
}

function aggregateYears(byMonth: { label: string; ms: number }[]) {
  const m = new Map<string, number>();
  for (const x of byMonth) { const y = x.label.slice(0, 4); m.set(y, (m.get(y) ?? 0) + x.ms); }
  return [...m.entries()].map(([label, ms]) => ({ label, ms }));
}

function bindDrop(el: HTMLElement) {
  const drop = el.querySelector<HTMLElement>('#drop');
  const input = el.querySelector<HTMLInputElement>('#files');
  if (!drop || !input) return;
  const take = async (list: FileList | null) => {
    if (!list?.length) return;
    drop.innerHTML = '<p class="pulse">Leyendo tu historial…</p>';
    const { plays, ignored } = await parseFiles([...list]);
    if (!plays.length) { drop.innerHTML = `<p class="error">No he encontrado reproducciones en esos ficheros.</p>`; return; }
    const merged = await parseFilesMerge(state.plays ?? [], plays);
    state.plays = merged;
    await savePlays(merged).catch(() => { /* si no cabe, al menos se ve en esta sesión */ });
    if (ignored.length) console.info('Ignorados:', ignored);
    render();
  };
  input.addEventListener('change', () => void take(input.files));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); void take(e.dataTransfer?.files ?? null); });
}

async function parseFilesMerge(a: Play[], b: Play[]): Promise<Play[]> {
  const seen = new Set(a.map((p) => `${p.t}|${p.track}|${p.ms}`));
  return [...a, ...b.filter((p) => !seen.has(`${p.t}|${p.track}|${p.ms}`))].sort((x, y) => x.t - y.t);
}

// ---------------- Pantallas sin sesión ----------------

function setupScreen(): string {
  return `<div class="hero"><h1>Falta configurar la app</h1>
    <ol class="steps">
      <li>Entra en <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> y crea una app (marca «Web API»).</li>
      <li>En <em>Redirect URIs</em> añade exactamente: <code>${esc(redirectUri())}</code></li>
      <li>Copia el <em>Client ID</em> en un fichero <code>.env.local</code>: <code>VITE_SPOTIFY_CLIENT_ID=…</code> y reinicia <code>npm run dev</code>.</li>
    </ol>
    <p class="muted">Mientras, puedes usar la pestaña «Historial completo», que no necesita iniciar sesión.</p></div>`;
}

function loginScreen(): string {
  return `<div class="hero"><h1>Tu Wrapped, cuando tú quieras</h1>
    <p class="muted">Tus artistas y canciones top del último mes, de los últimos 6 meses y del último año, lo último que escuchaste
    y, si subes tu historial, los minutos totales de toda tu vida en Spotify.</p>
    <button class="primary" data-action="login">Entrar con Spotify</button>
    <p class="muted small">Inicio de sesión seguro (PKCE): ni contraseña ni servidor, todo se queda en tu navegador.</p></div>`;
}

// ---------------- Render y eventos ----------------

async function render() {
  if (!state.loggedIn && state.tab !== 'historial') {
    shell(hasClientId() ? loginScreen() : setupScreen());
    return;
  }
  shell('');
  const main = document.querySelector<HTMLElement>('#main')!;
  try {
    if (state.tab === 'resumen') await renderResumen(main);
    else if (state.tab === 'artistas') await renderArtistas(main);
    else if (state.tab === 'canciones') await renderCanciones(main);
    else if (state.tab === 'recientes') await renderRecientes(main);
    else await renderHistorial(main);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { logout(); state.loggedIn = false; state.user = null; return render(); }
    main.innerHTML = errorBox(e);
  }
}

app.addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-tab],[data-range],[data-year],[data-action]');
  if (!t) return;
  if (t.dataset.tab) { state.tab = t.dataset.tab as Tab; history.replaceState(null, '', `#${state.tab}`); }
  else if (t.dataset.range) state.range = t.dataset.range as TimeRange;
  else if (t.dataset.year) state.year = t.dataset.year === 'all' ? 'all' : Number(t.dataset.year);
  else if (t.dataset.action === 'login') { void login(); return; }
  else if (t.dataset.action === 'logout') { logout(); cache.clear(); state.loggedIn = false; state.user = null; }
  else if (t.dataset.action === 'clear-history') {
    if (!confirm('¿Borrar el historial guardado en este navegador?')) return;
    void clearPlays(); state.plays = [];
  }
  void render();
});

async function boot() {
  if (!TABS.some(([id]) => id === state.tab)) state.tab = 'resumen';
  try {
    await handleRedirect();
  } catch (e) {
    shell(errorBox(e) + loginScreen());
    return;
  }
  if (await getAccessToken()) {
    try { state.user = await getMe(); state.loggedIn = true; }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) logout();
      else { shell(errorBox(e) + loginScreen()); return; }
    }
  }
  await render();
}

void boot();
