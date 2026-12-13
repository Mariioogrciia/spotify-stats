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
      return {
        titulo: 'Spotify ha cortado el grifo un rato',
        texto: `La app ha gastado la cuota que le da Spotify (es de todos los que usan Escuchas, no solo tuya). ${e.sabe === false ? `Spotify no dice hasta cuándo: la app vuelve a probar sola ${cuandoPrueba(e.hasta)}, sin tocar nada.` : volvera(e.hasta)}`,
      };
    }
    if (e.status === 429) return { titulo: 'Spotify pide calma', texto: `Han sido demasiadas peticiones seguidas. ${volvera(e.hasta)}` };
    if (e.status === 0) return { titulo: 'Sin conexión con Spotify', texto: 'Revisa tu conexión y vuelve a probar.' };
    if (e.status >= 500) return { titulo: 'Spotify no responde', texto: 'Parece un fallo suyo. Prueba otra vez en un rato.' };
  }
  return { titulo: 'Algo ha fallado', texto: e instanceof Error ? e.message : String(e) };
}

/** «Vuelve sola hacia las 14:30»: cuándo deja Spotify volver a preguntar, en la hora de quien mira. */
export function volvera(hasta?: number): string {
  const falta = (hasta ?? 0) - Date.now();
  if (!(falta > 0)) return 'Vuelve a probar en un momento.';
  if (falta < 90_000) return 'Vuelve sola en un minuto, sin tocar nada.';
  if (falta < 60 * 60_000) return `Vuelve sola en unos ${Math.ceil(falta / 60_000)} minutos, sin tocar nada.`;
  const d = new Date(hasta!), hoy = new Date();
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
  const dia = d.toDateString() === hoy.toDateString() ? '' : d.toDateString() === manana.toDateString() ? 'mañana ' : `el ${d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' })} `;
  return `Vuelve sola ${dia}hacia las ${hora}, sin tocar nada.`;
}

/** «dentro de unos 20 minutos»: cuándo se hará la siguiente prueba. */
function cuandoPrueba(hasta?: number): string {
  const min = Math.max(1, Math.ceil(((hasta ?? 0) - Date.now()) / 60_000));
  return min <= 1 ? 'en un minuto' : `dentro de unos ${min} minutos`;
}

export function avisoHtml(e: unknown, opts: { donde?: 'cuenta' | 'seccion'; reintentar?: boolean } = {}): string {
  const { titulo, texto } = explicar(e, opts.donde);
  return `<div class="aviso" role="alert">${icon('alerta')}<b>${esc(titulo)}</b><p>${esc(texto)}</p>${
    opts.reintentar ? '<button class="btn btn-ink" type="button" data-action="reintentar">VOLVER A PROBAR</button>' : ''}</div>`;
}
