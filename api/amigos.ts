// Amigos (ver api/_amigos.ts). Todo con tu sesión de Spotify: aquí se pregunta a Spotify quién eres.
//   GET  ?tz=<minutos>          → tu código, si enseñas tus minutos, tus amigos (nombre, foto, tarjeta y su semana si
//                                 la enseñan), tu semana y las peticiones que te han llegado
//   GET  ?codigo=<código>       → de quién es ese enlace (nombre y foto), para preguntar antes de pedir
//   PUT  ?accion=ficha          → { tarjeta } tu tarjeta de gustos, para que tus amigos se comparen contigo
//   PUT  ?accion=pedir          → { codigo } pedir ser amigo de quien tiene ese código (si él ya te lo había pedido,
//                                 sois amigos ya)
//   PUT  ?accion=aceptar|rechazar|quitar → { id }
//   PUT  ?accion=minutos        → { minutos: true|false }
//   PUT  ?accion=codigo         → un código nuevo (el enlace viejo deja de valer; los amigos siguen)
//   DELETE                      → borra todo lo tuyo de amigos (también te quita de las listas de los demás)
import { del } from './_almacen.js';
import { apuntarPerfil, esTarjeta, hashDe, json, quien, responder, type Yo, seguro } from './_comun.js';
import {
  borrarAmigos, cambiar, darCodigo, duenoDe, juntar, leerCuaderno, MAX_PENDIENTES, paqueteDe, rutaCodigo, semanaDe,
  separar, sonAmigos, type Cuaderno,
} from './_amigos.js';

const HASH = /^[0-9a-f]{64}$/;

export function OPTIONS(req: Request) {
  return responder(req, 204);
}

function fotoDe(me: Yo): string {
  const fotos = [...(me.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (fotos.find((f) => (f.width ?? 0) >= 64) ?? fotos[0])?.url ?? '';
}
const nombreDe = (me: Yo) => me.display_name?.trim() || me.id;

/** Tu cuaderno, con tu nombre y foto al día (y hecho, si es la primera vez). */
function alDia(me: Yo, hash: string) {
  return cambiar(hash, (c) => { c.nombre = nombreDe(me); c.foto = fotoDe(me); }, true) as Promise<Cuaderno>;
}

export const GET = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const hash = await hashDe(me.id);
  const u = new URL(req.url);

  const codigo = u.searchParams.get('codigo');
  if (codigo !== null) {
    const suyo = await duenoDe(codigo);
    const c = suyo ? (await leerCuaderno(suyo))?.c : null;
    if (!suyo || !c) return responder(req, 404);
    const mio = suyo === hash ? null : (await leerCuaderno(hash))?.c;
    return json(req, 200, { nombre: c.nombre, foto: c.foto, yo: suyo === hash, amigos: !!mio && sonAmigos(mio, suyo) });
  }

  const tz = Math.max(-900, Math.min(900, Number(u.searchParams.get('tz')) || 0));
  const ahora = Date.now();
  const yo = await alDia(me, hash);
  const semana = async (h: string) => { const p = await paqueteDe(h); return p ? semanaDe(p.diario, ahora, tz, p.historial) : null; };
  const [amigos, pendientes, miSemana] = await Promise.all([
    Promise.all(yo.amigos.map(async ({ h, desde }) => {
      const c = (await leerCuaderno(h))?.c;
      if (!c || !sonAmigos(c, hash)) return null; // borró sus datos o te quitó
      return { id: h, nombre: c.nombre, foto: c.foto, tarjeta: c.tarjeta, act: c.act, desde, minutos: c.minutos, semana: c.minutos ? await semana(h) : null };
    })),
    Promise.all(yo.pendientes.map(async ({ h, cuando }) => {
      const c = (await leerCuaderno(h))?.c;
      return c ? { id: h, nombre: c.nombre, foto: c.foto, cuando } : null;
    })),
    semana(hash),
  ]);
  return json(req, 200, {
    codigo: yo.codigo, minutos: yo.minutos, tarjeta: !!yo.tarjeta, semana: miSemana,
    amigos: amigos.filter(Boolean), pendientes: pendientes.filter(Boolean),
  });
});

