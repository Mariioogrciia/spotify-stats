// Tu historial descargado de Spotify (en tu cuenta, Privacidad, «Descargar tus datos»). Se lee en el navegador, del zip
// tal cual o de sus .json, y se guarda solo en este navegador (IndexedDB), aparte para cada cuenta de Spotify.
// Del zip solo se abren los ficheros del historial de escuchas: los demás (tus datos personales) ni se leen.
// De cada escucha se guarda lo justo: cuándo acabó, cuánto sonó, qué canción y de quién (y el id de la canción, si
// viene) y, del ampliado, cómo sonó: si iba en aleatorio, sin conexión, cómo empezó y acabó y en qué tipo de aparato
// (iPhone, ordenador, altavoz…). Nunca la IP, el país, el modelo ni la versión del aparato, ni nada más del fichero.
import { claveNombre } from './nombre';
import { indiceZip, leerTexto, ZipIlegible } from './zip';

export { ZipIlegible };

/** Como en Spotify, una escucha cuenta como reproducción a partir de 30 s; las más cortas son saltadas. */
export const UMBRAL = 30_000;

/** De dónde sale cada escucha: del historial ampliado (desde el primer día) o de los datos de la cuenta (el último año). */
const AMPLIADO = 1, DE_CUENTA = 0;
/** Lo que ha ido apuntando la app de tus recientes (src/diario.ts): solo se junta en memoria, nunca se guarda aquí. */
export const DIARIO = 2;

/** Una escucha mientras se junta lo subido con lo guardado. `t`: cuándo acabó, en segundos desde 1970 (UTC). */
/** `otros`: los que colaboran en la canción (solo lo que apunta el diario: la descarga trae solo el principal). */
interface Escucha { t: number; ms: number; cancion: string; artista: string; id: string; fuente: number; x: number; otros?: string[] }

/**
 * Cómo sonó (solo el ampliado), en un número: bit 0, que se sabe; 1, aleatorio; 2, sin conexión; 3-4, cómo acabó
 * (FIN); 5-6, cómo empezó (INICIO); 7-10, en qué aparato (APARATOS; 0, no se sabe). 0: no se sabe (los datos de la cuenta, el diario o lo subido antes de guardarlo).
 */
export const FIN = ['Hasta el final', 'Las pasas', 'Vuelves atrás', 'Paras o cierras'] as const;
export const INICIO = ['Las eliges tú', 'Siguen solas', 'Saltando desde otra', 'Otras'] as const;
/** Los tipos de aparato, por su número en `x`. El orden no se toca: es lo que está guardado (también lo lee la app de
 *  iPhone, en Aparatos.swift). «ios» a secas, lo que dice Spotify desde hace años, cuenta como iPhone. */
export const APARATOS = ['', 'iPhone', 'iPad', 'Móvil Android', 'Tableta Android', 'Windows', 'Mac', 'Linux', 'Navegador', 'Altavoz', 'Tele', 'Consola', 'Coche', 'Reloj', 'Otros'] as const;
/** De más concreto a menos: «Partner android_tv…» es una tele, y «web_player windows 10», un navegador. */
const DE_PLATAFORMA: [RegExp, (typeof APARATOS)[number]][] = [
  [/web_?player/, 'Navegador'],
  [/playstation|\bps[345]\b|xbox|nintendo/, 'Consola'],
  [/watch|wear_?os|garmin|fitbit|tizen_wearable/, 'Reloj'],
  [/car_?thing|carplay|android_?auto|automotive|tesla|\bcar\b/, 'Coche'],
  [/cast_audio|google_?home|\bnest|sonos|echo|alexa|amazon_salmon|homepod|speaker|\bbose|denon|heos|yamaha|bluesound|marshall|libratone|\bjbl|harman/, 'Altavoz'],
  [/[_ ]tv\b|^tv|\btv[_;]|webos|tizen|roku|chromecast|\bcast|fire_?tv|appletv|tvos/, 'Tele'],
  [/ipad/, 'iPad'],
  [/^ios|iphone|ipod/, 'iPhone'],
  [/android[-_ ]tablet/, 'Tableta Android'],
  [/android/, 'Móvil Android'],
  [/windows phone/, 'Otros'],
  [/^windows/, 'Windows'],
  [/os ?x|macos|darwin/, 'Mac'],
  [/linux/, 'Linux'],
];
const yaVistas = new Map<string, number>();
/** El tipo de aparato de lo que pone en `platform`, como posición en APARATOS. */
export function aparatoDe(platform: unknown): number {
  if (typeof platform !== 'string' || !platform.trim() || platform === 'not_applicable') return 0;
  let n = yaVistas.get(platform);
  if (n === undefined) {
    const p = platform.trim().toLowerCase();
    n = APARATOS.indexOf(DE_PLATAFORMA.find(([r]) => r.test(p))?.[1] ?? 'Otros');
    yaVistas.set(platform, n);
  }
  return n;
}
function como(x: Record<string, unknown>): number {
  const fin = x.reason_end, ini = x.reason_start;
  const f = fin === 'trackdone' ? 0 : fin === 'fwdbtn' ? 1 : fin === 'backbtn' ? 2 : 3;
  const i = ini === 'clickrow' || ini === 'playbtn' ? 0 : ini === 'trackdone' ? 1 : ini === 'fwdbtn' || ini === 'backbtn' ? 2 : 3;
  return 1 | (x.shuffle === true ? 2 : 0) | (x.offline === true ? 4 : 0) | (f << 3) | (i << 5);
}
interface Podcast { t: number; ms: number; show: string; fuente: number }
/** Una escucha que Spotify apunta sin decir qué sonó (sin canción, artista ni programa): solo cuándo y cuánto. */
interface SinNombre { t: number; ms: number }

