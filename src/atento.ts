// Si hay alguien mirando la app. La cuota de Spotify es de toda la app (todas las personas y dispositivos juntos, unas
// 25.000 peticiones al día), y lo que más gastaba eran ventanas abiertas que nadie miraba: un ordenador con Escuchas
// detrás de otra ventana o una pestaña olvidada preguntaba qué sonaba cada pocos segundos durante horas.
//  - «activo»: a la vista, con el foco y tocada hace menos de 3 minutos → todo en directo.
//  - «al lado»: a la vista pero sin foco o sin tocar desde hace un rato → solo al acabar cada canción.
//  - «dormido»: sin tocar desde hace 20 minutos o escondida → no se pregunta nada hasta que se vuelva a tocar.
export type Atencion = 'activo' | 'al-lado' | 'dormido';

const ACTIVO = 3 * 60_000, DORMIDO = 20 * 60_000;
let ultimo = Date.now();
let estabaDormido = false;
const alDespertar = new Set<() => void>();

function tocar() {
  ultimo = Date.now();
  if (estabaDormido) {
    estabaDormido = false;
    for (const f of alDespertar) f();
  }
}
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove', 'focus']) {
  addEventListener(ev, tocar, { passive: true, capture: true });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) tocar(); });

export function atencion(): Atencion {
  if (document.hidden) return 'dormido';
  const quieto = Date.now() - ultimo;
  if (quieto > DORMIDO) { estabaDormido = true; return 'dormido'; }
  if (quieto > ACTIVO || !document.hasFocus()) return 'al-lado';
  return 'activo';
}

/** Llama a `fn` cuando alguien vuelve a tocar la app después de haberse quedado dormida. Devuelve cómo quitarlo. */
export function despertar(fn: () => void): () => void {
  alDespertar.add(fn);
  return () => alDespertar.delete(fn);
}
