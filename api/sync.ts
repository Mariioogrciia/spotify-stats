// La nube de Escuchas: guarda tu historial (el diario y lo que subiste del zip) para tenerlo igual en el móvil y en
// el ordenador. No hay cuentas propias: quien llama enseña su sesión de Spotify, aquí se pregunta a Spotify quién es
// y cada cuenta solo lee y escribe su propio fichero. El contenido llega ya comprimido y no se mira por dentro.
// Al subir se apunta también su ficha (nombre, foto, cuándo), que solo ve el panel de administración (api/admin.ts).
// Cada versión lleva su ETag: quien ya la tiene la enseña al pedirlo (If-None-Match) y, si no ha cambiado, no se baja nada.
// Dónde se guarda: api/_almacen.ts (Firestore).
import { del, etagDe, get, put } from './_almacen.js';
import { apuntarPerfil, hashDe, quien, tocarPerfil, responder, rutaHistorial, rutaPerfil, seguro } from './_comun.js';
import { borrarLlave } from './_fondo.js';
import { borrarAmigos } from './_amigos.js';

const etiqueta = (etag: string) => ({ ETag: `"${etag}"` });
const MAX = 4 * 1024 * 1024; // lo que deja pasar una función de Vercel, con margen

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export const GET = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const hash = await hashDe(me.id);
  // Alguien por el camino puede marcarla como «débil» (W/) al comprimir: es la misma.
  const suya = req.headers.get('if-none-match')?.match(/^(?:W\/)?"([^"]+)"$/)?.[1];
  const bajar = async () => (suya && (await etagDe(rutaHistorial(hash))) === suya ? 'igual' : get(rutaHistorial(hash)));
  const [b] = await Promise.all([bajar(), tocarPerfil(me, hash).catch(() => {})]);
  if (b === 'igual') return responder(req, 304, null, etiqueta(suya!));
  if (!b) return responder(req, 204);
  return responder(req, 200, b.datos, { 'Content-Type': 'application/octet-stream', ...etiqueta(b.etag) });
});

export const PUT = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const datos = await req.arrayBuffer();
  if (!datos.byteLength) return responder(req, 400);
  if (datos.byteLength > MAX) return responder(req, 413);
  const hash = await hashDe(me.id);
  const etag = await put(rutaHistorial(hash), datos);
  await apuntarPerfil(me, hash).catch(() => {});
  return responder(req, 204, null, etiqueta(etag));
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
