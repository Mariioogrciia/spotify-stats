// El panel de administración de Escuchas: quién usa la nube y su historial. Solo para las cuentas de Spotify de
// ADMIN_IDS; a cualquier otra se le contesta 403 (con su propio id, para poder darlo de alta).
//   GET            → la lista: { usuarios: [{ hash, tam, subido, perfil }] }
//   GET ?u=<hash>  → el fichero de esa cuenta, tal cual lo sube la app (gzip)
import { get, list } from '@vercel/blob';
import { esAdmin, json, leerPerfil, quien, responder, rutaHistorial } from './_comun.js';

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export async function GET(req: Request) {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  if (!esAdmin(me.id)) return json(req, 403, { tuId: me.id });

  const u = new URL(req.url).searchParams.get('u');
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
    return { hash, tam: b.size, subido: new Date(b.uploadedAt).getTime(), perfil: await leerPerfil(hash) };
  }));
  usuarios.sort((a, b) => b.subido - a.subido);
  return json(req, 200, { usuarios });
}
