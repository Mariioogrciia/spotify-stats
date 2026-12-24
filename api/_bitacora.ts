// La bitácora del reloj del segundo plano (api/recoger.ts): quién lo despertó, cuándo y si dio vuelta. La lee el panel
// de administración (api/admin.ts) para ver si de verdad recoge cada hora.
import { get, put } from './_almacen.js';

/** La bitácora del reloj: quién llamó y cuándo (las 200 últimas llamadas), para ver en el panel si de verdad va cada hora. */
const BITACORA = 'fondo/_bitacora.json';
export interface Llamada { t: number; de: string; vuelta: boolean; nuevas?: number; cuentas?: number; fallos?: number }

export async function leerBitacora(): Promise<Llamada[]> {
  const b = await get(BITACORA);
  return b ? (JSON.parse(b.texto()) as Llamada[]) : [];
}
/** Las llamadas sin vuelta, como mucho una cada 10 minutos: cualquiera puede llamar, y cada apunte gasta una escritura. */
const ENTRE_VACIAS = 10 * 60_000;
export async function apuntarLlamada(l: Llamada): Promise<void> {
  try {
    const xs = await leerBitacora();
    if (!l.vuelta && l.t - (xs.at(-1)?.t ?? 0) < ENTRE_VACIAS) return;
    await put(BITACORA, JSON.stringify([...xs, l].slice(-200)));
  } catch (e) { console.error('bitácora', e); }
}
