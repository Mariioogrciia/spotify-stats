// Lo que suena en este momento, para sumarlo en directo. Spotify solo apunta una canción en recently-played cuando
// acaba (y a veces con unos minutos de retraso), así que sin esto los minutos de Recientes e Historial no se movían
// hasta recargar. «Sonando ahora» le cuenta aquí lo que ve cada vez que pregunta a Spotify; las pestañas suman lo
// que aún no está apuntado: la canción de ahora, hasta donde va, y las que acabaron y Spotify aún no ha apuntado.
import type { Track } from './api';
import { UMBRAL } from './history';

interface Vista { t: Track; ini: number; pos: number; medido: number; sonando: boolean }
/**
 * Una canción que se vio sonar: desde cuándo (hora del reloj) y cuánto sonó. `saltada`: la pasaste a otra antes de
 * los 30 s. Spotify no apunta esas en recently-played, así que solo se saben si la app está abierta.
 */
export interface Oida { t: Track; ini: number; ms: number; vivo: boolean; saltada?: boolean }

let actual: Vista | null = null;
let pasadas: Oida[] = [];

const clave = (t: Track) => t.id ?? `${t.name}·${t.duration_ms}`;
/** Hasta dónde va la canción de ahora (en pausa no avanza). */
const transcurrido = (v: Vista) => Math.max(0, Math.min(v.t.duration_ms, v.sonando ? v.pos + (performance.now() - v.medido) : v.pos));

/**
 * Lo que «Sonando ahora» acaba de ver: una canción (no un episodio ni un anuncio) con su progreso, o nada.
 * Avisa con el evento `envivo` cuando empieza o acaba una canción, o se pausa o se reanuda; `acabo` si una
 * canción ha dejado de sonar (entonces Spotify la apuntará en recently-played) y `saltada` si la pasaste a otra
 * antes de los 30 s (esa no la apuntará: la guarda el diario).
 */
export function alSonar(t: Track | null, pos: number, sonando: boolean) {
  const ahora = Date.now();
  const antes = actual;
  // La misma canción vuelve a empezar si su progreso va muy por detrás de lo que llevaba (la repites).
  const misma = !!antes && !!t && clave(antes.t) === clave(t) && pos + 10_000 >= transcurrido(antes) - 20_000;
  let acabo = false, saltada: Oida | null = null;
  if (antes && !misma) {
    // Lo que sonó: hasta donde se vio ir y, si ya suena otra, no más allá de cuando empezó la siguiente.
    let ms = transcurrido(antes);
    if (t) ms = Math.min(ms, Math.max(0, ahora - pos - antes.ini));
    // Saltada: ya suena otra y esta no llegó a los 30 s (ni acabó, si dura menos).
    const o: Oida = { t: antes.t, ini: antes.ini, ms, vivo: false, saltada: !!t && ms < UMBRAL && ms < antes.t.duration_ms - 2000 };
    if (o.saltada) saltada = o;
    if (ms >= 1000 || o.saltada) pasadas = [...pasadas, o].filter((p) => ahora - p.ini < 6 * 36e5).slice(-50);
    acabo = true;
  }
  actual = t ? { t, ini: misma ? antes!.ini : ahora - pos, pos, medido: performance.now(), sonando } : null;
  if (acabo || (!antes && t) || (misma && antes!.sonando !== sonando)) {
    dispatchEvent(new CustomEvent('envivo', { detail: { acabo, saltada } }));
  }
}

/** ¿Suena algo ahora mismo (no en pausa)? Mientras, los minutos van subiendo. */
export const sonandoAhora = () => !!actual?.sonando;

/**
 * Lo escuchado que aún no está en `apuntadas` (lo que ya trae Spotify o el diario: id de la canción y cuándo acabó).
 * Cada canción cuenta solo lo que sonó después de lo último apuntado, como en Recientes. La de ahora va la última y
 * con `vivo`.
 */
export function sinApuntar(apuntadas: { id: string; fin: number }[]): Oida[] {
  const ultima = apuntadas.reduce((m, x) => Math.max(m, x.fin), -Infinity);
  const ya = (o: Oida) => apuntadas.some((x) => x.id === clave(o.t) && x.fin >= o.ini - 5000);
  const todas = [...pasadas, ...(actual ? [{ t: actual.t, ini: actual.ini, ms: transcurrido(actual), vivo: true }] : [])];
  const out: Oida[] = [];
  for (const o of todas) {
    if (ya(o)) continue;
    const ini = Math.max(o.ini, ultima), ms = o.ini + o.ms - ini;
    if (ms > 0 || o.vivo) out.push({ ...o, ini, ms: Math.max(0, ms) });
  }
  return out;
}

/** Lo que lleva sonando la canción de ahora, para ir sumándolo segundo a segundo. */
export const msAhora = () => (actual ? transcurrido(actual) : 0);

/** Al salir de la cuenta, se olvida todo. */
export function olvidarEnVivo() { actual = null; pasadas = []; }
