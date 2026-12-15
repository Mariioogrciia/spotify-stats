// Comparar periodos: esta semana, este mes o este año frente al anterior, hasta el mismo punto (el mes pasado
// hasta el mismo día y la misma hora), con lo que suben y bajan tus artistas y tus canciones. Sale de tu historial
// (la descarga de Spotify y el diario de la app): Spotify no da tops de un mes cerrado.
import type { Guardado } from './history';

export type Unidad = 'semana' | 'mes' | 'anio';

export interface Puesto { k: number; ms: number; veces: number; antes: number /* puesto antes, desde 0; -1 si no estaba */ }
export interface Comparacion {
  unidad: Unidad;
  ahora: { desde: number; hasta: number; ms: number };
  antes: { desde: number; hasta: number; ms: number };
  /** Si tus datos llegan al principio del periodo anterior (si no, la comparación sería injusta). */
  hayAntes: boolean;
  artistas: Puesto[];
  canciones: Puesto[];
}

/** Dónde empieza el periodo que contiene `d` (la semana, de lunes a domingo). */
function inicio(d: Date, u: Unidad): Date {
  if (u === 'anio') return new Date(d.getFullYear(), 0, 1);
  if (u === 'mes') return new Date(d.getFullYear(), d.getMonth(), 1);
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** El periodo anterior hasta el mismo punto: mismo día de la semana o del mes (el último, si el mes es más corto). */
export function periodos(u: Unidad, ya: Date) {
  const a0 = inicio(ya, u);
  let b0: Date, b1: Date;
  if (u === 'semana') {
    b0 = new Date(a0); b0.setDate(b0.getDate() - 7);
    b1 = new Date(ya); b1.setDate(b1.getDate() - 7);
  } else if (u === 'mes') {
    b0 = new Date(a0.getFullYear(), a0.getMonth() - 1, 1);
    const ult = new Date(a0.getFullYear(), a0.getMonth(), 0).getDate();
    b1 = new Date(b0.getFullYear(), b0.getMonth(), Math.min(ya.getDate(), ult), ya.getHours(), ya.getMinutes(), ya.getSeconds());
  } else {
    b0 = new Date(a0.getFullYear() - 1, 0, 1);
    const ult = new Date(a0.getFullYear() - 1, ya.getMonth() + 1, 0).getDate();
    b1 = new Date(a0.getFullYear() - 1, ya.getMonth(), Math.min(ya.getDate(), ult), ya.getHours(), ya.getMinutes(), ya.getSeconds());
  }
  return { a0: a0.getTime(), a1: ya.getTime(), b0: b0.getTime(), b1: b1.getTime() };
}

/** Ranking por minutos (artistas) o por veces (canciones) de las escuchas que acaban entre `de` y `a`. */
function ranking(g: Guardado, de: number, a: number, porArtista: boolean) {
  const ms = new Map<number, number>(), veces = new Map<number, number>();
  let total = 0;
  // Las escuchas van en orden: se busca desde el final hacia atrás (lo de ahora es lo más reciente).
  for (let i = g.t.length - 1; i >= 0; i--) {
    const fin = g.t[i] * 1000;
    if (fin <= de) break;
    if (fin > a) continue;
    // Los que colaboran en la canción suman lo mismo que el principal, como en el resto del Historial (si no, un
    // artista salía con menos minutos aquí que en su cartel o en el panel).
    const ks = porArtista ? [g.artistaDe[g.c[i]], ...(g.colab?.[g.c[i]] ?? [])] : [g.c[i]];
    for (const k of ks) {
      ms.set(k, (ms.get(k) ?? 0) + g.ms[i]);
      // Una vez cuenta si sonó al menos 30 segundos (como en el resto del historial).
      if (g.ms[i] >= 30_000) veces.set(k, (veces.get(k) ?? 0) + 1);
    }
    total += g.ms[i];
  }
  // Lo que Spotify apuntó sin nombre suma a los minutos del periodo, no a ningún puesto.
  for (let i = (g.nt?.length ?? 0) - 1; i >= 0; i--) {
    const fin = g.nt![i] * 1000;
    if (fin <= de) break;
    if (fin <= a) total += g.nms![i];
  }
  const orden = [...ms.keys()].sort((x, y) => porArtista
    ? (ms.get(y)! - ms.get(x)!) : ((veces.get(y) ?? 0) - (veces.get(x) ?? 0) || ms.get(y)! - ms.get(x)!));
  return { total, orden, ms, veces };
}

export function comparar(g: Guardado, u: Unidad, ya = new Date(), cuantos = 5): Comparacion {
  const p = periodos(u, ya);
  const hacer = (porArtista: boolean) => {
    const A = ranking(g, p.a0, p.a1, porArtista), B = ranking(g, p.b0, p.b1, porArtista);
    const lista = A.orden.slice(0, cuantos).map((k) => ({ k, ms: A.ms.get(k)!, veces: A.veces.get(k) ?? 0, antes: B.orden.indexOf(k) }));
    return { A, B, lista };
  };
  const ar = hacer(true), ca = hacer(false);
  const primero = g.t.length ? g.t[0] * 1000 - g.ms[0] : Infinity;
  return {
    unidad: u,
    ahora: { desde: p.a0, hasta: p.a1, ms: ar.A.total },
    antes: { desde: p.b0, hasta: p.b1, ms: ar.B.total },
    hayAntes: primero <= p.b0 + 864e5 && ar.B.total > 0,
    artistas: ar.lista,
    canciones: ca.lista,
  };
}
