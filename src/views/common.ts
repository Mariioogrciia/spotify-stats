import { ApiError } from '../api';
import { esc } from '../ui';

export function errorBox(e: unknown): string {
  if (e instanceof ApiError && e.status === 403)
    return `<div class="note error" role="alert"><strong>Spotify no deja leer esto.</strong>
      Con las reglas del modo desarrollo algunos datos están limitados, o tu usuario no está añadido
      en <em>User Management</em> de la app.</div>`;
  return `<div class="note error" role="alert">${esc(e instanceof Error ? e.message : e)}</div>`;
}

/** Pinta una sección asíncrona: skeleton mientras carga, error si falla. */
export async function section(el: HTMLElement | null, skeleton: string, fn: () => Promise<string>, after?: (el: HTMLElement) => void) {
  if (!el) return;
  el.innerHTML = skeleton;
  try {
    el.innerHTML = await fn();
    after?.(el);
  } catch (e) {
    el.innerHTML = errorBox(e);
  }
}

export function pageHead(eyebrow: string, title: string, extra = ''): string {
  return `<header class="page-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${title}</h1></div>${extra}</header>`;
}
