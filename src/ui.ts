// Utilidades de pintado sin framework: escapado, formatos, iconos e imágenes de Spotify.
import type { Image, User } from './api';

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 3:57 */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** «2 h 51 min», «38 min». */
export function durText(ms: number): string {
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

/** «1 canción», «12 canciones». */
/** Una década con palabras: «De 1990 a 1999»; la que está en curso acaba en el año de hoy («De 2020 a 2026»). */
export const decadaLarga = (d: number) => {
  const hoy = new Date().getFullYear(), fin = Math.min(d + 9, hoy);
  return fin <= d ? `De ${d}` : `De ${d} a ${fin}`;
};
export const cuantos = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`;

/** «hace 4 min», «hace 2 h», «ayer», «hace 3 días». */
export function haceCuanto(iso: string, ahora = Date.now()): string {
  const s = Math.max(0, (ahora - Date.parse(iso)) / 1000);
  if (s < 60) return 'hace nada';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

const dia = (d: Date, conAnio: boolean) =>
  d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', ...(conAnio ? { year: 'numeric' } : {}) }).replace('.', '');

/** «11 nov — 9 dic 2026»: el periodo que cubre un top, contado hacia atrás desde hoy. */
export function fechasPeriodo(dias: number, hoy = new Date()): string {
  const desde = new Date(hoy.getTime() - dias * 864e5);
  return desde.getFullYear() === hoy.getFullYear()
    ? `${dia(desde, false)} — ${dia(hoy, true)}`
    : `${dia(desde, true)} — ${dia(hoy, true)}`;
}

export const primerNombre = (u: User | null) => u?.display_name?.trim().split(/\s+/)[0] || u?.id || '';

/** La imagen más pequeña que cubra `css` píxeles a la densidad de esta pantalla. */
export function pickImage(images: Image[] | null | undefined, css = 160): string {
  if (!images?.length) return '';
  const want = css * Math.min(window.devicePixelRatio || 1, 2);
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((i) => (i.width ?? 0) >= want) ?? sorted[sorted.length - 1]).url;
}

const ICONS: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  out: '<path d="M7 17 17 7M8 7h9v9"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  less: '<path d="m6 15 6-6 6 6"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  dn: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  same: '<path d="M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>',
  alerta: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
  subir: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  fuego: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.1 0-3.2 2.3-5.2 3.6-7.4.4 1.7 1.4 2.8 2.6 3.3-.3-3 1-5.6 3.3-7.8.3 3 2.8 5 3.6 8 .9 3.4-.9 10-6.6 10z"/><path d="M12 21c-1.7 0-2.8-1.2-2.8-2.8 0-1.8 1.6-2.8 2.4-4.4.9 1.2 3.2 2.4 3.2 4.6 0 1.5-1.1 2.6-2.8 2.6z"/>',
  candado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  lib: '<path d="M5 4v16M10 4v16M14.5 5.2l4.6 14.6"/>',
  atras: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
  amigos: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.9 3.2-6.2 6.5-6.2s5.9 2.3 6.5 6.2"/><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.2c2.2.7 3.6 2.8 4 5.8"/>',
  corazon: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/>',
};

export function icon(name: string, cls = 'ico'): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
}

/** El texto con su punto final, sin doblarlo si ya acaba en uno (un artista como «Mark B.» daba «Mark B..»). */
export const conPunto = (s: string) => (/[.!?…]$/.test(s.trim()) ? s : `${s}.`);