/**
 * Lo que se guarda: las escuchas en columnas de números y cada nombre una sola vez. Las canciones son iguales si
 * tienen el mismo título y el mismo artista (aunque cambien mayúsculas o el id: Spotify reedita a veces).
 */
export interface Guardado {
  v: 1;
  /** Cuándo se subió por última vez (ms). */
  subido: number;
  /** Cada canción: su título, su artista (posición en `artistas`) y su id de Spotify ('' si no viene). */
  canciones: string[]; artistaDe: Uint32Array; ids: string[];
  artistas: string[];
  /** Los que colaboran en cada canción (posiciones en `artistas`); solo de lo que apunta el diario. Cuentan los
   *  mismos minutos que el principal. */
  colab?: number[][];
  /** Escuchas de música, de la más antigua a la más reciente: fin (s), ms, canción y de dónde sale. */
  t: Uint32Array; ms: Uint32Array; c: Uint32Array; f: Uint8Array;
  /** Cómo sonó cada una (ver `como`). No está en lo guardado antes de que existiera. */
  x?: Uint16Array;
  /** Pódcast, aparte: fin (s), ms, programa (posición en `shows`) y de dónde sale. */
  shows: string[]; pt: Uint32Array; pms: Uint32Array; ps: Uint32Array; pf: Uint8Array;
  /** Lo que sonó sin nombre en el ampliado (Spotify a veces deja en blanco canción y artista): fin (s) y ms. Cuenta en
   *  tus minutos pero en ningún top. No está en lo guardado antes de que existiera. */
  nt?: Uint32Array; nms?: Uint32Array;
}

// ---------- Leer lo subido ----------

const nombreDe = (ruta: string) => ruta.split(/[\\/]/).pop() ?? '';
/** Los ficheros del historial, por su nombre: los del ampliado (Streaming_History_Audio_…, antes endsong_…) y los de
 *  los datos de la cuenta (StreamingHistory_music_…, StreamingHistory_podcast_…). Los vídeos y lo demás, no. */
export const esDelHistorial = (ruta: string) => /^(Streaming_History_(Audio|Video)_|endsong_|StreamingHistory)[^\\/]*\.json$/i.test(nombreDe(ruta));

const ID = /^spotify:track:([0-9A-Za-z]{22})$/;
/** Fin de una escucha de los datos de la cuenta: «2025-12-10 21:15», en UTC. */
function finDeCuenta(s: unknown): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(String(s));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) / 1000 : NaN;
}

/** Pasa a `musica` y `pods` las escuchas de un fichero. Devuelve cuántas ha entendido, o -1 si no es una lista. */
function leerEscuchas(datos: unknown, musica: Escucha[], pods: Podcast[], anon: SinNombre[]): number {
  if (!Array.isArray(datos)) return -1;
  let n = 0;
  for (const r of datos) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    let t: number, ms: number, cancion: unknown, artista: unknown, show: unknown, id = '', fuente: number, cx = 0;
    if ('ts' in x) {
      t = Date.parse(String(x.ts)) / 1000;
      ms = Number(x.ms_played);
      cancion = x.master_metadata_track_name;
      artista = x.master_metadata_album_artist_name;
      // Los audiolibros van con los pódcast, por su título.
      show = x.episode_show_name || x.audiobook_title;
      id = ID.exec(String(x.spotify_track_uri ?? ''))?.[1] ?? '';
      fuente = AMPLIADO;
      cx = ('reason_end' in x || 'shuffle' in x ? como(x) : 0) | (aparatoDe(x.platform) << 7);
    } else if ('endTime' in x) {
      t = finDeCuenta(x.endTime);
      ms = Number(x.msPlayed);
      cancion = x.trackName;
      artista = x.artistName;
      show = x.podcastName;
      fuente = DE_CUENTA;
    } else continue;
    if (!(t >= 0 && t < 2 ** 32) || !(ms >= 0)) continue;
    t = Math.round(t);
    ms = Math.min(Math.round(ms), 2 ** 32 - 1);
    // Sin título ni artista (audiolibros, entradas vacías) no es música; con programa, es un pódcast.
    if (typeof cancion === 'string' && cancion && typeof artista === 'string' && artista) musica.push({ t, ms, cancion, artista, id, fuente, x: cx });
    else if (typeof show === 'string' && show) pods.push({ t, ms, show, fuente });
    // El ampliado trae a veces escuchas con todo en blanco menos cuándo y cuánto: son minutos tuyos igual.
    else if (fuente === AMPLIADO && ms > 0) anon.push({ t, ms });
    else continue;
    n++;
  }
  return n;
}

export interface Lectura {
  musica: Escucha[]; pods: Podcast[]; anon: SinNombre[];
  /** Ficheros del historial leídos, los que no se han podido leer y lo subido que no era del historial. */
  leidos: string[]; fallidos: string[]; ignorados: string[];
  /** Si algún zip no se ha podido abrir, por qué. */
  zip?: ZipIlegible;
}

