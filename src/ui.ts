// Utilidades de pintado sin framework: escapado, formatos, iconos, skeletons y animaciones.

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export const fmtNum = (n: number) => n.toLocaleString('es-ES');

export function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} h ${min % 60} min` : `${fmtNum(h)} h`;
}

export function fmtClock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtDate(t: number | string): string {
  return new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

/** Elige la imagen más pequeña que cubra `size` píxeles. */
export function pickImage(images: { url: string; width?: number | null }[] | null | undefined, size = 160): string {
  if (!images?.length) return '';
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((i) => (i.width ?? 0) >= size) ?? sorted[sorted.length - 1]).url;
}

export function img(images: { url: string; width?: number | null }[] | null | undefined, cls: string, size = 160): string {
  const url = pickImage(images, size);
  return url
    ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" decoding="async" />`
    : `<div class="${cls} ph" aria-hidden="true">${icon('note')}</div>`;
}

const ICONS: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  arrow: '<path d="M7 17 17 7M8 7h9v9"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
};
export function icon(name: string): string {
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
}

export const eq = (playing = true) =>
  `<span class="eq ${playing ? '' : 'paused'}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;

/** Número que cuenta desde 0 al aparecer. */
export function num(n: number, unit = ''): string {
  return `<span class="num" data-count="${n}">${fmtNum(n)}</span>${unit ? `<span class="unit">${esc(unit)}</span>` : ''}`;
}

export function stat(label: string, value: string, hint = ''): string {
  return `<div class="stat reveal"><div class="stat-v">${value}</div><div class="stat-l">${esc(label)}</div>${
    hint ? `<div class="stat-h">${esc(hint)}</div>` : ''}</div>`;
}

export function skeletonRows(n = 6): string {
  return `<div class="sk-list" aria-busy="true" aria-label="Cargando">${'<div class="sk-row"><div class="sk sk-sq"></div><div class="sk-lines"><div class="sk sk-l1"></div><div class="sk sk-l2"></div></div></div>'.repeat(n)}</div>`;
}
export function skeletonBlock(h = 120): string {
  return `<div class="sk" style="height:${h}px" aria-busy="true" aria-label="Cargando"></div>`;
}

/** Control segmentado con indicador que se desliza. */
const lastSeg = new Map<string, number>();
export function segmented(name: string, options: [string, string][], current: string): string {
  const idx = Math.max(0, options.findIndex(([v]) => v === current));
  const from = lastSeg.get(name) ?? idx;
  lastSeg.set(name, idx);
  return `<div class="seg" role="radiogroup" style="--n:${options.length};--i:${idx};--from:${from}">
    <span class="seg-ind" aria-hidden="true"></span>
    ${options.map(([v, l]) => `<button role="radio" aria-checked="${v === current}" data-${name}="${esc(v)}">${esc(l)}</button>`).join('')}
  </div>`;
}

/** Barras verticales que crecen al aparecer. */
export function bars(values: number[], labels: string[], fmt: (v: number) => string, title: string, highlightMax = true): string {
  const max = Math.max(...values, 1);
  const top = values.indexOf(Math.max(...values));
  return `<figure class="chart reveal"><figcaption>${esc(title)}</figcaption>
    <div class="bars" role="list">${values.map((v, i) => `
      <div class="bar ${highlightMax && i === top ? 'hot' : ''}" role="listitem" title="${esc(labels[i])}: ${esc(fmt(v))}" aria-label="${esc(labels[i])}: ${esc(fmt(v))}">
        <div class="bar-fill" style="--v:${(v / max).toFixed(3)};--d:${i * 18}ms"></div>
        <div class="bar-l">${esc(labels[i])}</div>
      </div>`).join('')}</div></figure>`;
}

/** Pone --i a los hijos .reveal para que entren escalonados, y arranca los contadores. */
export function animateIn(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.stagger').forEach((list) => {
    [...list.children].forEach((c, i) => (c as HTMLElement).style.setProperty('--i', String(Math.min(i, 20))));
  });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count);
    if (reduce || !Number.isFinite(target) || target === 0) return;
    const start = performance.now(), dur = 900;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      el.textContent = fmtNum(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(tick);
    };
    el.textContent = '0';
    requestAnimationFrame(tick);
  });
}
