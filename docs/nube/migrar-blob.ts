// Copia de una sola vez: lo que quedó en el Vercel Blob viejo (escuchas-historial, suspendido el 22-dic-2026 por pasarse
// del cupo gratis) a Firestore. Se despliega como `api/migrar.ts` en una VISTA PREVIA de escuchas-nube (que tiene el
// BLOB_READ_WRITE_TOKEN y el mismo Firestore que producción), con un package.json que lleve @vercel/blob, y se llama
// con web_fetch_vercel_url. Sin `?hacer=1` solo cuenta lo que haría; con él, escribe.
// Nunca pisa nada: los historiales se juntan (cada escucha del diario una vez, por la hora en que acabó; del zip, el más
// reciente) y lo demás (perfiles, llaves del segundo plano, amigos, enlaces) solo se copia si en Firestore no existe.
// Las llaves sirven tal cual: van cifradas con la misma CLAVE_FONDO.
import { gunzipSync, gzipSync } from 'node:zlib';
import { get as getBlob, list as listBlob } from '@vercel/blob';
import { get, HaCambiado, put } from './_almacen.js';
import { json, seguro } from './_comun.js';

interface Apunte { f: number; m?: number }
interface Paquete { v: 1; diario: Apunte[]; historial: { subido?: number } | null }

const corto = (r: string) => r.replace(/[0-9a-f]{64}/, (h) => h.slice(0, 6));
const abrir = (b: Buffer): Paquete | null => {
  try {
    const p = JSON.parse(gunzipSync(b).toString('utf8')) as Paquete;
    return p?.v === 1 && Array.isArray(p.diario) ? p : null;
  } catch { return null; }
};

/** Igual que juntarDiarios de src/nube.ts. */
function juntarDiarios(a: Apunte[], b: Apunte[]): Apunte[] {
  const m = new Map<number, Apunte>();
  for (const x of [...a, ...b]) { const y = m.get(x.f); if (!y || (x.m !== undefined && y.m === undefined)) m.set(x.f, x); }
  return [...m.values()].sort((x, y) => x.f - y.f);
}

async function leerViejo(ruta: string): Promise<Buffer> {
  const r = await getBlob(ruta, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) throw new Error(`no se puede leer ${corto(ruta)}`);
  return Buffer.from(await new Response(r.stream).arrayBuffer()); // nada más recibirlo (ver revision4)
}

export const GET = seguro(async (req: Request) => {
  const hacer = new URL(req.url).searchParams.get('hacer') === '1';
  const informe: string[] = [];
  let cursor: string | undefined;
  const rutas: string[] = [];
  do {
    const l = await listBlob({ limit: 1000, cursor });
    rutas.push(...l.blobs.map((b) => b.pathname));
    cursor = l.hasMore ? l.cursor : undefined;
  } while (cursor);

  for (const ruta of rutas) {
    if (ruta.startsWith('fondo/_')) { informe.push(`${ruta}: se deja (es del reloj)`); continue; }
    try {
      const viejo = await leerViejo(ruta);
      if (ruta.startsWith('historial/')) {
        const pv = abrir(viejo);
        if (!pv) { informe.push(`${corto(ruta)}: no se entiende, se deja`); continue; }
        for (let intento = 0; ; intento++) {
          const ahora = await get(ruta);
          const pn = ahora ? abrir(ahora.datos) : null;
          if (ahora && !pn) { informe.push(`${corto(ruta)}: el de Firestore no se entiende, no se toca`); break; }
          const diario = juntarDiarios(pn?.diario ?? [], pv.diario);
          const historial = !pn?.historial ? pv.historial : !pv.historial ? pn.historial : (pv.historial.subido ?? 0) > (pn.historial.subido ?? 0) ? pv.historial : pn.historial;
          const nuevas = diario.length - (pn?.diario.length ?? 0), zip = historial !== (pn?.historial ?? null);
          if (pn && !nuevas && !zip) { informe.push(`${corto(ruta)}: ya estaba todo`); break; }
          const nota = `${corto(ruta)}: ${pn ? 'juntado' : 'copiado'} (${nuevas} escuchas del diario más${zip ? ', y la descarga del zip' : ''})`;
          if (!hacer) { informe.push(`HARÍA ${nota}`); break; }
          try {
            await put(ruta, gzipSync(JSON.stringify({ ...(pn ?? {}), v: 1, diario, historial })), ahora ? { etag: ahora.etag } : { nuevo: true });
            informe.push(nota);
            break;
          } catch (e) {
            if (!(e instanceof HaCambiado) || intento >= 3) throw e; // la app subió justo ahora: se vuelve a juntar
          }
        }
        continue;
      }
      if (await get(ruta)) { informe.push(`${corto(ruta)}: ya existe en Firestore, no se toca`); continue; }
      if (!hacer) { informe.push(`HARÍA ${corto(ruta)}: copiar (${viejo.length} bytes)`); continue; }
      try {
        await put(ruta, viejo, { nuevo: true });
        informe.push(`${corto(ruta)}: copiado`);
      } catch (e) {
        if (!(e instanceof HaCambiado)) throw e;
        informe.push(`${corto(ruta)}: apareció en Firestore a la vez, no se toca`);
      }
    } catch (e) {
      informe.push(`${corto(ruta)}: FALLO ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return json(req, 200, { hacer, total: rutas.length, informe });
});
