// Los artistas que ya conoces: los que tienen al menos un minuto en tu historial (descarga y diario), también si solo
// colaboran. «Para descubrir» los descarta: alguien puede no estar en tu top de 6 meses y ser de los que más has puesto.
import type { Guardado } from './history';
import { claveNombre } from './nombre';
import { historialLocal } from './racha';

let hecho: { g: Guardado; s: Set<string> } | null = null;

/** Sus nombres, en la forma que se compara (claveNombre). Vacío si aún no hay historial. */
export async function artistasOidos(): Promise<Set<string>> {
  const g = await historialLocal().catch(() => null);
  if (!g) return new Set();
  if (hecho?.g !== g) {
    const ms = new Float64Array(g.artistas.length);
    for (let i = 0; i < g.t.length; i++) {
      const c = g.c[i];
      ms[g.artistaDe[c]] += g.ms[i];
      for (const a of g.colab?.[c] ?? []) ms[a] += g.ms[i];
    }
    hecho = { g, s: new Set(g.artistas.filter((_, a) => ms[a] >= 60_000).map(claveNombre)) };
  }
  return hecho.s;
}
