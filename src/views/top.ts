import { getTopArtists, getTopTracks } from '../api';
import { accentFrom, setAccent } from '../color';
import { RANGES, once, rangeLabel, state } from '../store';
import { animateIn, esc, fmtClock, fmtDuration, icon, img, pickImage, segmented, skeletonRows } from '../ui';
import { pageHead, section } from './common';

const picker = () => segmented('range', RANGES, state.range);

export async function renderArtists(el: HTMLElement) {
  el.innerHTML = pageHead('Top artistas', 'Quién te ha acompañado', picker()) + '<div id="body"></div>';
  await section(el.querySelector('#body'), skeletonRows(8), async () => {
    const top = await once(`ta-${state.range}`, () => getTopArtists(state.range));
    const items = top?.items ?? [];
    if (!items.length) return `<p class="empty">Aún no hay suficientes escuchas en ${rangeLabel(state.range)}.</p>`;
    setAccent(await accentFrom(pickImage(items[0].images, 64)));
    const [first, ...rest] = items;
    return `
      <a class="hero-card reveal" href="${esc(first.external_urls.spotify)}" target="_blank" rel="noopener">
        ${img(first.images, 'hero-img', 640)}
        <div class="hero-body">
          <p class="eyebrow">Tu nº 1 en ${rangeLabel(state.range)}</p>
          <div class="hero-title">${esc(first.name)}</div>
          ${first.genres?.length ? `<p class="muted">${esc(first.genres.slice(0, 3).join(' · '))}</p>` : ''}
          <span class="open">Abrir en Spotify ${icon('arrow')}</span>
        </div>
      </a>
      <ol class="artist-grid stagger">${rest.map((a, i) => `
        <li class="reveal"><a href="${esc(a.external_urls.spotify)}" target="_blank" rel="noopener">
          ${img(a.images, 'ag-img', 300)}
          <div class="ag-meta"><span class="ag-n">${i + 2}</span><span class="ag-t">${esc(a.name)}</span></div>
          ${a.genres?.length ? `<div class="ag-s">${esc(a.genres[0])}</div>` : ''}
        </a></li>`).join('')}</ol>`;
  }, animateIn);
}

export async function renderTracks(el: HTMLElement) {
  el.innerHTML = pageHead('Top canciones', 'Lo que no has parado de poner', picker()) + '<div id="body"></div>';
  await section(el.querySelector('#body'), skeletonRows(10), async () => {
    const top = await once(`tt-${state.range}`, () => getTopTracks(state.range));
    const items = top?.items ?? [];
    if (!items.length) return `<p class="empty">Aún no hay suficientes escuchas en ${rangeLabel(state.range)}.</p>`;
    setAccent(await accentFrom(pickImage(items[0].album.images, 64)));
    const total = items.reduce((s, t) => s + t.duration_ms, 0);
    return `<p class="muted lead">Tus ${items.length} canciones de ${rangeLabel(state.range)} suman ${fmtDuration(total)} de música.</p>
      <div class="tracks-head" aria-hidden="true"><span>#</span><span>Título</span><span class="t-album">Álbum</span><span class="t-dur" title="Duración">${icon('clock')}</span></div>
      <ol class="tracks stagger">${items.map((t, i) => `
        <li class="reveal"><span class="t-n">${i + 1}</span>
          <div class="t-cell">${img(t.album.images, 't-img', 64)}
            <div class="t-main"><a class="t-title" href="${esc(t.external_urls.spotify)}" target="_blank" rel="noopener">${esc(t.name)}</a>
            <div class="t-sub">${t.explicit ? '<span class="badge" title="Explícita">E</span>' : ''}${esc(t.artists.map((a) => a.name).join(', '))}</div></div></div>
          <span class="t-album">${esc(t.album.name)}</span>
          <span class="t-dur">${fmtClock(t.duration_ms)}</span></li>`).join('')}</ol>`;
  }, animateIn);
}
