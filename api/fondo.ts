// Escuchas en segundo plano, para cada cuenta (quien llama enseña su sesión de Spotify, como en sync.ts):
//   GET     → { disponible, activo, alta, visto, total, caducada }
//   PUT     → { rt, cid }: la llave que la app pidió solo para esto. Desde ahí, la nube apunta tus escuchas cada hora.
//   DELETE  → se olvida la llave y se deja de apuntar.
import { hashDe, json, quien, responder, seguro } from './_comun.js';
import { borrarLlave, guardarLlave, hayClave, leerLlave, LlaveMuerta, recientes, renovar, apuntarEnNube } from './_fondo.js';

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

export const GET = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  if (!(await hayClave())) return json(req, 200, { disponible: false, activo: false });
  const l = await leerLlave(await hashDe(me.id));
  return json(req, 200, l
    ? { disponible: true, activo: !l.caducada, caducada: !!l.caducada, alta: l.alta, visto: l.visto, total: l.total }
    : { disponible: true, activo: false });
});

export const PUT = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  if (!(await hayClave())) return responder(req, 503);
  const b = (await req.json().catch(() => null)) as { rt?: unknown; cid?: unknown } | null;
  const rt = typeof b?.rt === 'string' ? b.rt : '', cid = typeof b?.cid === 'string' ? b.cid : '';
  if (!rt || rt.length > 2000 || !/^[0-9a-f]{32}$/i.test(cid)) return responder(req, 400);
  const hash = await hashDe(me.id);
  const antes = await leerLlave(hash);
  const llave = { rt, cid, alta: Date.now(), hasta: antes?.hasta ?? 0, visto: 0, total: antes?.total ?? 0 };
  // Se prueba al momento: así se sabe que vale y ya entra lo último que sonó.
  try {
    const { at, rt: nuevo } = await renovar(llave);
    llave.rt = nuevo;
    const xs = await recientes(at, llave.hasta);
    llave.total += await apuntarEnNube(hash, xs);
    if (xs.length) llave.hasta = Math.max(llave.hasta, ...xs.map((x) => x.f));
    llave.visto = Date.now();
  } catch (e) {
    if (e instanceof LlaveMuerta) return responder(req, 400);
  }
  await guardarLlave(hash, llave);
  return json(req, 200, { disponible: true, activo: true, caducada: false, alta: llave.alta, visto: llave.visto, total: llave.total });
});

export const DELETE = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  await borrarLlave(await hashDe(me.id));
  return responder(req, 204);
});
