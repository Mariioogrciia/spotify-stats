// El reloj del segundo plano: una vez por hora pide a Spotify lo último que sonó en cada cuenta con el segundo plano
// activo y lo apunta en su diario de la nube. Spotify solo da las 50 últimas: una hora no da para tantas canciones.
// Lo despiertan varios a la vez porque el cron de GitHub se salta muchas horas: 24 crons de Vercel (el plan gratis solo
// deja crons diarios, así que hay uno por hora; copia en docs/nube/vercel.json) y .github/workflows/segundo-plano.yml
// (cada 10 min, de refuerzo). Da igual cuántos llamen: entre una
// vuelta de verdad y la siguiente tienen que pasar 50 minutos (si no, responde 429 sin tocar Spotify), así que cada
// cuenta gasta como mucho una petición de cuota por hora.
// Si el proyecto tiene CRON_SECRET, hay que llamarlo con «Authorization: Bearer <CRON_SECRET>» (el cron de Vercel ya lo
// manda solo). Sin él, cualquiera puede llamarlo, pero el freno de 50 minutos vale igual: solo adelantaría la recogida.
import { get, list, put } from '@vercel/blob';
import { json, responder } from './_comun.js';
import { apuntarEnNube, guardarLlave, hayClave, leerLlave, LlaveMuerta, recientes, renovar } from './_fondo.js';

const RELOJ = 'fondo/_reloj.json';
const ENTRE = 50 * 60_000;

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

  const resumen = { cuentas: hashes.length, nuevas: 0, caducadas: 0, fallos: 0, vistas: 0 };
  for (const hash of hashes) {
    const llave = await leerLlave(hash);
    if (!llave || llave.caducada) continue;
    try {
      const { at, rt } = await renovar(llave);
      llave.rt = rt;
      const info = { dadas: 0, ultima: 0 };
      // Se miran siempre las de las últimas 24 h aunque ya se hubieran visto: las repetidas se quitan al apuntar (por la
      // hora), y así se recupera lo que una vuelta no pudo guardar.
      const xs = await recientes(at, Math.min(llave.hasta, Date.now() - 24 * 3600_000), info);
      resumen.vistas += xs.length; // las que Spotify dio después de lo ya apuntado (antes de quitar las que ya estaban)
      const nube: Record<string, unknown> = {};
      const n = await apuntarEnNube(hash, xs, nube);
      // Solo se avanza si se guardó: si no, la próxima vuelta las vuelve a probar.
      if (xs.length) llave.hasta = Math.max(llave.hasta, ...xs.map((x) => x.f));
      llave.total += n;
      // Para ver en los registros qué pasa con cada cuenta (sin decir de quién es: 6 letras del hash).
      console.log('cuenta', hash.slice(0, 6), JSON.stringify({ dadas: info.dadas, ultima: new Date(info.ultima).toISOString(), hasta: new Date(llave.hasta).toISOString(), nuevasDeSpotify: xs.length, apuntadas: n, ...nube }));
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
