// Dónde guarda la nube sus ficheros: Firestore, en un proyecto de Google sin facturación. Antes era Vercel Blob, pero su
// plan gratis da 2.000 escrituras al mes y en diciembre de 2026 suspendió el almacén. Firestore da 20.000 al día y, sin
// tarjeta, al pasarse no cobra: falla hasta el día siguiente.
// Se usa como un almacén de ficheros: cada ruta es un documento de `ficheros`, con el contenido en `d`. Un documento no
// puede pasar de 1 MiB, así que lo que sobra va en `trozos`. Primero se escriben los trozos, con el nombre de su versión,
// y luego el documento, que es el que dice qué versión vale: así nunca se lee un fichero a medias.
// No hay ninguna clave guardada: Google se fía del pase que Vercel da a este proyecto (docs/nube/LEEME.md).
// GOOGLE_PROYECTO: el id y el número del proyecto de Google, así: `id/número`.
import { randomUUID } from 'node:crypto';

/** El fichero ha cambiado desde que se leyó (o ya existe, si tenía que ser nuevo). */
export class HaCambiado extends Error {}

const TROZO = 900_000;

interface Valor { stringValue?: string; integerValue?: string; bytesValue?: string }
interface Documento { name: string; fields?: Record<string, Valor>; updateTime: string }
interface Escritura { update?: { name: string; fields: Record<string, Valor> }; delete?: string; currentDocument?: { exists?: boolean; updateTime?: string } }

// ---------- Hablar con Firestore ----------

/** Para probar en local con el emulador de Google, que no mira quién entra. */
const emulador = () => process.env.FIRESTORE_EMULATOR_HOST;
function elProyecto(): string[] {
  const x = (process.env.GOOGLE_PROYECTO ?? '').trim().split('/');
  if (x.length !== 2) throw new Error('Falta GOOGLE_PROYECTO');
  return x;
}
const proyecto = () => (emulador() ? 'demo-escuchas' : elProyecto()[0]);
const raiz = () => `projects/${proyecto()}/databases/(default)/documents`;

let deVercel = '';
/** El pase con el que Vercel dice quién es este proyecto. Viene en cada petición (lo apunta `seguro`, en _comun.ts). */
export const recordarPase = (t: string | null) => { if (t) deVercel = t; };

async function canjear(url: string, cuerpo: object, llave?: string): Promise<Record<string, string>> {
  const r = await fetch(url, {
    method: 'POST', body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', ...(llave ? { Authorization: `Bearer ${llave}` } : {}) },
  });
  if (!r.ok) throw new Error(`Google no da acceso (${new URL(url).hostname}, ${r.status}): ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as Record<string, string>;
}

/** Cambia el pase de Vercel por uno de Google, que vale una hora. */
async function nuevoPase(): Promise<{ texto: string; hasta: number }> {
  if (!deVercel) throw new Error('Vercel no ha dado su pase (x-vercel-oidc-token)');
  const de = await canjear('https://sts.googleapis.com/v1/token', {
    audience: `//iam.googleapis.com/projects/${elProyecto()[1]}/locations/global/workloadIdentityPools/vercel/providers/vercel`,
    grantType: 'urn:ietf:params:oauth:grant-type:token-exchange', requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
    scope: 'https://www.googleapis.com/auth/cloud-platform', subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt', subjectToken: deVercel,
  });
  const cuenta = `nube-escuchas@${elProyecto()[0]}.iam.gserviceaccount.com`;
  const p = await canjear(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${cuenta}:generateAccessToken`,
    { scope: ['https://www.googleapis.com/auth/datastore'] }, de.access_token);
  return { texto: p.accessToken, hasta: Date.parse(p.expireTime) };
}

let pase: { texto: string; hasta: number } | null = null, pidiendo: Promise<void> | null = null;
async function autorizacion(): Promise<string> {
  if (emulador()) return 'Bearer owner';
  if (!pase || pase.hasta < Date.now() + 120_000) {
    pidiendo ??= nuevoPase().then((p) => { pase = p; }).finally(() => { pidiendo = null; });
    await pidiendo;
  }
  return `Bearer ${pase!.texto}`;
}

async function pedir<T>(metodo: 'commit' | 'batchGet' | 'runQuery', cuerpo: object): Promise<T> {
  const url = `${emulador() ? `http://${emulador()}` : 'https://firestore.googleapis.com'}/v1/${raiz()}:${metodo}`;
  for (let intento = 0; ; intento++) {
    const r = await fetch(url, {
      method: 'POST', body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(20_000),
      headers: { Authorization: await autorizacion(), 'Content-Type': 'application/json' },
    });
    if (r.ok) return (await r.json()) as T;
    const texto = await r.text();
    const estado = /"status":\s*"([A-Z_]+)"/.exec(texto)?.[1] ?? String(r.status);
    if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(estado) && metodo === 'commit') throw new HaCambiado(estado);
    // Un choque o un tropiezo del servidor: se prueba otra vez. Con el cupo agotado no sirve de nada.
    if ((estado === 'ABORTED' || r.status >= 500) && intento < 3) {
      await new Promise((s) => setTimeout(s, 150 * 2 ** intento + Math.random() * 100));
      continue;
    }
    throw new Error(`Firestore ${metodo}: ${estado} ${/"message":\s*"([^"]*)"/.exec(texto)?.[1] ?? ''}`.trim());
  }
}