/** Lee lo subido: zips de la descarga de datos o los .json del historial. `avance(hechos, total)` cuenta ficheros. */
export async function leerSubida(ficheros: File[], avance: (hechos: number, total: number) => void): Promise<Lectura> {
  const l: Lectura = { musica: [], pods: [], anon: [], leidos: [], fallidos: [], ignorados: [] };
  const tareas: { nombre: string; texto: () => Promise<string> }[] = [];
  for (const f of ficheros) {
    if (/\.zip$/i.test(f.name)) {
      try {
        const dentro = (await indiceZip(f)).filter((e) => esDelHistorial(e.nombre));
        if (!dentro.length) l.ignorados.push(f.name);
        for (const e of dentro) tareas.push({ nombre: nombreDe(e.nombre), texto: () => leerTexto(f, e) });
      } catch (e) {
        if (!(e instanceof ZipIlegible)) throw e;
        l.zip = e;
        l.fallidos.push(f.name);
      }
    } else if (esDelHistorial(f.name)) tareas.push({ nombre: f.name, texto: () => f.text() });
    else l.ignorados.push(f.name);
  }
  for (const [i, x] of tareas.entries()) {
    avance(i, tareas.length);
    // Entre fichero y fichero se deja pintar el avance.
    await new Promise((r) => setTimeout(r));
    try {
      const n = leerEscuchas(JSON.parse(await x.texto()), l.musica, l.pods, l.anon);
      (n < 0 ? l.fallidos : l.leidos).push(x.nombre);
    } catch (e) {
      if (e instanceof ZipIlegible) l.zip = e;
      l.fallidos.push(x.nombre);
    }
  }
  avance(tareas.length, tareas.length);
  return l;
}

// ---------- Juntar con lo guardado ----------

function desplegar(g: Guardado): { musica: Escucha[]; pods: Podcast[]; anon: SinNombre[] } {
  return {
    musica: Array.from(g.t, (t, i) => {
      const c = g.c[i];
      return { t, ms: g.ms[i], cancion: g.canciones[c], artista: g.artistas[g.artistaDe[c]], id: g.ids[c], fuente: g.f[i], x: g.x?.[i] ?? 0, otros: g.colab?.[c]?.map((a) => g.artistas[a]) };
    }),
    pods: Array.from(g.pt, (t, i) => ({ t, ms: g.pms[i], show: g.shows[g.ps[i]], fuente: g.pf[i] })),
    anon: g.nt && g.nms ? Array.from(g.nt, (t, i) => ({ t, ms: g.nms![i] })) : [],
  };
}

function sinRepetir<T>(xs: T[], clave: (x: T) => string): T[] {
  const vistas = new Set<string>();
  return xs.filter((x) => {
    const k = clave(x);
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

/**
 * Junta lo subido con lo que ya había. Del ampliado se queda todo; de los datos de la cuenta, solo lo posterior a la
 * última escucha del ampliado (lo anterior ya está, con más detalle). La misma escucha subida dos veces cuenta una.
 */
export function juntar(antes: Guardado | null, l: Pick<Lectura, 'musica' | 'pods'> & { anon?: SinNombre[] }, subido = Date.now()): Guardado {
  const ya = antes ? desplegar(antes) : { musica: [], pods: [], anon: [] };
  // Lo nuevo primero: si una escucha ya estaba, se queda la recién subida (puede traer más, como cómo sonó).
  const musica = [...l.musica, ...ya.musica], pods = [...l.pods, ...ya.pods];
  let fin = -1;
  for (const e of [...musica, ...pods]) if (e.fuente === AMPLIADO && e.t > fin) fin = e.t;
  const vale = (e: { t: number; fuente: number }) => e.fuente === AMPLIADO || e.t > fin;
  const m = sinRepetir(musica.filter(vale), (e) => `${e.fuente}|${e.t}|${e.ms}|${claveNombre(e.cancion)}|${claveNombre(e.artista)}`);
  const p = sinRepetir(pods.filter(vale), (e) => `${e.fuente}|${e.t}|${e.ms}|${claveNombre(e.show)}`);
  // Las sin nombre solo salen del ampliado: la misma (cuándo y cuánto) subida dos veces cuenta una.
  const n = sinRepetir([...(l.anon ?? []), ...ya.anon], (e) => `${e.t}|${e.ms}`);
  m.sort((a, b) => a.t - b.t);
  p.sort((a, b) => a.t - b.t);
  n.sort((a, b) => a.t - b.t);
  return compactar(m, p, n, subido);
}

function compactar(m: Escucha[], p: Podcast[], n: SinNombre[], subido: number): Guardado {
  const artistas: string[] = [], canciones: string[] = [], artistaDe: number[] = [], ids: string[] = [];
  const deArtista = new Map<string, number>(), deCancion = new Map<string, number>();
  const t = new Uint32Array(m.length), ms = new Uint32Array(m.length), c = new Uint32Array(m.length), f = new Uint8Array(m.length);
  const x = new Uint16Array(m.length);
  const colab: number[][] = [];
  const artista = (nombre: string) => {
    const ka = claveNombre(nombre);
    let a = deArtista.get(ka);
    if (a === undefined) { a = artistas.push(nombre) - 1; deArtista.set(ka, a); }
    return a;
  };
  m.forEach((e, i) => {
    const a = artista(e.artista);
    const kc = `${a}|${claveNombre(e.cancion)}`;
    let k = deCancion.get(kc);
    if (k === undefined) { k = canciones.push(e.cancion) - 1; artistaDe.push(a); ids.push(e.id); deCancion.set(kc, k); }
    else if (!ids[k] && e.id) ids[k] = e.id;
    for (const o of e.otros ?? []) {
      const b = artista(o);
      if (b === a) continue;
      const l = (colab[k] ??= []);
      if (!l.includes(b)) l.push(b);
    }
    t[i] = e.t; ms[i] = e.ms; c[i] = k; f[i] = e.fuente; x[i] = e.x;
  });
  const shows: string[] = [], deShow = new Map<string, number>();
  const pt = new Uint32Array(p.length), pms = new Uint32Array(p.length), ps = new Uint32Array(p.length), pf = new Uint8Array(p.length);
  p.forEach((e, i) => {
    const k = claveNombre(e.show);
    let s = deShow.get(k);
    if (s === undefined) { s = shows.push(e.show) - 1; deShow.set(k, s); }
    pt[i] = e.t; pms[i] = e.ms; ps[i] = s; pf[i] = e.fuente;
  });
  const sinNombre = n.length ? { nt: Uint32Array.from(n, (e) => e.t), nms: Uint32Array.from(n, (e) => e.ms) } : {};
  return { v: 1, subido, canciones, artistaDe: Uint32Array.from(artistaDe), ids, artistas, ...(colab.length ? { colab } : {}), t, ms, c, f, x, shows, pt, pms, ps, pf, ...sinNombre };
}

// ---------- Guardado en este navegador (IndexedDB), uno por cuenta ----------

const DB = 'escuchas', ALMACEN = 'historial';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(ALMACEN);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => mal(req.error);
    req.onblocked = () => mal(new Error('IndexedDB bloqueada'));
  });
}

