// Crear una playlist en tu Spotify con un clic («Tus olvidadas», «Tu top del mes», «Te faltan en tus playlists»).
// Es lo único que Escuchas escribe en tu cuenta, y solo al pulsar: una playlist privada nueva, nunca toca las tuyas.
// Hace falta el permiso playlist-modify-private: quien entró antes de que existiera, lo da una vez (vuelve a Spotify).
import { api, ApiError } from './api';
import { login, PERMISO_CREAR, tienePermiso } from './auth';
import { cuantos, esc, icon } from './ui';

export interface Pedido { nombre: string; descripcion: string; ids: string[] }

/** Crea la playlist (privada) y le mete las canciones, de 100 en 100. Devuelve su enlace. */
export async function crearPlaylist(p: Pedido): Promise<string> {
  const pl = await api<{ id: string; external_urls?: { spotify?: string } }>('/me/playlists', {
    method: 'POST', body: { name: p.nombre, description: p.descripcion, public: false },
  });
  if (!pl?.id) throw new ApiError(500, 'Spotify no ha devuelto la playlist');
  const uris = [...new Set(p.ids.filter(Boolean))].map((id) => `spotify:track:${id}`);
  for (let i = 0; i < uris.length; i += 100) {
    await api(`/playlists/${encodeURIComponent(pl.id)}/items`, { method: 'POST', body: { uris: uris.slice(i, i + 100) } });
  }
  return pl.external_urls?.spotify ?? `https://open.spotify.com/playlist/${pl.id}`;
}

/** El botón de crear, con su nota debajo. `id` para encontrarlo; se activa con `activarCrear`. */
export const botonCrear = (id: string, texto = 'CREAR PLAYLIST EN SPOTIFY') =>
  `<div class="crear" id="${id}"><button class="btn btn-ink btn-crear" type="button" disabled>${icon('lib')} ${texto}</button><p class="crear-nota" role="status"></p></div>`;

/**
 * Da vida al botón: `pedido` dice qué canciones (o null si aún no las hay). Sin permiso, el primer clic explica y el
 * segundo lleva a Spotify a darlo; con él, crea la playlist y el botón pasa a ser el enlace para abrirla.
 */
export function activarCrear(caja: HTMLElement, pedido: () => Pedido | null) {
  const btn = caja.querySelector<HTMLButtonElement>('.btn-crear')!, nota = caja.querySelector<HTMLElement>('.crear-nota')!;
  const listo = () => { const p = pedido(); btn.disabled = !p || !p.ids.length; };
  listo();
  let avisado = false;
  btn.onclick = async () => {
    const p = pedido();
    if (!p || !p.ids.length) return;
    if (!tienePermiso(PERMISO_CREAR)) {
      if (!avisado) {
        avisado = true;
        nota.textContent = 'Para crear playlists, Spotify te pedirá un permiso nuevo (solo crear las tuyas, privadas). Pulsa otra vez para ir.';
        btn.innerHTML = `${icon('out')} DAR PERMISO EN SPOTIFY`;
        return;
      }
      void login();
      return;
    }
    btn.disabled = true;
    nota.textContent = 'Creando tu playlist…';
    try {
      const url = await crearPlaylist(p);
      nota.textContent = `Hecha: «${p.nombre}», privada, con ${cuantos([...new Set(p.ids)].length, 'canción', 'canciones')}.`;
      btn.outerHTML = `<a class="btn btn-ink" href="${esc(url)}" target="_blank" rel="noopener">ABRIR EN SPOTIFY ${icon('out')}</a>`;
    } catch (e) {
      btn.disabled = false;
      const st = e instanceof ApiError ? e.status : 0;
      nota.textContent = st === 403 || st === 401
        ? 'Spotify no ha dejado crearla. Vuelve a entrar para darle permiso y prueba otra vez.'
        : st === 429 ? 'Spotify pide esperar un rato (cuota). Prueba más tarde.'
          : st === 0 ? 'Sin conexión con Spotify. Prueba otra vez.' : 'No se ha podido crear. Prueba otra vez.';
      if (st === 403) { avisado = true; btn.innerHTML = `${icon('out')} VOLVER A ENTRAR`; btn.onclick = () => void login(); }
    }
  };
  return listo;
}
