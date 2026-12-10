// Pestañas que aún no están montadas (ya solo Historial): dicen qué traerán y llevan a Inicio.
import { esc } from '../ui';

type Pronto = 'historial';

const QUE: Record<Pronto, { titulo: string; sub: string; trae: string[] }> = {
  historial: {
    titulo: 'Tu historial', sub: 'Todo lo que has escuchado, desde el primer día.',
    trae: [
      'Sube los ficheros de tu descarga de datos de Spotify.',
      'Minutos por año, tu cartel histórico, cuándo escuchas, tus himnos y curiosidades.',
      'Pide ya tu historial ampliado en spotify.com, en Privacidad, «Descargar tus datos»: tarda hasta 30 días en llegar.',
    ],
  },
};

export function pintarPronto(vista: HTMLElement, tab: Pronto) {
  const q = QUE[tab];
  vista.innerHTML = `
    <div class="title-row"><div><h1>${esc(q.titulo)}</h1><p class="sub">${esc(q.sub)}</p></div></div>
    <section class="card pronto">
      <b>Llega en la próxima versión</b>
      <p>De momento, tus 50 últimas escuchas están en Recientes. Aquí verás:</p>
      <ul>${q.trae.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <a class="btn btn-ink" href="#inicio">IR A INICIO</a>
    </section>`;
}
