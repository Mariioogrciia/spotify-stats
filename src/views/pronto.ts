// Pestañas que aún no están montadas con el diseño nuevo: dicen qué traerán y llevan a Inicio.
import type { Tab } from '../store';
import { esc } from '../ui';

const QUE: Record<Exclude<Tab, 'inicio'>, { titulo: string; sub: string; trae: string[] }> = {
  artistas: {
    titulo: 'Tus artistas', sub: 'Tu top 50 en los tres periodos.',
    trae: ['Tu top 50 con lo que sube y baja frente a tus últimos 6 meses.', 'Los que están en tus tres tops.', 'Tus géneros.'],
  },
  canciones: {
    titulo: 'Tus canciones', sub: 'Tu top 50 en los tres periodos.',
    trae: ['Tu setlist con lo que sube y baja.', 'Los artistas que más se repiten en tu top.', 'Tu top 50 en cifras.'],
  },
  recientes: {
    titulo: 'Recientes', sub: 'Tus 50 últimas escuchas.',
    trae: ['Tus sesiones de hoy y de ayer.', 'Los minutos por hora de hoy.'],
  },
  historial: {
    titulo: 'Tu historial', sub: 'Todo lo que has escuchado, desde el primer día.',
    trae: ['Sube los ficheros de tu descarga de datos de Spotify.', 'Minutos por año, tu cartel histórico, cuándo escuchas, tus himnos y curiosidades.'],
  },
};

export function pintarPronto(vista: HTMLElement, tab: Exclude<Tab, 'inicio'>) {
  const q = QUE[tab];
  vista.innerHTML = `
    <div class="title-row"><div><h1>${esc(q.titulo)}</h1><p class="sub">${esc(q.sub)}</p></div></div>
    <section class="card pronto">
      <b>Llega en la próxima versión</b>
      <p>De momento, tu cartel está en Inicio. Aquí verás:</p>
      <ul>${q.trae.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <a class="btn btn-ink" href="#inicio">IR A INICIO</a>
    </section>`;
}