async function operar<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((ok, mal) => {
      const tx = db.transaction(ALMACEN, modo), req = fn(tx.objectStore(ALMACEN));
      tx.oncomplete = () => ok(req.result as T);
      tx.onerror = () => mal(tx.error ?? req.error);
      tx.onabort = () => mal(tx.error ?? new Error('Guardado cancelado'));
    });
  } finally {
    db.close();
  }
}

/** Cualquier otra cosa guardada en el mismo almacén (p. ej. la caché de géneros), por clave. */
export const leerGuardado = <T>(clave: string) => operar<T | undefined>('readonly', (s) => s.get(clave));
export const ponerGuardado = (clave: string, v: unknown) => operar<IDBValidKey>('readwrite', (s) => s.put(v, clave));

export async function cargarHistorial(cuenta: string): Promise<Guardado | null> {
  const g = await operar<Guardado | undefined>('readonly', (s) => s.get(cuenta));
  return g?.v === 1 ? g : null;
}
export const guardarHistorial = (cuenta: string, g: Guardado) => operar<IDBValidKey>('readwrite', (s) => s.put(g, cuenta));
export const borrarHistorial = (cuenta: string) => operar<undefined>('readwrite', (s) => s.delete(cuenta));

/** Una escucha del diario: cuándo acabó (ms), cuánto dura la canción, título, artista e id. */
/** Una escucha del diario: cuándo acabó, cuánto dura, canción, artista e id; `m`, cuánto sonó si se sabe (las saltadas). */
/** `o`: los demás artistas de la canción (los que colaboran), si los hay. */
export interface Apunte { f: number; d: number; n: string; a: string; id: string; m?: number; o?: string[] }
const claveDiario = (cuenta: string) => `diario:${cuenta}`;
export async function cargarDiario(cuenta: string): Promise<Apunte[]> {
  const x = await operar<{ v: 1; e: Apunte[] } | undefined>('readonly', (s) => s.get(claveDiario(cuenta)));
  return x?.v === 1 && Array.isArray(x.e) ? x.e : [];
}
export const guardarDiario = (cuenta: string, e: Apunte[]) => operar<IDBValidKey>('readwrite', (s) => s.put({ v: 1, e }, claveDiario(cuenta)));
export const borrarDiario = (cuenta: string) => operar<undefined>('readwrite', (s) => s.delete(claveDiario(cuenta)));

// ---------- Cifras ----------

/** Lo guardado más la fecha local de cada escucha (año, mes, día, hora y día de la semana), para sacar cifras. */
export interface Historial {
  g: Guardado;
  anio: Uint16Array; mes: Uint8Array; hora: Uint8Array; semana: Uint8Array;
  /** Días desde 1970 de la fecha local: dos días seguidos se diferencian en 1. */
  dia: Int32Array;
  /** Año local de cada escucha de pódcast. */
  panio: Uint16Array;
  /** De cada escucha sin nombre (`g.nt`): año, mes, hora, día de la semana y día, como los de arriba. */
  sin: { anio: Uint16Array; mes: Uint8Array; hora: Uint8Array; semana: Uint8Array; dia: Int32Array };
  /** Años con música, del más reciente al más antiguo. */
  anios: number[];
  /** Si hay algo del historial ampliado. Sin él, es solo el último año (los datos de la cuenta). */
  ampliado: boolean;
  /** Si todo sale del diario de la app (aún no se ha subido ninguna descarga). */
  soloDiario: boolean;
}

