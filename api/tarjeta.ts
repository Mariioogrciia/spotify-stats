// Enlaces cortos de compatibilidad: la tarjeta de gustos, que entera hace un enlace larguísimo, se guarda aquí con un
// id corto (#compatibilidad/c<id>). El id sale del propio contenido, así que la misma tarjeta da siempre el mismo
// enlace y no se guarda dos veces.
//   PUT  (con tu sesión de Spotify) → cuerpo: el código largo («z…»/«j…») → { id }
//   GET  ?id=<id> (sin sesión: basta con tener el enlace) → el código largo, en texto
import { get, put } from '@vercel/blob';
import { esTarjeta, json, quien, responder, seguro } from './_comun.js';

const MAX = 16 * 1024;
const ID = /^[A-Za-z0-9_-]{10}$/;
const ruta = (id: string) => `tarjetas/${id}.txt`;

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export const GET = seguro(async (req: Request) => {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!ID.test(id)) return responder(req, 400);
  const b = await get(ruta(id), { access: 'private' }).catch(() => null);
  if (!b || b.statusCode !== 200) return responder(req, 404);
  // Una tarjeta no cambia nunca (su id es su contenido): que se guarde en caché sin miedo.
  return responder(req, 200, b.stream, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable' });
});

export const PUT = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const codigo = (await req.text()).trim();
  if (!codigo || codigo.length > MAX) return responder(req, 413);
  if (!esTarjeta(codigo)) return responder(req, 400);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codigo)));
  const id = Buffer.from(h).toString('base64url').slice(0, 10);
  await put(ruta(id), codigo, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'text/plain; charset=utf-8' });
  return json(req, 200, { id });
});
