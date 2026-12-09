// Pequeñas utilidades para pintar HTML sin framework.

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function fmtNum(n: number): string {
  return n.toLocaleString('es-ES');
}

export function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ${min % 60} min`;
  return `${fmtNum(h)} h`;
}

export function fmtDate(t: number | string): string {
  return new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'ahora mismo';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

export function img(images: { url: string }[] | null | undefined, cls = 'thumb'): string {
  const url = images?.length ? images[images.length > 1 ? images.length - 2 : 0].url : '';
  return url
    ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" />`
    : `<div class="${cls} ph" aria-hidden="true">♪</div>`;
}

export function stat(label: string, value: string, hint = ''): string {
  return `<div class="stat"><div class="stat-v">${esc(value)}</div><div class="stat-l">${esc(label)}</div>${
    hint ? `<div class="stat-h">${esc(hint)}</div>` : ''}</div>`;
}

/** Barras verticales simples (horas, días, meses). */
export function bars(values: number[], labels: string[], fmt: (v: number) => string, title: string): string {
  const max = Math.max(...values, 1);
  const cols = values.map((v, i) =>
    `<div class="bar" title="${esc(labels[i])}: ${esc(fmt(v))}">
       <div class="bar-fill" style="height:${((v / max) * 100).toFixed(1)}%"></div>
       <div class="bar-l">${esc(labels[i])}</div>
     </div>`).join('');
  return `<figure class="chart"><figcaption>${esc(title)}</figcaption><div class="bars">${cols}</div></figure>`;
}

/** Lista numerada con barra de proporción. */
export function rankList(
  rows: { title: string; sub?: string; value: number; label: string; href?: string; images?: { url: string }[] }[],
): string {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return `<ol class="rank">${rows.map((r, i) => `
    <li>
      <span class="rank-n">${i + 1}</span>
      ${r.images !== undefined ? img(r.images) : ''}
      <div class="rank-main">
        <div class="rank-t">${r.href ? `<a href="${esc(r.href)}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title)}</div>
        ${r.sub ? `<div class="rank-s">${esc(r.sub)}</div>` : ''}
        <div class="rank-bar"><div style="width:${((r.value / max) * 100).toFixed(1)}%"></div></div>
      </div>
      <span class="rank-v">${esc(r.label)}</span>
    </li>`).join('')}</ol>`;
}
