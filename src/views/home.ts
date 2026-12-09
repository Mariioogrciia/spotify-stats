import { getFollowed, getAllPlaylists, getNowPlaying, getSavedCount, getTopArtists, getTopTracks, type Artist } from '../api';
import { accentFrom, setAccent } from '../color';
import { addTimer, once, state } from '../store';
import { animateIn, eq, esc, fmtClock, img, num, pickImage, skeletonBlock, skeletonRows, stat } from '../ui';
import { section } from './common';

function greeting(): string {
  const h = new Date().getHours();
  const hi = h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
  const name = state.user?.display_name?.split(' ')[0];
  return name ? `${hi}, ${esc(name)}` : hi;
}

export async function renderHome(el: HTMLElement) {
  el.innerHTML = `
    <header class="page-head"><div><p class="eyebrow">${new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h1>${greeting()}</h1></div></header>
    <div id="now"></div>
    <div id="lib" class="stats"></div>
    <div class="split">
      <section class="panel"><div class="panel-head"><h2>Tus artistas del mes</h2><a class="more-link" href="#artistas">Ver todos</a></div><div id="ta"></div></section>
      <section class="panel"><div class="panel-head"><h2>Tus canciones del mes</h2><a class="more-link" href="#canciones">Ver todas</a></div><div id="tt"></div></section>
    </div>
    <div class="split">
      <section class="panel" id="genres-wrap"><div class="panel-head"><h2>Tus géneros</h2><span class="muted small">6 meses</span></div><div id="genres"></div></section>
      <section class="panel"><div class="panel-head"><h2>Descubrimientos</h2><span class="muted small">en tu mes, no en tu año</span></div><div id="new"></div></section>
    </div>`;
  const $ = (id: string) => el.querySelector<HTMLElement>(`#${id}`);

  const paintNow = async () => {
    const np = await getNowPlaying();
    const box = $('now');
    if (!box) return;
    if (!np?.item) { box.innerHTML = ''; return; }
    const t = np.item;
    const cover = pickImage(t.album.images, 300);
    setAccent(await accentFrom(pickImage(t.album.images, 64)));
    box.innerHTML = `<a class="now reveal" href="${esc(t.external_urls.spotify)}" target="_blank" rel="noopener">
      <div class="now-bg" style="background-image:url('${esc(cover)}')"></div>
      <img class="now-cover" src="${esc(cover)}" alt="" />
      <div class="now-body">
        <p class="eyebrow">${eq(np.is_playing)} ${np.is_playing ? 'Sonando ahora' : 'En pausa'}</p>
        <div class="now-title">${esc(t.name)}</div>
        <div class="muted">${esc(t.artists.map((a) => a.name).join(', '))} · ${esc(t.album.name)}</div>
        <div class="now-time"><span>${fmtClock(np.progress_ms)}</span>
          <div class="progress"><div style="width:${((np.progress_ms / t.duration_ms) * 100).toFixed(2)}%"></div></div>
          <span>${fmtClock(t.duration_ms)}</span></div>
      </div></a>`;
  };
  void paintNow().catch(() => { const b = $('now'); if (b) b.innerHTML = ''; });
  addTimer(window.setInterval(() => void paintNow().catch(() => {}), 15_000));

  void section($('lib'), skeletonBlock(96), async () => {
    const [saved, playlists, followed] = await Promise.all([
      once('saved', getSavedCount), once('playlists', getAllPlaylists), once('followed', getFollowed),
    ]);
    const mine = playlists.filter((p) => p.owner.id === state.user?.id).length;
    return stat('canciones que te gustan', num(saved?.total ?? 0)) +
      stat('playlists', num(playlists.length), `${mine} creadas por ti`) +
      stat('artistas que sigues', num(followed?.artists.total ?? 0));
  }, animateIn);

  void section($('ta'), skeletonRows(5), async () => {
    const top = await once('ta-short_term', () => getTopArtists('short_term'));
    const items = (top?.items ?? []).slice(0, 6);
    if (items[0] && !el.querySelector(".now")) setAccent(await accentFrom(pickImage(items[0].images, 64)));
    return items.length ? `<ol class="circles stagger">${items.map((a, i) => `
      <li class="reveal"><a href="${esc(a.external_urls.spotify)}" target="_blank" rel="noopener">
        ${img(a.images, 'circle-img', 200)}<span class="circle-n">${i + 1}</span><span class="circle-t">${esc(a.name)}</span></a></li>`).join('')}</ol>`
      : '<p class="empty">Escucha un poco más y aquí aparecerán.</p>';
  }, animateIn);

  void section($('tt'), skeletonRows(5), async () => {
    const top = await once('tt-short_term', () => getTopTracks('short_term'));
    const items = (top?.items ?? []).slice(0, 5);
    return items.length ? `<ol class="tracks compact stagger">${items.map((t, i) => `
      <li class="reveal"><span class="t-n">${i + 1}</span>${img(t.album.images, 't-img', 64)}
        <div class="t-main"><a class="t-title" href="${esc(t.external_urls.spotify)}" target="_blank" rel="noopener">${esc(t.name)}</a>
        <div class="t-sub">${esc(t.artists.map((a) => a.name).join(', '))}</div></div></li>`).join('')}</ol>`
      : '<p class="empty">Todavía no hay canciones este mes.</p>';
  }, animateIn);

  void section($('genres'), skeletonRows(3), async () => {
    const top = await once('ta-medium_term', () => getTopArtists('medium_term'));
    const g = genreCounts(top?.items ?? []);
    if (!g.length) { $('genres-wrap')?.remove(); return ''; }
    const max = g[0][1];
    return `<ul class="genres stagger">${g.slice(0, 12).map(([name, n]) =>
      `<li class="reveal" style="--w:${(0.75 + (n / max) * 0.6).toFixed(2)}">${esc(name)}</li>`).join('')}</ul>`;
  }, animateIn);

  void section($('new'), skeletonRows(3), async () => {
    const [short, long] = await Promise.all([
      once('ta-short_term', () => getTopArtists('short_term')),
      once('ta-long_term', () => getTopArtists('long_term')),
    ]);
    const old = new Set((long?.items ?? []).map((a) => a.id));
    const fresh = (short?.items ?? []).filter((a) => !old.has(a.id)).slice(0, 8);
    return fresh.length ? `<div class="chips stagger">${fresh.map((a) =>
      `<a class="chip reveal" href="${esc(a.external_urls.spotify)}" target="_blank" rel="noopener">${img(a.images, 'chip-img', 64)}${esc(a.name)}</a>`).join('')}</div>`
      : '<p class="empty">Eres fiel a los de siempre.</p>';
  }, animateIn);
}

function genreCounts(artists: Artist[]): [string, number][] {
  const m = new Map<string, number>();
  for (const a of artists) for (const g of a.genres ?? []) m.set(g, (m.get(g) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
