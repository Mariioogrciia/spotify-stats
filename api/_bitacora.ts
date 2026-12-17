// La bitácora del reloj del segundo plano (api/recoger.ts): quién lo despertó, cuándo y si dio vuelta. La lee el panel
// de administración (api/admin.ts) para ver si de verdad recoge cada hora.
import { get, put } from '@vercel/blob';

/** La bitácora del reloj: quién llamó y cuándo (las 200 últimas llamadas), para ver en el panel si de verdad va cada hora. */
const BITACORA = 'fondo/_bitacora.json';
export interface Llamada { t: number; de: string; vuelta: boolean; nuevas?: number; cuentas?: number; fallos?: number }

export async function leerBitacora(): Promise<Llamada[]> {
  const b = await get(BITACORA, { access: 'private', useCache: false }).catch(() => null);
  if (!b || b.statusCode !== 200) return [];
  const xs = await new Response(b.stream).json().catch(() => []);
  return Array.isArray(xs) ? (xs as Llamada[]) : [];
}
export async function apuntarLlamada(l: Llamada): Promise<void> {
  try {
    const xs = await leerBitacora();
    await put(BITACORA, JSON.stringify([...xs, l].slice(-200)), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  } catch (e) { console.error('bitácora', e); }
}
