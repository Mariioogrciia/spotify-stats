// El reloj del segundo plano: una vez por hora pide a Spotify lo último que sonó en cada cuenta con el segundo plano
// activo y lo apunta en su diario de la nube. Spotify solo da las 50 últimas: una hora no da para tantas canciones.
// Lo despiertan varios a la vez porque el cron de GitHub se salta muchas horas: 24 crons de Vercel (el plan gratis solo
// deja crons diarios, así que hay uno por hora; copia en docs/nube/vercel.json) y .github/workflows/segundo-plano.yml
// (cada 10 min, de refuerzo). Da igual cuántos llamen: entre una
// vuelta de verdad y la siguiente tienen que pasar 50 minutos (si no, responde {espera} sin tocar Spotify; con 200 y no 429,
// que en la app saldría como error en la consola), así que cada
// cuenta gasta como mucho una petición de cuota por hora.
// Además lo despierta la app cada vez que alguien la abre (?de=app, src/nube.ts): así, aunque fallen los dos relojes,
// basta con que una persona cualquiera abra Escuchas para que se recoja lo de todos. Cada llamada queda en la bitácora
// (fondo/_bitacora.json), que enseña el panel de administración.
// Si el proyecto tiene CRON_SECRET, hay que llamarlo con «Authorization: Bearer <CRON_SECRET>» (el cron de Vercel ya lo
// manda solo). Sin él, cualquiera puede llamarlo, pero el freno de 50 minutos vale igual: solo adelantaría la recogida.
import { get, list, put } from './_almacen.js';
import { apuntarLlamada } from './_bitacora.js';
import { json, responder, seguro } from './_comun.js';
import { apuntarEnNube, guardarLlave, hayClave, leerLlave, LlaveMuerta, recientes, renovar } from './_fondo.js';

const RELOJ = 'fondo/_reloj.json';
const ENTRE = 50 * 60_000;
/**
 * Lo que ya sabe esta instancia: cuándo fue la última vuelta y hasta cuándo no hace falta apuntar más llamadas vacías.
 * Así, llamar muchas veces seguidas no lee ni escribe nada en Firestore (gratis hay un tope al día).
 */
let sabida = 0, calladoHasta = 0;
/** Quién despierta al reloj: el cron de Vercel (lo dice su User-Agent), GitHub (?de=github), la app al abrirse (?de=app)… */
function quienLlama(req: Request): string {
  if (/vercel-cron/i.test(req.headers.get('user-agent') ?? '')) return 'vercel';
  const de = new URL(req.url).searchParams.get('de') ?? '';
  return /^[a-z]{1,12}$/.test(de) ? de : 'otro';
}

async function recoger(req: Request): Promise<Response> {
  const secreto = process.env.CRON_SECRET?.trim();
  if (secreto && req.headers.get('authorization') !== `Bearer ${secreto}`) return responder(req, 401);
  if (!(await hayClave())) return json(req, 200, { cuentas: 0, nota: 'Falta CLAVE_FONDO' });

  const espera = (ultima: number) => json(req, 200, { espera: Math.ceil((ultima + ENTRE - Date.now()) / 1000) });
  if (Date.now() - sabida < ENTRE && Date.now() < calladoHasta) return espera(sabida);
  const r = await get(RELOJ);
  const ultima = r ? (JSON.parse(r.texto()) as { t?: number }).t ?? 0 : 0;
  sabida = ultima;
  const de = quienLlama(req);
  console.log('reloj', de, ultima ? `última vuelta hace ${Math.round((Date.now() - ultima) / 60_000)} min` : 'sin vueltas');
  if (Date.now() - ultima < ENTRE) {
    calladoHasta = Date.now() + 10 * 60_000;
    await apuntarLlamada({ t: Date.now(), de, vuelta: false });
    return espera(ultima);
  }
  sabida = Date.now();
  await put(RELOJ, JSON.stringify({ t: sabida }));

  const hashes = (await list('fondo/')).flatMap((b) => b.ruta.match(/^fondo\/([0-9a-f]{64})\.bin$/)?.[1] ?? []);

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
  await apuntarLlamada({ t: Date.now(), de, vuelta: true, nuevas: resumen.nuevas, cuentas: hashes.length, fallos: resumen.fallos + resumen.caducadas });
  return json(req, 200, resumen);
}

export const GET = seguro(recoger);
export const POST = seguro(recoger);
