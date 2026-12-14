// Tu racha de días seguidos con música y el próximo logro que tienes más cerca: un motivo para volver a entrar (va
// con el «Vuelve en X días» del Historial). Sale de tu historial: la descarga de datos, si la subiste, y el diario.
import { cargarDiario, conDiario, versionDiario } from './diario';
import { cargarHistorial, preparar, resumir, type Apunte, type Guardado, type Resumen } from './history';
import { logros, type Logro } from './logros';
import { state } from './store';

export const cuentaActual = () => state.user?.account_id || state.user?.id || 'sin-cuenta';

/** Lo descargado junto con el diario, de la cuenta con la que has entrado. Se vuelve a leer si el diario apunta algo. */
let leido: { cuenta: string; version: number; p: Promise<Guardado | null> } | null = null;
export function historialLocal(cuenta = cuentaActual()): Promise<Guardado | null> {
  const version = versionDiario();
  if (leido?.cuenta !== cuenta || leido.version !== version) {
    leido = { cuenta, version, p: Promise.all([cargarHistorial(cuenta).catch(() => null), cargarDiario(cuenta).catch(() => [] as Apunte[])])
      .then(([base, apuntes]) => conDiario(base, apuntes).g) };
  }
  return leido.p;
}
// Lo subido llegó de la nube: hay que volver a leer.
addEventListener('historial-nube', () => { leido = null; });

/** El día de hoy contado desde 1970, en hora local (como `dia` del historial). */
export const diaDeHoy = (ahora = Date.now()) => Math.floor((ahora - new Date(ahora).getTimezoneOffset() * 60000) / 864e5);

export interface Racha {
  /** Días seguidos con música hasta hoy (o hasta ayer, si hoy aún no has puesto nada: sigue viva). */
  actual: number;
  /** Si hoy ya ha sonado algo (si no, la racha se pierde mañana). */
  hoy: boolean;
  /** Tu racha más larga. */
  mejor: number;
  /** El logro que aún no tienes y tienes más cerca, y cuántos tienes de cuántos. */
  proximo: Logro | null;
  tienes: number;
  total: number;
}

/** La racha de ahora, a partir de los días con música de `r` (el resumen de todo). */
export function rachaDe(r: Resumen, ahora = Date.now()): Racha {
  const hoy = diaDeHoy(ahora), suena = (d: number) => (r.porDia.get(d) ?? 0) > 0;
  let d = suena(hoy) ? hoy : hoy - 1, actual = 0;
  while (suena(d)) { actual++; d--; }
  const xs = logros(r);
  const pendientes = xs.filter((x) => x.hecho < 1).sort((a, b) => b.hecho - a.hecho);
  return { actual, hoy: suena(hoy), mejor: Math.max(actual, r.racha?.dias ?? (r.reproducciones ? 1 : 0)), proximo: pendientes[0] ?? null, tienes: xs.length - pendientes.length, total: xs.length };
}

let calculada: { g: Guardado; dia: number; r: Racha } | null = null;
/** Tu racha y tu próximo logro (null si aún no hay nada apuntado). */
export async function racha(): Promise<Racha | null> {
  const g = await historialLocal();
  if (!g || !g.t.length) return null;
  const dia = diaDeHoy();
  if (calculada?.g !== g || calculada.dia !== dia) calculada = { g, dia, r: rachaDe(resumir(preparar(g), null)) };
  return calculada.r;
}
