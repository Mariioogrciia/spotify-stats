import { getRecent } from '../api';
import { animateIn, esc, fmtDuration, img, num, skeletonRows, stat, timeAgo } from '../ui';
import { pageHead, section } from './common';

function dayLabel(d: Date): string {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const that = new Date(d); that.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - that.getTime()) / 86_400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
}

export async function renderRecent(el: HTMLElement) {
  el.innerHTML = pageHead('Recientes', 'Lo último que ha sonado') + '<div id="body"></div>';
  await section(el.querySelector('#body'), skeletonRows(10), async () => {
    const rec = await getRecent();
    const items = rec?.items ?? [];
    if (!items.length) return '<p class="empty">No hay escuchas recientes.</p>';
    const ms = items.reduce((s, p) => s + p.track.duration_ms, 0);
    const count = new Map<string, number>();
    for (const p of items) for (const a of p.track.artists) count.set(a.name, (count.get(a.name) ?? 0) + 1);
    const [topName, topN] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];

    const groups = new Map<string, typeof items>();
    for (const p of items) {
      const k = dayLabel(new Date(p.played_at));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(p);
    }
    return `<div class="stats">
        ${stat('escuchas', num(items.length), 'la API da solo las 50 últimas')}
        ${stat('de música', esc(fmtDuration(ms)))}
        ${stat('desde', esc(timeAgo(items[items.length - 1].played_at)))}
        ${stat('más repetido', `<span class="stat-text">${esc(topName)}</span>`, `${topN} veces`)}
      </div>
      ${[...groups.entries()].map(([day, ps]) => `
        <h2 class="day">${esc(day)}</h2>
        <ol class="timeline stagger">${ps.map((p) => `
          <li class="reveal"><time datetime="${esc(p.played_at)}">${new Date(p.played_at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</time>
            ${img(p.track.album.images, 't-img', 64)}
            <div class="t-main"><a class="t-title" href="${esc(p.track.external_urls.spotify)}" target="_blank" rel="noopener">${esc(p.track.name)}</a>
            <div class="t-sub">${esc(p.track.artists.map((a) => a.name).join(', '))}</div></div></li>`).join('')}</ol>`).join('')}`;
  }, animateIn);
}