/**
 * Lo guardado antes de reconocer los nombres escritos de otra forma (src/nombre.ts) puede tener el mismo artista o la
 * misma canción dos veces: si es así, se rehace juntándolos. Si no, se queda tal cual (no cuesta nada).
 */
function unificar(g: Guardado): Guardado {
  const repite = (xs: string[]) => new Set(xs.map(claveNombre)).size < xs.length;
  const canciones = Array.from(g.canciones, (c, k) => `${claveNombre(g.artistas[g.artistaDe[k]])}|${claveNombre(c)}`);
  if (!repite(g.artistas) && !repite(canciones) && !repite(g.shows)) return g;
  const d = desplegar(g);
  return compactar(d.musica, d.pods, d.anon, g.subido);
}

export function preparar(g: Guardado): Historial {
  g = unificar(g);
  const n = g.t.length, nn = g.nt?.length ?? 0;
  const h: Historial = {
    g, anio: new Uint16Array(n), mes: new Uint8Array(n), hora: new Uint8Array(n), semana: new Uint8Array(n),
    dia: new Int32Array(n), panio: new Uint16Array(g.pt.length),
    sin: { anio: new Uint16Array(nn), mes: new Uint8Array(nn), hora: new Uint8Array(nn), semana: new Uint8Array(nn), dia: new Int32Array(nn) }, anios: [], ampliado: g.f.includes(AMPLIADO),
    soloDiario: !g.f.some((f) => f !== DIARIO),
  };
  // Los husos horarios van de cuarto en cuarto de hora: dentro de un mismo cuarto, la fecha local no cambia.
  let cuarto = -1, y = 0, mo = 0, ho = 0, se = 0, d = 0;
  const fecha = (t: number) => {
    const q = Math.floor(t / 900);
    if (q === cuarto) return;
    cuarto = q;
    const x = new Date(t * 1000);
    y = x.getFullYear(); mo = x.getMonth(); ho = x.getHours(); se = (x.getDay() + 6) % 7;
    d = Date.UTC(y, mo, x.getDate()) / 864e5;
  };
  for (let i = 0; i < n; i++) {
    fecha(g.t[i]);
    h.anio[i] = y; h.mes[i] = mo; h.hora[i] = ho; h.semana[i] = se; h.dia[i] = d;
  }
  cuarto = -1;
  for (let i = 0; i < g.pt.length; i++) { fecha(g.pt[i]); h.panio[i] = y; }
  cuarto = -1;
  for (let i = 0; i < nn; i++) {
    fecha(g.nt![i]);
    h.sin.anio[i] = y; h.sin.mes[i] = mo; h.sin.hora[i] = ho; h.sin.semana[i] = se; h.sin.dia[i] = d;
  }
  h.anios = [...new Set(h.anio)].sort((a, b) => b - a);
  return h;
}

/** Un año (`clave` = el año) o un mes (`clave` = año × 12 + mes, con enero = 0). */
export interface Periodo { clave: number; ms: number }

export interface Resumen {
  anio: number | null;
  /** Cuándo empezó la primera escucha y cuándo acabó la última (ms). */
  desde: number; hasta: number;
  ms: number; podcastMs: number;
  /** De `ms`, lo que Spotify apuntó sin decir qué canción era. */
  sinNombreMs: number;
  /** Minutos por año si hay al menos tres años en lo que se mira; si no, por mes. Sin huecos entre medias. */
  unidad: 'anio' | 'mes'; periodos: Periodo[];
  /** Todas las escuchas, las de 30 s o más y las más cortas. */
  entradas: number; reproducciones: number; saltadas: number;
  /** Canciones y artistas con al menos una reproducción. */
  canciones: number; artistas: number;
  /** Hasta 100, por minutos. `c`: su canción con id más escuchada, para buscar su foto (-1 si no hay). */
  topArtistas: { a: number; ms: number; c: number }[];
  /** Hasta 100, por reproducciones. */
  topCanciones: { c: number; veces: number; ms: number }[];
  /** ms por [día de la semana, lunes = 0][hora]. */
  calor: number[][];
  /** La racha más larga de días seguidos con alguna reproducción (días desde 1970). */
  racha: { dias: number; desde: number; hasta: number } | null;
  /** El año (o mes) con más minutos y los del anterior, si lo hay. */
  mejor: { clave: number; ms: number; antes: number | null } | null;
  /** El artista que más años (o meses) ha estado en tu top 5: en cuántos (`en`) de cuántos (`de`) y desde cuándo. */
  fiel: { a: number; c: number; en: number; de: number; primero: number } | null;
  /** La que más veces has quitado antes de 30 s, y si aun así está entre las 100 que más pones. */
  saltada: { c: number; veces: number; enTop: boolean } | null;
  /** La primera reproducción: qué canción y cuándo empezó (ms). */
  primera: { c: number; t: number } | null;
  /** El día con más minutos (días desde 1970) y la canción que más sonó ese día. */
  diaRecord: { dia: number; ms: number; c: number } | null;
  /** Solo en un año con historial de antes: artistas que suenan por primera vez y el que más minutos se llevó. */
  nuevos: { cuantos: number; a: number; c: number; ms: number } | null;
  /** Cómo escuchas, de las escuchas que lo traen (`n`): en aleatorio, sin conexión (ms), y cómo acaban y empiezan. */
  como: { n: number; ms: number; aleatorio: number; offlineMs: number; fin: number[]; inicio: number[]; /** ms en cada uno de APARATOS. */ aparatos: number[] } | null;
  /** ms de cada día (días desde 1970) con música. */
  porDia: Map<number, number>;
  /** La sesión más larga (se corta tras más de 30 min sin música): cuánto duró, cuándo empezó y acabó (ms) y cuántas sonaron. */
  maraton: { ms: number; ini: number; fin: number; n: number } | null;
  /** La canción puesta más veces seguidas (cada una de 30 s o más) y el día. */
  bucle: { c: number; veces: number; dia: number } | null;
  /** Artistas nuevos (sin ninguna reproducción antes) en cada periodo de `periodos`, y los 5 nuevos con más minutos. */
  descubiertos: { porPeriodo: { clave: number; n: number }[]; top: { a: number; c: number; ms: number }[] };
  /** Puesto (1 a 10, o null si más abajo) de tus 5 artistas en cada periodo de `periodos`. */
  carrera: { a: number; puestos: (number | null)[] }[];
  /** Los pódcast que más suenan: programa (posición en `shows`) y ms. */
  topShows: { s: number; ms: number }[];
}

