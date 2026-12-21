// El resumen de cada cuenta para la lista del panel de administración (api/admin.ts): minutos de cada uno de los
// últimos 30 días y sus artistas de esos días. Se saca aquí para que el panel no tenga que bajarse los historiales de
// todos (con 4 personas ya eran 2,3 MB) solo para pintar la lista y «Todos juntos».
// Lee el mismo paquete que sube la app (src/nube.ts): JSON en gzip con los arrays tipados en base64.
import { gunzipSync } from 'node:zlib';
import type { Apunte } from './_fondo.js';

const DIA = 864e5;
export const DIAS_RESUMEN = 30;

export interface Resumen {
  /** Minutos de cada día, del más antiguo (hace 29 días) a hoy, en la hora de quien mira. */
  dias: number[];
  /** Sus artistas de esos 30 días por minutos (los que colaboran también suman), los 15 primeros. */
  artistas: { n: string; ms: number }[];
  /** Escuchas guardadas en total y desde cuándo (ms), para la lista. */
  escuchas: number;
  desde: number | null;
}

export interface Base { t: Uint32Array; ms: Uint32Array; c: Uint32Array; artistaDe: Uint32Array; artistas: string[]; colab?: number[][]; nt?: Uint32Array; nms?: Uint32Array }

const TIPOS = { Uint8Array, Uint16Array, Uint32Array } as const;

/** El paquete de la app, con sus arrays tipados de vuelta. null si no se entiende. */
export function abrirPaquete(gz: Buffer): { diario: Apunte[]; historial: Base | null } | null {
  try {
    const p = JSON.parse(gunzipSync(gz).toString('utf8'), (_, v) => {
      if (v && typeof v === 'object' && typeof v.$t === 'string' && typeof v.b === 'string' && v.$t in TIPOS) {
        const u = new Uint8Array(Buffer.from(v.b, 'base64')); // copia: así empieza alineada
        const T = TIPOS[v.$t as keyof typeof TIPOS];
        return new T(u.buffer, 0, u.byteLength / T.BYTES_PER_ELEMENT);
      }
      return v;
    });
    if (p?.v !== 1 || !Array.isArray(p.diario)) return null;
    const h = p.historial;
    const base = h && h.t instanceof Uint32Array && h.ms && h.c && h.artistaDe && Array.isArray(h.artistas) ? (h as Base) : null;
    return { diario: p.diario as Apunte[], historial: base };
  } catch {
    return null;
  }
}

/** Como conDiario() de la app: lo del diario cuenta a partir de donde acaba lo subido. `tz`: getTimezoneOffset(). */
export function resumir(p: { diario: Apunte[]; historial: Base | null }, ahora: number, tz: number): Resumen {
  const dia = (finMs: number) => Math.floor((finMs - tz * 60_000) / DIA);
  const hoy = dia(ahora), primero = hoy - DIAS_RESUMEN + 1;
  const dias = new Array<number>(DIAS_RESUMEN).fill(0);
  const art = new Map<string, { n: string; ms: number }>();
  const sumar = (finMs: number, ms: number, artistas: string[]) => {
    const k = dia(finMs) - primero;
    if (k < 0 || k >= DIAS_RESUMEN) return;
    dias[k] += ms / 60_000;
    for (const a of new Set(artistas.map((x) => x.trim()).filter(Boolean))) {
      const clave = a.toLocaleLowerCase('es');
      const x = art.get(clave) ?? { n: a, ms: 0 };
      x.ms += ms;
      art.set(clave, x);
    }
  };
  const b = p.historial;
  let escuchas = 0, desde: number | null = null;
  let fin = -1;
  if (b && b.t.length) {
    escuchas += b.t.length;
    desde = b.t[0] * 1000 - b.ms[0];
    fin = b.t[b.t.length - 1];
    for (let i = b.t.length - 1; i >= 0; i--) {
      const f = b.t[i] * 1000;
      if (dia(f) < primero) break;
      const c = b.c[i];
      sumar(f, b.ms[i], [b.artistas[b.artistaDe[c]], ...(b.colab?.[c] ?? []).map((a) => b.artistas[a])]);
    }
  }
  p.diario.forEach((x, i) => {
    if (Math.round(x.f / 1000) <= fin) return;
    const ms = x.m ?? Math.max(0, Math.min(x.d, i ? x.f - p.diario[i - 1].f : Infinity));
    escuchas++;
    desde ??= x.f - ms;
    sumar(x.f, ms, [x.a, ...(x.o ?? [])]);
  });
  return {
    dias: dias.map((x) => Math.round(x)),
    artistas: [...art.values()].sort((x, y) => y.ms - x.ms).slice(0, 15),
    escuchas, desde,
  };
}
