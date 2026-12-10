// Avisos de error en cristiano: qué ha pasado y qué se puede hacer.
import { ApiError } from '../api';
import { EntradaFallida } from '../auth';
import { esc, icon } from '../ui';

/** `cuenta`: al entrar (un 403 ahí es que la cuenta no está dada de alta). `seccion`: al cargar una parte. */
export function explicar(e: unknown, donde: 'cuenta' | 'seccion' = 'seccion'): { titulo: string; texto: string } {
  if (e instanceof EntradaFallida) return { titulo: e.titulo, texto: e.message };
  if (e instanceof ApiError) {
    if (e.status === 401) return { titulo: 'Tu sesión ha caducado', texto: 'Vuelve a entrar con tu cuenta de Spotify.' };
    if (e.status === 403 && donde === 'cuenta') {
      return {
        titulo: 'Tu cuenta aún no tiene acceso',
        texto: 'Escuchas está en el modo de pruebas de Spotify y solo entran las cuentas dadas de alta. Pide a quien la gestiona que te añada en «User Management», en developer.spotify.com, o entra con tu propia clave: abajo te explicamos cómo.',
      };
    }
    if (e.status === 403) return { titulo: 'Spotify no deja ver esto', texto: 'Con las reglas del modo de pruebas, Spotify no da estos datos a la app.' };
    if (e.status === 429 && e.reason === 'QUOTA_EXCEEDED') {
      return { titulo: 'Esto no está disponible ahora mismo', texto: 'La app ha gastado la cuota que le da Spotify. Vuelve a probar más tarde.' };
    }
    if (e.status === 429) return { titulo: 'Spotify pide calma', texto: 'Han sido demasiadas peticiones seguidas. Espera un momento y vuelve a probar.' };
    if (e.status === 0) return { titulo: 'Sin conexión con Spotify', texto: 'Revisa tu conexión y vuelve a probar.' };
    if (e.status >= 500) return { titulo: 'Spotify no responde', texto: 'Parece un fallo suyo. Prueba otra vez en un rato.' };
  }
  return { titulo: 'Algo ha fallado', texto: e instanceof Error ? e.message : String(e) };
}

export function avisoHtml(e: unknown, opts: { donde?: 'cuenta' | 'seccion'; reintentar?: boolean } = {}): string {
  const { titulo, texto } = explicar(e, opts.donde);
  return `<div class="aviso" role="alert">${icon('alerta')}<b>${esc(titulo)}</b><p>${esc(texto)}</p>${
    opts.reintentar ? '<button class="btn btn-ink" type="button" data-action="reintentar">VOLVER A PROBAR</button>' : ''}</div>`;
}
