// La nube de Escuchas: guarda tu historial (el diario y lo que subiste del zip) para tenerlo igual en el móvil y en
// el ordenador. No hay cuentas propias: quien llama enseña su sesión de Spotify, aquí se pregunta a Spotify quién es
// y cada cuenta solo lee y escribe su propio fichero. El contenido llega ya comprimido y no se mira por dentro.
// Necesita un almacén de Vercel Blob privado conectado al proyecto (BLOB_READ_WRITE_TOKEN).
import { del, get, put } from '@vercel/blob';

const MAX = 4 * 1024 * 1024; // lo que deja pasar una función de Vercel, con margen

const cors = (req: Request): Record<string, string> => ({
  'Access-Control-Allow-Origin': req.headers.get('origin') ?? '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});
const responder = (req: Request, status: number, body: BodyInit | null = null, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { ...cors(req), 'Cache-Control': 'no-store', ...extra } });

/** De quién es la sesión: el id de la cuenta de Spotify, o null si el token no vale. */
async function quien(req: Request): Promise<string | null> {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return null;
  const r = await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const me = (await r.json()) as { id?: string };
  return me.id ?? null;
}

/** El fichero de cada cuenta: por el hash del id, para que en el almacén no se lea de quién es. */
async function ruta(id: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`escuchas:${id}`)));
  return `historial/${[...h].map((b) => b.toString(16).padStart(2, '0')).join('')}.bin`;
}

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export async function GET(req: Request) {
  const id = await quien(req);
  if (!id) return responder(req, 401);
  const b = await get(await ruta(id), { access: 'private', useCache: false });
  if (!b || b.statusCode !== 200) return responder(req, 204);
  return responder(req, 200, b.stream, { 'Content-Type': 'application/octet-stream' });
}

export async function PUT(req: Request) {
  const id = await quien(req);
  if (!id) return responder(req, 401);
  const datos = await req.arrayBuffer();
  if (!datos.byteLength) return responder(req, 400);
  if (datos.byteLength > MAX) return responder(req, 413);
  await put(await ruta(id), datos, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream' });
  return responder(req, 204);
}

export async function DELETE(req: Request) {
  const id = await quien(req);
  if (!id) return responder(req, 401);
  await del(await ruta(id)).catch(() => {});
  return responder(req, 204);
}