const indices = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Las cifras de todo el historial (`anio` null) o de un año. */
export function resumir(h: Historial, anio: number | null): Resumen {
  const { g } = h;
  // Las escuchas van en orden, así que las de un año están juntas.
  let i0 = 0, i1 = g.t.length;
  if (anio !== null) {
    i0 = h.anio.indexOf(anio);
    if (i0 < 0) i0 = i1;
    else for (i1 = i0; i1 < g.t.length && h.anio[i1] === anio; i1++);
  }
  const nA = g.artistas.length, nC = g.canciones.length;
  const msA = new Float64Array(nA), msC = new Float64Array(nC), veces = new Uint32Array(nC), saltos = new Uint32Array(nC);
  const conReproduccion = new Uint8Array(nA);
  const calor = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const porMes = new Map<number, number>(), artistasPorMes = new Map<number, Map<number, number>>();
  const dias: number[] = [], msDia = new Map<number, number>();
  let ms = 0, reproducciones = 0, saltadas = 0, primera: Resumen['primera'] = null;

  for (let i = i0; i < i1; i++) {
    const m = g.ms[i], c = g.c[i], a = g.artistaDe[c], mes = h.anio[i] * 12 + h.mes[i];
    ms += m; msA[a] += m; msC[c] += m;
    calor[h.semana[i]][h.hora[i]] += m;
    msDia.set(h.dia[i], (msDia.get(h.dia[i]) ?? 0) + m);
    porMes.set(mes, (porMes.get(mes) ?? 0) + m);
    let am = artistasPorMes.get(mes);
    if (!am) artistasPorMes.set(mes, (am = new Map()));
    am.set(a, (am.get(a) ?? 0) + m);
    // Los que colaboran suman lo mismo que el principal (como en Recientes, la canción cuenta para todos).
    const otros = g.colab?.[c];
    if (otros) for (const b of otros) { msA[b] += m; am.set(b, (am.get(b) ?? 0) + m); if (m >= UMBRAL) conReproduccion[b] = 1; }
    if (m >= UMBRAL) {
      reproducciones++; veces[c]++; conReproduccion[a] = 1;
      primera ??= { c, t: g.t[i] * 1000 - m };
      if (dias[dias.length - 1] !== h.dia[i]) dias.push(h.dia[i]);
    } else { saltadas++; saltos[c]++; }
  }

  // Lo que sonó sin nombre: suma a tus minutos, al mapa de horas y a cada día, pero a ningún top.
  let sinNombreMs = 0;
  for (let i = 0; i < (g.nt?.length ?? 0); i++) {
    const s = h.sin;
    if (anio !== null && s.anio[i] !== anio) continue;
    const m = g.nms![i], mes = s.anio[i] * 12 + s.mes[i];
    sinNombreMs += m;
    calor[s.semana[i]][s.hora[i]] += m;
    msDia.set(s.dia[i], (msDia.get(s.dia[i]) ?? 0) + m);
    porMes.set(mes, (porMes.get(mes) ?? 0) + m);
  }
  ms += sinNombreMs;

  // Por año si hay al menos tres; si no, por mes (con uno o dos años, las columnas por año dicen poco).
  const porAnio = new Map<number, number>();
  for (const [k, v] of porMes) porAnio.set(Math.floor(k / 12), (porAnio.get(Math.floor(k / 12)) ?? 0) + v);
  const unidad: Resumen['unidad'] = anio === null && porAnio.size >= 3 ? 'anio' : 'mes';
  const deUnidad = unidad === 'anio' ? porAnio : porMes;
  const claves = [...deUnidad.keys()];
  const lo = Math.min(...claves), hi = Math.max(...claves);
  const periodos = claves.length ? indices(hi - lo + 1).map((k) => ({ clave: lo + k, ms: deUnidad.get(lo + k) ?? 0 })) : [];

  let mejor: Resumen['mejor'] = null;
  if (periodos.filter((p) => p.ms > 0).length >= 2) {
    const b = periodos.reduce((x, y) => (y.ms > x.ms ? y : x));
    mejor = { clave: b.clave, ms: b.ms, antes: deUnidad.get(b.clave - 1) ?? null };
  }

  // Su canción con id más escuchada: con ella se encuentra al artista en Spotify sin buscarlo por el nombre.
  const suCancion = new Int32Array(nA).fill(-1);
  for (let c = 0; c < nC; c++) {
    if (!msC[c] || !g.ids[c]) continue;
    const a = g.artistaDe[c];
    if (suCancion[a] < 0 || msC[c] > msC[suCancion[a]]) suCancion[a] = c;
  }
  const topArtistas = indices(nA).filter((a) => msA[a] > 0).sort((x, y) => msA[y] - msA[x]).slice(0, 100)
    .map((a) => ({ a, ms: msA[a], c: suCancion[a] }));
  const topCanciones = indices(nC).filter((c) => veces[c] > 0).sort((x, y) => veces[y] - veces[x] || msC[y] - msC[x]).slice(0, 100)
    .map((c) => ({ c, veces: veces[c], ms: msC[c] }));

  // El más fiel: el que más años (o meses) ha estado en tu top 5 de ese año (o mes). Hacen falta al menos tres.
  let fiel: Resumen['fiel'] = null;
  const artistasPor = unidad === 'anio' ? new Map<number, Map<number, number>>() : artistasPorMes;
  if (unidad === 'anio') {
    for (const [k, am] of artistasPorMes) {
      const y = Math.floor(k / 12);
      let ay = artistasPor.get(y);
      if (!ay) artistasPor.set(y, (ay = new Map()));
      for (const [a, v] of am) ay.set(a, (ay.get(a) ?? 0) + v);
    }
  }
  if (artistasPor.size >= 3) {
    const en = new Map<number, number>(), primero = new Map<number, number>();
    for (const [k, am] of [...artistasPor].sort((x, y) => x[0] - y[0])) {
      for (const [a] of [...am].sort((x, y) => y[1] - x[1]).slice(0, 5)) {
        en.set(a, (en.get(a) ?? 0) + 1);
        if (!primero.has(a)) primero.set(a, k);
      }
    }
    const [a, n] = [...en].sort((x, y) => y[1] - x[1] || msA[y[0]] - msA[x[0]])[0];
    if (n >= 2) fiel = { a, c: suCancion[a], en: n, de: artistasPor.size, primero: primero.get(a)! };
  }

  let saltada: Resumen['saltada'] = null;
  for (let c = 0; c < nC; c++) if (saltos[c] >= 2 && (!saltada || saltos[c] > saltada.veces)) saltada = { c, veces: saltos[c], enTop: false };
  if (saltada) saltada.enTop = topCanciones.some((x) => x.c === saltada!.c);

  let racha: Resumen['racha'] = null;
  for (let k = 0, ini = 0; k < dias.length; k++) {
    if (k && dias[k] !== dias[k - 1] + 1) ini = k;
    if (!racha || k - ini + 1 > racha.dias) racha = { dias: k - ini + 1, desde: dias[ini], hasta: dias[k] };
  }

  let diaRecord: Resumen['diaRecord'] = null;
  for (const [dia, v] of msDia) if (!diaRecord || v > diaRecord.ms) diaRecord = { dia, ms: v, c: -1 };
  if (diaRecord) {
    const delDia = new Map<number, number>();
    for (let i = i0; i < i1; i++) if (h.dia[i] === diaRecord.dia) delDia.set(g.c[i], (delDia.get(g.c[i]) ?? 0) + g.ms[i]);
    // Si ese día solo sonó lo que no tiene nombre, no hay canción que decir.
    diaRecord.c = [...delDia].sort((x, y) => y[1] - x[1])[0]?.[0] ?? -1;
  }

  // Descubrimientos: artistas que no habían sonado (30 s o más) antes de este año.
  let nuevos: Resumen['nuevos'] = null;
  if (anio !== null && i0 > 0) {
    const antes = new Uint8Array(nA);
    for (let i = 0; i < i0; i++) if (g.ms[i] >= UMBRAL) antes[g.artistaDe[g.c[i]]] = 1;
    let cuantos = 0, mejor = -1;
    for (let a = 0; a < nA; a++) {
      if (!conReproduccion[a] || antes[a]) continue;
      cuantos++;
      if (mejor < 0 || msA[a] > msA[mejor]) mejor = a;
    }
    if (mejor >= 0) nuevos = { cuantos, a: mejor, c: suCancion[mejor], ms: msA[mejor] };
  }

  let comoR: Resumen['como'] = null;
  if (g.x) {
    const cm = { n: 0, ms: 0, aleatorio: 0, offlineMs: 0, fin: [0, 0, 0, 0], inicio: [0, 0, 0, 0], aparatos: APARATOS.map(() => 0) };
    for (let i = i0; i < i1; i++) {
      const x = g.x[i];
      if (!(x & 1)) continue;
      cm.n++; cm.ms += g.ms[i];
      if (x & 2) cm.aleatorio++;
      if (x & 4) cm.offlineMs += g.ms[i];
      cm.fin[(x >> 3) & 3]++; cm.inicio[(x >> 5) & 3]++;
      cm.aparatos[(x >> 7) & 15] += g.ms[i];
    }
    if (cm.n) comoR = cm;
  }

  // Maratón: la sesión más larga. Bucle: la misma canción seguida más veces.
  let maraton: Resumen['maraton'] = null, bucle: Resumen['bucle'] = null;
  for (let i = i0, ini = -1, n = 0, finAntes = -Infinity, seguidas = 0; i < i1; i++) {
    const fin = g.t[i] * 1000, empieza = fin - g.ms[i];
    if (empieza - finAntes > 30 * 60_000) { ini = empieza; n = 0; }
    n++;
    finAntes = Math.max(finAntes, fin);
    if (!maraton || finAntes - ini > maraton.ms) maraton = { ms: finAntes - ini, ini, fin: finAntes, n };
    if (g.ms[i] >= UMBRAL) {
      seguidas = i > i0 && g.c[i] === g.c[i - 1] && g.ms[i - 1] >= UMBRAL ? seguidas + 1 : 1;
      if (seguidas >= 2 && (!bucle || seguidas > bucle.veces)) bucle = { c: g.c[i], veces: seguidas, dia: h.dia[i] };
    } else seguidas = 0;
  }

  // Descubrimientos: la primera reproducción de cada artista en todo el historial, contada en su periodo.
  const primeraVez = new Int32Array(nA).fill(-1);
  for (let i = 0; i < g.t.length; i++) if (g.ms[i] >= UMBRAL && primeraVez[g.artistaDe[g.c[i]]] < 0) primeraVez[g.artistaDe[g.c[i]]] = i;
  const nuevosPor = new Map<number, number>(), nuevosAqui: number[] = [];
  for (let a = 0; a < nA; a++) {
    const i = primeraVez[a];
    if (i < i0 || i >= i1) continue;
    nuevosAqui.push(a);
    const k = unidad === 'anio' ? h.anio[i] : h.anio[i] * 12 + h.mes[i];
    nuevosPor.set(k, (nuevosPor.get(k) ?? 0) + 1);
  }
  const descubiertos: Resumen['descubiertos'] = {
    porPeriodo: periodos.map((p) => ({ clave: p.clave, n: nuevosPor.get(p.clave) ?? 0 })),
    top: nuevosAqui.sort((x, y) => msA[y] - msA[x]).slice(0, 5).map((a) => ({ a, c: suCancion[a], ms: msA[a] })),
  };

  // La carrera: el puesto de tus 5 primeros en cada periodo (solo hasta el 10).
  const puestoEn = new Map<number, Map<number, number>>();
  for (const [k, am] of artistasPor) puestoEn.set(k, new Map([...am].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([a], i) => [a, i + 1])));
  const carrera = periodos.length >= 2
    ? topArtistas.slice(0, 5).map(({ a }) => ({ a, puestos: periodos.map((p) => puestoEn.get(p.clave)?.get(a) ?? null) }))
    : [];

  let podcastMs = 0;
  const msShow = new Map<number, number>();
  for (let i = 0; i < g.pt.length; i++) {
    if (anio !== null && h.panio[i] !== anio) continue;
    podcastMs += g.pms[i];
    msShow.set(g.ps[i], (msShow.get(g.ps[i]) ?? 0) + g.pms[i]);
  }
  const topShows = [...msShow].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([s, ms]) => ({ s, ms }));

  return {
    anio, ms, podcastMs, sinNombreMs, unidad, periodos, calor, topArtistas, topCanciones, fiel, saltada, mejor, primera, diaRecord, nuevos, como: comoR, porDia: msDia, maraton, bucle, descubiertos, carrera, topShows,
    desde: i1 > i0 ? g.t[i0] * 1000 - g.ms[i0] : 0, hasta: i1 > i0 ? g.t[i1 - 1] * 1000 : 0,
    entradas: i1 - i0, reproducciones, saltadas,
    canciones: veces.reduce((s, v) => s + (v > 0 ? 1 : 0), 0), artistas: conReproduccion.reduce((s, v) => s + v, 0),
    racha: racha && racha.dias >= 2 ? racha : null,
  };
}