// ---------- Ficheros ----------

const id = (ruta: string) => encodeURIComponent(ruta.replaceAll('/', '~'));
const nombre = (ruta: string) => `${raiz()}/ficheros/${id(ruta)}`;
const textoDe = (d: Documento, campo: string) => d.fields?.[campo]?.stringValue ?? '';
const numeroDe = (d: Documento, campo: string) => Number(d.fields?.[campo]?.integerValue ?? 0);
/** Los nombres de los trozos de una versión de un fichero (el primero va en su documento). */
const trozosDe = (ruta: string, v: string, n: number) => Array.from({ length: Math.max(0, n - 1) }, (_, i) => `${raiz()}/trozos/${id(ruta)}~${v}~${i + 1}`);
const bytes = (d: Documento) => Buffer.from(d.fields?.d?.bytesValue ?? '', 'base64');

async function leer(nombres: string[], campos?: string[]): Promise<Map<string, Documento>> {
  const xs = await pedir<{ found?: Documento }[]>('batchGet', { documents: nombres, ...(campos ? { mask: { fieldPaths: campos } } : {}) });
  return new Map(xs.flatMap((x) => (x.found ? [[x.found.name, x.found] as const] : [])));
}
const escribir = (writes: Escritura[]) => pedir<{ writeResults: { updateTime: string }[] }>('commit', { writes });
/** Si un trozo suelto no se puede quitar, solo ocupa sitio: no es motivo para que falle lo demás. */
const quitarTrozos = async (nombres: string[]) => {
  if (nombres.length) await escribir(nombres.map((x) => ({ delete: x }))).catch((e) => console.error('trozos sueltos', e));
};

export interface Fichero { datos: Buffer<ArrayBuffer>; texto: () => string; etag: string }

/** Un fichero, o null si no existe. Si Firestore falla, lanza un error: no es lo mismo que no estar. */
export async function get(ruta: string): Promise<Fichero | null> {
  for (let intento = 0; intento < 5; intento++) {
    const d = (await leer([nombre(ruta)])).get(nombre(ruta));
    if (!d) return null;
    const nombres = trozosDe(ruta, textoDe(d, 'v'), numeroDe(d, 'n'));
    const resto = nombres.length ? await leer(nombres) : new Map<string, Documento>();
    if (resto.size < nombres.length) continue; // lo han cambiado a mitad de lectura
    const datos = Buffer.concat([bytes(d), ...nombres.map((x) => bytes(resto.get(x)!))]);
    return { datos, texto: () => datos.toString('utf8'), etag: d.updateTime };
  }
  throw new Error('El fichero cambia sin parar');
}

