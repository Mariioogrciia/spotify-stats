// Los tops de Spotify (Inicio, Artistas, Canciones y «Tu mes») en directo, sin recargar. Spotify los recalcula poco
// (más o menos una vez al día), así que no hace falta preguntar a menudo: cada 30 minutos con la app a la vista y al
// volver a ella si hace más de 15. Son 6 peticiones; si alguna falla (cuota, sin conexión), se deja para la siguiente.
// Si algo ha cambiado, se guarda lo nuevo y se avisa con el evento `tops`: la pestaña se vuelve a pintar animando
// lo que sube y baja.
import { atencion, despertar } from './atento';
import { frenadoHasta, getTopArtists, getTopTracks, type Artist, type TimeRange } from './api';
import { apuntarTop } from './evolucion';
import { guardado, poner, RANGES, state } from './store';

const CADA = 30 * 60_000, AL_VOLVER = 15 * 60_000;
let ultima = performance.now(), timer = 0, mirando = false;

const firma = (d: { items?: { id?: string | null; name: string }[] } | null | undefined) =>
  (d?.items ?? []).map((x) => x.id ?? x.name).join('|');

async function mirar() {
  window.clearTimeout(timer);
  if (mirando || !state.user || atencion() === 'dormido' || frenadoHasta()) { programar(); return; }
  mirando = true;
  ultima = performance.now();
  let cambio = false;
  try {
    for (const [r] of RANGES) {
      for (const tipo of ['ta', 'tt'] as const) {
        const clave = `${tipo}-${r}`, viejo = guardado<{ items?: { id?: string | null; name: string }[] }>(clave);
        if (!viejo) continue; // aún no se ha pedido: cuando se pida, ya vendrá al día
        const antes = await viejo.catch(() => null);
        const nuevo = await (tipo === 'ta' ? getTopArtists(r as TimeRange) : getTopTracks(r as TimeRange));
        if (!state.user || !nuevo || firma(nuevo) === firma(antes)) continue;
        poner(clave, nuevo);
        if (tipo === 'ta' && r === 'short_term' && nuevo.items) apuntarTop(state.user.id, nuevo.items as Artist[]);
        cambio = true;
      }
    }
  } catch { /* cuota o sin conexión: a la próxima */ }
  mirando = false;
  if (cambio) dispatchEvent(new CustomEvent('tops'));
  programar();
}

function programar() {
  window.clearTimeout(timer);
  if (!document.hidden) timer = window.setTimeout(() => void mirar(), CADA);
}

export function seguirTops() {
  // Tras un rato sin tocar la app no se mira; al volver a tocarla, si hace más de 15 minutos, se mira en el acto.
  despertar(() => { if (performance.now() - ultima > AL_VOLVER) void mirar(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.clearTimeout(timer);
    else if (performance.now() - ultima > AL_VOLVER) void mirar();
    else programar();
  });
  programar();
}