/** Lo que más pusiste tal día como hoy en el año más reciente que lo tenga (antes de este): cuántos años hace. */
export interface TalDia { hace: number; dia: number; c: number; veces: number; ms: number }

export function talDiaComoHoy(h: Historial, hoy = new Date()): TalDia | null {
  const { g, dia } = h, mes = hoy.getMonth(), d = hoy.getDate();
  // Las escuchas van en orden, así que `dia` no baja: se busca el primer índice de ese día.
  const desde = (x: number) => {
    let lo = 0, hi = dia.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (dia[m] < x) lo = m + 1; else hi = m; }
    return lo;
  };
  for (let y = hoy.getFullYear() - 1; y >= (h.anios[h.anios.length - 1] ?? y); y--) {
    const f = new Date(Date.UTC(y, mes, d));
    if (f.getUTCDate() !== d) continue; // un 29 de febrero que ese año no existe
    const x = f.getTime() / 864e5, veces = new Map<number, number>(), msDe = new Map<number, number>();
    let ms = 0;
    for (let i = desde(x); i < dia.length && dia[i] === x; i++) {
      ms += g.ms[i];
      msDe.set(g.c[i], (msDe.get(g.c[i]) ?? 0) + g.ms[i]);
      if (g.ms[i] >= UMBRAL) veces.set(g.c[i], (veces.get(g.c[i]) ?? 0) + 1);
    }
    if (!veces.size) continue;
    const [c, n] = [...veces].sort((a, b) => b[1] - a[1] || msDe.get(b[0])! - msDe.get(a[0])!)[0];
    return { hace: hoy.getFullYear() - y, dia: x, c, veces: n, ms };
  }
  return null;
}
