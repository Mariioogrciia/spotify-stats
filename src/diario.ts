// Tu diario de escuchas: Spotify solo da las 50 últimas, así que cada vez que se abre la app se apuntan aquí, en este
// navegador (IndexedDB), aparte para cada cuenta. Con los días el Historial crece solo, sin esperar a la descarga de
// datos; cuando la subes, del diario solo se usa lo posterior a ella. De cada escucha se guarda lo mismo que del
// historial: cuándo acabó, cuánto dura, canción, artista e id.
import { atencion } from './atento';
import { getRecent, type PlayHistory } from './api';
import { borrarDiario, cargarDiario, DIARIO, guardarDiario, juntar, type Apunte, type Guardado } from './history';
import type { Oida } from './envivo';
import { fresco, state } from './store';

/** Las 50 últimas, compartidas con la pestaña Recientes (una sola petición si van a la vez). */
/** Los demás artistas de la canción, para que también sumen en el Historial. */
const colaboran = (t: { artists: { name: string }[] }) => {
  const o = t.artists.slice(1).map((a) => a.name).filter(Boolean);
  return o.length ? { o } : {};
};

export const recientes = () => fresco('rec-50', 60_000, () => getRecent(50));

const cuentaActual = () => state.user?.account_id || state.user?.id || '';

let cola: Promise<unknown> = Promise.resolve();
let version = 0;
/** Sube cada vez que el diario guarda algo nuevo: el Historial lo usa para saber si tiene que volver a leerlo. */
export const versionDiario = () => version;
/** Para quien cambia el diario por otro lado (la nube): así lo que se guardó leído se vuelve a leer. */
export const diarioCambiado = () => { version++; };

/** Apunta en el diario de la cuenta las escuchas que aún no tenía. Una tras otra, para no pisarse. */
export function apuntar(cuenta: string, items: PlayHistory[]): Promise<number> {
  const nuevos: Apunte[] = [];
  for (const h of items) {
    const f = Date.parse(h.played_at), t = h.track;
    if (!t || Number.isNaN(f) || !t.name || !t.artists?.[0]?.name) continue;
    nuevos.push({ f, d: t.duration_ms, n: t.name, a: t.artists[0].name, id: t.id ?? '', ...colaboran(t) });
  }
  const tarea = cola.then(async () => {
    if (!cuenta || !nuevos.length) return 0;
    const ya = await cargarDiario(cuenta);
    const vistos = new Set(ya.map((x) => x.f));
    // Una saltada que guardó la app y que Spotify también trae (con su propia hora) no se apunta dos veces.
    const saltadas = ya.filter((x) => x.m !== undefined);
    const anadir = nuevos.filter((x) => !vistos.has(x.f) && !saltadas.some((y) => y.id === x.id && Math.abs(y.f - x.f) < 60_000) && (vistos.add(x.f), true));
    if (!anadir.length) return 0;
    await guardarDiario(cuenta, [...ya, ...anadir].sort((x, y) => x.f - y.f));
    version++;
    dispatchEvent(new CustomEvent('diario', { detail: cuenta }));
    return anadir.length;
  });
  cola = tarea.catch(() => 0);
  return tarea;
}

/**
 * Guarda en el diario una canción que pasaste antes de los 30 s con la app abierta. Spotify no las apunta en
 * recently-played, y sin ellas el % de saltadas del Historial se quedaría en cero.
 */
export function apuntarSaltada(o: Oida) {
  const cuenta = cuentaActual(), t = o.t;
  if (!cuenta || !t.name || !t.artists?.[0]?.name) return;
  const x: Apunte = { f: Math.round(o.ini + o.ms), d: t.duration_ms, n: t.name, a: t.artists[0].name, id: t.id ?? '', m: Math.round(o.ms), ...colaboran(t) };
  const tarea = cola.then(async () => {
    const ya = await cargarDiario(cuenta);
    if (ya.some((y) => y.f === x.f)) return 0;
    await guardarDiario(cuenta, [...ya, x].sort((p, q) => p.f - q.f));
    version++;
    dispatchEvent(new CustomEvent('diario', { detail: cuenta }));
    return 1;
  });
  cola = tarea.catch(() => 0);
}

let ultima = -Infinity;
/**
 * Pide las recientes y las apunta. Como mucho una vez cada 5 minutos o, con `forzar` (acaba de terminar una canción),
 * cada 15 segundos y sin tirar de lo guardado. Avisa con el evento `recientes` para que la pestaña se ponga al día.
 * Si falla, en silencio (no es lo que miras).
 */
export function apuntarRecientes(forzar = false) {
  const cuenta = cuentaActual();
  if (!cuenta || performance.now() - ultima < (forzar ? 15_000 : 5 * 60_000)) return;
  ultima = performance.now();
  (forzar ? fresco('rec-50', 0, () => getRecent(50)) : recientes())
    .then((r) => {
      dispatchEvent(new CustomEvent('recientes', { detail: r?.items ?? [] }));
      return apuntar(cuenta, r?.items ?? []);
    })
    .catch(() => {});
}

/**
 * Al volver a la app (otra pestaña, el móvil desbloqueado…), se apuntan las que hayan sonado mientras tanto. Y con la
 * app abierta, cada vez que acaba una canción: Spotify tarda un poco en apuntarla, así que se mira al minuto
 * (si alguien mira la app).
 */
export function seguirApuntando() {
  // Al volver se piden frescas (como mucho cada 15 s): lo normal es venir de escuchar en Spotify.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') apuntarRecientes(true); });
  let t1 = 0;
  addEventListener('envivo', (e) => {
    const { acabo, saltada } = (e as CustomEvent<{ acabo: boolean; saltada: Oida | null }>).detail;
    if (saltada) apuntarSaltada(saltada);
    if (!acabo) return;
    clearTimeout(t1);
    // Una sola vez por canción, al minuto (Spotify tarda en apuntarla), y solo si alguien mira: al volver ya se piden
    // frescas. Antes eran dos (a los 20 s y al minuto y medio) y, con la cuota de toda la app, sobraba una.
    t1 = window.setTimeout(() => { if (atencion() !== 'dormido') apuntarRecientes(true); }, 60_000);
  });
}

/** Lo que cuenta el diario sobre lo descargado: el historial con lo nuevo del diario y cuántas escuchas pone. */
export interface ConDiario { g: Guardado | null; delDiario: number; desdeDiario: number }

/**
 * Junta lo descargado (`base`, puede no haber) con las escuchas del diario posteriores a lo último que trae. Cada una
 * cuenta lo que dura la canción o, si la siguiente empezó antes, hasta entonces (como en Recientes).
 */
export function conDiario(base: Guardado | null, apuntes: Apunte[]): ConDiario {
  const fin = base && base.t.length ? Math.max(base.t[base.t.length - 1], base.pt.length ? base.pt[base.pt.length - 1] : 0) : -1;
  const musica = apuntes.map((x, i) => {
    const ms = x.m ?? Math.max(0, Math.min(x.d, i ? x.f - apuntes[i - 1].f : Infinity));
    return { t: Math.round(x.f / 1000), ms: Math.min(Math.round(ms), 2 ** 32 - 1), cancion: x.n, artista: x.a, id: x.id, fuente: DIARIO, x: 0, otros: x.o };
  }).filter((e) => e.t > fin);
  if (!musica.length) return { g: base, delDiario: 0, desdeDiario: 0 };
  return { g: juntar(base, { musica, pods: [] }, base?.subido ?? 0), delDiario: musica.length, desdeDiario: musica[0].t * 1000 - musica[0].ms };
}

export { borrarDiario, cargarDiario };
