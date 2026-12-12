// El reloj del segundo plano: cada hora (lo llama .github/workflows/segundo-plano.yml; el cron de Vercel gratis solo
// deja una vez al día) pide a Spotify lo último que sonó en cada cuenta con el segundo plano activo y lo apunta en su
// diario de la nube. Spotify solo da las 50 últimas: una hora no da para tantas canciones.
// Si el proyecto tiene CRON_SECRET, hay que llamarlo con «Authorization: Bearer <CRON_SECRET>». Sin él, cualquiera puede
// llamarlo, pero entre una vuelta y otra tienen que pasar 10 minutos: no hace daño, solo adelanta la recogida.
import { get, list, put } from '@vercel/blob';
import { json, responder } from './_comun.js';
import { apuntarEnNube, guardarLlave, hayClave, leerLlave, LlaveMuerta, recientes, renovar } from './_fondo.js';

const RELOJ = 'fondo/_reloj.json';
const ENTRE = 10 * 60_000;

async function recoger(req: Request): Promise<Response> {
  const secreto = process.env.CRON_SECRET?.trim();
  if (secreto && req.headers.get('authorization') !== `Bearer ${secreto}`) return responder(req, 401);
  if (!(await hayClave())) return json(req, 200, { cuentas: 0, nota: 'Falta CLAVE_FONDO' });

  const r = await get(RELOJ, { access: 'private', useCache: false }).catch(() => null);
  const ultima = r && r.statusCode === 200 ? ((await new Response(r.stream).json().catch(() => ({}))) as { t?: number }).t ?? 0 : 0;
  if (Date.now() - ultima < ENTRE) return json(req, 429, { espera: Math.ceil((ultima + ENTRE - Date.now()) / 1000) });
  await put(RELOJ, JSON.stringify({ t: Date.now() }), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });

  const hashes: string[] = [];
  let cursor: string | undefined;
  do {
    const l = await list({ prefix: 'fondo/', cursor, limit: 1000 });
    for (const b of l.blobs) { const m = b.pathname.match(/^fondo\/([0-9a-f]{64})\.bin$/); if (m) hashes.push(m[1]); }
    cursor = l.hasMore ? l.cursor : undefined;
  } while (cursor);

  const resumen = { cuentas: hashes.length, nuevas: 0, caducadas: 0, fallos: 0 };
  for (const hash of hashes) {
    const llave = await leerLlave(hash);
    if (!llave || llave.caducada) continue;
    try {
      const { at, rt } = await renovar(llave);
      llave.rt = rt;
      const xs = await recientes(at, llave.hasta);
      const n = await apuntarEnNube(hash, xs);
      if (xs.length) llave.hasta = Math.max(llave.hasta, ...xs.map((x) => x.f));
      llave.total += n;
      resumen.nuevas += n;
    } catch (e) {
      if (e instanceof LlaveMuerta) { llave.caducada = true; llave.rt = ''; resumen.caducadas++; }
      else { resumen.fallos++; console.error(`segundo plano ${hash.slice(0, 8)}:`, e); }
    }
    llave.visto = Date.now();
    await guardarLlave(hash, llave).catch((e) => console.error('guardar llave', e));
  }
  console.log('segundo plano', resumen);
  return json(req, 200, resumen);
}

export const GET = recoger;
export const POST = recoger;