/** La ETag de un fichero sin leer su contenido, o null si no existe. */
export const etagDe = async (ruta: string): Promise<string | null> => (await leer([nombre(ruta)], ['v'])).get(nombre(ruta))?.updateTime ?? null;

/**
 * Guarda un fichero entero y devuelve su ETag nueva. `si`: solo si sigue siendo el de esa ETag, o solo si no existía
 * (`nuevo`).
 */
export async function put(ruta: string, contenido: string | ArrayBuffer | Uint8Array, si?: { etag?: string; nuevo?: boolean }): Promise<string> {
  const b = typeof contenido === 'string' ? Buffer.from(contenido) : contenido instanceof ArrayBuffer ? Buffer.from(contenido) : Buffer.from(contenido.buffer, contenido.byteOffset, contenido.byteLength);
  const n = Math.max(1, Math.ceil(b.length / TROZO));
  const parte = (i: number): Valor => ({ bytesValue: b.subarray(i * TROZO, (i + 1) * TROZO).toString('base64') });
  for (let intento = 0; ; intento++) {
    const antes = (await leer([nombre(ruta)], ['n', 'v'])).get(nombre(ruta));
    if ((si?.nuevo && antes) || (si?.etag && antes?.updateTime !== si.etag)) throw new HaCambiado(ruta);
    const v = randomUUID(), nombres = trozosDe(ruta, v, n);
    let etag: string;
    try {
      await Promise.all(nombres.map((x, i) => escribir([{ update: { name: x, fields: { d: parte(i + 1) } } }])));
      const { writeResults } = await escribir([{
        update: { name: nombre(ruta), fields: { ruta: { stringValue: ruta }, tam: { integerValue: String(b.length) }, n: { integerValue: String(n) }, v: { stringValue: v }, d: parte(0) } },
        currentDocument: antes ? { updateTime: antes.updateTime } : { exists: false },
      }]);
      etag = writeResults[0].updateTime;
    } catch (e) {
      // Puede haberse guardado aunque la respuesta se perdiera: antes de quitar los trozos se mira qué versión vale. Si ni
      // eso se puede mirar, sale el error y los trozos se quedan.
      const ahora = (await leer([nombre(ruta)], ['v'])).get(nombre(ruta));
      if (!ahora || textoDe(ahora, 'v') !== v) {
        await quitarTrozos(nombres);
        if (!(e instanceof HaCambiado) || si || intento >= 5) throw e;
        continue; // otro ha guardado a la vez y aquí da igual cuál quede: se guarda encima
      }
      etag = ahora.updateTime;
    }
    if (antes) await quitarTrozos(trozosDe(ruta, textoDe(antes, 'v'), numeroDe(antes, 'n')));
    return etag;
  }
}

/** Borra un fichero con sus trozos. Si no existe, no pasa nada. */
export async function del(ruta: string): Promise<void> {
  const d = (await leer([nombre(ruta)], ['n', 'v'])).get(nombre(ruta));
  if (d) await escribir([nombre(ruta), ...trozosDe(ruta, textoDe(d, 'v'), numeroDe(d, 'n'))].map((x) => ({ delete: x })));
}

/** Los ficheros cuya ruta empieza así, sin su contenido. */
export async function list(prefijo: string): Promise<{ ruta: string; tam: number; subido: number }[]> {
  const campo = { fieldPath: 'ruta' };
  const xs = await pedir<{ document?: Documento }[]>('runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'ficheros' }], select: { fields: [campo, { fieldPath: 'tam' }] }, orderBy: [{ field: campo }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: campo, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: prefijo } } },
        { fieldFilter: { field: campo, op: 'LESS_THAN', value: { stringValue: `${prefijo}\uf8ff` } } },
      ] } },
    },
  });
  return xs.flatMap(({ document: d }) => (d ? [{ ruta: textoDe(d, 'ruta'), tam: numeroDe(d, 'tam'), subido: Date.parse(d.updateTime) }] : []));
}
