// El panel de administración de Escuchas: quién usa la nube y su historial. Solo para las cuentas de Spotify de
// ADMIN_IDS; a cualquier otra se le contesta 403 (con su propio id, para poder darlo de alta).
//   GET ?yo=1      → { admin: true | false } (para enseñar el botón del panel; a cualquiera)
//   GET            → la lista: { usuarios: [{ hash, tam, subido, perfil, fondo }] } (fondo: el segundo plano, sin la llave)
//   GET ?u=<hash>  → el fichero de esa cuenta, tal cual lo sube la app (gzip)
import { get, list } from '@vercel/blob';
import { leerLlave } from './_fondo.js';
import { esAdmin, json, leerPerfil, quien, responder, rutaHistorial } from './_comun.js';

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export async function GET(req: Request) {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const q = new URL(req.url).searchParams;
  // Solo la pregunta de si eres admin, con 200 siempre (un 403 saldría como error en la consola de todo el mundo).
  if (q.has('yo')) return json(req, 200, { admin: esAdmin(me.id) });
  if (!esAdmin(me.id)) return json(req, 403, { tuId: me.id });
  const u = q.get('u');
  if (u) {
    if (!/^[0-9a-f]{64}$/.test(u)) return responder(req, 400);
    const b = await get(rutaHistorial(u), { access: 'private', useCache: false });
    if (!b || b.statusCode !== 200) return responder(req, 404);
    return responder(req, 200, b.stream, { 'Content-Type': 'application/octet-stream' });
  }

  const blobs: { pathname: string; size: number; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix: 'historial/', cursor, limit: 1000 });
    blobs.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const usuarios = await Promise.all(blobs.map(async (b) => {
    const hash = b.pathname.slice('historial/'.length, -'.bin'.length);
    const [perfil, llave] = await Promise.all([leerPerfil(hash), leerLlave(hash)]);
    const fondo = llave ? { alta: llave.alta, visto: llave.visto, total: llave.total, caducada: !!llave.caducada } : null;
    return { hash, tam: b.size, subido: new Date(b.uploadedAt).getTime(), perfil, fondo };
  }));
  usuarios.sort((a, b) => b.subido - a.subido);
  return json(req, 200, { usuarios });
}