export const PUT = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  const hash = await hashDe(me.id);
  const accion = new URL(req.url).searchParams.get('accion');
  let cuerpo: Record<string, unknown> = {};
  try { cuerpo = (await req.json()) as Record<string, unknown>; } catch { /* sin cuerpo */ }
  const id = typeof cuerpo.id === 'string' && HASH.test(cuerpo.id) ? cuerpo.id : null;

  if (accion === 'ficha') {
    const t = typeof cuerpo.tarjeta === 'string' ? cuerpo.tarjeta.trim() : '';
    if (!t || t.length > 16 * 1024 || !esTarjeta(t)) return responder(req, 400);
    await cambiar(hash, (c) => { c.tarjeta = t; c.act = Date.now(); c.nombre = nombreDe(me); c.foto = fotoDe(me); }, true);
    await apuntarPerfil(me, hash).catch(() => {});
    return responder(req, 204);
  }

  if (accion === 'pedir') {
    const suyo = await duenoDe(typeof cuerpo.codigo === 'string' ? cuerpo.codigo : '');
    if (!suyo) return responder(req, 404);
    if (suyo === hash) return json(req, 400, { error: 'propio' });
    const yo = await alDia(me, hash);
    if (sonAmigos(yo, suyo)) return json(req, 200, { estado: 'amigos' });
    // Si él ya te lo había pedido a ti, no hace falta esperar: sois amigos.
    if (yo.pendientes.some((x) => x.h === suyo)) { await juntar(hash, suyo); return json(req, 200, { estado: 'amigos' }); }
    const c = await cambiar(suyo, (c) => {
      if (!c.pendientes.some((x) => x.h === hash)) c.pendientes = [...c.pendientes, { h: hash, cuando: Date.now() }].slice(-MAX_PENDIENTES);
    });
    if (!c) return responder(req, 404);
    await cambiar(hash, (c) => { if (!c.pedidos.includes(suyo)) c.pedidos.push(suyo); });
    return json(req, 200, { estado: 'pedido' });
  }

  if (accion === 'aceptar' || accion === 'rechazar') {
    if (!id) return responder(req, 400);
    const yo = (await leerCuaderno(hash))?.c;
    if (!yo?.pendientes.some((x) => x.h === id)) return responder(req, 404);
    if (accion === 'aceptar') await juntar(hash, id);
    else {
      await cambiar(hash, (c) => { c.pendientes = c.pendientes.filter((x) => x.h !== id); });
      await cambiar(id, (c) => { c.pedidos = c.pedidos.filter((x) => x !== hash); });
    }
    return responder(req, 204);
  }

  if (accion === 'quitar') {
    if (!id) return responder(req, 400);
    await separar(hash, id);
    return responder(req, 204);
  }

  if (accion === 'minutos') {
    if (typeof cuerpo.minutos !== 'boolean') return responder(req, 400);
    const v = cuerpo.minutos;
    await cambiar(hash, (c) => { c.minutos = v; }, true);
    return responder(req, 204);
  }

  if (accion === 'codigo') {
    const nuevo = await darCodigo(hash);
    let viejo = '';
    await cambiar(hash, (c) => { viejo = c.codigo; c.codigo = nuevo; }, true);
    if (viejo && viejo !== nuevo) await del(rutaCodigo(viejo)).catch(() => {});
    return json(req, 200, { codigo: nuevo });
  }

  return responder(req, 400);
});

export const DELETE = seguro(async (req: Request) => {
  const me = await quien(req);
  if (!me) return responder(req, 401);
  await borrarAmigos(await hashDe(me.id));
  return responder(req, 204);
});
