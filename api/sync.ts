// La nube de Escuchas: guarda tu historial (el diario y lo que subiste del zip) para tenerlo igual en el móvil y en
// el ordenador. No hay cuentas propias: quien llama enseña su sesión de Spotify, aquí se pregunta a Spotify quién es
// y cada cuenta solo lee y escribe su propio fichero. El contenido llega ya comprimido y no se mira por dentro.
// Al subir se apunta también su ficha (nombre, foto, cuándo), que solo ve el panel de administración (api/admin.ts).
// Necesita un almacén de Vercel Blob privado conectado al proyecto (BLOB_READ_WRITE_TOKEN).
import { del, get, put } from '@vercel/blob';
import { apuntarPerfil, hashDe, quien, tocarPerfil, responder, rutaHistorial, rutaPerfil, seguro } from './_comun.js';
import { borrarLlave } from './_fondo.js';
import { borrarAmigos } from './_amigos.js';

const MAX = 4 * 1024 * 1024; // lo que deja pasar una función de Vercel, con margen

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export const GET = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const hash = await hashDe(me.id);
  // El fichero se lee en cuanto llega, sin esperar a la ficha: get() solo devuelve el stream y suelta su Response, y si
  // el recolector de basura pasa antes de leerlo, Node cancela el stream («Response body object should not be disturbed
  // or locked»). Por eso fallaba a ratos, también leyéndolo entero después de la ficha (16-dic).
  const leer = async () => {
    const b = await get(rutaHistorial(hash), { access: 'private', useCache: false });
    return b && b.statusCode === 200 ? new Response(b.stream).arrayBuffer() : null;
  };
  const [datos] = await Promise.all([leer(), tocarPerfil(me, hash).catch(() => {})]);
  if (!datos) return responder(req, 204);
  return responder(req, 200, datos, { 'Content-Type': 'application/octet-stream' });
});

export const PUT = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const datos = await req.arrayBuffer();
  if (!datos.byteLength) return responder(req, 400);
  if (datos.byteLength > MAX) return responder(req, 413);
  const hash = await hashDe(me.id);
  await put(rutaHistorial(hash), datos, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream' });
  await apuntarPerfil(me, hash).catch(() => {});
  return responder(req, 204);
});

export const DELETE = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const hash = await hashDe(me.id);
  // También se deja de contar en segundo plano (si no, el diario volvería a llenarse) y se borra lo de amigos.
  // Si no se puede borrar el historial o la llave, sale 500 y la app no dice «Borrado» (volvería al sincronizar).
  await Promise.all([del(rutaHistorial(hash)), del(rutaPerfil(hash)).catch(() => {}), borrarLlave(hash), borrarAmigos(hash).catch(() => {})]);
  return responder(req, 204);
});
