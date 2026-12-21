// Prueba la app de verdad (el build servido con vite preview) contra un Spotify SIMULADO: la entrada con PKCE,
// la renovación del token, la Web API con sus errores (403, 429, sin red…) y las portadas.
// Todo lo que devuelve es de prueba: los artistas y canciones del juego de datos de las maquetas, con sus
// portadas guardadas en design/maquetas/img. Las capturas llevan la etiqueta «DATOS SIMULADOS».
//
// Necesita Playwright con Chromium. Uso:
//   VITE_SPOTIFY_CLIENT_ID=prueba npm run build && npm run preview     (en otra terminal)
//   node pruebas/spotify-simulado.cjs [carpeta de capturas] [escenario,escenario…]
// El escenario «sinid» va aparte: con un build sin VITE_SPOTIFY_CLIENT_ID.
// Las pruebas de Recientes fijan la fecha del navegador (AHORA_FIJO) para que «Hoy» y «Ayer» salgan siempre igual.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const REPO = path.resolve(__dirname, '..');
const IMG = path.join(REPO, 'design/maquetas/img');
const BASE = process.env.BASE || 'http://127.0.0.1:5173/';
const ORIGIN = new URL(BASE).origin;
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'capturas'));
const SOLO = (process.argv[3] || '').split(',').filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });

global.window = {};
require(path.join(REPO, 'design/maquetas/data.js'));
const D = window.DEMO;

// ---------- Datos simulados ----------
// Los permisos de antes de la Biblioteca (una sesión de entonces) y los de ahora.
const SCOPES_VIEJOS = 'user-read-private user-top-read user-read-recently-played user-read-currently-playing user-read-playback-state';
const SCOPES = `${SCOPES_VIEJOS} playlist-read-private playlist-read-collaborative user-library-read user-follow-read playlist-modify-private`;
const scdn = (rel) => 'https://i.scdn.co/image/' + path.basename(rel);
const idDe = (url) => url.split('/').pop();
// Géneros y fechas de disco de prueba, con la forma en que los da Spotify (géneros en minúscula, fecha AAAA-MM-DD).
const GENEROS = {
  'ROSALÍA': ['pop', 'flamenco urbano'], 'Bad Bunny': ['reggaeton', 'trap latino', 'urbano latino'],
  'Quevedo': ['urbano latino', 'trap latino', 'reggaeton'], 'C. Tangana': ['flamenco urbano', 'latin pop'],
  'KAROL G': ['reggaeton', 'urbano latino', 'latin pop'], 'Bizarrap': ['urbano latino', 'trap argentino'],
  'Feid': ['reggaeton', 'urbano latino'], 'Rauw Alejandro': ['reggaeton', 'urbano latino', 'latin pop'],
  'Myke Towers': ['reggaeton', 'trap latino', 'urbano latino'], 'Aitana': ['latin pop', 'pop'],
  'Arctic Monkeys': ['indie rock', 'garage rock'], 'Tame Impala': ['psychedelic rock', 'indie rock'],
  'Dua Lipa': ['pop', 'dance pop'], 'The Weeknd': ['pop', 'r&b'], 'Frank Ocean': ['r&b', 'alternative r&b'],
  'Daft Punk': ['french house', 'electronic'], 'Billie Eilish': ['pop', 'art pop'], 'Kendrick Lamar': ['hip hop', 'west coast hip hop'],
};
const FECHAS = {
  'DtMF': '2025-01-05', 'Columbia': '2023-07-07', 'La Perla': '2025-11-07', 'Mala Mujer': '2017-06-02',
  'Si Antes Te Hubiera Conocido': '2024-06-21', 'LUNA': '2023-09-29', 'I Wanna Be Yours': '2013-09-09',
  'Te Imagino': '2026-02-20', 'SUPERESTRELLA': '2023-04-27', 'BIRDS OF A FEATHER': '2024-05-17',
};
const ARTISTAS = D.artists.map((a) => ({
  id: idDe(a.url), name: a.name, type: 'artist', uri: `spotify:artist:${idDe(a.url)}`, genres: GENEROS[a.name] ?? [],
  images: [{ url: scdn(a.img), width: 640, height: 640 }, { url: scdn(a.img320), width: 320, height: 320 }],
  external_urls: { spotify: a.url },
}));
const AR = Object.fromEntries(ARTISTAS.map((a) => [a.name, a]));
const cancion = (t) => ({
  type: 'track', id: idDe(t.url), name: t.name, duration_ms: t.ms, explicit: !!t.explicit, uri: `spotify:track:${idDe(t.url)}`,
  artists: t.artists.split(/,\s+/).map((n) => ({ id: AR[n]?.id ?? null, name: n, type: 'artist' })),
  album: { name: t.name, release_date: FECHAS[t.name] ?? '2020-01-01', release_date_precision: 'day', images: [{ url: scdn(t.cover), width: 640, height: 640 }, { url: scdn(t.cover300), width: 300, height: 300 }, { url: scdn(t.cover64), width: 64, height: 64 }] },
  external_urls: { spotify: t.url },
});
const CANC = D.tracks.map(cancion);
const AHORA = cancion(D.now);
const orden = (n) => n.map((x) => { if (!AR[x]) throw new Error('sin artista ' + x); return AR[x]; });
const TOP_ART = {
  short_term: ARTISTAS,
  medium_term: orden(['Bad Bunny', 'ROSALÍA', 'C. Tangana', 'Quevedo', 'Arctic Monkeys', 'Feid', 'KAROL G', 'Daft Punk', 'Frank Ocean', 'Rauw Alejandro', 'Myke Towers', 'The Weeknd', 'Dua Lipa', 'Bizarrap', 'Aitana']),
  long_term: orden(['Arctic Monkeys', 'Bad Bunny', 'ROSALÍA', 'C. Tangana', 'Quevedo', 'Daft Punk', 'Frank Ocean', 'The Weeknd', 'Dua Lipa', 'Feid', 'KAROL G', 'Myke Towers', 'Rauw Alejandro']),
};
const TOP_CAN = {
  short_term: CANC,
  medium_term: [2, 0, 3, 1, 6, 4, 5, 9, 7, 8].map((i) => CANC[i]),
  long_term: [6, 3, 0, 2, 1, 9, 4, 5, 7, 8].map((i) => CANC[i]),
};
const COLA = [1, 5, 0, 3, 9, 2, 6, 4, 7, 1, 5, 0, 3, 9].map((i) => CANC[i]);
// Tops de 50: lo de las maquetas y, detrás, relleno de prueba SIN foto (nunca la foto de nadie con un nombre inventado).
// Las canciones de relleno van a nombre de artistas reales para probar «Repetidos», y se llaman «Canción de prueba».
const RELLENO_ART = Array.from({ length: 40 }, (_, i) => ({
  id: `prueba-${i + 1}`, name: `Artista de prueba ${i + 1}`, type: 'artist', genres: i % 3 ? ['pop'] : ['indie rock'], images: [],
  external_urls: { spotify: `https://open.spotify.com/artist/prueba-${i + 1}` },
}));
const REPITEN = ['Bad Bunny', 'Bad Bunny', 'Bad Bunny', 'ROSALÍA', 'ROSALÍA', 'Quevedo', 'Feid', 'KAROL G'];
const RELLENO_CAN = Array.from({ length: 40 }, (_, i) => {
  const quien = REPITEN[i] ? AR[REPITEN[i]] : RELLENO_ART[i];
  return {
    type: 'track', id: `cancion-prueba-${i + 1}`, name: `Canción de prueba ${i + 11}`, duration_ms: 150000 + i * 2711, explicit: i % 4 === 0,
    artists: [{ id: quien.id, name: quien.name, type: 'artist' }],
    album: { name: 'Disco de prueba', release_date: String(1979 + i), release_date_precision: 'year', images: [] },
    external_urls: { spotify: `https://open.spotify.com/track/cancion-prueba-${i + 1}` },
  };
});
const hasta50 = (lista, relleno, giro) => [...lista, ...(giro ? [...relleno].reverse() : relleno)].slice(0, 50);

const recientes = (n) => Array.from({ length: n }, (_, i) => ({
  track: CANC[(i * 3 + 1) % 10], played_at: new Date(Date.now() - (4 + i * 3.7) * 60000 - 20000).toISOString(), context: null,
}));
// Dos días de escuchas, como en la maqueta de Recientes: sesiones con más de media hora entre medias, una canción
// que se pasa a los 40 s y la última sesión acabando justo antes de AHORA_FIJO. played_at es la hora en que acabó.
const AHORA_FIJO = '2026-12-09T22:51:00+01:00';
// Nueve escuchas de esta noche en las que «Artista Invitado» colabora en cuatro canciones sin ir nunca el primero,
// y Quevedo va el primero en tres: quien más ha sonado es el invitado.
function colabos() {
  const INV = { id: 'artista-invitado', name: 'Artista Invitado', type: 'artist', uri: 'spotify:artist:artista-invitado', external_urls: { spotify: 'https://open.spotify.com/artist/artista-invitado' } };
  const con = (c) => ({ ...c, id: `${c.id}-con-invitado`, artists: [...c.artists, INV] });
  const lista = [CANC[1], con(CANC[0]), CANC[6], con(CANC[5]), CANC[1], con(CANC[8]), CANC[9], CANC[1], con(CANC[4])];
  let at = Date.parse('2026-12-09T22:00:00+01:00');
  const out = lista.map((c) => { at += c.duration_ms; const x = { track: c, played_at: new Date(at).toISOString(), context: null }; at += 5000; return x; });
  return out.reverse();
}
function sesiones50() {
  let semilla = 11;
  const azar = () => { semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const PESO = [9, 6, 6, 5, 4, 5, 3, 3, 4, 3];
  const elegir = () => { let r = azar() * PESO.reduce((p, q) => p + q); for (let i = 0; i < PESO.length; i++) { r -= PESO[i]; if (r < 0) return CANC[i]; } return CANC[0]; };
  const plan = [['2026-12-08T18:47:00+01:00', 13], ['2026-12-08T23:02:00+01:00', 9], ['2026-12-09T07:58:00+01:00', 10], ['2026-12-09T14:06:00+01:00', 6], [null, 12]];
  const out = [];
  for (const [ini, n] of plan) {
    const canciones = [];
    let antes;
    for (let k = 0; k < n; k++) { let c = elegir(); if (c === antes) c = elegir(); canciones.push(c); antes = c; }
    const huecos = canciones.map(() => Math.round(azar() * 8000));
    // La 4.ª de la sesión de las 7:58 se pasa a los 40 s.
    const dura = canciones.map((c, k) => (ini === '2026-12-09T07:58:00+01:00' && k === 3 ? 40000 : c.duration_ms));
    const total = dura.reduce((a, d, k) => a + d + huecos[k], 0);
    let at = ini ? Date.parse(ini) : Date.parse(AHORA_FIJO) - 61000 - total;
    canciones.forEach((c, k) => { at += dura[k]; out.push({ track: c, played_at: new Date(at).toISOString(), context: null }); at += huecos[k]; });
  }
  return out.reverse();
}
const EPISODIO = {
  type: 'episode', id: 'episodio-prueba', name: 'Episodio 112: lo que más suena este invierno', duration_ms: 3120000, explicit: false,
  images: [], show: { name: 'Programa de prueba', images: [] }, external_urls: { spotify: 'https://open.spotify.com/episode/episodio-prueba' },
};
// Nombres largos sin foto (no se pone la foto de nadie a un nombre inventado).
const LARGOS = [
  { id: 'largo-1', name: 'Orquesta Sinfónica y Coro de la Comunidad de Madrid', images: [], genres: [], external_urls: { spotify: 'https://open.spotify.com/' } },
  { id: 'largo-2', name: 'SUPERCALIFRAGILISTICOESPIALIDOSO', images: [], genres: [], external_urls: { spotify: 'https://open.spotify.com/' } },
];
const CANCION_LARGA = { ...cancion(D.tracks[0]), id: 'larga', name: 'Una canción con un título larguísimo que no cabe en una línea (versión extendida en directo)', album: { name: 'x', images: [] }, artists: [{ id: null, name: 'Orquesta Sinfónica y Coro de la Comunidad de Madrid' }] };

// ---------- Biblioteca de prueba ----------
// Playlists tuyas y de otros, me gusta, álbumes guardados y artistas que sigues. Como Spotify desde febrero de 2026:
// de las playlists de otros solo da los datos de fuera (cuántas canciones tiene, o ni eso). Las portadas son las de
// las maquetas; lo de prueba va sin portada.
const usuario = (id, display_name) => ({ id, display_name, type: 'user', uri: `spotify:user:${id}`, external_urls: { spotify: `https://open.spotify.com/user/${id}` } });
const YO = usuario('usuario-prueba', 'Mario'), SPOTIFY_U = usuario('spotify', 'Spotify'), LUCIA = usuario('lucia-prueba', 'Lucía');
// Alguien sin nombre a la vista: Spotify da su id, una tira larga sin espacios.
const SIN_NOMBRE = usuario('31q2w3e4r5t6y7u8i9o0p1a2s3d4', null);
// Otra cuenta de Spotify que se llama igual que tú (una vieja, por ejemplo): tiene otro id.
const OTRO_YO = usuario('mario-cuenta-vieja', 'Mario');
const sinMs = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
// Canciones de prueba para llenar: sin portada, a nombre de artistas de las maquetas o de prueba (alguna con dos),
// con años de disco de 1968 a 2026.
const PARA_LLENAR = [...ARTISTAS.slice(0, 12), ...RELLENO_ART.slice(0, 8)];
const guardadaN = (k) => {
  const a = PARA_LLENAR[(k * 7) % PARA_LLENAR.length], b = k % 6 === 0 ? PARA_LLENAR[(k * 7 + 3) % PARA_LLENAR.length] : null;
  return {
    type: 'track', id: `guardada-${k + 1}`, name: `Guardada de prueba ${k + 1}`, duration_ms: 140000 + ((k * 7919) % 120000), explicit: k % 5 === 0,
    artists: [a, b].filter(Boolean).map((x) => ({ id: x.id, name: x.name, type: 'artist', external_urls: x.external_urls })),
    album: { name: 'Disco de prueba', release_date: String(1968 + ((k * 13) % 59)), release_date_precision: 'year', images: [] },
    external_urls: { spotify: `https://open.spotify.com/track/guardada-${k + 1}` },
  };
};
// Me gusta: del más nuevo al más viejo, más seguidos cuanto más recientes, a lo largo de unos ocho años y medio.
// Los nueve últimos son canciones de las maquetas y el primero de todos, «I Wanna Be Yours».
const ULTIMO_ME_GUSTA = Date.parse('2026-12-09T19:14:00Z'), SPAN_ME_GUSTA = 8.6 * 365.25 * 864e5;
const RECIENTES_MG = [0, 1, 2, 3, 4, 5, 7, 8, 9].map((i) => CANC[i]);
const meGustaCache = new Map();
function meGustaSim(n) {
  if (!meGustaCache.has(n)) {
    meGustaCache.set(n, Array.from({ length: n }, (_, i) => ({
      added_at: sinMs(ULTIMO_ME_GUSTA - Math.round((SPAN_ME_GUSTA * (i / Math.max(1, n - 1)) ** 1.6) / 60000) * 60000),
      track: i === n - 1 ? CANC[6] : i < RECIENTES_MG.length ? RECIENTES_MG[i] : guardadaN(i - RECIENTES_MG.length),
    })));
  }
  return meGustaCache.get(n);
}
// Las playlists, en el orden de tu biblioteca. `fuera`: de otro; 'total' da cuántas tiene y 'nada', ni eso.
// `antigua`: con la forma de antes de 2026 (tracks y track); `sinFechas`: añadidas «en 1970», como las muy viejas.
const PLAYLISTS = [
  { id: 'pl-verano', name: 'Verano 2026', owner: YO, n: 45, tapa: 5, desc: 'Lo que sonó en la playa &amp; la piscina. <a href="spotify:playlist:pl-verano">Más aquí</a>', desde: '2026-06-01T10:00:00Z', hasta: '2026-09-15T21:30:00Z' },
  { id: 'pl-exitos', name: 'Éxitos España', owner: SPOTIFY_U, n: 50, tapa: 1, desc: 'Lo más escuchado ahora en España.', fuera: 'total' },
  { id: 'pl-gym', name: 'Gym', owner: YO, n: 130, tapa: 9, desde: '2023-01-10T08:00:00Z', hasta: '2026-11-30T19:00:00Z' },
  { id: 'pl-lucia', name: 'Las de Lucía', owner: LUCIA, n: 33, tapa: 3, colaborativa: true, desde: '2025-05-01T10:00:00Z', hasta: '2025-11-20T18:00:00Z' },
  { id: 'pl-vacia', name: 'Para mañana', owner: YO, n: 0, tapa: null },
  { id: 'pl-sin-tapa', name: 'Sin portada', owner: YO, n: 8, tapa: null, desde: '2025-03-02T09:00:00Z', hasta: '2025-03-02T09:40:00Z' },
  { id: 'pl-novedades', name: 'Novedades Viernes', owner: SPOTIFY_U, n: 100, tapa: 7, fuera: 'nada' },
  { id: 'pl-larga', name: 'Canciones para cantar a gritos en el coche cuando nadie te ve', owner: YO, n: 12, tapa: 0 },
  { id: 'pl-asturias', name: 'Viaje a Asturias', owner: YO, n: 20, tapa: 6, colaborativa: true, desde: '2025-08-01T08:00:00Z', hasta: '2025-08-03T23:00:00Z' },
  { id: 'pl-chill', name: 'Chill', owner: SIN_NOMBRE, n: 27, tapa: 2, fuera: 'total' },
  { id: 'pl-domingo', name: 'Domingo', owner: YO, n: 15, tapa: 8, antigua: true },
  { id: 'pl-concentracion', name: 'Concentración', owner: YO, n: 25, tapa: 4 },
  { id: 'pl-rock', name: 'Rock Clásico', owner: SPOTIFY_U, n: 80, tapa: 6, fuera: 'total' },
  { id: 'pl-clasicos', name: 'Clásicos', owner: YO, n: 18, tapa: 3, sinFechas: true },
  { id: 'pl-fiesta', name: 'Fiesta', owner: YO, n: 30, tapa: 0 },
  { id: 'pl-indie', name: 'Indie de domingo', owner: OTRO_YO, n: 22, tapa: 9, fuera: 'total' },
];
const MAS_PLAYLISTS = Array.from({ length: 59 }, (_, i) => ({ id: `pl-prueba-${i + 1}`, name: `Playlist de prueba ${i + 1}`, owner: i % 3 ? YO : LUCIA, n: 10 + i, tapa: null, ...(i % 3 ? {} : { fuera: 'total' }) }));
// Una playlist enorme (1.230 canciones) con lo más nuevo al final: lo último que añadiste tiene que salir.
const ENORME = { id: 'pl-enorme', name: 'Enorme', owner: YO, n: 1230, tapa: 2, desde: '2019-05-01T10:00:00Z', hasta: '2026-12-09T12:00:00Z' };
const conItems = (x) => (x.antigua ? 'tracks' : 'items');
const plLite = (x) => ({
  id: x.id, name: x.name, type: 'playlist', uri: `spotify:playlist:${x.id}`, collaborative: !!x.colaborativa, public: !x.colaborativa,
  description: x.desc ?? '', owner: x.owner, images: x.tapa === null ? null : CANC[x.tapa].album.images.map((i) => ({ ...i })), snapshot_id: `snap-${x.id}`,
  external_urls: { spotify: `https://open.spotify.com/playlist/${x.id}` },
  ...(x.fuera === 'nada' ? {} : { [conItems(x)]: { href: `https://api.spotify.com/v1/playlists/${x.id}/items`, total: x.n } }),
});
// Lo que hay dentro de una playlist tuya. «Verano 2026» lleva 43 canciones, un episodio y una canción que ya no está
// (Spotify la da como null); «Gym», un archivo local (sin id, sin enlace y sin año).
const dentroCache = new Map();
function dentroDe(x) {
  if (dentroCache.has(x.id)) return dentroCache.get(x.id);
  const j = [...PLAYLISTS, ...MAS_PLAYLISTS, ENORME].indexOf(x);
  let cosas;
  if (x.id === 'pl-verano') {
    cosas = [...CANC, ...Array.from({ length: 33 }, (_, k) => guardadaN(400 + k))];
    cosas.splice(20, 0, EPISODIO);
    cosas.splice(30, 0, null);
  } else {
    cosas = Array.from({ length: x.n }, (_, k) => (k < 3 ? CANC[(j + k) % CANC.length] : guardadaN(600 + j * 150 + k)));
    if (x.id === 'pl-gym') cosas[57] = { type: 'track', id: null, name: 'Grabación del móvil', duration_ms: 201000, explicit: false, artists: [{ id: null, name: 'Mario', type: 'artist' }], album: { name: '', release_date: null, images: [] }, external_urls: {}, is_local: true };
  }
  const desde = Date.parse(x.desde ?? '2024-01-01T12:00:00Z'), hasta = Date.parse(x.hasta ?? '2026-10-01T12:00:00Z');
  const fuera = cosas.map((c, k) => {
    const at = x.sinFechas ? '1970-01-01T00:00:00Z' : sinMs(Math.round((desde + ((hasta - desde) * k) / Math.max(1, cosas.length - 1)) / 1000) * 1000);
    // En las colaborativas, una de cada dos la añadió Lucía (en la suya, también).
    const quien = x.colaborativa && k % 2 ? LUCIA : YO;
    return { added_at: at, added_by: { id: quien.id, type: 'user' }, is_local: !!c?.is_local, [x.antigua ? 'track' : 'item']: c };
  });
  dentroCache.set(x.id, fuera);
  return fuera;
}
const paginaDe = (ruta, todos, off, lim, extra = '') => ({
  href: `https://api.spotify.com/v1${ruta}?offset=${off}&limit=${lim}${extra}`, items: todos.slice(off, off + lim), limit: lim, offset: off, total: todos.length,
  next: off + lim < todos.length ? `https://api.spotify.com/v1${ruta}?offset=${off + lim}&limit=${lim}${extra}` : null,
  previous: off > 0 ? `https://api.spotify.com/v1${ruta}?offset=${Math.max(0, off - lim)}&limit=${lim}${extra}` : null,
});
function albumesSim(n) {
  return Array.from({ length: n }, (_, i) => {
    const c = i < CANC.length ? CANC[i] : null, a = RELLENO_ART[i % RELLENO_ART.length], id = c ? `album-${c.id}` : `album-prueba-${i + 1}`;
    return {
      added_at: sinMs(Date.parse('2026-11-20T18:00:00Z') - i * 23 * 864e5),
      album: {
        type: 'album', album_type: 'album', id, name: c ? c.album.name : `Álbum de prueba ${i + 1}`, total_tracks: 10 + (i % 7),
        artists: c ? c.artists : [{ id: a.id, name: a.name, type: 'artist' }], images: c ? c.album.images.map((im) => ({ ...im })) : [],
        release_date: c ? c.album.release_date : String(1990 + (i % 36)), release_date_precision: c ? 'day' : 'year',
        external_urls: { spotify: `https://open.spotify.com/album/${id}` },
      },
    };
  });
}
// Artistas que sigues: diez de las maquetas (cinco de tu top del año no están) y doce de prueba que no salen en tus tops.
const SIGO = [...orden(['Bad Bunny', 'ROSALÍA', 'Quevedo', 'C. Tangana', 'Feid', 'Aitana', 'Tame Impala', 'Billie Eilish', 'Kendrick Lamar', 'Daft Punk']), ...RELLENO_ART.slice(0, 12)];
const MAS_SIGO = [...SIGO, ...RELLENO_ART.slice(12), ...Array.from({ length: 70 }, (_, i) => ({
  id: `seguido-${i + 1}`, name: `Seguido de prueba ${i + 1}`, type: 'artist', genres: [], images: [], external_urls: { spotify: `https://open.spotify.com/artist/seguido-${i + 1}` },
}))];
const bib = (S) => ({
  playlists: S.biblioteca === 'vacia' ? [] : S.biblioteca === 'muchas' ? [...PLAYLISTS, ...MAS_PLAYLISTS] : S.biblioteca === 'enorme' ? [...PLAYLISTS, ENORME] : PLAYLISTS,
  meGusta: meGustaSim(S.biblioteca === 'vacia' ? 0 : S.biblioteca === 'muchas' ? 5130 : 230),
  albumes: albumesSim(S.biblioteca === 'vacia' ? 0 : S.biblioteca === 'muchas' ? 75 : 20),
  sigo: S.biblioteca === 'vacia' ? [] : S.biblioteca === 'muchas' ? MAS_SIGO : SIGO,
});

// El historial descargado de prueba (ver historial-simulado.cjs), con sus ficheros en una carpeta temporal. Spotify
// conoce sus canciones de las maquetas (con portada) y las «Canción de prueba» de artistas de las maquetas (sin
// portada); las de «Artista de prueba» no las conoce: dan 404 y no salen al buscarlas.
const HIST = require('./historial-simulado.cjs');
let historial = null;
const hist = () => (historial ??= HIST.preparar(CANC, AR));
let pistas = null;
const PISTAS = () => (pistas ??= new Map([...CANC.map((t) => [t.id, t]), ...hist().canciones.filter((c) => c.conocida).map((c) => [c.id, {
  type: 'track', id: c.id, name: c.nombre, duration_ms: c.ms, explicit: false, uri: `spotify:track:${c.id}`,
  artists: [{ id: AR[c.artista].id, name: c.artista, type: 'artist' }], album: { name: c.album, images: [] },
  external_urls: { spotify: `https://open.spotify.com/track/${c.id}` },
}])]));

function escenario(o = {}) {
  return {
    me: 200, nombre: 'Mario', foto: 'ok', top: 'ok', ahora: 'sonando', item: null, progreso: 81000, cola: 'ok', recientes: 'ok', largo: false,
    refresh: 'ok', validos: new Set(['tok-1']), n: 2, api: [], cuentas: [], imagenes: 0, fuera: [], authorize: null, ritmo: 0,
    retraso: null, sinRed: null, cancelar: false, invalidarTrasMe: false, fichas: 'ok', oembed: 'ok', mb: 'vacio', sinGeneros: false, biblioteca: 'ok', bibFalla: {}, ...o,
  };
}

// ---------- Spotify simulado ----------
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-expose-headers': 'retry-after',
};
const json = (route, status, body, extra = {}) => route.fulfill({
  status, headers: { ...CORS, ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }), ...extra },
  body: body === undefined ? '' : JSON.stringify(body),
});
const pagina = (items) => ({ href: 'https://api.spotify.com/v1/me/top', items, limit: 50, next: null, offset: 0, previous: null, total: items.length });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function enrutar(route, S) {
  const req = route.request(), u = new URL(req.url());
  if (u.origin === ORIGIN) return route.continue();
  if (u.hostname === 'i.scdn.co') return imagen(route, u, S);
  if (u.hostname === 'accounts.spotify.com') return cuentas(route, req, u, S);
  if (u.hostname === 'api.spotify.com') return api(route, req, u, S);
  if (u.hostname === 'open.spotify.com' && u.pathname === '/oembed') return oembed(route, u, S);
  if (u.hostname === 'musicbrainz.org') return musicbrainz(route, u, S);
  if (u.pathname.endsWith('/api/sync')) return nube(route, req, S);
  if (u.pathname.endsWith('/api/admin')) return admin(route, req, u, S);
  if (u.pathname.endsWith('/api/recoger')) { (S.toques ??= []).push(`${req.method()} ${u.searchParams.get('de')}`); return route.fulfill({ status: 200, headers: CORS, body: '{"espera":60}' }); }
  if (u.pathname.endsWith('/api/fondo')) return fondo(route, req, S);
  if (u.pathname.endsWith('/api/tarjeta')) return tarjeta(route, req, u, S);
  if (u.pathname.endsWith('/api/amigos')) return amigosNube(route, req, u, S);
  S.fuera.push(req.url());
  return route.abort();
}

// MusicBrainz (géneros de los artistas que Spotify da sin ninguno). Con `mb: 'vacio'` no conoce a nadie; con 'ok',
// a todos los de GENEROS, con sus géneros como etiquetas y además «spanish», que no es un género y no debe salir.
async function musicbrainz(route, u, S) {
  S.mbPeticiones = (S.mbPeticiones ?? 0) + 1;
  if (S.mbLento) await new Promise((r) => setTimeout(r, S.mbLento));
  if (u.pathname === '/ws/2/genre/all') return route.fulfill({ status: 200, headers: CORS, contentType: 'text/plain', body: [...new Set(Object.values(GENEROS).flat())].sort().join('\n') });
  const conocido = (id) => S.mb === 'ok' && ARTISTAS.some((a) => a.id === id && GENEROS[a.name]);
  if (u.pathname === '/ws/2/url') {
    const urls = u.searchParams.getAll('resource').map((r) => ({ r, id: r.split('/artist/')[1] })).filter((x) => conocido(x.id))
      .map((x) => ({ resource: x.r, relations: [{ type: 'free streaming', artist: { id: `mb-${x.id}` } }] }));
    return json(route, 200, { 'url-count': urls.length, urls });
  }
  if (u.pathname === '/ws/2/artist') {
    const ids = [...(u.searchParams.get('query') ?? '').matchAll(/arid:mb-(\S+)/g)].map((m) => m[1]);
    const artists = ids.filter(conocido).map((id) => {
      const a = ARTISTAS.find((x) => x.id === id);
      return { id: `mb-${id}`, name: a.name, tags: [{ name: 'spanish', count: 99 }, ...GENEROS[a.name].map((name, i) => ({ name, count: 10 - i })), { name: 'trap', count: -1 }] };
    });
    return json(route, 200, { count: artists.length, artists });
  }
  return json(route, 404, { error: 'Not found' });
}

// La nube (api/sync.ts): un fichero por cuenta. `S.nube` es el almacén, compartido entre dispositivos (contextos).
async function nube(route, req, S) {
  const h = { ...CORS, 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
  const tok = (req.headers().authorization || '').replace(/^Bearer /, '');
  const almacen = S.nube ?? (S.nube = { datos: null, peticiones: [] });
  almacen.peticiones.push(req.method());
  if (!S.validos.has(tok)) return route.fulfill({ status: 401, headers: h, body: '' });
  if (req.method() === 'GET') return almacen.datos ? route.fulfill({ status: 200, headers: { ...h, 'content-type': 'application/octet-stream' }, body: almacen.datos }) : route.fulfill({ status: 204, headers: h, body: '' });
  if (req.method() === 'PUT') { almacen.datos = req.postDataBuffer(); return route.fulfill({ status: 204, headers: h, body: '' }); }
  if (req.method() === 'DELETE' && S.borrarFalla) return route.fulfill({ status: 500, headers: h, body: '' });
  if (req.method() === 'DELETE') { almacen.datos = null; return route.fulfill({ status: 204, headers: h, body: '' }); }
  return route.fulfill({ status: 405, headers: h, body: '' });
}

// Enlaces cortos de compatibilidad (api/tarjeta.ts): PUT con sesión guarda el código y da un id; GET ?id= lo devuelve.
// Con `S.sinTarjetas` la nube falla y la app debe seguir con el enlace largo.
async function tarjeta(route, req, u, S) {
  const h = { ...CORS, 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
  if (S.sinTarjetas) return route.fulfill({ status: 500, headers: h, body: '' });
  const almacen = S.tarjetas ?? (S.tarjetas = new Map());
  if (req.method() === 'PUT') {
    if (!S.validos.has((req.headers().authorization || '').replace(/^Bearer /, ''))) return route.fulfill({ status: 401, headers: h, body: '' });
    const codigo = req.postData().trim();
    const id = require('crypto').createHash('sha256').update(codigo).digest('base64url').slice(0, 10);
    almacen.set(id, codigo);
    return json(route, 200, { id });
  }
  const c = almacen.get(u.searchParams.get('id'));
  return c ? route.fulfill({ status: 200, headers: { ...h, 'content-type': 'text/plain' }, body: c }) : route.fulfill({ status: 404, headers: h, body: '' });
}

// Amigos (api/amigos.ts). `S.amigos`: { codigo, minutos, tarjeta, semana, amigos, pendientes, codigos (de otros:
// código → { id, nombre, foto, amigos }), peticiones }. Con `S.sinAmigos` la nube falla.
async function amigosNube(route, req, u, S) {
  const h = { ...CORS, 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
  if (!S.validos.has((req.headers().authorization || '').replace(/^Bearer /, ''))) return route.fulfill({ status: 401, headers: h, body: '' });
  if (S.sinAmigos) return route.fulfill({ status: 500, headers: h, body: '' });
  const A = S.amigos ?? (S.amigos = { codigo: 'mio23456', minutos: true, tarjeta: false, semana: null, amigos: [], pendientes: [], codigos: {}, peticiones: [] });
  const accion = u.searchParams.get('accion');
  A.peticiones.push(`${req.method()} ${accion ?? (u.searchParams.has('codigo') ? 'codigo?' : '')}`.trim());
  const nada = () => route.fulfill({ status: 204, headers: h, body: '' });
  if (req.method() === 'GET') {
    const c = u.searchParams.get('codigo');
    if (c !== null) {
      if (c === A.codigo) return json(route, 200, { nombre: 'Yo', foto: '', yo: true, amigos: false });
      const o = A.codigos[c];
      return o ? json(route, 200, { nombre: o.nombre, foto: o.foto ?? '', yo: false, amigos: A.amigos.some((x) => x.id === o.id) }) : route.fulfill({ status: 404, headers: h, body: '' });
    }
    A.tz = Number(u.searchParams.get('tz'));
    const { codigos, peticiones, tz, ...resto } = A;
    return json(route, 200, resto);
  }
  if (req.method() === 'DELETE') { A.amigos = []; A.pendientes = []; return nada(); }
  const cuerpo = JSON.parse(req.postData() || '{}');
  if (accion === 'ficha') { A.tarjeta = true; A.subida = cuerpo.tarjeta; return nada(); }
  if (accion === 'minutos') { A.minutos = cuerpo.minutos; return nada(); }
  if (accion === 'codigo') { A.codigo = 'nuevo234'; return json(route, 200, { codigo: A.codigo }); }
  if (accion === 'aceptar' || accion === 'rechazar') {
    const pend = A.pendientes.find((x) => x.id === cuerpo.id);
    if (!pend) return route.fulfill({ status: 404, headers: h, body: '' });
    A.pendientes = A.pendientes.filter((x) => x !== pend);
    if (accion === 'aceptar') A.amigos.push({ id: pend.id, nombre: pend.nombre, foto: pend.foto, tarjeta: '', act: 0, desde: Date.now(), minutos: true, semana: null });
    return nada();
  }
  if (accion === 'quitar') { A.amigos = A.amigos.filter((x) => x.id !== cuerpo.id); return nada(); }
  if (accion === 'pedir') {
    const o = A.codigos[cuerpo.codigo];
    if (!o) return route.fulfill({ status: 404, headers: h, body: '' });
    if (o.yaPidio) { A.amigos.push({ id: o.id, nombre: o.nombre, foto: '', tarjeta: '', act: 0, desde: Date.now(), minutos: true, semana: null }); return json(route, 200, { estado: 'amigos' }); }
    return json(route, 200, { estado: 'pedido' });
  }
  return route.fulfill({ status: 400, headers: h, body: '' });
}

// Escuchas en segundo plano (api/fondo.ts). `S.fondo`: { activo, llave, peticiones }; sin `S.fondo`, la nube no lo ofrece.
async function fondo(route, req, S) {
  const h = { ...CORS, 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
  const tok = (req.headers().authorization || '').replace(/^Bearer /, '');
  if (!S.validos.has(tok)) return route.fulfill({ status: 401, headers: h, body: '' });
  if (!S.fondo) return json(route, 200, { disponible: false, activo: false });
  const F = S.fondo;
  F.peticiones.push(req.method());
  if (req.method() === 'PUT') { F.llave = JSON.parse(req.postData() || 'null'); F.activo = true; F.visto = Date.now(); }
  if (req.method() === 'DELETE') { F.llave = null; F.activo = false; return route.fulfill({ status: 204, headers: h, body: '' }); }
  return json(route, 200, { disponible: true, activo: !!F.activo, caducada: !!F.caducada, ...(F.activo ? { alta: Date.now(), visto: F.visto ?? Date.now(), total: 3 } : {}) });
}

// El panel de administración (api/admin.ts): la lista de la nube y el fichero de cada uno. `S.admin`: true si la cuenta
// es de administrador; si no, 403 con su id. Un usuario con ficha (el de la nube simulada) y otro aún sin ella.
async function admin(route, req, u, S) {
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  const tok = (req.headers().authorization || '').replace(/^Bearer /, '');
  if (!S.validos.has(tok)) return route.fulfill({ status: 401, headers: CORS, body: '' });
  if (u.searchParams.has('yo')) return json(route, 200, { admin: !!S.admin });
  if (!S.admin) return json(route, 403, { tuId: 'usuario-simulado' });
  const datos = S.nube?.datos ?? null;
  const A = 'a'.repeat(64), B = 'b'.repeat(64);
  const q = u.searchParams.get('u');
  if (q) return (q === A || q === B) && datos ? route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/octet-stream' }, body: datos }) : route.fulfill({ status: 404, headers: CORS, body: '' });
  const ahora = Date.now();
  const reloj = [
    { t: ahora - 3 * 36e5, de: 'vercel', vuelta: true, nuevas: 12, cuentas: 1, fallos: 0 },
    { t: ahora - 2 * 36e5 + 6e5, de: 'github', vuelta: false },
    { t: ahora - 20 * 6e4, de: 'app', vuelta: true, nuevas: 4, cuentas: 1, fallos: 0 },
  ];
  return json(route, 200, { reloj, usuarios: [
    { hash: A, tam: datos?.length ?? 0, subido: ahora - 36e5, perfil: { id: 'usuario-simulado', nombre: 'Lucía Prueba', foto: FOTOS_PERFIL.ok[1].url, pais: 'ES', plan: 'premium', alta: ahora - 5 * 864e5, visto: ahora - 36e5, abierto: ahora - 6e5 }, fondo: { alta: ahora - 2 * 864e5, visto: ahora - 9e5, total: 321, caducada: false },
      resumen: { dias: Array.from({ length: 30 }, (_, i) => (i < 20 ? 0 : 40 + i)), artistas: [{ n: 'Rosalía', ms: 54e5 }, { n: 'Bad Bunny', ms: 3e6 }], escuchas: 1200, desde: ahora - 400 * 864e5 } },
    { hash: B, tam: 1234, subido: ahora - 9 * 864e5, perfil: null, fondo: null,
      resumen: { dias: Array.from({ length: 30 }, (_, i) => (i > 25 ? 12 : 0)), artistas: [{ n: 'rosalía', ms: 6e5 }], escuchas: 30, desde: ahora - 4 * 864e5 } },
  ] });
}

// La foto de perfil simulada: una silueta dibujada, no la de nadie.
const PERFIL_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="#e76f51"/><circle cx="150" cy="122" r="58" fill="#fde8df"/><path d="M46 300c8-64 50-104 104-104s96 40 104 104z" fill="#fde8df"/></svg>';
const FOTOS_PERFIL = {
  ok: [{ url: 'https://i.scdn.co/image/ab6775700000ee85perfil-simulado', width: 300, height: 300 }, { url: 'https://i.scdn.co/image/ab67757000003b82perfil-simulado', width: 64, height: 64 }],
  no: [],
  rota: [{ url: 'https://i.scdn.co/image/ab6775700000ee85no-existe', width: 300, height: 300 }],
};
// El oEmbed público de Spotify: la portada de una canción, sin cuenta. `S.oembed`: 'ok', 'sinFoto' (sin thumbnail_url) o 'nada' (falla).
function oembed(route, u, S) {
  S.oembeds = (S.oembeds ?? 0) + 1;
  if (S.oembed === 'nada') return route.abort();
  const id = (u.searchParams.get('url') ?? '').split('/track/')[1];
  const t = CANC.find((x) => x.id === id);
  if (!t) return route.fulfill({ status: 404, headers: CORS, body: '' });
  const im = t.album.images[0];
  const cuerpo = { type: 'rich', version: '1.0', provider_name: 'Spotify', title: t.name, html: '<iframe></iframe>', width: 456, height: 152,
    ...(S.oembed === 'sinFoto' || !im ? {} : { thumbnail_url: im.url, thumbnail_width: 300, thumbnail_height: 300 }) };
  return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
}
function imagen(route, u, S) {
  S.imagenes++;
  if (u.pathname.endsWith('perfil-simulado')) return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'image/svg+xml' }, body: PERFIL_SVG });
  const f = path.join(IMG, path.basename(u.pathname));
  if (!fs.existsSync(f)) return route.fulfill({ status: 404, headers: CORS, body: '' });
  return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'image/jpeg', 'cache-control': 'max-age=3600' }, body: fs.readFileSync(f) });
}

function cuentas(route, req, u, S) {
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  if (u.pathname === '/authorize') {
    const q = Object.fromEntries(u.searchParams);
    S.authorize = q;
    const vuelta = new URL(q.redirect_uri);
    if (S.cancelar) vuelta.searchParams.set('error', 'access_denied');
    else vuelta.searchParams.set('code', 'CODIGO-SIM');
    vuelta.searchParams.set('state', q.state);
    return route.fulfill({
      status: 200, contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><meta charset="utf-8"><title>Spotify simulado</title><p>Spotify simulado: volviendo…</p><script>setTimeout(() => location.replace(${JSON.stringify(vuelta.href)}), 50)</script>`,
    });
  }
  if (u.pathname === '/api/token') {
    const b = Object.fromEntries(new URLSearchParams(req.postData() || ''));
    S.cuentas.push(b);
    if (b.grant_type === 'authorization_code') {
      const reto = crypto.createHash('sha256').update(b.code_verifier || '').digest('base64url');
      S.canjeBien = b.code === 'CODIGO-SIM' && b.client_id === 'prueba' && !!S.authorize
        && reto === S.authorize.code_challenge && b.redirect_uri === S.authorize.redirect_uri;
      if (!S.canjeBien) return json(route, 400, { error: 'invalid_grant', error_description: 'Invalid authorization code' });
      const t = `tok-${S.n++}`;
      S.validos.add(t);
      return json(route, 200, { access_token: t, token_type: 'Bearer', expires_in: 3600, refresh_token: 'ref-1', scope: S.authorize.scope });
    }
    if (b.grant_type === 'refresh_token') {
      if (S.refresh === 'sin red') return route.abort('internetdisconnected');
      if (S.refresh === 400 || b.refresh_token !== 'ref-1' || b.client_id !== 'prueba') {
        return json(route, 400, { error: 'invalid_grant', error_description: 'Refresh token revoked' });
      }
      const t = `tok-${S.n++}`;
      S.validos.add(t);
      // Sin refresh_token nuevo, como hace Spotify a veces: la app tiene que conservar el anterior.
      return json(route, 200, { access_token: t, token_type: 'Bearer', expires_in: 3600, scope: SCOPES });
    }
    return json(route, 400, { error: 'unsupported_grant_type' });
  }
  return route.fulfill({ status: 404, body: '' });
}

async function api(route, req, u, S) {
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  const tok = (req.headers().authorization || '').replace(/^Bearer /, '');
  const p = u.pathname.replace(/^\/v1/, ''), q = u.searchParams;
  const e = { p, q: u.search, tok, t: Date.now() };
  S.api.push(e);
  const r = (status, body, extra) => { e.status = status; return json(route, status, body, extra); };
  if (!S.validos.has(tok)) return r(401, { error: { status: 401, message: 'The access token expired' } });
  if (S.sinRed && S.sinRed(p)) { e.status = 'sin red'; return route.abort('internetdisconnected'); }
  // Crear una playlist (Escuchas solo escribe esto): la crea y le mete las canciones.
  if (req.method() === 'POST') {
    e.metodo = 'POST'; e.cuerpo = JSON.parse(req.postData() || 'null');
    if (S.crear === 403) return r(403, { error: { status: 403, message: 'Forbidden' } });
    if (p === '/me/playlists') return r(201, { id: 'pl-nueva', name: e.cuerpo?.name, public: false, external_urls: { spotify: 'https://open.spotify.com/playlist/pl-nueva' } });
    if (/^\/playlists\/[^/]+\/items$/.test(p)) return r(201, { snapshot_id: 'snap-1' });
    return r(404, { error: { status: 404, message: 'Not found' } });
  }
  if (p === '/me') {
    if (S.me === 'cuota') return r(429, { error: { status: 429, message: 'Too many requests', reason: 'QUOTA_EXCEEDED' } }, { 'retry-after': '4' });
    if (S.me === 403) return r(403, { error: { status: 403, message: 'Check settings on developer.spotify.com/dashboard, the user may not be registered.' } });
    const res = r(200, {
      id: 'usuario-prueba', account_id: 'usuario-prueba', display_name: S.nombre, images: FOTOS_PERFIL[S.foto], type: 'user',
      uri: 'spotify:user:usuario-prueba', external_urls: { spotify: 'https://open.spotify.com/user/usuario-prueba' },
    });
    if (S.invalidarTrasMe) S.validos.delete(tok);
    return res;
  }
  if (p === '/me/top/artists' || p === '/me/top/tracks') {
    const rango = q.get('time_range') || 'medium_term', art = p.endsWith('artists');
    if (S.retraso?.[rango]) await dormir(S.retraso[rango]);
    if (art && S.top === 'cuota') return r(429, { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } }, S.cuotaRA ? { 'retry-after': S.cuotaRA } : undefined);
    if (art && S.top === 'ritmo' && S.ritmo++ === 0) return r(429, { error: { status: 429, message: 'API rate limit exceeded' } }, { 'retry-after': '1' });
    if (S.top === 'vacio') return r(200, pagina([]));
    if (!art && S.topCanciones === 'cuota') return r(429, { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } });
    let items = (art ? TOP_ART : TOP_CAN)[rango];
    // Spotify recalcula el top: los dos primeros se cambian el puesto.
    if (S.topGira === true && rango === 'short_term') items = [items[1], items[0], ...items.slice(2)];
    if (S.topGira === 'medio' && rango === 'short_term') items = [items[0], items[1], items[3], items[2], ...items.slice(4)];
    if (S.cincuenta) items = hasta50(items, art ? RELLENO_ART : RELLENO_CAN, rango !== 'short_term');
    // Canciones olvidadas: el top del año trae 12 que no están en el de 4 semanas.
    if (S.olvidadas && !art && rango === 'long_term') items = [...items.slice(0, 5), ...RELLENO_CAN.slice(0, 12), ...items.slice(5)];
    if (S.largo) items = art ? [...LARGOS, ...items.slice(2)] : [CANCION_LARGA, ...items.slice(1)];
    if (art && S.sinGeneros) items = items.map((a) => ({ ...a, genres: [] }));
    return r(200, pagina(items.slice(0, Number(q.get('limit') || 20))));
  }
  if (p === '/me/player/currently-playing') {
    if (S.ahora === 'nada') return r(204);
    const base = { timestamp: Date.now(), context: null, actions: { disallows: {} } };
    if (S.ahora === 'episodio') return r(200, { ...base, is_playing: true, progress_ms: 600000, currently_playing_type: 'episode', item: EPISODIO });
    if (S.ahora === 'anuncio') return r(200, { ...base, is_playing: true, progress_ms: 4000, currently_playing_type: 'ad', item: null });
    return r(200, { ...base, is_playing: S.ahora === 'sonando', progress_ms: S.progreso, currently_playing_type: 'track', item: S.item ?? AHORA });
  }
  if (p === '/me/player') {
    if (S.player === 'pausa') return r(200, { timestamp: Date.now(), is_playing: false, progress_ms: 61000, currently_playing_type: 'track', item: S.item ?? AHORA, device: { is_active: false } });
    return r(204);
  }
  if (p === '/me/player/queue') {
    if (S.cola === 403) return r(403, { error: { status: 403, message: 'Forbidden' } });
    return r(200, { currently_playing: S.item ?? AHORA, queue: S.cola === 'vacia' ? [] : S.colaLista ?? COLA });
  }
  if (p === '/me/player/recently-played') {
    const lim = Number(q.get('limit') || 20);
    if (S.recientes === 500) return r(500, { error: { status: 500, message: 'Server error' } });
    const items = S.recientes === 'vacio' ? [] : S.recientes === 'sesiones' ? sesiones50().slice(0, lim)
      : S.recientes === 'colabos' ? colabos().slice(0, lim) : recientes(lim);
    return r(200, { href: 'https://api.spotify.com/v1/me/player/recently-played', items, limit: lim, next: null, cursors: null });
  }
  // Fotos, portadas y enlaces para el historial: con la cuota agotada, nada.
  if (S.fichas === 'cuota' && (p.startsWith('/artists/') || p.startsWith('/tracks/') || p === '/search')) {
    return r(429, { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } });
  }
  if (p.startsWith('/artists/')) {
    const id = decodeURIComponent(p.split('/')[2] || '');
    const a = [...ARTISTAS, ...LARGOS, ...RELLENO_ART].find((x) => x.id === id);
    return a ? r(200, a) : r(404, { error: { status: 404, message: 'Non existing id' } });
  }
  if (p.startsWith('/tracks/')) {
    const t = PISTAS().get(decodeURIComponent(p.split('/')[2] || ''));
    return t ? r(200, t) : r(404, { error: { status: 404, message: 'Non existing id' } });
  }
  if (p === '/search') {
    // Como Spotify en modo desarrollo: como mucho 10 resultados. Encuentra lo que se llama como lo buscado.
    const texto = (q.get('q') || '').toLowerCase(), tipo = q.get('type'), lim = Math.min(10, Number(q.get('limit') || 5));
    if (tipo === 'artist') return r(200, { artists: pagina(ARTISTAS.filter((a) => texto.includes(a.name.toLowerCase())).slice(0, lim)) });
    if (tipo === 'track') {
      const items = [...PISTAS().values()].filter((t) => texto.includes(t.name.toLowerCase()) && t.artists.some((a) => texto.includes(a.name.toLowerCase())));
      return r(200, { tracks: pagina(items.slice(0, lim)) });
    }
    return r(400, { error: { status: 400, message: 'Bad search type' } });
  }
  // ---- Biblioteca ----
  if (/^\/me\/(playlists|tracks|albums|following)$/.test(p) || p.startsWith('/playlists/')) {
    if (S.biblioteca === 403) return r(403, { error: { status: 403, message: 'Insufficient client scope' } });
    const clave = p.startsWith('/playlists/') ? 'playlist' : p.split('/')[2];
    if (S.bibFalla[clave] > 0) { S.bibFalla[clave]--; return r(500, { error: { status: 500, message: 'Server error' } }); }
    const B = bib(S), off = Number(q.get('offset') || 0), lim = Number(q.get('limit') || 20);
    if (p === '/me/playlists') return r(200, paginaDe(p, B.playlists.map(plLite), off, Math.min(lim, 50)));
    if (p === '/me/tracks') return r(200, paginaDe(p, B.meGusta, off, Math.min(lim, 50)));
    if (p === '/me/albums') return r(200, paginaDe(p, B.albumes, off, Math.min(lim, 50)));
    if (p === '/me/following') {
      if (q.get('type') !== 'artist') return r(400, { error: { status: 400, message: 'Invalid type' } });
      const desde = q.get('after') ? B.sigo.findIndex((a) => a.id === q.get('after')) + 1 : 0, l = Math.min(lim, 50);
      const items = B.sigo.slice(desde, desde + l), mas = desde + l < B.sigo.length, ult = items[items.length - 1]?.id;
      return r(200, { artists: {
        href: `https://api.spotify.com/v1/me/following?type=artist&limit=${l}`, items, limit: l, total: B.sigo.length, cursors: { after: mas ? ult : null },
        next: mas ? `https://api.spotify.com/v1/me/following?type=artist&limit=${l}&after=${encodeURIComponent(ult)}` : null,
      } });
    }
    const [, , id, resto] = p.split('/');
    const x = [...PLAYLISTS, ...MAS_PLAYLISTS, ENORME].find((y) => y.id === decodeURIComponent(id || ''));
    if (!x) return r(404, { error: { status: 404, message: 'Resource not found' } });
    if (resto === 'items' || resto === 'tracks') {
      if (x.fuera) return r(403, { error: { status: 403, message: 'Forbidden' } });
      return r(200, paginaDe(`/playlists/${x.id}/${resto}`, dentroDe(x), off, Math.min(lim, 100)));
    }
    if (resto) return r(404, { error: { status: 404, message: 'Service not found' } });
    // De las de otros, solo los datos de fuera; de las tuyas, también las 100 primeras de dentro.
    if (x.fuera) return r(200, plLite(x));
    return r(200, { ...plLite(x), followers: { href: null, total: 3 }, [conItems(x)]: paginaDe(`/playlists/${x.id}/${conItems(x)}`, dentroDe(x), 0, 100) });
  }
  return r(404, { error: { status: 404, message: 'Service not found' } });
}

// ---------- Ayudas ----------
const resultados = [];
let actual = '';
function ok(cond, msg, extra) {
  resultados.push({ esc: actual, ok: !!cond, msg, extra });
  if (!cond) console.log(`  ✗ ${msg}`, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400));
}

async function abrir(b, S, { w = 1440, h = 900, sesion = true, paleta, hash = '', movil = false, oscuro = false, scope = SCOPES, caducado = false, dsf = 1, reloj } = {}) {
  if (!sesion) { S.validos = new Set(); S.n = 1; }
  const token = { access_token: 'tok-1', refresh_token: 'ref-1', expires_at: caducado ? Date.now() - 1000 : Date.now() + 3.6e6, scope };
  const ctx = await b.newContext({
    viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: movil, hasTouch: movil,
    colorScheme: oscuro ? 'dark' : 'light', locale: 'es-ES', timezoneId: 'Europe/Madrid',
    storageState: sesion ? { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: 'ss.token', value: JSON.stringify(token) }] }] } : undefined,
  });
  await ctx.route('**/*', (route) => enrutar(route, S));
  const p = await ctx.newPage();
  // La fecha del navegador, fija (los temporizadores siguen corriendo): para que «Hoy» y «Ayer» no dependan de la hora.
  if (reloj && reloj !== 'falso') await p.clock.setFixedTime(new Date(reloj));
  // Temporizadores falsos (el tiempo corre igual), para poder saltar minutos con p.clock.fastForward.
  if (reloj === 'falso') await p.clock.install();
  p.setDefaultTimeout(10000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(`${m.type()}: ${m.text()}`); });
  await p.goto(BASE + (paleta ? `?paleta=${paleta}` : '') + hash);
  return { ctx, p, errs };
}

const txt = (p, sel) => p.$eval(sel, (n) => n.textContent.trim());
/** Abre una pestaña de dentro de la página si su barra está a la vista (en el móvil, o en Biblioteca e Historial
 *  también en el escritorio) y espera a que pinte lo que solo se dibuja al verse. */
async function pest(p, k) {
  if (!(await p.isVisible('#pestanas'))) return;
  const b = await p.$(`#pestanas [data-pest-ir="${k}"]`);
  if (!b || !(await b.isVisible())) return;
  await b.click();
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.waitForTimeout(150);
}
const excepciones = (errs) => errs.filter((e) => e.startsWith('pageerror'));

async function cargarImagenes(p) {
  await p.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
    await Promise.all([...document.images].filter((i) => i.getAttribute('src')).map((i) => i.decode().catch(() => {})));
  });
}

async function esperarInicio(p) {
  await p.waitForSelector('#hero .nm, #hero .fig, #hero .aviso');
  await p.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  await p.waitForFunction(() => document.querySelector('[data-np="card"]')?.dataset.modo !== 'cargando');
  await p.evaluate(() => document.fonts.ready);
  await cargarImagenes(p);
  await p.waitForTimeout(150);
}

const rotasDe = (p) => p.evaluate(() => [...document.images].filter((i) => i.getAttribute('src') && i.complete && i.naturalWidth === 0).map((i) => i.src));

// Lo que se sale de la pantalla y se ve (lo recortado por un padre con overflow, como un título con «…», no cuenta).
const desborde = (p) => p.evaluate(() => {
  const w = document.documentElement.clientWidth, fuera = [];
  const recortado = (el) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).overflowX !== 'visible') { const r = a.getBoundingClientRect(); if (r.right <= w + 1 && r.left >= -1) return true; }
    }
    return false;
  };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed' && el.id !== 'sim-etiqueta' && !recortado(el)) {
      fuera.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')} ${Math.round(r.left)}→${Math.round(r.right)}`);
    }
  }
  // El texto que se sale de su caja (una palabra larguísima que no se parte) también ensancha la página.
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || el.closest('#sim-etiqueta')) continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    const r = rg.getBoundingClientRect();
    const corta = getComputedStyle(el).overflowX !== 'visible' || recortado(el);
    if (r.width && (r.right > w + 1 || r.left < -1) && !corta) fuera.push(`texto «${n.textContent.trim().slice(0, 40)}» en ${el.tagName.toLowerCase()} ${Math.round(r.left)}→${Math.round(r.right)}`);
  }
  return { scroll: document.documentElement.scrollWidth - w, fuera: fuera.slice(0, 6) };
});

async function sticky(p) {
  const r = [];
  for (const f of [0, 0.5, 1]) {
    r.push(await p.evaluate(async (f) => {
      const max = document.documentElement.scrollHeight - innerHeight;
      scrollTo(0, Math.round(max * f));
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const c = document.querySelector('[data-np="card"]').getBoundingClientRect();
      const hb = document.querySelector('header.top').getBoundingClientRect().bottom;
      return { arriba: +(c.top - hb).toFixed(1), abajo: +(innerHeight - c.bottom).toFixed(1) };
    }, f));
  }
  await p.evaluate(() => scrollTo(0, 0));
  const cerca = (a, b) => Math.abs(a - b) <= 0.6;
  return { ok: r.every((x) => cerca(x.arriba, 18)) && r.slice(1).every((x) => cerca(x.abajo, 18)), r };
}

async function etiquetar(p) {
  await p.evaluate(() => {
    // Las animaciones de entrada, ya acabadas (es lo que se ve medio segundo después). La captura de página completa
    // de Chromium las reinicia; a un usuario no le pasa (comprobado al desplazar y al cambiar el tamaño).
    if (!document.getElementById('sim-quieto')) {
      const st = document.createElement('style');
      st.id = 'sim-quieto';
      st.textContent = '.content > *, .np-swap .np-meta, .np-swap .np-next, .np-swap .np-p-text, .np-panel { animation: none !important; } [data-np] { transition: none !important; }';
      document.head.append(st);
    }
    document.getElementById('sim-etiqueta')?.remove();
    const d = document.createElement('div');
    d.id = 'sim-etiqueta';
    d.textContent = 'DATOS SIMULADOS · PRUEBA';
    d.style.cssText = 'position:fixed;z-index:2147483647;background:#d1001f;color:#fff;font:700 11px/1 system-ui,sans-serif;letter-spacing:.08em;padding:5px 8px;border-radius:4px;pointer-events:none;box-shadow:0 1px 3px rgb(0 0 0 / .3)';
    const av = document.querySelector('.cuenta-wrap'), hd = document.querySelector('header.top')?.getBoundingClientRect();
    if (av) { const r = av.getBoundingClientRect(); d.style.right = `${innerWidth - r.left + 12}px`; d.style.top = `${r.top + r.height / 2 - 10.5}px`; }
    else { d.style.right = '16px'; d.style.top = hd ? `${hd.top + hd.height / 2 - 10.5}px` : '10px'; }
    document.body.append(d);
  });
}

async function captura(p, nombre, { completa = false } = {}) {
  // Se espera a que acaben las animaciones finitas (abrir un menú, la entrada de la página).
  await p.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => {}))));
  if (completa) await p.evaluate(() => new Promise((r) => { scrollTo(0, 0); requestAnimationFrame(() => requestAnimationFrame(r)); }));
  await etiquetar(p);
  await p.screenshot({ path: path.join(OUT, `${nombre}.jpg`), type: 'jpeg', quality: 86, fullPage: completa });
}

const CARD = '[data-np="card"]';
const cuenta = (S, pre) => S.api.filter((e) => (e.p + e.q).startsWith(pre)).length;

// ---------- Historial: subir, esperar y comprobar contra las cifras calculadas aparte ----------
const DIAS_ES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const n$ = HIST.num, fechaM = HIST.fechaMadrid;
const fechaDia = (dia, conAnio = true) => new Date(dia * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) });
const horaM = (ms) => new Date(ms).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: 'numeric', minute: '2-digit' });
const veces = (n) => `${n$(n)} ${n === 1 ? 'vez' : 'veces'}`;

/** Espera a que acabe de leer lo subido: hay mensaje y ya no lleva barra de avance. */
const esperarEstado = (p) => p.waitForFunction(() => {
  const e = document.querySelector('#estado');
  return !!e && e.textContent.trim() !== '' && !e.querySelector('progress');
}, null, { timeout: 60000 });

/** Sube ficheros con el botón de la pestaña (la zona de subir o «ACTUALIZAR DATOS») y espera a que acabe de leerlos. */
async function subir(p, rutas) {
  await p.evaluate(() => { const e = document.querySelector('#estado'); if (e) e.innerHTML = ''; });
  const [elegir] = await Promise.all([p.waitForEvent('filechooser'), p.click((await p.$('#upd')) ? '#upd' : '#soltar')]);
  await elegir.setFiles(rutas);
  await esperarEstado(p);
  // El ratón, fuera: si no, se queda encima del gráfico y enseña su etiqueta en las capturas.
  await p.mouse.move(0, 0);
}

/** Espera al historial pintado: cifras, fotos (o su hueco sin foto) y nada cargando. */
async function esperarHistorial(p) {
  // Los minutos van en «Resumen»: si se está en otra pestaña, están pero no se ven.
  await p.waitForSelector('#hero .fig', { state: 'attached', timeout: 30000 });
  await p.waitForFunction(() => !document.querySelector('#vista .sk'), null, { timeout: 20000 });
  await p.evaluate(() => document.fonts.ready);
  await cargarImagenes(p);
  await p.waitForTimeout(150);
}

/** Lo guardado en IndexedDB para la cuenta de prueba (sin crear la base si no existe). */
const leerGuardado = (p) => p.evaluate(async () => {
  if (!(await indexedDB.databases()).some((d) => d.name === 'escuchas')) return null;
  return new Promise((ok, mal) => {
    const r = indexedDB.open('escuchas');
    r.onerror = () => mal(r.error);
    r.onsuccess = () => {
      const db = r.result, g = db.transaction('historial').objectStore('historial').get('usuario-prueba');
      g.onerror = () => mal(g.error);
      g.onsuccess = () => {
        const x = g.result;
        db.close();
        ok(x ? { claves: Object.keys(x), n: x.t.length, pods: x.pt.length, texto: JSON.stringify([x.canciones, x.artistas, x.shows, x.ids]) } : null);
      };
    };
  });
});

/** Las curiosidades que tienen que salir, en su orden: racha, mejor año o mes, el más fiel, la más saltada y la primera. */
function curiosidades(e, anio) {
  const xs = [];
  if (e.racha.n >= 2) {
    const mismo = new Date(e.racha.desde * 864e5).getUTCFullYear() === new Date(e.racha.hasta * 864e5).getUTCFullYear();
    xs.push([`${n$(e.racha.n)} días seguidos`, `Tu racha más larga. Del ${fechaDia(e.racha.desde, !mismo)} al ${fechaDia(e.racha.hasta)}, sin fallar ni uno.`]);
  }
  if (e.periodos.filter((x) => x.ms > 0).length >= 2) {
    const { clave, ms } = e.mejor, min = ms / 60000, antes = e.periodos.find((x) => x.clave === clave - 1)?.ms;
    const mes = MESES_ES[clave % 12];
    xs.push([
      e.porAnios ? `${clave}, tu mejor año` : `${mes[0].toUpperCase()}${mes.slice(1)}${anio === null ? ` de ${Math.floor(clave / 12)}` : ''}, tu mejor mes`,
      antes ? `${n$(min)} minutos, ${n$(min - antes / 60000)} más que ${e.porAnios ? 'el año anterior' : 'el mes anterior'}.` : `${n$(min)} minutos: ningún otro ${e.porAnios ? 'año' : 'mes'} llega.`,
    ]);
  }
  if (e.fiel.de >= 3 && e.fiel.en >= 2) {
    const parte = e.fiel.en / e.fiel.de;
    xs.push([
      `${e.fiel.nombre}, ${parte === 1 ? 'siempre' : parte >= 0.6 ? 'casi siempre' : 'el que más vuelve'}`,
      parte === 1 ? (e.porAnios ? `En tu top 5 todos los años desde ${e.periodos[0].clave}.` : `En tu top 5 todos los meses${anio === null ? '' : ` de ${anio}`}.`)
        : `En tu top 5 en ${e.fiel.en} de ${e.porAnios ? `tus ${e.fiel.de} años` : `${e.fiel.de} meses`}.`,
    ]);
  }
  if (e.vecesSaltada >= 2) xs.push([e.masSaltada, `La que más saltas: ${n$(e.vecesSaltada)} veces.${e.saltadaEnTop ? ' Y aun así está en tu top.' : ''}`]);
  if (e.primera) {
    const { nombre, inicio } = e.primera;
    xs.push([nombre, anio === null ? `Tu primera canción del historial: ${fechaM(inicio)}, a las ${horaM(inicio)}.` : `Tu primera canción de ${anio}: ${fechaM(inicio, false)}, a las ${horaM(inicio)}.`]);
  }
  if (e.talDia) {
    const { hace, dia, nombre, veces: v, ms } = e.talDia, min = ms / 60000;
    xs.push([nombre, `Tal día como hoy, hace ${hace === 1 ? 'un año' : `${hace} años`} (${fechaDia(dia)}): la pusiste ${v === 1 ? 'una vez' : `${n$(v)} veces`}, con ${min > 0 && min < 1 ? 'menos de 1 min' : `${n$(min)} min`} de música ese día.`]);
  }
  return xs;
}

/** Calendario, carrera, descubrimientos, récords y pódcast: lo que tiene que salir, calculado aparte. */
function extrasEsperados(e, anio) {
  const seg = (t) => Math.floor(t / 1000) * 1000, diaDe = (l) => Date.UTC(l.y, l.m, l.d) / 864e5;
  const cuantosT = (n, uno, varios) => `${n$(n)} ${n === 1 ? uno : varios}`;
  const duracion = (ms) => { const m = Math.round(ms / 60000), hh = Math.floor(m / 60), mm = m % 60; return hh ? `${cuantosT(hh, 'hora', 'horas')}${mm ? ` y ${mm} min` : ''}` : `${n$(m)} min`; };
  const xs = e.xs, porDia = new Map();
  for (const x of xs) porDia.set(diaDe(x.l), (porDia.get(diaDe(x.l)) ?? 0) + x.ms);
  const ks = [...porDia.keys()], d0 = Math.min(...ks), d1 = Math.max(...ks);
  const Y = anio ?? new Date(d1 * 864e5).getUTCFullYear(), ini = Date.UTC(Y, 0, 1) / 864e5, fin = Date.UTC(Y + 1, 0, 1) / 864e5;
  const total = Math.min(fin - 1, d1) - Math.max(ini, d0) + 1, con = [...porDia].filter(([d, v]) => d >= ini && d < fin && v > 0).length;
  const cal = { celdas: total, h: anio === null ? `Tu ${Y}, día a día` : 'Día a día', p: `Con música ${cuantosT(con, 'día', 'días')} de ${n$(total)}${con === total ? ': todos.' : '.'}` };

  const clave = (l) => (e.porAnios ? l.y : l.y * 12 + l.m), nombreP = (k) => (e.porAnios ? String(k) : `${MESES_ES[k % 12]} de ${Math.floor(k / 12)}`);
  const porP = new Map();
  for (const x of xs) {
    const k = clave(x.l), a = x.artista.toLowerCase();
    if (!porP.has(k)) porP.set(k, new Map());
    porP.get(k).set(a, (porP.get(k).get(a) ?? 0) + x.ms);
  }
  const top5 = e.topArt.slice(0, 5).map((a) => a.nombre.toLowerCase());
  const carrera = e.periodos.length < 2 ? null : e.periodos.map((p) => [nombreP(p.clave), ...top5.map((a) => {
    const i = [...(porP.get(p.clave) ?? [])].sort((x, y) => y[1] - x[1]).slice(0, 10).findIndex(([b]) => b === a);
    return i < 0 ? '—' : `nº ${i + 1}`;
  })]);

  const vistos = new Set(), nuevosPor = new Map();
  for (const x of e.todas) {
    const a = x.artista.toLowerCase();
    if (x.ms < 30000 || vistos.has(a)) continue;
    vistos.add(a);
    if (anio !== null && x.l.y !== anio) continue;
    nuevosPor.set(clave(x.l), (nuevosPor.get(clave(x.l)) ?? 0) + 1);
  }
  const primerAnio = anio !== null && anio === e.todas[0].l.y;
  const pp = e.periodos.map((p) => ({ clave: p.clave, n: nuevosPor.get(p.clave) ?? 0 })).slice(anio === null || primerAnio ? 1 : 0);
  const nDesc = pp.reduce((s, x) => s + x.n, 0);
  const desc = nDesc ? `${cuantosT(nDesc, 'artista nuevo', 'artistas nuevos')} ${anio !== null && !primerAnio ? `en ${anio}` : `desde ${nombreP(pp[0].clave)}`}: los que nunca habían sonado antes.` : null;

  const records = [];
  let dr = null;
  for (const [d, v] of porDia) if (!dr || v > dr[1]) dr = [d, v];
  if (dr) {
    const del = new Map(), nom = new Map();
    for (const x of xs) if (diaDe(x.l) === dr[0]) { const k = `${x.artista.toLowerCase()}|${x.nombre.toLowerCase()}`; del.set(k, (del.get(k) ?? 0) + x.ms); if (!nom.has(k)) nom.set(k, x.nombre); }
    records.push([duracion(dr[1]), `Tu día con más música: el ${fechaDia(dr[0])}. La que más sonó, ${nom.get([...del].sort((a, b) => b[1] - a[1])[0][0])}.`]);
  }
  let mar = null, bucle = null;
  const kc = (x) => `${x.artista.toLowerCase()}|${x.nombre.toLowerCase()}`;
  for (let i = 0, ini2 = -1, n = 0, finAntes = -Infinity, seguidas = 0; i < xs.length; i++) {
    const f = seg(xs[i].t), emp = f - xs[i].ms;
    if (emp - finAntes > 30 * 60000) { ini2 = emp; n = 0; }
    n++;
    finAntes = Math.max(finAntes, f);
    if (!mar || finAntes - ini2 > mar.ms) mar = { ms: finAntes - ini2, ini: ini2, fin: finAntes, n };
    if (xs[i].ms >= 30000) {
      seguidas = i > 0 && kc(xs[i]) === kc(xs[i - 1]) && xs[i - 1].ms >= 30000 ? seguidas + 1 : 1;
      if (seguidas >= 2 && (!bucle || seguidas > bucle.veces)) bucle = { nombre: xs[i].nombre, veces: seguidas, dia: diaDe(xs[i].l) };
    } else seguidas = 0;
  }
  if (mar && mar.ms >= 3600e3) {
    const a = HIST.madrid(mar.ini), b = HIST.madrid(mar.fin), otro = a.y !== b.y || a.m !== b.m || a.d !== b.d;
    records.push([`${duracion(mar.ms)} de sesión`, `Tu sesión más larga: el ${fechaM(mar.ini)}, de ${horaM(mar.ini)} a ${horaM(mar.fin)}${otro ? ' del día siguiente' : ''}, ${cuantosT(mar.n, 'canción', 'canciones')} sin parar más de media hora entre una y otra.`]);
  }
  if (bucle && bucle.veces >= 3) records.push([bucle.nombre, `En bucle: ${n$(bucle.veces)} veces seguidas el ${fechaDia(bucle.dia)}.`]);

  const porShow = new Map();
  let podMs = 0;
  for (const x of e.pods) { podMs += x.ms; porShow.set(x.show, (porShow.get(x.show) ?? 0) + x.ms); }
  const shows = [...porShow].filter(([, v]) => v >= 60000).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const mins = `${cuantosT(Math.round(podMs / 60000), 'minuto', 'minutos')} de pódcast${anio === null ? '' : ` en ${anio}`}`;
  const pod = !shows.length ? null : shows.length === 1 ? `${mins}, casi todos de «${shows[0][0]}».` : `${mins}. Los que más te acompañan:`;
  return { cal, carrera, desc, records, pod };
}
async function comprobarExtras(p, e, anio, nom) {
  const x = extrasEsperados(e, anio);
  await pest(p, 'cuando');
  // Con menos de un mes de historial no salen el calendario ni el Wrapped.
  if (await p.$eval('#cal-card', (n) => n.hidden)) {
    ok(x.cal.celdas <= 31 && await p.$eval('#wr-card', (n) => n.hidden), `${nom}: con pocos días, sin calendario ni Wrapped`, x.cal);
  } else {
  const cal = [await txt(p, '#cal-h'), await txt(p, '#cal-p'), (await p.$$('#cal rect.c')).length];
  ok(JSON.stringify(cal) === JSON.stringify([x.cal.h, x.cal.p, x.cal.celdas]), `${nom}: el calendario, un cuadro por día y cuántos con música`, [cal, x.cal]);
  }
  await pest(p, 'artistas');
  const carHidden = await p.$eval('#carrera-card', (n) => n.hidden);
  if (!x.carrera) ok(carHidden, `${nom}: sin periodos para la carrera, no sale`);
  else {
    const filas = await p.$$eval('#carrera-tabla tbody tr', (n) => n.map((tr) => [tr.querySelector('th').textContent, ...[...tr.querySelectorAll('td')].map((td) => td.textContent)]));
    ok(!carHidden && (await p.$$('#carrera .serie')).length === 5 && JSON.stringify(filas) === JSON.stringify(x.carrera), `${nom}: la carrera de tus 5 artistas, puesto a puesto`, [filas.slice(0, 2), x.carrera.slice(0, 2)]);
  }
  const descHidden = await p.$eval('#desc-card', (n) => n.hidden);
  ok(x.desc ? !descHidden && (await txt(p, '#desc-p')) === x.desc : descHidden, `${nom}: descubrimientos`, [descHidden, await txt(p, '#desc-p'), x.desc]);
  const rec = await p.$$eval('#records li', (n) => n.map((li) => [li.querySelector('div > b')?.textContent, li.querySelector('div > span')?.textContent]));
  ok(JSON.stringify(rec) === JSON.stringify(x.records), `${nom}: tus récords (día, maratón y bucle)`, [rec, x.records]);
  const podHidden = await p.$eval('#pod-card', (n) => n.hidden);
  ok(x.pod ? !podHidden && (await txt(p, '#pod-p')) === x.pod : podHidden, `${nom}: tus pódcast`, [podHidden, await txt(p, '#pod-p'), x.pod]);
  if (anio !== null) return;
  // Los logros, de todo el historial: unos cuantos, con lo que llevas o «Conseguido».
  const logros = Object.fromEntries(await p.$$eval('#logros li', (n) => n.map((li) => [li.querySelector('b').textContent, li.querySelector('.llevas').textContent.trim()])));
  const meta = (v, de, txtV) => (v >= de ? 'Conseguido' : txtV);
  const racha = e.racha.n >= 2 ? e.racha.n : e.reproducciones ? 1 : 0, himno = e.topCan[0]?.veces ?? 0;
  const logrosE = {
    'Mil horas': meta(e.min / 60, 1000, `${n$(e.min / 60)} de 1000 horas`),
    'Explorador': meta(e.artistas, 500, `${n$(e.artistas)} de 500 artistas`),
    'Mil canciones': meta(e.canciones, 1000, `${n$(e.canciones)} de 1000 canciones`),
    'Tu himno': meta(himno, 500, `La que más: ${n$(himno)} ${himno === 1 ? 'vez' : 'veces'}`),
    'Un mes sin fallar': meta(racha, 30, `Tu mejor racha: ${n$(racha)} de 30 días`),
  };
  ok(Object.keys(logros).length === 12 && Object.entries(logrosE).every(([k, v]) => logros[k] === v), `${nom}: tus logros, con lo que llevas`, [logros, logrosE]);
  const tienes = Object.values(logros).filter((v) => v === 'Conseguido').length;
  ok((await txt(p, '#logros-p')) === `${tienes ? `Tienes ${tienes} de 12` : 'Aún ninguno de 12'}, con todo tu historial.`, `${nom}: cuántos logros tienes`, await txt(p, '#logros-p'));
}

/** La edad de tu música: el año del disco de tus 50 más puestas (con id), según lo que da /tracks/ del simulado. */
async function comprobarEdad(p, S, e, anio, nom) {
  await p.waitForFunction(() => !document.querySelector('#edad-card[hidden]'), null, { timeout: 8000 }).catch(() => {});
  const anioDe = new Map(PISTAS().size ? [...PISTAS()].map(([id, t]) => [id, Number.parseInt(t.album?.release_date ?? '', 10) || 0]) : []);
  const idDe = new Map(hist().amp.map((x) => [`${x.c.artista.toLowerCase()}|${x.c.nombre.toLowerCase()}`, x.c.id]));
  const con = e.topCan.slice(0, 100).filter((x) => idDe.get(x.clave)).slice(0, 50).map((x) => ({ ...x, anio: anioDe.get(idDe.get(x.clave)) ?? 0 })).filter((x) => x.anio >= 1900);
  if (con.length < 10) { ok(await p.$eval('#edad-card', (n) => n.hidden), `${nom}: con pocas canciones con año, la edad de tu música no sale`, con.length); return; }
  const ref = anio ?? new Date().getFullYear(), v = con.reduce((s, x) => s + x.veces, 0);
  const edad = Math.round(con.reduce((s, x) => s + x.veces * Math.max(0, ref - x.anio), 0) / v);
  const vieja = con.reduce((a, x) => (x.anio < a.anio ? x : a));
  const hace = edad >= 1 ? `hace ${n$(edad)} ${edad === 1 ? 'año' : 'años'}` : 'ese mismo año';
  const txtE = `${anio === null ? `Lo que más pones salió, de media, ${hace}` : `Lo que más pusiste en ${anio} salió, de media, ${edad >= 1 ? `${n$(edad)} ${edad === 1 ? 'año' : 'años'} antes` : 'ese mismo año'}`}. La más antigua de tus ${con.length}: ${vieja.nombre}, de ${vieja.anio}.`;
  ok((await txt(p, '#edad-p')) === txtE, `${nom}: la edad de tu música`, [await txt(p, '#edad-p'), txtE]);
  const filas = await p.$$eval('#edad tbody tr', (n) => n.map((tr) => [tr.querySelector('th').textContent, tr.querySelector('td').textContent]));
  const dec = new Map();
  for (const x of con) dec.set(Math.floor(x.anio / 10) * 10, (dec.get(Math.floor(x.anio / 10) * 10) ?? 0) + x.veces);
  const filasE = [];
  for (let d = Math.min(...dec.keys()); d <= Math.max(...dec.keys()); d += 10) filasE.push([`Años ${d}`, n$(dec.get(d) ?? 0)]);
  ok(JSON.stringify(filas) === JSON.stringify(filasE), `${nom}: veces por década`, [filas, filasE]);
}

/** Cómo escuchas, calculado con las mismas reglas que historial-simulado.cjs usa para escribir los ficheros. */
function comoEsperado(amp, anio = null) {
  let n = 0, ms = 0, ale = 0, off = 0;
  const fin = [0, 0, 0, 0], ini = [0, 0, 0, 0];
  amp.forEach((e, k) => {
    if (anio !== null && HIST.madrid(e.t).y !== anio) return;
    n++; ms += e.ms;
    if (k % 2 === 0) ale++;
    if (k % 17 === 0) off += e.ms;
    fin[e.ms < 30000 ? (k % 7 ? 1 : 2) : k % 13 ? 0 : 3]++;
    ini[k % 5 ? 1 : 0]++;
  });
  const pct = (x, de) => Math.round((x / de) * 100);
  const filas = (nombres, xs) => nombres.map((nm, i) => [nm, String(pct(xs[i], n))]).filter(([, v]) => v !== '0');
  return {
    texto: `En aleatorio, el ${pct(ale, n)} % de las veces.${pct(off, ms) ? ` Sin conexión, el ${pct(off, ms)} % de los minutos.` : ' Siempre con conexión.'}`,
    fin: filas(['Hasta el final', 'Las pasas', 'Vuelves atrás', 'Paras o cierras'], fin),
    inicio: filas(['Las eliges tú', 'Siguen solas', 'Saltando desde otra', 'Otras'], ini),
  };
}
async function comprobarComo(p, amp, anio, nom) {
  const c = comoEsperado(amp, anio);
  ok((await txt(p, '#como-p')) === c.texto, `${nom}: cómo escuchas, aleatorio y sin conexión`, [await txt(p, '#como-p'), c.texto]);
  const leer = (i) => p.$$eval(`#como-dos > div:nth-child(${i}) .hb li`, (n) => n.map((li) => [li.querySelector('.lab').textContent, li.querySelector('.val').textContent.replace(/ %$/, '')]));
  const [fin, ini] = [await leer(1), await leer(2)];
  ok(JSON.stringify(fin) === JSON.stringify(c.fin) && JSON.stringify(ini) === JSON.stringify(c.inicio), `${nom}: cómo acaban y cómo empiezan`, [fin, c.fin, ini, c.inicio]);
}

/** Comprueba todo lo que enseña la pestaña (de todo o de un año) contra lo calculado aparte con historial-simulado.cjs. */
async function comprobarHistorial(p, e, anio, nom) {
  const fig = await txt(p, '#hero .fig');
  ok(fig === n$(e.min), `${nom}: los minutos`, [fig, n$(e.min)]);
  const ini = HIST.madrid(e.desde), dias = e.min / 1440;
  const seguidos = dias >= 2 ? ` Si los pusieras seguidos, serían ${n$(dias)} días.` : e.min >= 90 ? ` Si los pusieras seguidos, serían ${n$(e.min / 60)} horas.` : '';
  const pod = e.podMin >= 1 ? ` Aparte, ${n$(e.podMin)} ${Math.round(e.podMin) === 1 ? 'minuto' : 'minutos'} de pódcast.` : '';
  const frase = `Minutos de música ${anio === null ? `desde ${MESES_ES[ini.m]} de ${ini.y}` : `en ${anio}`}.${seguidos}${pod}`;
  await pest(p, 'resumen');
  const hero = await txt(p, '#hero .hero-text p');
  ok(hero === frase, `${nom}: la frase de los minutos`, [hero, frase]);
  const filas = await p.$$eval('#hero details.tabla tbody tr', (n) => n.map((tr) => [tr.querySelector('th').textContent, tr.querySelector('td').textContent]));
  if (!e.porAnios && e.periodos.length < 3) {
    // Con menos de tres meses, por día: del primero hasta el último (o hasta hoy), y suman lo mismo que los meses.
    const cols = (await p.$$('#hero svg g.col')).length;
    const suma = filas.reduce((k, f) => k + Number(f[1].replace(/\./g, '')), 0);
    ok(cols === filas.length && cols >= 1 && (await txt(p, '#hero details.tabla thead th')) === 'Día' && Math.abs(suma - e.min) <= filas.length, `${nom}: con pocos meses, una columna por día`, [cols, filas.length, suma, e.min]);
  } else {
  ok((await p.$$('#hero svg g.col')).length === e.periodos.length, `${nom}: una columna por ${e.porAnios ? 'año' : 'mes'}`, [(await p.$$('#hero svg g.col')).length, e.periodos.length]);
  const filasE = e.periodos.map((x) => [e.porAnios ? String(x.clave) : `${MESES_ES[x.clave % 12]} de ${Math.floor(x.clave / 12)}`, n$(x.ms / 60000)]);
  ok(JSON.stringify(filas) === JSON.stringify(filasE), `${nom}: la tabla de minutos por ${e.porAnios ? 'año' : 'mes'}`, [filas.slice(0, 3), filasE.slice(0, 3)]);
  }
  const stats = await p.$$eval('#stats .stat .v', (n) => n.map((x) => x.textContent));
  const statsE = [n$(e.reproducciones), n$(e.canciones), n$(e.artistas), `${e.saltadas} %`];
  ok(JSON.stringify(stats) === JSON.stringify(statsE), `${nom}: reproducciones, canciones, artistas y saltadas`, [stats, statsE]);
  const arts = await p.$$eval('#t1 li, #t2 li', (n) => n.map((li) => `${li.querySelector('.nm')?.textContent} · ${li.querySelector('.by')?.textContent}`));
  const artsE = e.topArt.slice(0, 9).map((x, i) => `${x.nombre} · ${n$(x.ms / 60000)}${i < 3 ? ' min' : ''}`);
  ok(JSON.stringify(arts) === JSON.stringify(artsE), `${nom}: el cartel, por minutos`, [arts, artsE]);
  await pest(p, 'cuando');
  const [pd, ph] = e.pico, dia = DIAS_ES[pd];
  const pico = await txt(p, '#pico'), picoE = `${anio === null ? `Desde ${ini.y}` : `En ${anio}`}. Tu momento fuerte: los ${dia.endsWith('s') ? dia : `${dia}s`}, de ${ph}:00 a ${ph + 1}:00.`;
  ok(pico === picoE, `${nom}: tu momento fuerte`, [pico, picoE]);
  ok((await p.$$('#calor g.cell')).length === 168, `${nom}: el mapa de calor, 7 días × 24 horas`);
  const calor = await p.$$eval('#calor-tabla tbody tr', (n) => n.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent).join(' ')));
  ok(JSON.stringify(calor) === JSON.stringify(e.calor.map((f) => f.map((v) => n$(v / 60000)).join(' '))), `${nom}: la tabla del mapa de calor`, calor.slice(0, 1));
  const him = await p.$$eval('#himnos li', (n) => n.map((li) => `${li.querySelector('b a')?.textContent} · ${li.querySelector('.meta span')?.textContent} · ${li.querySelector('.d')?.textContent}`));
  const himE = e.topCan.slice(0, 5).map((x) => `${x.nombre} · ${x.artista} · ${veces(x.veces)}`);
  ok(JSON.stringify(him) === JSON.stringify(himE), `${nom}: tus himnos, por veces`, [him, himE]);
  const facts = await p.$$eval('#facts li', (n) => n.map((li) => [li.querySelector('div > b').textContent, li.querySelector('div > span').textContent]));
  const factsE = curiosidades(e, anio);
  ok(JSON.stringify(facts) === JSON.stringify(factsE), `${nom}: las curiosidades`, [facts, factsE]);
  await comprobarExtras(p, e, anio, nom);
}

// ---------- Escenarios ----------
// ---------- Biblioteca: esperar y lo que tiene que salir, calculado aparte ----------
/** Espera a la Biblioteca pintada: nada cargando y el contenido quieto (las fotos de artistas llegan después). */
async function esperarBiblioteca(p) {
  await p.waitForSelector('#vista h1');
  await p.waitForFunction(() => !document.querySelector('#vista [aria-busy="true"], #vista .sk'), null, { timeout: 20000 });
  await p.waitForFunction(() => {
    const h = document.querySelector('#vista').innerHTML, igual = window.__simAntes === h;
    window.__simAntes = h;
    return igual;
  }, null, { polling: 300, timeout: 20000 });
  await p.evaluate(() => document.fonts.ready);
  await cargarImagenes(p);
  await p.waitForTimeout(150);
}
const anioMadrid = (ms) => Number(new Date(ms).toLocaleString('en-US', { timeZone: 'Europe/Madrid', year: 'numeric' }));
const fechaLarga = (ms) => new Date(ms).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric' });
const durTextSim = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const anioDisco = (t) => { const y = parseInt(t?.album?.release_date ?? '', 10); return y >= 1900 && y <= 2100 ? y : 0; };
const tablaDe = (p, sel) => p.$$eval(`${sel} table tbody tr`, (n) => n.map((r) => [...r.children].map((c) => c.textContent)));
const barrasDe = (p, sel) => p.$$eval(`${sel} .hb li`, (n) => n.map((x) => [x.querySelector('.lab > span:last-child').textContent, x.querySelector('.val').textContent]));
/** Quién sale en más canciones: cada una cuenta para todos sus artistas (una vez); a igualdad, el que salió antes. */
function quienesMas(ts, n = 5) {
  const m = new Map();
  ts.forEach((t, i) => {
    const vistos = new Set();
    for (const a of t.artists) {
      const k = a.id ?? a.name;
      if (vistos.has(k)) continue;
      vistos.add(k);
      const x = m.get(k) ?? { nombre: a.name, n: 0, i };
      x.n++;
      m.set(k, x);
    }
  });
  return [...m.values()].sort((a, b) => b.n - a.n || a.i - b.i).slice(0, n).map((x) => [x.nombre, String(x.n)]);
}
/** Canciones por década (sin huecos), la edad media en 2026 y la más antigua (la primera con el año más viejo). */
function porDecadas(ts) {
  const ys = ts.map(anioDisco).filter(Boolean), d = new Map();
  for (const y of ys) d.set(Math.floor(y / 10) * 10, (d.get(Math.floor(y / 10) * 10) ?? 0) + 1);
  const filas = [];
  for (let k = Math.min(...d.keys()); k <= Math.max(...d.keys()); k += 10) filas.push([k + 9 > new Date().getFullYear() ? `De ${k} a ${new Date().getFullYear()}` : `De ${k} a ${k + 9}`, n$(d.get(k) ?? 0)]);
  const min = Math.min(...ys);
  return { filas, edad: Math.round(ys.reduce((a, y) => a + (2026 - y), 0) / ys.length), antigua: [ts.find((t) => anioDisco(t) === min).name, min] };
}
/** Me gusta por año en la hora de Madrid, del primero a 2026, sin huecos (lo de antes de 2008 no cuenta). */
function porAnios(xs) {
  const m = new Map();
  for (const x of xs) {
    const ms = Date.parse(x.added_at);
    if (ms < Date.UTC(2008, 0, 1)) continue;
    m.set(anioMadrid(ms), (m.get(anioMadrid(ms)) ?? 0) + 1);
  }
  const out = [];
  for (let y = Math.min(...m.keys()); y <= Math.max(2026, ...m.keys()); y++) out.push([y, m.get(y) ?? 0]);
  return out;
}
const anios$ = (xs) => xs.map(([y, n]) => [String(y), n$(n)]);

const ESCENARIOS = {
  async entrar(b) {
    for (const [w, h, nom, movil] of [[1440, 900, 'escritorio', false], [390, 844, 'movil', true]]) {
      const S = escenario();
      const { ctx, p, errs } = await abrir(b, S, { sesion: false, w, h, movil, dsf: 2 });
      await p.waitForSelector('[data-action="login"]');
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(150);
      ok((await txt(p, 'h1')) === 'Tu cartel, cuando tú quieras.', `titular (${nom})`);
      ok(S.api.length === 0, `sin sesión no se llama a la API (${nom})`, S.api.length);
      ok((await p.title()) === 'Escuchas', `título de la pestaña (${nom})`);
      ok((await txt(p, 'footer.autor p')) === 'Desarrollado por Mario García · Privacidad', `el pie con quién la ha hecho (${nom})`);
      ok((await p.getAttribute('footer.autor a[aria-label="GitHub"]', 'href')) === 'https://github.com/Mariioogrciia', `el enlace a GitHub (${nom})`);
      ok(await p.$$eval('footer.autor .redes a', (n) => n.every((x) => x.href.startsWith('https://') && x.target === '_blank')), `las redes, con su dirección y aparte (${nom})`);
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde (${nom})`, d);
      // En el móvil el cartel de muestra no se enseña (portada escueta): solo cuenta donde se ve.
      const colgados = await p.$$eval('.tier .dot', (n) => n.filter((x) => !x.classList.contains('eol') && x.getClientRects().length).map((x) => {
        const r = x.getBoundingClientRect(), li = x.closest('li').getBoundingClientRect();
        return li.right - r.right < 2 ? 1 : 0;
      }).reduce((a, c) => a + c, 0));
      ok(colgados === 0, `ningún punto del cartel cuelga al final de línea (${nom})`, colgados);
      ok(errs.length === 0, `sin errores de consola (${nom})`, errs);
      await captura(p, `entrar-${nom}`);
      await ctx.close();
    }
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { sesion: false, oscuro: true, dsf: 2 });
    await p.waitForSelector('[data-action="login"]');
    await p.evaluate(() => document.fonts.ready);
    ok(await p.evaluate(() => document.documentElement.dataset.paleta) === 'noche', 'con el sistema en oscuro, Noche');
    ok((await p.getAttribute('.logo-credito', 'src')).includes('blanco'), 'logo blanco en Noche');
    ok(await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content === getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()), 'barra del navegador del color del fondo');
    ok(errs.length === 0, 'sin errores de consola (noche)', errs);
    await captura(p, 'entrar-noche-escritorio');
    await ctx.close();
  },

  async login(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { sesion: false });
    await p.waitForSelector('[data-action="login"]');
    await Promise.all([p.waitForURL(/accounts\.spotify\.com\/authorize/), p.click('[data-action="login"]')]);
    await esperarInicio(p);
    const a = S.authorize || {};
    ok(a.client_id === 'prueba' && a.response_type === 'code' && a.code_challenge_method === 'S256', 'authorize: client_id, code y S256', a);
    ok(a.redirect_uri === BASE, `authorize: redirect_uri ${BASE}`, a.redirect_uri);
    ok(a.scope === SCOPES, 'authorize: los 10 permisos justos: de lectura y crear playlists privadas', a.scope);
    ok((a.state || '').length >= 16 && (a.code_challenge || '').length === 43, 'authorize: state aleatorio y challenge en base64url');
    ok(S.canjeBien === true, 'token: el verifier casa con el challenge, mismo redirect_uri y client_id', S.cuentas[0]);
    ok(p.url() === BASE, 'la dirección queda limpia, sin code ni state', p.url());
    const tok = await p.evaluate(() => JSON.parse(localStorage.getItem('ss.token')));
    ok(tok?.access_token === 'tok-1' && tok.refresh_token === 'ref-1' && tok.scope === SCOPES && tok.expires_at > Date.now(), 'token guardado con refresh y permisos', tok);
    ok(await p.evaluate(() => !sessionStorage.getItem('ss.verifier') && !sessionStorage.getItem('ss.state')), 'verifier y state borrados');
    ok((await txt(p, '#hero .nm')) === 'ROSALÍA', 'tras entrar, Inicio con el nº 1');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await p.reload();
    await esperarInicio(p);
    ok(S.cuentas.length === 1, 'al recargar sigue dentro sin pedir otro token', S.cuentas.length);
    await ctx.close();
  },

  async cancelar(b) {
    const S = escenario({ cancelar: true });
    const { ctx, p, errs } = await abrir(b, S, { sesion: false });
    await p.waitForSelector('[data-action="login"]');
    await Promise.all([p.waitForURL(/authorize/), p.click('[data-action="login"]')]);
    await p.waitForURL(BASE);
    await p.waitForSelector('.aviso');
    ok((await txt(p, '.aviso b')) === 'Has cancelado la entrada', 'cancelar en Spotify: aviso propio', await txt(p, '.aviso b'));
    ok(await p.isVisible('[data-action="login"]'), 'se puede volver a entrar');
    ok(p.url() === BASE, 'dirección limpia tras cancelar', p.url());
    ok(S.cuentas.length === 0, 'si se cancela no se pide token');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async inicio(b) {
    for (const pal of ['cartel', 'riso', 'cobalto', 'noche']) {
      const S = escenario();
      const { ctx, p, errs } = await abrir(b, S, { paleta: pal, dsf: 2 });
      await esperarInicio(p);
      if (pal === 'cartel') {
        ok((await txt(p, 'h1')) === 'Hola, Mario', 'saludo');
        const sub = await txt(p, '#sub');
        ok(/^Tus últimas 4 semanas · \d+ \S+ — \d+ \S+ \d{4}$/.test(sub), 'subtítulo con las fechas', sub);
        ok((await txt(p, '#hero .nm')) === 'ROSALÍA', 'nº 1: ROSALÍA');
        ok((await p.getAttribute('#hero .nm', 'href')) === 'https://open.spotify.com/artist/7ltDVBr6mKbRvohxheJ9h1', 'el nº 1 enlaza a su página de Spotify');
        ok((await p.getAttribute('#hero .btn', 'href')) === 'https://open.spotify.com/artist/7ltDVBr6mKbRvohxheJ9h1', 'ESCUCHAR EN SPOTIFY también');
        ok((await p.getAttribute('#hero img', 'src')).includes('ab6761610000e5eb9354'), 'foto grande del nº 1 (la de 640)', await p.getAttribute('#hero img', 'src'));
        const big = await p.$$eval('#big .nm', (n) => n.map((x) => x.textContent));
        ok(big.join() === 'Bad Bunny,Quevedo,C. Tangana', 'del 2 al 4 en grande', big);
        const peq = await p.$$eval('#small .nm', (n) => n.map((x) => x.textContent));
        ok(peq.join() === 'KAROL G,Bizarrap,Feid,Rauw Alejandro,Myke Towers,Aitana', 'del 5 al 10 en pequeño', peq);
        const rks = await p.$$eval('#big .rk, #small .rk', (n) => n.map((x) => x.textContent));
        ok(rks.join() === '02,03,04,05,06,07,08,09,10', 'números del cartel', rks);
        const canc = await p.$$eval('#tracks li b', (n) => n.map((x) => x.textContent));
        ok(canc.join() === 'DtMF,Columbia,La Perla,Mala Mujer,Si Antes Te Hubiera Conocido', 'las cinco canciones', canc);
        ok((await p.$$eval('#tracks li', (n) => n.map((x) => !!x.querySelector('.e')).join())) === 'true,false,true,false,false', 'marca de explícita');
        ok((await txt(p, '#tracks li .d')) === '3:57', 'duración 3:57');
        const nuevos = await p.$$eval('#new li', (n) => n.map((x) => `${x.querySelector('b').textContent}/${x.querySelector('b + span').textContent}`));
        ok(nuevos.join(' | ') === 'Bizarrap/nº 6 en 4 semanas | Aitana/nº 10 en 4 semanas | Tame Impala/nº 12 en 4 semanas | Billie Eilish/nº 17 en 4 semanas | Kendrick Lamar/nº 18 en 4 semanas', 'nuevos del mes', nuevos);
        ok((await p.$$eval('.sec-head a', (n) => n.map((a) => a.getAttribute('href')).join())) === '#artistas,#canciones', 'enlaces a Artistas y Canciones');
        // «Sonando ahora»
        ok((await p.getAttribute(CARD, 'data-modo')) === 'ahora', 'tarjeta en modo «ahora»');
        ok((await txt(p, `${CARD} .np-p-title`)) === 'SUPERESTRELLA' && (await txt(p, `${CARD} .np-p-artist`)) === 'Aitana', 'suena SUPERESTRELLA de Aitana');
        ok((await txt(p, `${CARD} .np-h3`)) === 'Después', 'con la cola: «Después»');
        const cola = await p.$eval(`${CARD} .np-queue`, (ol) => {
          const fondo = ol.getBoundingClientRect().bottom + 0.5, li = [...ol.children];
          return { vis: li.filter((x) => !x.hidden).length, cortadas: li.filter((x) => !x.hidden && x.getBoundingClientRect().bottom > fondo).length, primera: li[0]?.querySelector('b')?.textContent };
        });
        ok(cola.vis >= 3 && cola.cortadas === 0 && cola.primera === 'Columbia', 'la cola enseña canciones enteras, empezando por la siguiente', cola);
        ok((await p.getAttribute(`${CARD} .np-open`, 'href')) === AHORA.external_urls.spotify, 'ABRIR SPOTIFY va a la canción');
        const v1 = Number(await p.getAttribute(`${CARD} .np-track`, 'aria-valuenow'));
        await p.waitForTimeout(2100);
        const v2 = Number(await p.getAttribute(`${CARD} .np-track`, 'aria-valuenow'));
        ok(v1 >= 81 && v2 - v1 >= 2, 'la barra avanza sola', [v1, v2]);
        ok(/^\d:\d\d de 3:03$/.test(await p.getAttribute(`${CARD} .np-track`, 'aria-valuetext')), 'progreso legible para lectores de pantalla');
        const bg = await p.evaluate((c) => document.querySelector(c).style.getPropertyValue('--np-bg').trim(), CARD);
        ok(bg && bg !== 'rgb(25 20 20)', 'color de la tarjeta sacado de la portada', bg);
        const desb = await p.$eval(CARD, (c) => c.scrollHeight - c.clientHeight);
        ok(desb <= 1, 'nada se sale de la tarjeta', desb);
        const alt = await p.$$eval('.two > .card', (n) => n.map((x) => Math.round(x.getBoundingClientRect().height)));
        ok(alt.length === 2 && alt[0] === alt[1], 'tarjetas parejas a la misma altura', alt);
        const pegada = await sticky(p);
        ok(pegada.ok, '«Sonando ahora» a 18 px de la cabecera y del borde (1440×900)', pegada.r);
        await p.setViewportSize({ width: 1280, height: 720 });
        await p.waitForTimeout(300);
        const pegada2 = await sticky(p);
        ok(pegada2.ok, '«Sonando ahora» a 18 px de la cabecera y del borde (1280×720)', pegada2.r);
        for (const [w, h] of [[1280, 720], [1366, 768]]) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForTimeout(300);
          const c = await p.$eval(`${CARD} .np-queue`, (ol) => {
            const f = ol.getBoundingClientRect().bottom + 0.5, li = [...ol.children];
            return { vis: li.filter((x) => !x.hidden).length, cortadas: li.filter((x) => !x.hidden && x.getBoundingClientRect().bottom > f).length, h3: getComputedStyle(ol.previousElementSibling).visibility };
          });
          ok(c.vis >= 2 && c.cortadas === 0 && c.h3 === 'visible', `a ${w}×${h} caben al menos dos canciones de la cola, enteras`, c);
        }
        await p.setViewportSize({ width: 1440, height: 900 });
        await p.waitForTimeout(300);
        // Peticiones
        ok(cuenta(S, '/me/top/artists?time_range=short_term') === 1, 'el top de 4 semanas se pide una vez (lo comparten el cartel y «Nuevos»)', cuenta(S, '/me/top/artists?time_range=short_term'));
        ok(cuenta(S, '/me/top/artists?time_range=long_term') === 1 && cuenta(S, '/me/top/tracks?time_range=short_term') === 1, 'el de un año y las canciones, una vez');
        ok(S.api.filter((e) => e.p.startsWith('/me/top')).every((e) => e.q.includes('limit=50')), 'tops con limit=50');
        ok(cuenta(S, '/me/player/currently-playing?additional_types=track,episode') >= 1, 'pide lo que suena con canciones y episodios');
        ok(S.fuera.length === 0, 'ninguna petición a otros sitios', S.fuera);
        await captura(p, 'inicio-escritorio-completa', { completa: true });
      }
      const rotas = await rotasDe(p);
      ok(rotas.length === 0, `sin imágenes rotas (${pal})`, rotas);
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde (${pal})`, d);
      ok(errs.length === 0, `sin errores de consola (${pal})`, errs);
      ok(await p.evaluate(() => document.querySelector('.logo-credito').src.includes(document.documentElement.dataset.paleta === 'noche' ? 'blanco' : 'negro')), `logo del crédito correcto (${pal})`);
      await captura(p, `inicio-escritorio-${pal}`);
      await ctx.close();
    }
  },

  async rango(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    await p.click('[data-range="medium_term"]');
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'Bad Bunny');
    await p.waitForFunction(() => document.querySelector('#tracks li b')?.textContent === 'La Perla');
    ok((await p.getAttribute('[data-range="medium_term"]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-range="short_term"]', 'aria-pressed')) === 'false', 'el botón del periodo queda marcado');
    ok((await txt(p, '#sub')).startsWith('Tus últimos 6 meses · '), 'subtítulo de 6 meses', await txt(p, '#sub'));
    ok((await txt(p, '#tracks-sub')) === 'Las que más has puesto en 6 meses.', 'texto de las canciones de 6 meses');
    ok((await txt(p, '#hero p')).includes('en los últimos 6 meses'), 'texto del nº 1 de 6 meses');
    await p.click('[data-range="long_term"]');
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'Arctic Monkeys');
    await p.click('[data-range="short_term"]');
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'ROSALÍA');
    const n = (r) => cuenta(S, `/me/top/artists?time_range=${r}`);
    ok(n('short_term') === 1 && n('medium_term') === 1 && n('long_term') === 1, 'cada periodo se pide una sola vez', [n('short_term'), n('medium_term'), n('long_term')]);
    ok((await p.$$eval('#new li', (x) => x.length)) === 5, '«Nuevos» no cambia con el periodo');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async carrera(b) {
    const S = escenario({ retraso: { medium_term: 900 } });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    await p.click('[data-range="medium_term"]');
    await p.click('[data-range="long_term"]');
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'Arctic Monkeys');
    await p.waitForTimeout(1400);
    ok((await txt(p, '#hero .nm')) === 'Arctic Monkeys' && (await txt(p, '#tracks li b')) === 'I Wanna Be Yours', 'una respuesta lenta no pisa el periodo elegido después');
    ok((await p.getAttribute('[data-range="long_term"]', 'aria-pressed')) === 'true', 'marcado «1 año»');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async movil(b) {
    for (const pal of ['cartel', 'noche']) {
      const S = escenario();
      const { ctx, p, errs } = await abrir(b, S, { paleta: pal, w: 390, h: 844, movil: true, dsf: 2 });
      await esperarInicio(p);
      ok(await p.isVisible('[data-np="bar"]') && !(await p.isVisible(CARD)), `móvil: barra sí, tarjeta no (${pal})`);
      ok(await p.isVisible('.bottom-tabs') && !(await p.isVisible('header.top nav.tabs')), `pestañas abajo (${pal})`);
      ok((await txt(p, '[data-np="bar"] .np-title')) === 'SUPERESTRELLA', `la barra dice qué suena (${pal})`);
      ok((await txt(p, '[data-np="bar"] .np-next')).startsWith('Después: Columbia'), `y lo que viene (${pal})`, await txt(p, '[data-np="bar"] .np-next'));
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde en el móvil (${pal})`, d);
      ok((await rotasDe(p)).length === 0, `sin imágenes rotas (${pal})`);
      ok(errs.length === 0, `sin errores de consola (${pal})`, errs);
      await captura(p, `inicio-movil-${pal}`);
      if (pal === 'cartel') {
        await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        await p.waitForTimeout(200);
        await captura(p, 'inicio-movil-abajo');
        await p.evaluate(() => scrollTo(0, 0));
        await p.click('.np-toggle');
        await p.waitForSelector('.np-panel:not([hidden])');
        ok((await p.getAttribute('.np-toggle', 'aria-expanded')) === 'true', 'el panel se abre al tocar la canción');
        await cargarImagenes(p);
        await p.waitForTimeout(400);
        await captura(p, 'sonando-panel-movil');
        await p.keyboard.press('Escape');
        ok(await p.isHidden('.np-panel'), 'Escape cierra el panel');
        ok(await p.evaluate(() => document.activeElement?.classList.contains('np-toggle')), 'el foco vuelve a la canción');
        await p.click('button.avatar');
        await p.waitForSelector('#cuenta:not([hidden])');
        await captura(p, 'menu-cuenta-movil');
      }
      await ctx.close();
    }
    for (const [w, h] of [[320, 640], [768, 1024]]) {
      const S = escenario();
      const { ctx, p, errs } = await abrir(b, S, { w, h, movil: w < 700 });
      await esperarInicio(p);
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde a ${w} px`, d);
      ok(errs.length === 0, `sin errores de consola a ${w} px`, errs);
      await ctx.close();
    }
  },

  async pausa(b) {
    const S = escenario({ ahora: 'pausa', progreso: 95000 });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    ok((await txt(p, `${CARD} .np-nota`)) === 'En pausa', 'nota «En pausa»');
    ok(await p.$eval(`${CARD} .np-eq`, (n) => n.classList.contains('quieto')), 'ecualizador quieto');
    const v1 = await p.getAttribute(`${CARD} .np-track`, 'aria-valuenow');
    await p.waitForTimeout(1500);
    ok(v1 === '95' && v1 === (await p.getAttribute(`${CARD} .np-track`, 'aria-valuenow')), 'la barra no avanza en pausa', v1);
    ok((await txt(p, `${CARD} .np-el`)) === '1:35', 'tiempo parado en 1:35');
    ok((await txt(p, '[data-np="bar"] .np-artist')).startsWith('En pausa · Aitana'), 'la barra del móvil también lo dice');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // En el móvil: se pausa, se cambia de app y Spotify deja de dar la canción (204). Debe seguir la pausada.
  async pausada204(b) {
    const S = escenario({ ahora: 'sonando', progreso: 95000 });
    const { ctx, p, errs } = await abrir(b, S, { w: 390 });
    await esperarInicio(p);
    ok((await txt(p, '[data-np="bar"] .np-title')) === 'SUPERESTRELLA', 'suena SUPERESTRELLA');
    S.ahora = 'nada';
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(() => document.querySelector('[data-np="bar"] .np-artist')?.textContent?.startsWith('En pausa'), null, { timeout: 5000 }).catch(() => {});
    ok((await txt(p, '[data-np="bar"] .np-title')) === 'SUPERESTRELLA', 'tras el 204 sigue la canción pausada', await txt(p, '[data-np="bar"] .np-title'));
    ok((await txt(p, '[data-np="bar"] .np-artist')).startsWith('En pausa'), 'marcada «En pausa»', await txt(p, '[data-np="bar"] .np-artist'));
    ok((await p.getAttribute('[data-np="bar"]', 'data-modo')) === 'ahora', 'modo ahora');
    // Recargando la página (sin nada en Spotify) se acuerda.
    await p.reload();
    await esperarInicio(p);
    await p.waitForFunction(() => document.querySelector('[data-np="bar"]')?.dataset.modo !== 'cargando');
    ok((await txt(p, '[data-np="bar"] .np-title')) === 'SUPERESTRELLA', 'al recargar se acuerda de la pausada');
    // /me/player aún la tiene: se usa con su progreso.
    const S2 = escenario({ ahora: 'nada', player: 'pausa' });
    const r2 = await abrir(b, S2);
    await esperarInicio(r2.p);
    await r2.p.waitForFunction((c) => document.querySelector(c)?.dataset.modo !== 'cargando', CARD);
    ok((await txt(r2.p, `${CARD} .np-nota`)) === 'En pausa' && (await txt(r2.p, `${CARD} .np-el`)) === '1:01', 'usa /me/player cuando currently-playing da 204', await txt(r2.p, `${CARD} .np-el`));
    ok(errs.length === 0 && r2.errs.length === 0, 'sin errores de consola', [...errs, ...r2.errs]);
    await r2.ctx.close();
    await ctx.close();
  },

  async ultimo(b) {
    const S = escenario({ ahora: 'nada' });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    const primero = recientes(1)[0].track.name;
    ok((await p.getAttribute(CARD, 'data-modo')) === 'ultimo', 'sin nada sonando: lo último que sonó');
    ok((await txt(p, `${CARD} .np-p-title`)) === primero, 'título de lo último', [await txt(p, `${CARD} .np-p-title`), primero]);
    ok((await txt(p, `${CARD} .np-nota`)) === 'Sonó hace 4 min', 'cuándo sonó', await txt(p, `${CARD} .np-nota`));
    ok((await txt(p, `${CARD} .np-h3`)) === 'Antes sonó', 'lista «Antes sonó»');
    ok((await p.getAttribute(CARD, 'aria-label')) === 'Lo último que sonó', 'etiqueta accesible');
    ok(!(await p.isVisible(`${CARD} .np-track`)) && !(await p.isVisible(`${CARD} .np-eq`)), 'sin barra ni ecualizador');
    ok(cuenta(S, '/me/player/queue') === 0, 'no pide la cola si no suena nada');
    ok((await rotasDe(p)).length === 0, 'sin imágenes rotas');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await captura(p, 'sonando-ultimo-escritorio');
    // Empieza a sonar algo: se entera al volver a mirar.
    S.ahora = 'sonando';
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction((c) => document.querySelector(c)?.dataset.modo === 'ahora', CARD);
    ok((await txt(p, `${CARD} .np-p-title`)) === 'SUPERESTRELLA' && (await txt(p, `${CARD} .np-h3`)) === 'Después', 'cuando empieza a sonar algo, cambia a «ahora» con su cola');
    await ctx.close();
  },

  async nada(b) {
    const S = escenario({ ahora: 'nada', recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    ok((await p.getAttribute(CARD, 'data-modo')) === 'nada', 'cuenta sin escuchas: modo «nada»');
    ok((await txt(p, `${CARD} .np-p-title`)) === 'Nada sonando', 'Nada sonando');
    // Sin nada sonando, el reproductor de al lado se pliega a la barra de abajo y el contenido gana el ancho.
    ok(await p.evaluate(() => document.documentElement.classList.contains('np-cerrado')) && !(await p.isVisible(CARD)) && await p.isVisible('[data-np="bar"] .np-bar'), 'nada sonando: el lateral, plegado en la barra de abajo');
    await captura(p, 'sonando-nada-plegado-escritorio');
    await p.click('[data-np="bar"] .np-desplegar');
    await p.waitForTimeout(200);
    ok(await p.isVisible(`${CARD} .np-hueco`) && await p.isVisible(`${CARD} .np-open`), 'abierto a mano: hueco con icono y ABRIR SPOTIFY');
    ok(!(await p.isVisible('[data-np="bar"] .np-bar')), 'abierto a mano: la barra de abajo se va');
    await captura(p, 'sonando-nada-escritorio');
    await p.reload();
    await esperarInicio(p);
    ok(await p.isVisible(CARD), 'abierto a mano: se recuerda al volver');
    await p.click(`${CARD} .np-plegar`);
    await p.waitForTimeout(200);
    ok(!(await p.isVisible(CARD)) && await p.isVisible('[data-np="bar"] .np-desplegar'), 'plegar a mano: vuelve a la barra');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // La foto de tu perfil de Spotify en el avatar (y en el menú de la cuenta); sin foto, o si no carga, la inicial.
  async fotoPerfil(b) {
    for (const [foto, msg] of [['ok', 'con foto'], ['no', 'sin foto en Spotify'], ['rota', 'con una foto que no carga']]) {
      const S = escenario({ foto });
      const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
      await esperarInicio(p);
      await p.waitForTimeout(300);
      const av = await p.evaluate(() => [...document.querySelectorAll('.avatar:not(.ficha .avatar)')].map((a) => {
        const im = a.querySelector('img');
        return { texto: a.textContent.trim(), img: !!im, src: im?.getAttribute('src') ?? '', alt: im?.getAttribute('alt'), cargada: !!im && im.complete && im.naturalWidth > 0,
          tapa: !!im && Math.abs(im.getBoundingClientRect().width - a.getBoundingClientRect().width) < 1 };
      }));
      ok(av.length === 2 && av.every((a) => a.texto === 'M'), `${msg}: la inicial sigue debajo`, av);
      // La del menú está escondida: no se baja hasta abrirlo.
      ok(!av[1].img || !av[1].src, `${msg}: la foto del menú espera a abrirlo`, av[1]);
      const menu = async () => {
        await p.click('button.avatar');
        await p.waitForSelector('#cuenta:not([hidden])');
        await p.waitForTimeout(400);
        return p.$eval('.cuenta .avatar', (a) => {
          const im = a.querySelector('img');
          return { img: !!im, src: im?.getAttribute('src') ?? '', cargada: !!im && im.complete && im.naturalWidth > 0,
            tapa: !!im && Math.abs(im.getBoundingClientRect().width - a.getBoundingClientRect().width) < 1 };
        });
      };
      if (foto === 'ok') {
        ok(av[0].img && av[0].cargada && av[0].tapa && av[0].alt === '' && av[0].src.includes('perfil-simulado'), 'la foto de Spotify tapa el avatar entero en la cabecera', av);
        ok(av[0].src.includes('ab6775700000ee85'), 'con la foto grande en pantallas de doble densidad', av[0].src);
        const m = await menu();
        ok(m.img && m.cargada && m.tapa && m.src.includes('perfil-simulado'), 'y en el menú, al abrirlo', m);
        await captura(p, 'avatar-foto-menu');
        await p.keyboard.press('Escape');
      } else {
        ok(!av[0].img, `${msg}: solo la inicial`, av);
        const m = await menu();
        ok(!m.img, `${msg}: también en el menú`, m);
      }
      ok(excepciones(errs).length === 0, `${msg}: sin excepciones`, errs);
      await ctx.close();
    }
  },

  // El color de «Sonando ahora» sigue a la portada de lo que suena: azul, rojo, casi en blanco y negro, oscura, naranja.
  async colorPortada(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    // Para revisar a ojo: la tarjeta con cada portada, ya pintada del todo (el color entra con una transición).
    // Sin etiqueta, así que no se enseña tal cual.
    let nFoto = 0;
    const fotoColor = async (nombre) => {
      await p.waitForFunction((s) => {
        const el = document.querySelector(s), t = document.createElement('i');
        t.style.color = el.style.getPropertyValue('--np-bg').trim();
        document.body.append(t);
        const quiero = getComputedStyle(t).color;
        t.remove();
        return getComputedStyle(el).backgroundColor === quiero;
      }, CARD);
      await p.locator(CARD).screenshot({ path: path.join(OUT, `revisar-color-${++nFoto}-${nombre.toLowerCase().replace(/\s+/g, '-')}.png`) });
    };
    const leer = () => p.evaluate(() => {
      const card = document.querySelector('[data-np="card"]'), bar = document.querySelector('[data-np="bar"]');
      const v = (el, n) => el.style.getPropertyValue(n).trim();
      const rgb = (t) => (t.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      const lum = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const con = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const bg = v(card, '--np-bg'), tint = v(card, '--np-tint');
      return { bg, tint, barra: v(bar, '--np-bg'), rgb: rgb(bg), pintado: rgb(getComputedStyle(card).backgroundColor).join(),
        blanco: +con(rgb(bg), [255, 255, 255]).toFixed(2), segundo: +con(rgb(tint), rgb(bg)).toFixed(2) };
    });
    const esperarColor = (antes) => p.waitForFunction((a) => {
      const v = document.querySelector('[data-np="card"]').style.getPropertyValue('--np-bg').trim();
      return v && v !== a;
    }, antes, { timeout: 10000 });
    await esperarColor('');
    let c = await leer();
    ok(c.bg && c.bg === c.barra, 'el color de la portada va a la tarjeta y a la barra', c);
    ok(c.rgb[2] > c.rgb[0] + 60 && c.rgb[2] > c.rgb[1] + 40, 'portada azul (SUPERESTRELLA): fondo azul', c.bg);
    await fotoColor('SUPERESTRELLA');
    await p.waitForFunction((c) => getComputedStyle(document.querySelector(c)).backgroundColor.replace(/\s|rgb\(|\)/g, '').replace(/,/g, ',') !== '', CARD);
    ok(c.blanco >= 6 && c.segundo >= 4.5, 'texto blanco a 6:1 y secundario a 4,5:1 o más', c);
    const casos = [
      [3, 'Mala Mujer', ([r, g, bl]) => r > g + 100 && r > bl + 100, 'portada roja (Mala Mujer): fondo rojo'],
      [2, 'La Perla', ([r, g, bl]) => r === 25 && g === 20 && bl === 20, 'portada casi en blanco y negro (La Perla): el #191414 de Spotify'],
      [6, 'I Wanna Be Yours', ([r, g, bl]) => Math.max(r, g, bl) < 60 && Math.max(r, g, bl) - Math.min(r, g, bl) < 20, 'portada oscura (I Wanna Be Yours): un oscuro apenas teñido, no un azul vivo'],
      [5, 'LUNA', ([r, g, bl]) => r > bl + 80 && r > g + 40, 'portada naranja (LUNA): fondo naranja'],
    ];
    for (const [i, nombre, bien, msg] of casos) {
      const antes = c.bg;
      S.item = CANC[i];
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await p.waitForFunction(([s, n]) => document.querySelector(`${s} .np-p-title`)?.textContent === n, [CARD, nombre]);
      await esperarColor(antes);
      c = await leer();
      ok(bien(c.rgb) && c.bg === c.barra, msg, c);
      ok(c.blanco >= 6 && c.segundo >= 4.5, `${nombre}: texto blanco a 6:1 y secundario a 4,5:1 o más`, c);
      await fotoColor(nombre);
    }
    await p.waitForTimeout(1000);
    c = await leer();
    ok(c.pintado === c.rgb.join(), 'la tarjeta se pinta con ese color', c);
    // De vuelta a una canción ya vista: el color sale de lo ya calculado y la portada no se vuelve a pedir para eso.
    const imgs = S.imagenes;
    S.item = AHORA;
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction((s) => document.querySelector(`${s} .np-p-title`)?.textContent === 'SUPERESTRELLA', CARD);
    await esperarColor(c.bg);
    c = await leer();
    ok(c.rgb[2] > c.rgb[0] + 60, 'al volver a SUPERESTRELLA, otra vez azul', c.bg);
    ok(S.imagenes - imgs <= 2, 'sin pedir otra vez la portada para el color', S.imagenes - imgs);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async topsVivo(b) {
    // Spotify cambia el top mientras miras Inicio: a los 30 minutos se ve, sin recargar, deslizándose.
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { reloj: 'falso' });
    await esperarInicio(p);
    const nm = () => txt(p, '#hero .nm');
    const n1 = await nm();
    const segundo = await p.$eval('#big li .nm', (n) => n.textContent);
    await p.evaluate(() => scrollTo({ top: 400 }));
    const pedidas = cuenta(S, '/me/top/artists');
    S.topGira = true;
    await p.clock.fastForward('20:00');
    await p.waitForTimeout(300);
    ok((await nm()) === n1, 'antes de 30 minutos no se pregunta', await nm());
    await p.clock.fastForward('10:30');
    // Sin tocar la app en 30 minutos no se pregunta; al volver a tocarla, sí.
    await p.mouse.move(200, 200); await p.mouse.move(210, 220);
    await p.waitForFunction((n) => document.querySelector('#hero .nm')?.textContent === n, segundo, { timeout: 5000 });
    ok(true, `el nº 1 pasa a ser ${segundo} sin recargar`);
    ok((await p.$eval('#big li .nm', (n) => n.textContent)) === n1, 'y el de antes baja al nº 2', await p.$eval('#big li .nm', (n) => n.textContent));
    ok(Math.abs((await p.evaluate(() => scrollY)) - 400) < 5, 'sin subir la página', await p.evaluate(() => scrollY));
    const n = cuenta(S, '/me/top/artists') - pedidas;
    ok(n >= 1 && n <= 3, 'una petición por periodo ya pedido, como mucho', n);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
    // En Artistas, el cartel completo: el que sube y el que baja llevan su flecha.
    {
      const S2 = escenario();
      const r2 = await abrir(b, S2, { reloj: 'falso', hash: '#artistas' });
      await esperarInicio(r2.p);
      S2.topGira = 'medio';
      await r2.p.clock.fastForward('30:30');
      await r2.p.mouse.move(200, 200); await r2.p.mouse.move(210, 220);
      await r2.p.waitForSelector('.flip-mov', { timeout: 5000 }).catch(() => {});
      const fl = await r2.p.$$eval('.flip-mov .sr', (n) => n.map((x) => x.textContent));
      ok(fl.includes('Acaba de subir 1') && fl.includes('Acaba de bajar 1'), 'flechas de subida y bajada', fl);
      await r2.p.locator('#cartel').scrollIntoViewIfNeeded();
      await r2.p.waitForTimeout(900);
      ok((await r2.p.$$eval('.flip-sube', (n) => n.length)) <= 2, 'solo brillan las que cambian de puesto', await r2.p.$$eval('.flip-sube', (n) => n.length));
      await r2.p.screenshot({ path: path.join(OUT, 'tops-vivo-flechas.png') });
      ok(excepciones(r2.errs).length === 0, 'sin excepciones', r2.errs);
      await r2.ctx.close();
    }
  },

  async historialFlechas(b) {
    // En el Historial, si el artista que suena adelanta a otro, se ve la flecha (y sigue cuando llega su foto).
    const S = escenario({ recientes: 'sesiones', progreso: 5000 });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', reloj: AHORA_FIJO });
    await esperarHistorial(p);
    await pest(p, 'artistas');
    const cartel = () => p.$$eval('#cartel li', (ls) => ls.map((l) => ({ n: l.querySelector('.nm, .cual a')?.textContent, m: parseInt((l.querySelector('.by, .d')?.textContent ?? '').replace(/\D/g, ''), 10) })));
    const c = await cartel();
    // Una pareja seguida (A encima de B) en la que una canción de B, puesta casi entera, hace que B pase a A.
    let elegido = null;
    for (let i = 1; i < c.length && !elegido; i++) {
      const gap = c[i - 1].m - c[i].m;
      const t = CANC.find((x) => x.artists[0].name === c[i].n && x.duration_ms > (gap + 1.2) * 60000 && x.artists[0].name !== AHORA.artists[0].name);
      if (t && gap >= 0) elegido = { t, gap, arriba: c[i - 1].n, quien: c[i].n };
    }
    ok(!!elegido, 'hay una pareja para probar', c.slice(0, 12));
    if (elegido) {
      S.item = elegido.t; S.progreso = Math.min(elegido.t.duration_ms - 2000, (elegido.gap + 1.1) * 60000);
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await p.waitForSelector('#cartel .flip-mov', { timeout: 10000 }).catch(() => {});
      const fl = await p.$$eval('#cartel .flip-mov', (n) => n.map((x) => x.closest('li').querySelector('.nm, .cual a')?.textContent + ':' + x.querySelector('.sr').textContent));
      ok(fl.some((x) => x.startsWith(`${elegido.quien}:Acaba de subir`)) && fl.includes(`${elegido.arriba}:Acaba de bajar 1`), `${elegido.quien} adelanta a ${elegido.arriba} con flechas`, fl);
      await p.waitForTimeout(1500);
      ok((await p.$$eval('#cartel .flip-mov', (n) => n.length)) >= 2, 'las flechas siguen al llegar las fotos');
      // Cada flecha, dentro de la fila de su artista (no colgando abajo del todo de la lista).
      const fuera = await p.$$eval('#cartel .flip-mov', (n) => n.filter((x) => {
        x.getAnimations().forEach((y) => y.finish());
        const a = x.getBoundingClientRect(), l = x.closest('li').getBoundingClientRect();
        return a.top < l.top - 1 || a.bottom > l.bottom + 1 || a.left < l.left - 1 || a.right > l.right + 1;
      }).map((x) => x.closest('li').textContent.trim().slice(0, 40)));
      ok(fuera.length === 0, 'las flechas, en la fila de su artista', fuera);
      // Lo mismo en las listas de filas (del 11 al 100 del cartel, las contadas): se prueba con una de muestra.
      const muestra = await p.evaluate(() => ['lista100', 'cont-rank', 'setlist'].map((cl) => {
        const ol = document.createElement('ol');
        ol.className = cl;
        ol.innerHTML = cl === 'setlist'
          ? '<li><span class="n">11</span><span class="sin-foto"></span><div><b><a href="#">Prueba</a></b><span class="meta"><span>Alguien</span></span></div><span class="d">5 min</span></li>'
          : '<li><span class="n">11</span><span class="cual"><a href="#">Prueba</a></span><span class="d">5 min</span></li><li><span class="n">12</span><span class="cual"><a href="#">Otra</a></span><span class="d">4 min</span></li>';
        document.querySelector('#cartel').append(ol);
        const li = ol.querySelector('li'), n = li.querySelector('.n'), d = li.querySelector(':scope > .d');
        const html = document.querySelector('#cartel .flip-mov').outerHTML;
        if (d) d.insertAdjacentHTML('afterbegin', html); else n.insertAdjacentHTML('afterend', html);
        const f = li.querySelector('.flip-mov');
        f.getAnimations().forEach((x) => x.finish());
        const a = f.getBoundingClientRect(), l = li.getBoundingClientRect();
        const r = n.getBoundingClientRect(), tapa = a.left < r.right && a.right > r.left && a.top < r.bottom && a.bottom > r.top;
        const bien = !tapa && a.top >= l.top - 1 && a.bottom <= l.bottom + 1 && a.left >= l.left - 1 && a.right <= l.right + 1;
        ol.remove();
        return `${cl}:${bien}`;
      }));
      ok(muestra.every((x) => x.endsWith(':true')), 'la flecha, en su fila también en las listas', muestra);
      await p.locator('#cartel .flip-mov').first().scrollIntoViewIfNeeded();
      await p.screenshot({ path: path.join(OUT, "flecha-cartel.jpg"), quality: 80 });
    }
    // Con menos de una semana de datos, «A qué hora escuchas» espera: sale «Vuelve en X días».
    if (!(await p.$eval('#espera-card', (e) => e.hidden))) {
      ok(/^Vuelve en \d+ días?$/.test(await txt(p, '#espera-h')) && await p.$eval('#horas-card', (e) => e.hidden), 'pocos días: A qué hora escuchas espera', await txt(p, '#espera-h'));
    } else {
      await pest(p, 'cuando');
      ok((await p.$$eval('#horas .columnas *', (n) => n.length)) > 0 && /Tu hora fuerte/.test(await txt(p, '#horas-p')), 'A qué hora escuchas, con todo el historial', await txt(p, '#horas-p'));
    }
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async colaViva(b) {
    // Canciones añadidas a la cola sin cambiar de canción: se ven al volver a la pestaña y, si no, en unos segundos.
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    const primera = () => p.$eval(`${CARD} .np-queue li b`, (n) => n.textContent);
    ok((await primera()) === 'Columbia', 'la cola empieza por Columbia', await primera());
    const pedidas = cuenta(S, '/me/player/queue');
    S.colaLista = [CANC[3], ...COLA];
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction((c) => document.querySelector(`${c} .np-queue li b`)?.textContent === 'Mala Mujer', CARD, { timeout: 5000 });
    ok(true, 'al volver a la pestaña, la canción añadida sale la primera');
    ok((await txt(p, `${CARD} .np-p-title`)) === 'SUPERESTRELLA', 'sigue sonando la misma');
    ok((await txt(p, '[data-np="bar"] .np-next')).includes('Mala Mujer'), 'la barra del móvil también');
    S.colaLista = [CANC[9], CANC[3], ...COLA];
    await p.waitForFunction((n) => document.querySelector('[data-np="card"] .np-queue li b')?.textContent === n, CANC[9].name, { timeout: 8000 }).catch(() => {});
    ok((await primera()) !== CANC[9].name, 'sin tocar nada, la cola no se pide a cada rato (la cuota es de toda la app)', await primera());
    await p.evaluate(() => dispatchEvent(new Event('focus')));
    await p.waitForFunction((n) => document.querySelector('[data-np="card"] .np-queue li b')?.textContent === n, CANC[9].name, { timeout: 8000 });
    ok(true, 'al volver a la ventana, la cola se pone al día');
    const n = cuenta(S, '/me/player/queue') - pedidas;
    ok(n <= 3, 'sin pedir la cola a lo loco', n);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async cola403(b) {
    const S = escenario({ cola: 403 });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    ok((await p.getAttribute(CARD, 'data-modo')) === 'ahora' && (await txt(p, `${CARD} .np-h3`)) === 'Antes sonó', 'sin cola (403): «Antes sonó»');
    ok((await txt(p, '[data-np="bar"] .np-next')).startsWith('Antes: '), 'la barra dice «Antes»');
    S.item = CANC[3];
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction((c) => document.querySelector(`${c} .np-p-title`)?.textContent === 'Mala Mujer', CARD);
    ok(cuenta(S, '/me/player/queue') === 1, 'tras un 403 la cola no se vuelve a pedir', cuenta(S, '/me/player/queue'));
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
    // Sesión antigua sin el permiso de la cola: ni se pide.
    const S2 = escenario();
    const r2 = await abrir(b, S2, { scope: SCOPES.replace(' user-read-playback-state', '') });
    await esperarInicio(r2.p);
    ok(cuenta(S2, '/me/player/queue') === 0 && (await txt(r2.p, `${CARD} .np-h3`)) === 'Antes sonó', 'sin el permiso de la cola, ni se pide');
    await r2.ctx.close();
  },

  async episodio(b) {
    const S = escenario({ ahora: 'episodio' });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    ok((await txt(p, `${CARD} .np-p-title`)) === EPISODIO.name && (await txt(p, `${CARD} .np-p-artist`)) === 'Programa de prueba', 'episodio: título y programa');
    ok((await p.getAttribute(CARD, 'data-sin-portada')) !== null && await p.isVisible(`${CARD} .np-hueco`) && !(await p.isVisible(`${CARD} .np-big`)), 'sin portada: hueco, no imagen rota');
    ok((await txt(p, `${CARD} .np-du`)) === '52:00', 'duración del episodio');
    ok((await p.getAttribute(`${CARD} .np-open`, 'href')) === EPISODIO.external_urls.spotify, 'ABRIR SPOTIFY va al episodio');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async anuncio(b) {
    const S = escenario({ ahora: 'anuncio' });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    ok((await p.getAttribute(CARD, 'data-modo')) === 'ultimo', 'durante un anuncio: lo último que sonó');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async me403(b) {
    const S = escenario({ me: 403 });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await p.waitForSelector('.aviso');
    await p.evaluate(() => document.fonts.ready);
    ok((await txt(p, '.aviso b')) === 'Tu cuenta aún no tiene acceso', 'cuenta sin dar de alta: aviso');
    ok(await p.isVisible('[data-action="login"]'), 'se puede entrar con otra cuenta');
    ok(await p.evaluate(() => localStorage.getItem('ss.token')) === null, 'se borra la sesión');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await captura(p, 'entrar-sin-acceso-escritorio');
    await ctx.close();
  },

  async sinRed(b) {
    const S = escenario({ sinRed: (x) => x === '/me' });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await p.waitForSelector('.aviso');
    await p.evaluate(() => document.fonts.ready);
    ok((await txt(p, '.aviso b')) === 'Sin conexión con Spotify', 'sin red al abrir: aviso');
    ok(await p.isVisible('.aviso [data-action="reintentar"]') && !(await p.isVisible('[data-action="login"]')), '«Volver a probar» en vez de entrar otra vez');
    ok(await p.evaluate(() => localStorage.getItem('ss.token')) !== null, 'no se borra la sesión');
    ok(cuenta(S, '/me') === 3, 'tres intentos antes de rendirse', cuenta(S, '/me'));
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await captura(p, 'entrar-sin-red-escritorio');
    S.sinRed = null;
    await p.click('.aviso [data-action="reintentar"]');
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'ROSALÍA', 'al volver la red, «Volver a probar» entra');
    await ctx.close();
  },

  async cuota(b) {
    const S = escenario({ top: 'cuota' });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    ok((await txt(p, '#hero .aviso b')) === 'Spotify ha cortado el grifo un rato', 'cuota agotada: aviso en el nº 1');
    ok(await p.isHidden('#resto'), 'sin el resto del cartel');
    ok((await txt(p, '#hero .aviso p')).includes('no dice hasta cuándo') && (await txt(p, '#hero .aviso p')).includes('unos 10 minutos'), 'sin Retry-After: lo dice y prueba en 10 minutos', await txt(p, '#hero .aviso p'));
    ok(cuenta(S, '/me/top/artists?time_range=short_term') === 1, 'la cuota agotada no se reintenta', cuenta(S, '/me/top/artists?time_range=short_term'));
    ok((await p.$$eval('#tracks li', (n) => n.length)) === 5, 'las canciones salen igual');
    ok((await txt(p, '#new .aviso b')) === 'Spotify ha cortado el grifo un rato', '«Nuevos» también avisa');
    const alt = await p.$$eval('.two > .card', (n) => n.map((x) => Math.round(x.getBoundingClientRect().height)));
    ok(alt[0] === alt[1], 'con un aviso, las tarjetas siguen parejas', alt);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await captura(p, 'inicio-cuota-escritorio');
    S.top = 'ok';
    await p.click('#hero [data-action="reintentar"]');
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'ROSALÍA');
    ok(!(await p.isHidden('#resto')) && (await p.$$eval('#small li', (n) => n.length)) === 6, '«Volver a probar» recupera el cartel');
    await p.click('#new [data-action="reintentar"]');
    await p.waitForFunction(() => document.querySelectorAll('#new li').length === 5 && !document.querySelector('#new .aviso'));
    ok(true, '«Volver a probar» recupera «Nuevos»');
    await ctx.close();
  },

  async cuotaVuelve(b) {
    // La cuota agotada con Retry-After: no se pregunta más hasta entonces (ni recargando) y luego vuelve sola.
    const S = escenario({ top: 'cuota', cuotaRA: '5' });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    ok((await txt(p, '#hero .aviso p')).includes('Vuelve sola'), 'dice que vuelve sola', await txt(p, '#hero .aviso p'));
    const antes = cuenta(S, '/me/top/artists');
    await p.reload();
    await esperarInicio(p);
    ok(cuenta(S, '/me/top/artists') === antes, 'al recargar no se vuelve a gastar', [antes, cuenta(S, '/me/top/artists')]);
    S.top = 'ok';
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'ROSALÍA', null, { timeout: 9000 });
    ok(true, 'pasado el Retry-After, el cartel vuelve solo sin tocar nada');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
    // /me agotado al arrancar: con la cuenta ya vista en este dispositivo se entra igual; la primera vez, aviso y vuelve sola.
    const S2 = escenario();
    const r2 = await abrir(b, S2);
    await esperarInicio(r2.p);
    S2.me = 'cuota';
    await r2.p.reload();
    await r2.p.waitForSelector('#vista', { timeout: 8000 });
    ok(!!(await r2.p.$('#vista')), 'con /me agotado se entra con la cuenta recordada');
    await r2.p.evaluate(() => { localStorage.removeItem('ss.yo.v1'); localStorage.removeItem('ss.freno.v1'); });
    await r2.p.reload();
    await r2.p.waitForSelector('.aviso', { timeout: 8000 });
    ok((await txt(r2.p, '.aviso b')) === 'Spotify ha cortado el grifo un rato', 'la primera vez, aviso en la portada', await txt(r2.p, '.aviso b'));
    S2.me = 200;
    await r2.p.waitForSelector('#vista', { timeout: 9000 });
    ok(true, 'y la portada arranca sola al pasar el plazo');
    ok(excepciones(r2.errs).length === 0, 'sin excepciones', r2.errs);
    await r2.ctx.close();
  },

  async ritmo(b) {
    const S = escenario({ top: 'ritmo' });
    const { ctx, p, errs } = await abrir(b, S);
    await p.waitForFunction(() => document.querySelector('#hero .nm')?.textContent === 'ROSALÍA');
    const n = S.api.filter((e) => e.p === '/me/top/artists' && e.q.includes('short_term'));
    ok(n.length === 2 && n[0].status === 429 && n[1].t - n[0].t >= 950, 'un 429 de ritmo se reintenta tras Retry-After', n.map((x) => [x.status, x.t - n[0].t]));
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async vacio(b) {
    const S = escenario({ top: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'Aún no hay cartel' && await p.isHidden('#resto'), 'cuenta nueva: «Aún no hay cartel» y sin resto');
    ok((await txt(p, '#tracks .vacio')) === 'Aún no hay canciones en tu top de este periodo.', 'sin canciones');
    ok((await txt(p, '#new .vacio')) === 'Aún no hay artistas en tu top de este mes.', 'sin nuevos', await txt(p, '#new .vacio'));
    ok(errs.length === 0, 'sin errores de consola', errs);
    await captura(p, 'inicio-vacio-escritorio');
    await ctx.close();
  },

  async largos(b) {
    for (const [w, h, movil, nom] of [[1440, 900, false, 'escritorio'], [390, 844, true, 'movil'], [1280, 720, false, '1280']]) {
      const S = escenario({ largo: true, nombre: 'Maximiliano Alejandro de la Cruz' });
      const { ctx, p, errs } = await abrir(b, S, { w, h, movil, dsf: nom === '1280' ? 1 : 2 });
      await esperarInicio(p);
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `nombres largos sin desborde (${nom})`, d);
      const hero = await p.$eval('#hero .nm', (n) => ({ sw: n.scrollWidth, cw: n.clientWidth, fs: getComputedStyle(n).fontSize, partido: n.classList.contains('partido') }));
      ok(hero.sw <= hero.cw + 1, `el nombre largo del nº 1 cabe (${nom})`, hero);
      // Cabe, o se recorta con «…» o en tres líneas (nunca se sale de su foto).
      const tiles = await p.$$eval('.tiles .nm', (n) => n.filter((x) => {
        const li = x.closest('li').getBoundingClientRect(), r = x.getBoundingClientRect();
        return (x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'visible') || r.right > li.right + 1;
      }).map((x) => x.textContent));
      ok(tiles.length === 0, `los nombres bajo las fotos no se salen (${nom})`, tiles);
      ok(await p.$eval('#hero', (x) => !!x.querySelector('.sin-foto')), `sin foto: hueco en el nº 1 (${nom})`);
      ok((await txt(p, 'h1')) === 'Hola, Maximiliano', `saludo con el primer nombre (${nom})`);
      const alt = await p.$$eval('.two > .card', (n) => n.map((x) => Math.round(x.getBoundingClientRect().height)));
      ok(nom === 'movil' || alt[0] === alt[1], `tarjetas parejas con nombres largos (${nom})`, alt);
      ok(errs.length === 0, `sin errores de consola (${nom})`, errs);
      await captura(p, `inicio-nombres-largos-${nom}`);
      await ctx.close();
    }
  },

  async caducado(b) {
    // /me entra con tok-1 y justo después Spotify lo rechaza: las peticiones que salen a la vez dan 401.
    const S = escenario({ invalidarTrasMe: true });
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    const ref = S.cuentas.filter((c) => c.grant_type === 'refresh_token');
    const de401 = S.api.filter((e) => e.status === 401).length;
    ok(de401 >= 3 && ref.length === 1, 'varias peticiones con 401 a la vez: una sola renovación', { de401, renovaciones: ref.length });
    ok(ref[0]?.refresh_token === 'ref-1' && ref[0]?.client_id === 'prueba', 'renueva con su refresh token y el client_id');
    const tok = await p.evaluate(() => JSON.parse(localStorage.getItem('ss.token')));
    ok(tok.access_token === 'tok-2' && tok.refresh_token === 'ref-1', 'guarda el token nuevo y conserva el refresh token', tok);
    ok((await txt(p, '#hero .nm')) === 'ROSALÍA' && (await p.getAttribute(CARD, 'data-modo')) === 'ahora', 'y todo sale como si nada');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async caducadoAlAbrir(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { caducado: true });
    await esperarInicio(p);
    ok(S.cuentas.filter((c) => c.grant_type === 'refresh_token').length === 1 && S.api[0]?.tok === 'tok-2', 'token caducado al abrir: se renueva antes de llamar a la API', S.api[0]);
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
    const S2 = escenario({ refresh: 400 });
    const r2 = await abrir(b, S2, { caducado: true });
    await r2.p.waitForSelector('.aviso');
    ok((await txt(r2.p, '.aviso b')) === 'Tu sesión ha caducado' && await r2.p.isVisible('[data-action="login"]'), 'si no se puede renovar al abrir: «Tu sesión ha caducado» y entrar');
    ok(await r2.p.evaluate(() => localStorage.getItem('ss.token')) === null, 'sesión borrada');
    await r2.ctx.close();
    const S3 = escenario({ refresh: 'sin red' });
    const r3 = await abrir(b, S3, { caducado: true });
    await r3.p.waitForSelector('.aviso');
    ok((await txt(r3.p, '.aviso b')) === 'Sin conexión con Spotify' && await r3.p.isVisible('.aviso [data-action="reintentar"]'), 'sin red al renovar: «Volver a probar»');
    ok(await r3.p.evaluate(() => localStorage.getItem('ss.token')) !== null, 'y la sesión sigue guardada');
    await r3.ctx.close();
  },

  async refrescoFalla(b) {
    const S = escenario({ invalidarTrasMe: true, refresh: 400 });
    const { ctx, p, errs } = await abrir(b, S);
    await p.waitForSelector('[data-action="login"]');
    ok((await txt(p, '.aviso b')) === 'Tu sesión ha caducado', 'si la renovación falla en marcha: «Tu sesión ha caducado»');
    ok(await p.evaluate(() => localStorage.getItem('ss.token')) === null && !(await p.$('header.top nav')), 'sesión borrada y fuera del panel');
    const antes = S.api.length;
    await p.waitForTimeout(1200);
    ok(S.api.length === antes, 'después no sigue llamando a la API', [antes, S.api.length]);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async salir(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S);
    await esperarInicio(p);
    await p.click('button.avatar');
    ok(await p.isVisible('#cuenta') && (await p.getAttribute('button.avatar', 'aria-expanded')) === 'true', 'el menú de la cuenta se abre');
    ok(await p.evaluate(() => document.activeElement?.name === 'paleta' && document.activeElement.checked), 'el foco va a la paleta elegida');
    ok((await txt(p, '.cuenta-quien b')) === 'Mario', 'el menú dice quién eres');
    await p.click('.cuenta-salir');
    await p.waitForSelector('[data-action="login"]');
    ok(await p.evaluate(() => localStorage.getItem('ss.token')) === null && !(await p.$('.aviso')), 'cerrar sesión borra el token, sin avisos');
    const antes = S.api.length;
    await p.waitForTimeout(1000);
    ok(S.api.length === antes, 'tras salir no hay más llamadas');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async paletaMenu(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    await p.click('button.avatar');
    await p.waitForSelector('#cuenta:not([hidden])');
    await captura(p, 'menu-cuenta-escritorio');
    await p.click('label.pal:has(input[value="riso"])');
    ok(await p.evaluate(() => document.documentElement.dataset.paleta === 'riso' && localStorage.getItem('escuchas-paleta') === 'riso'), 'elegir Riso la aplica y la guarda');
    await p.click('label.pal:has(input[value="noche"])');
    await p.waitForTimeout(500);
    ok(await p.evaluate(() => document.querySelector('.logo-credito').src.includes('blanco')), 'en Noche el logo del crédito pasa a blanco');
    ok(await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content === getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()), 'la barra del navegador cambia con la paleta');
    await p.keyboard.press('Escape');
    ok(await p.isHidden('#cuenta') && await p.evaluate(() => document.activeElement?.matches('button.avatar')), 'Escape cierra el menú y devuelve el foco');
    await p.click('button.avatar');
    await p.click('h1');
    ok(await p.isHidden('#cuenta'), 'un clic fuera cierra el menú');
    await p.reload();
    await esperarInicio(p);
    ok(await p.evaluate(() => document.documentElement.dataset.paleta) === 'noche', 'al recargar sigue en Noche');
    await p.goto(BASE + '?paleta=cobalto');
    await esperarInicio(p);
    ok(await p.evaluate(() => document.documentElement.dataset.paleta === 'cobalto' && localStorage.getItem('escuchas-paleta') === 'noche'), '?paleta= manda sin guardarse');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async artistas(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', dsf: 2 });
    await esperarInicio(p);
    ok((await txt(p, 'h1')) === 'Tus artistas' && (await p.title()) === 'Artistas · Escuchas', 'título y pestaña del navegador');
    ok((await p.getAttribute('header nav a[data-tab="artistas"]', 'aria-current')) === 'page', 'pestaña marcada');
    ok((await txt(p, '#sub')).startsWith('Top 18 · Tus últimas 4 semanas'), 'subtítulo: cuántos y qué periodo', await txt(p, '#sub'));
    ok((await txt(p, '#hero .nm')) === 'Bizarrap', 'arriba, el que más sube (el nº 1 ya está en Inicio)');
    ok((await txt(p, '#hero p')) === 'El que más sube en las últimas 4 semanas. Del nº 14 al nº 6 frente a tus últimos 6 meses.', 'cuánto ha subido', await txt(p, '#hero p'));
    const r3 = await p.$$eval('#hero .ranks3 li', (n) => n.map((x) => x.textContent.trim()).join(' | '));
    ok(r3 === '4 semanas nº 6 | 6 meses nº 14 | 1 año fuera', 'sus puestos en los tres tops', r3);
    const mov = await p.$$eval('#cartel .tiles li', (n) => n.map((li) => `${li.querySelector('.nm').textContent}:${li.querySelector('.mv .sr')?.textContent ?? '-'}`));
    ok(mov.length === 18, 'el cartel, del 1 al 18', mov.length);
    ok(mov[0] === 'ROSALÍA:Sube 1' && mov[1] === 'Bad Bunny:Baja 1' && mov[2] === 'Quevedo:Sube 1' && mov[5] === 'Bizarrap:Sube 8', 'lo que sube y baja frente a 6 meses', mov.slice(0, 6));
    ok(mov.filter((x) => x.endsWith('Nuevo en tu top')).length === 3 && mov.filter((x) => x.endsWith(':Igual')).length === 1, 'tres nuevos y uno igual', mov);
    ok(await p.$eval('#ver', (n) => n.hidden), 'con 18 artistas no hay «Ver los 50»');
    const fieles = await p.$$eval('#fieles li:not([hidden]) b', (n) => n.map((x) => x.textContent));
    ok(fieles.join(',') === 'Bad Bunny,ROSALÍA,C. Tangana,Quevedo,Arctic Monkeys', 'siempre en tu cartel: los cinco más altos de los tres tops', fieles);
    ok((await txt(p, '#fieles-n')) === '13 en total', 'cuántos están en los tres', await txt(p, '#fieles-n'));
    ok((await txt(p, '#fieles li:first-child b + span')) === '4 semanas nº 2 · 6 meses nº 1 · 1 año nº 2', 'sus tres puestos');
    ok(await p.$$eval('#fieles li a', (n) => n.every((a) => a.title === a.querySelector('b').textContent)), 'cada fila lleva el nombre entero (por si se corta)');
    const gen = await p.$$eval('#generos .hb li', (n) => n.map((li) => `${li.querySelector('.lab span').textContent}=${li.querySelector('.val').textContent}`));
    ok(gen.join(',') === 'urbano latino=7,reggaeton=6,pop=5,latin pop=4,trap latino=3', 'tus géneros, tal como los da Spotify', gen);
    const nGen = new Set(Object.values(GENEROS).flat()).size;
    ok((await txt(p, '#generos-sub')) === `Cuántos de tus 18 artistas tocan cada uno. En total, ${nGen} géneros distintos.`, 'el subtítulo de los géneros', await txt(p, '#generos-sub'));
    ok(['short_term', 'medium_term', 'long_term'].every((r) => cuenta(S, `/me/top/artists?time_range=${r}`) === 1) && cuenta(S, '/me/top/tracks') === 0,
      'pide los tres tops de artistas, una vez cada uno, y ninguna canción');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    const par = await p.$$eval('.two .card', (n) => n.map((c) => Math.round(c.getBoundingClientRect().height)));
    ok(par.length === 2 && Math.abs(par[0] - par[1]) <= 1, 'las dos tarjetas de abajo miden lo mismo', par);
    const rayas = await p.$$eval('.two .card', (n) => n.map((c) => [...c.querySelectorAll('.fill > li:not([hidden]), .fill .hb > li')].map((li) => Math.round(li.getBoundingClientRect().bottom))));
    ok(rayas[0].length === 5 && rayas[0].every((y, i) => Math.abs(y - rayas[1][i]) <= 1), 'y sus cinco filas van a la par', rayas);
    await pest(p, 'generos');
    await p.focus('#generos .hb li');
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const tipT = await p.$eval('.tip', (t) => {
      const a = t.getBoundingClientRect(), b = document.activeElement.getBoundingClientRect();
      return { on: t.classList.contains('on'), txt: t.textContent, encima: a.bottom <= b.top + 1 && a.bottom >= b.top - 40 && a.top >= 0 };
    });
    ok(tipT.on && tipT.txt === '7 artistasurbano latino' && tipT.encima, 'el tooltip de una barra sale con el teclado, encima de ella, aunque la página se desplace', tipT);
    await p.mouse.wheel(0, -200);
    await p.waitForTimeout(150);
    ok(await p.$eval('.tip', (t) => t.classList.contains('on')), 'y al desplazarse sigue con su barra');
    // Tu top del mes, semana a semana: el primer día solo se apunta; con semanas apuntadas, la carrera.
    ok((await txt(p, '#evo-p')).startsWith('La app apunta tu top del último mes cada día que entras.') && await p.$eval('#evo-cuerpo', (n) => n.hidden), 'el primer día, tu top del mes solo se apunta');
    const fotos = await p.evaluate(() => JSON.parse(localStorage.getItem('ss.tops.usuario-prueba') || '[]'));
    ok(fotos.length === 1 && fotos[0].a.length === 10 && fotos[0].a[0][1] === 'ROSALÍA', 'se guarda el top 10 de hoy, con id y nombre', fotos);
    const hoyD = fotos[0].d, top = fotos[0].a;
    // Tres semanas antes, con otro orden (y uno que no estaba); y otra foto de la misma semana pasada, que manda la última.
    const atras = (k, orden) => ({ d: hoyD - 7 * k, a: orden.map((i) => (i < 0 ? ['fuera', 'Otro'] : top[i])) });
    const sembradas = [atras(3, [4, 3, 2, 1, 0, 5, 6, 7, 8, 9]), atras(2, [0, 1, 2, 3, -1, 5, 6, 7, 8, 9]), { ...atras(1, [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]), d: hoyD - 8 }, atras(1, [1, 0, 2, 3, 4, 5, 6, 7, 8, 9]), fotos[0]];
    await p.evaluate((x) => localStorage.setItem('ss.tops.usuario-prueba', JSON.stringify(x)), sembradas);
    await p.reload();
    await esperarInicio(p);
    await p.waitForFunction(() => !document.querySelector('#evo-cuerpo[hidden]'));
    await pest(p, 'semanas');
    const semanas = (d) => Math.floor((d + 3) / 7), puntos = [...new Map(sembradas.map((f) => [semanas(f.d), f])).values()].sort((x, y) => x.d - y.d);
    const evoE = puntos.map((f) => top.slice(0, 5).map(([id]) => { const i = f.a.findIndex(([x]) => x === id); return i < 0 ? '—' : `nº ${i + 1}`; }));
    const evo = await p.$$eval('#evo-tabla tbody tr', (n) => n.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)));
    ok(JSON.stringify(evo) === JSON.stringify(evoE) && (await p.$$('#evo-graf .serie')).length === 5, 'tu top del mes, semana a semana: el puesto de tus 5 de ahora', [evo, evoE]);
    ok((await txt(p, '#evo-p')).startsWith(`El puesto de tus 5 de ahora en tu top del mes, en las últimas ${puntos.length} semanas`), 'y cuántas semanas', await txt(p, '#evo-p'));
    ok((await p.$$eval('#evo-ley li', (n) => n.map((x) => x.textContent))).join() === top.slice(0, 5).map((x) => x[1]).join(), 'la leyenda, con tus 5 de ahora');
    await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
    await captura(p, 'artistas-escritorio', { completa: true });

    await p.click('.seg button[data-range="medium_term"]');
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'Feid' && (await txt(p, '#hero p')) === 'El que más sube en los últimos 6 meses. Del nº 10 al nº 6 frente a tu último año.', '6 meses: el que más sube frente al año', await txt(p, '#hero p'));
    ok((await p.evaluate(() => location.search)) === '?periodo=6-meses', 'el periodo queda en la dirección', await p.evaluate(() => location.search));
    ok((await txt(p, '#cartel-sub')) === 'Con lo que suben y bajan frente a tu último año.', '6 meses: se compara con el año');
    ok((await p.$$('#cartel .mv.new')).length === 2, '6 meses: dos nuevos frente al año');
    await p.click('.seg button[data-range="long_term"]');
    await esperarInicio(p);
    // Tu nº 1 ya sale en grande en Inicio: aquí, uno de los de siempre (o tu nº 2), con el enlace a Inicio.
    ok((await txt(p, '#hero .nm')) !== 'Arctic Monkeys' && /lo tienes en grande en Inicio\.$/.test(await txt(p, '#hero p')) && !!(await p.$('#hero p a[href="#inicio"]')), '1 año: no repite el nº 1 de Inicio', await txt(p, '#hero p'));
    ok((await p.$$('#cartel .mv')).length === 0 && (await txt(p, '#cartel-sub')).startsWith('Tu año entero'), '1 año: sin flechas, y dice por qué');
    ok(['short_term', 'medium_term', 'long_term'].every((r) => cuenta(S, `/me/top/artists?time_range=${r}`) === 2), 'cambiar de periodo no repite peticiones (una por top y por carga)');

    await p.click('header nav a[data-tab="inicio"]');
    await esperarInicio(p);
    ok((await p.$$eval('.sec-head a', (n) => n.map((a) => a.getAttribute('href')).join())) === '#artistas,#canciones', 'Inicio enlaza ya a Artistas y Canciones');
    await p.click('#resto .sec-head a');
    await esperarInicio(p);
    ok((await txt(p, 'h1')) === 'Tus artistas' && cuenta(S, '/me/top/artists?time_range=long_term') === 2, '«Ver los 50» lleva a Artistas sin repetir peticiones');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // Spotify ya no da géneros a las apps nuevas: salen de MusicBrainz (sin etiquetas que no son géneros) y se recuerdan.
  async generos(b) {
    const S = escenario({ sinGeneros: true, mb: 'ok' });
    S.mbLento = 2500; // MusicBrainz tarda: la portada no lo espera
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', dsf: 2 });
    const t0 = Date.now();
    await p.waitForSelector('#hero .nm');
    ok(Date.now() - t0 < 2500 && (await p.$$('#generos .hb li')).length === 0, 'el nº 1 sale sin esperar a MusicBrainz', Date.now() - t0);
    await p.waitForSelector('#generos .hb li', { timeout: 15000, state: 'attached' });
    S.mbLento = 0;
    const gen = await p.$$eval('#generos .hb li', (n) => n.map((li) => `${li.querySelector('.lab span').textContent}=${li.querySelector('.val').textContent}`));
    ok(gen.join(',') === 'urbano latino=7,reggaeton=6,pop=5,latin pop=4,trap latino=3', 'sin géneros de Spotify, los de MusicBrainz', gen);
    ok(!gen.some((g) => g.startsWith('spanish')), '«spanish» no es un género y no sale');
    ok(S.mbPeticiones <= 4, 'pocas peticiones a MusicBrainz (por tandas, no una por artista)', S.mbPeticiones);
    await p.waitForTimeout(400);
    const guardados = await p.evaluate(() => new Promise((ok) => {
      const r = indexedDB.open('escuchas', 1);
      r.onsuccess = () => { const g = r.result.transaction('historial').objectStore('historial').get('generos:v1'); g.onsuccess = () => ok(Object.keys(g.result ?? {}).length); };
    }));
    ok(guardados >= 18, 'quedan guardados', guardados);
    const antes = S.mbPeticiones;
    await p.reload();
    await p.waitForSelector('#generos .hb li', { timeout: 15000, state: 'attached' });
    ok(S.mbPeticiones === antes, 'al volver, salen de lo guardado sin preguntar a MusicBrainz', [antes, S.mbPeticiones]);
    ok(errs.length === 0, 'sin errores de consola', errs);
    await captura(p, 'generos-musicbrainz');
    await ctx.close();
  },

  async artistas50(b) {
    const S = escenario({ cincuenta: true });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', paleta: 'noche', dsf: 2 });
    await esperarInicio(p);
    ok((await txt(p, '#sub')).startsWith('Top 50 ·'), 'top 50');
    ok(await p.isVisible('#ver') && (await txt(p, '#ver')) === 'Ver los 50' && (await p.getAttribute('#ver', 'aria-expanded')) === 'false', 'botón «Ver los 50», cerrado');
    ok(await p.$eval('#t4', (n) => n.hidden) && (await p.$$('#t3 li')).length === 9, 'del 10 al 18 a la vista y el resto escondido');
    await p.focus('#ver');
    await p.keyboard.press('Enter');
    ok(!(await p.$eval('#t4', (n) => n.hidden)) && (await p.$$('#t4 li')).length === 32, 'con Enter salen los 32 que faltan');
    ok((await p.getAttribute('#ver', 'aria-expanded')) === 'true' && (await txt(p, '#ver')) === 'Ver menos', 'el botón pasa a «Ver menos»');
    ok((await txt(p, '#t4 li:last-child .rk')) === '50', 'el último es el 50');
    ok((await p.$$('#t4 .sin-foto')).length === 32, 'los de prueba, sin foto, llevan el hueco (nunca una foto inventada)');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde con los 50', d);
    await cargarImagenes(p);
    await captura(p, 'artistas-50-noche', { completa: true });
    await p.click('.seg button[data-range="medium_term"]');
    await esperarInicio(p);
    ok(!(await p.$eval('#t4', (n) => n.hidden)) && (await p.$$('#t4 li')).length === 32, 'al cambiar de periodo sigue abierto');
    await p.click('#ver');
    ok(await p.$eval('#t4', (n) => n.hidden) && (await p.getAttribute('#ver', 'aria-expanded')) === 'false', '«Ver menos» lo vuelve a esconder');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async canciones(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#canciones', dsf: 2 });
    await esperarInicio(p);
    ok((await txt(p, 'h1')) === 'Tus canciones' && (await p.title()) === 'Canciones · Escuchas', 'título y pestaña del navegador');
    ok((await txt(p, '#hero .nm')) === 'DtMF', 'la nº 1, en grande');
    ok((await txt(p, '#hero p')) === 'La que más has puesto en las últimas 4 semanas. De Bad Bunny · 3:57 · Explícita.', 'quién la canta, cuánto dura y si es explícita', await txt(p, '#hero p'));
    const r3 = await p.$$eval('#hero .ranks3 li', (n) => n.map((x) => x.textContent.trim()).join(' | '));
    ok(r3 === '4 semanas nº 1 | 6 meses nº 2 | 1 año nº 3', 'sus puestos en los tres tops', r3);
    const mov = await p.$$eval('#setlist .tiles li', (n) => n.map((li) => `${li.querySelector('.nm').textContent}:${li.querySelector('.mv .sr')?.textContent ?? '-'}`));
    ok(mov.length === 9 && mov[0] === 'Columbia:Sube 2' && mov[1] === 'La Perla:Baja 2', 'el setlist, de la 2 a la 10, con lo que se mueve', mov);
    ok((await txt(p, '#setlist .tiles.big li:first-child .by')) === 'Quevedo', 'quién canta cada una');
    ok(await p.$eval('#ver', (n) => n.hidden), 'con 10 canciones no hay «Ver las 50»');
    ok((await txt(p, '#rep .vacio')) === 'Nadie repite: cada canción de tu top es de un artista distinto.', 'repetidos: nadie repite');
    const durTexto = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
    const cif = await p.$$eval('#cifras li', (n) => n.map((li) => `${li.querySelector('span').firstChild.textContent.trim()}=${li.querySelector('b').textContent}`));
    const esperadas = [`Duración total=${durTexto(D.tracks.reduce((s, t) => s + t.ms, 0))}`, 'Artistas distintos=12',
      `Explícitas=${D.tracks.filter((t) => t.explicit).length} de 10`, 'Estrenadas en 2026=1 de 10', 'La más antigua=2013'];
    ok(cif.join('|') === esperadas.join('|'), 'tu top en cifras', cif);
    // De qué época es y cuánto duran: una columna por década (sin huecos) y cinco tramos de duración.
    await pest(p, 'epocas');
    const decs = D.tracks.map((t) => Math.floor(Number.parseInt(FECHAS[t.name] ?? '2020', 10) / 10) * 10);
    ok((await p.$$('#dec svg g.col')).length === (Math.max(...decs) - Math.min(...decs)) / 10 + 1, 'de qué época es tu top: una columna por década');
    const tramos = await p.$$eval('#dur details.tabla tbody tr', (n) => n.map((tr) => tr.querySelector('td').textContent));
    const tramosE = [[0, 2], [2, 3], [3, 4], [4, 5], [5, Infinity]].map(([x, y]) => String(D.tracks.filter((t) => t.ms >= x * 60000 && t.ms < y * 60000).length));
    ok(tramos.join(',') === tramosE.join(','), 'cuánto duran, por tramos', [tramos, tramosE]);
    ok((await p.$$('footer.autor')).length === 1 && (await txt(p, 'footer.autor p')) === 'Desarrollado por Mario García · Privacidad', 'el pie con quién la ha hecho');
    ok((await txt(p, '#cifras .cual')) === 'I Wanna Be Yours · Arctic Monkeys' && (await p.getAttribute('#cifras .cual', 'href')).startsWith('https://open.spotify.com/track/'), 'la más antigua, con su enlace');
    ok(['short_term', 'medium_term', 'long_term'].every((r) => cuenta(S, `/me/top/tracks?time_range=${r}`) === 1) && cuenta(S, '/me/top/artists') === 0 && cuenta(S, '/artists/') === 0,
      'pide los tres tops de canciones y nada más');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await captura(p, 'canciones-escritorio', { completa: true });
    await p.click('.seg button[data-range="long_term"]');
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'I Wanna Be Yours' && (await p.$$('#setlist .mv')).length === 0, '1 año: su nº 1 y sin flechas');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async canciones50(b) {
    for (const [w, h, movil, nom] of [[1440, 900, false, 'escritorio'], [390, 844, true, 'movil']]) {
      const S = escenario({ cincuenta: true });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#canciones', w, h, movil, dsf: 2, paleta: movil ? 'riso' : undefined });
      await esperarInicio(p);
      ok((await txt(p, '#ver')) === 'Ver las 50', `«Ver las 50» (${nom})`);
      await p.click('#ver');
      await cargarImagenes(p);
      const filas = await p.$$eval('#t3 li', (n) => n.map((li) => li.querySelector('.n').textContent));
      ok(filas.length === 40 && filas[0] === '11' && filas[39] === '50', `de la 11 a la 50, en filas (${nom})`, [filas.length, filas[0], filas[39]]);
      const col = await p.$$eval('#t3 li', (n) => {
        const a = n[0].getBoundingClientRect(), b = n[20].getBoundingClientRect(), c = n[1].getBoundingClientRect();
        return { dos: b.left > a.right - 1 && Math.abs(b.top - a.top) < 2, abajo: c.top > a.top && Math.abs(c.left - a.left) < 2 };
      });
      ok(movil ? !col.dos && col.abajo : col.dos && col.abajo, movil ? 'en el móvil, una columna' : 'en dos columnas que se leen de arriba abajo', col);
      const rep = await p.$$eval('#rep .hb li', (n) => n.map((li) => `${li.querySelector('.lab span:last-child').textContent}=${li.querySelector('.val').textContent}:${li.querySelector('img') ? 'foto' : 'sin'}`));
      ok(rep.join(',') === 'Bad Bunny=4:foto,ROSALÍA=3:foto,Quevedo=2:foto,KAROL G=2:foto,Feid=2:foto', `repetidos, con la foto de cada uno (${nom})`, rep);
      ok(cuenta(S, '/artists/') === 5 && cuenta(S, '/me/top/artists') === 0, 'las fotos se piden una a una, sin pedir los tops de artistas', cuenta(S, '/artists/'));
      ok((await p.getAttribute('#rep .hb li a.lab', 'href')).startsWith('https://open.spotify.com/artist/'), 'cada artista enlaza a Spotify');
      ok((await p.$$('#t3 .mv')).length > 0, 'las filas también dicen lo que se mueven');
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde con las 50 (${nom})`, d);
      await captura(p, `canciones-50-${nom}`, { completa: true });
      ok(errs.length === 0, `sin errores de consola (${nom})`, errs);
      await ctx.close();
    }
  },

  // Quien colabora en más canciones cuenta aunque no vaya el primero (como en «los que más se repiten» de Canciones).
  async recientesColabos(b) {
    // Sin nada sonando: lo que suena se suma en directo (eso se prueba en «enDirecto»), y aquí se cuentan las cifras exactas.
    const S = escenario({ ahora: 'nada', recientes: 'colabos' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes', reloj: AHORA_FIJO });
    await esperarInicio(p);
    await p.waitForSelector('#hero .fig');
    const h = await txt(p, '#hero p');
    ok(h === 'De música hoy, en 9 canciones. Quien más ha sonado: Artista Invitado, en 4 de ellas.', 'quien colabora en más canciones cuenta aunque no vaya el primero', h);
    ok(await p.$eval('#hero', (x) => !!x.querySelector('.hero-art')), 'con su foto o el hueco de la foto');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async recientes(b) {
    const S = escenario({ ahora: 'nada', recientes: 'sesiones' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes', dsf: 2, reloj: AHORA_FIJO });
    await esperarInicio(p);
    ok((await txt(p, 'h1')) === 'Recientes' && (await p.title()) === 'Recientes · Escuchas', 'título y pestaña del navegador');
    const dias = await p.$$eval('#dias .day', (n) => n.map((d) => ({ t: d.querySelector('h2').textContent, sub: d.querySelector('.sec-head p').textContent, ses: [...d.querySelectorAll('.ses-h b')].map((x) => x.textContent.split(' – ')[0]), rangos: [...d.querySelectorAll('.ses-h b')].map((x) => x.textContent), tira: d.querySelectorAll('.tira-barra i').length, pausas: [...d.querySelectorAll('.pausa')].map((x) => x.textContent) })));
    ok(dias.length === 2 && dias[0].t === 'Hoy' && dias[1].t === 'Ayer', 'Hoy y Ayer', dias.map((x) => x.t));
    ok(dias[0].ses.length === 3 && dias[0].ses[1] === '14:06' && dias[0].ses[2] === '07:58', 'hoy, tres sesiones, de la última a la primera', dias[0].ses);
    ok(dias[1].ses.join(',') === '23:02,18:47', 'ayer, dos sesiones', dias[1].ses);
    ok(dias.every((d) => d.rangos.every((x) => /^\d\d:\d\d – \d\d:\d\d$/.test(x))), 'cada sesión dice de qué hora a qué hora', dias.map((d) => d.rangos));
    ok(dias[0].tira === 3 && dias[1].tira === 2, 'la tira del día marca cada sesión', dias.map((d) => d.tira));
    ok(dias[0].pausas.length === 2 && dias[0].pausas.every((x) => /^Pausa de /.test(x)), 'entre sesión y sesión, la pausa', dias[0].pausas);
    const cols = await p.$eval('#dias .setlist.rec', (n) => getComputedStyle(n).gridTemplateColumns.split(' ').length);
    ok(cols === 3, 'escritorio: canciones en tres columnas', cols);
    ok(dias[0].sub.startsWith('28 canciones ·') && dias[0].sub.endsWith('en 3 sesiones'), 'canciones y sesiones de hoy', dias[0].sub);
    ok(dias[1].sub.startsWith('22 canciones ·') && dias[1].sub.endsWith('en 2 sesiones'), 'y de ayer', dias[1].sub);
    // La canción pasada a los 40 s cuenta solo lo que sonó.
    const durTexto = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
    const todas = sesiones50().reverse(), fins = todas.map((x) => Date.parse(x.played_at));
    const ms = todas.map((x, i) => Math.max(0, Math.min(x.track.duration_ms, i ? fins[i] - fins[i - 1] : Infinity)));
    const ini = Date.parse('2026-12-09T07:58:00+01:00');
    const de758 = todas.map((_, i) => i).filter((i) => fins[i] - ms[i] >= ini && fins[i] < ini + 3 * 36e5);
    const sonado = de758.reduce((a, i) => a + ms[i], 0), entero = de758.reduce((a, i) => a + todas[i].track.duration_ms, 0);
    const sub758 = await p.$eval('#dias .day:first-child .ses:last-child .ses-h span', (n) => n.textContent);
    ok(de758.length === 10 && entero - sonado > 120000 && sub758 === `10 canciones · ${durTexto(sonado)}`, 'la canción que se pasó a los 40 s cuenta solo lo que sonó', [sub758, durTexto(sonado), durTexto(entero)]);
    ok((await p.$$('#dias .day:last-child .ses-cta')).length === 1 && (await p.getAttribute('.ses-cta a', 'href')) === '#historial',
      'el último día acaba con «¿Y antes?» y lleva a la pestaña Historial');
    const h = await txt(p, '#hero p');
    // Quien más ha sonado hoy: cada canción cuenta para todos sus artistas, también los que colaboran.
    const deHoy = todas.slice(-28), porArtista = new Map();
    deHoy.forEach((x, i) => { for (const a of x.track.artists) { const v = porArtista.get(a.name) ?? { n: 0, u: 0 }; v.n++; v.u = i; porArtista.set(a.name, v); } });
    const [quien, q] = [...porArtista].sort((x, y) => y[1].n - x[1].n || y[1].u - x[1].u)[0];
    ok(h === `De música hoy, en 28 canciones. Quien más ha sonado: ${quien}, en ${q.n} de ellas.`, 'el resumen de hoy, contando también las colaboraciones', [h, quien, q.n]);
    ok((await p.$$('#hero svg g.col')).length === 24, '24 columnas, una por hora');
    const horas = await p.$$eval('#hero details.tabla tbody tr', (n) => n.map((tr) => tr.querySelector('th').textContent));
    ok(horas.includes('8:00') && horas.includes('14:00') && horas.includes('22:00') && !horas.includes('3:00'), 'la tabla, solo con las horas con música', horas);
    // A qué hora escuchas y quién suena: de las 50, sumando todos los días.
    ok((await p.$$('#horas svg g.col')).length === 24 && !(await p.$eval('#ritmo', (n) => n.hidden)), 'a qué hora escuchas: 24 columnas con las 50');
    const porHora50 = Array(24).fill(0);
    todas.forEach((x, i) => {
      for (let a2 = fins[i] - ms[i], b2 = fins[i]; a2 < b2;) {
        const d = new Date(a2); d.setUTCMinutes(0, 0, 0);
        const c = Math.min(b2, d.getTime() + 36e5);
        porHora50[(new Date(a2).getUTCHours() + 1) % 24] += (c - a2) / 6e4; // Madrid en diciembre: UTC+1
        a2 = c;
      }
    });
    const hFuerte = porHora50.indexOf(Math.max(...porHora50));
    const subHoras = await txt(p, '#horas-sub');
    ok(subHoras.startsWith(`Tu hora fuerte: de ${hFuerte}:00 a ${(hFuerte + 1) % 24}:00, con ${Math.round(porHora50[hFuerte])} min. Sumando tus 50 últimas escuchas`), 'tu hora fuerte', [subHoras, hFuerte]);
    const quienes = await p.$$eval('#quien .hb li', (n) => n.map((li) => `${li.querySelector('.lab span').textContent}=${li.querySelector('.val').textContent}`));
    const cuenta50 = new Map();
    todas.forEach((x) => { for (const ar of x.track.artists) cuenta50.set(ar.name, (cuenta50.get(ar.name) ?? 0) + 1); });
    const top50 = [...cuenta50].sort((x, y) => y[1] - x[1])[0];
    ok(quienes.length === Math.min(5, cuenta50.size) && quienes[0] === `${top50[0]}=${top50[1]}`, 'quién suena estos días', [quienes, top50]);
    const minTabla = await p.$$eval('#hero details.tabla tbody td', (n) => n.reduce((a, x) => a + parseInt(x.textContent, 10), 0));
    ok(Math.abs(minTabla - Math.round(ms.filter((_, i) => fins[i] - ms[i] >= ini).reduce((a, x) => a + x, 0) / 60000)) <= 12, 'los minutos de la tabla suman lo de hoy', minTabla);
    const ses = p.locator('#dias .day:first-child .ses').first();
    const antes = await ses.locator('li:visible').count();
    await ses.locator('.more').click();
    const despues = await ses.locator('li:visible').count();
    ok(antes === 6 && despues === 12 && (await ses.locator('.more').getAttribute('aria-expanded')) === 'true', '«Ver 6 más» enseña la sesión entera', [antes, despues]);
    ok(cuenta(S, '/me/player/recently-played?limit=50') === 1 && cuenta(S, '/artists/') <= 1 && cuenta(S, '/me/top') === 0,
      'una petición de recientes y, como mucho, la foto de un artista', [cuenta(S, '/me/player/recently-played?limit=50'), cuenta(S, '/artists/')]);
    ok(await p.$eval('#hero .hero-art', (n) => n.tagName === 'IMG' && n.complete && n.naturalWidth > 0), 'la foto del artista que más ha sonado');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await captura(p, 'recientes-escritorio', { completa: true });
    await p.click('header nav a[data-tab="inicio"]');
    await esperarInicio(p);
    await p.click('header nav a[data-tab="recientes"]');
    await esperarInicio(p);
    ok(cuenta(S, '/me/player/recently-played?limit=50') === 1, 'al volver enseguida no se repite la petición');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async recientesMovil(b) {
    const S = escenario({ recientes: 'sesiones' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes', w: 390, h: 844, movil: true, dsf: 2, reloj: AHORA_FIJO, paleta: 'cobalto' });
    await esperarInicio(p);
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'móvil: sin desborde', d);
    ok(await p.$eval('#dias .setlist.rec', (n) => getComputedStyle(n).gridTemplateColumns.split(' ').length === 1), 'móvil: las canciones en una columna');
    // Toda la fila se puede tocar: en la foto, en el artista, en la hora y en la duración se da con el enlace de la canción.
    const toques = await p.$$eval('#dias .setlist.rec li:not([hidden])', (ls) => ls.slice(0, 6).flatMap((li) => {
      li.scrollIntoView({ block: 'center' });
      const r = li.getBoundingClientRect(), a = li.querySelector('b a');
      return [0.04, 0.3, 0.6, 0.97].flatMap((fx) => [0.15, 0.5, 0.85].map((fy) => {
        const x = r.left + r.width * fx, y = r.top + r.height * fy, en = document.elementFromPoint(x, y);
        return { ok: !!en && (en === a || en.closest('a') === a), fx, fy, en: en ? en.className || en.tagName : null, alto: Math.round(r.height) };
      }));
    }));
    ok(toques.length > 0 && toques.every((t) => t.ok), 'móvil: toda la fila de una canción abre la canción', toques.filter((t) => !t.ok).slice(0, 5));
    ok(toques.every((t) => t.alto >= 44), 'móvil: filas de al menos 44 px de alto', toques.map((t) => t.alto).slice(0, 3));
    // Y con el dedo de verdad: un toque en la duración (lejos del título) abre la canción en Spotify.
    {
      const li = p.locator('#dias .setlist.rec li:not([hidden])').first();
      await li.scrollIntoViewIfNeeded();
      const r = await li.boundingBox(), href = await li.locator('b a').getAttribute('href');
      const nueva = ctx.waitForEvent('page', { timeout: 3000 }).catch(() => null);
      await ctx.route(href, (route) => route.fulfill({ body: 'ok' }));
      await p.touchscreen.tap(r.x + r.width - 8, r.y + r.height / 2);
      const pg = await nueva;
      ok(!!pg && pg.url() === href, 'móvil: tocar la duración abre la canción', pg && pg.url());
      if (pg) await pg.close();
    }
    await captura(p, 'recientes-movil', { completa: true });
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // Las fotos escondidas no se bajan hasta que se ven: en el móvil, la portada grande de «Sonando ahora» (tarjeta y
  // panel) y la foto de la ficha del lateral; la del menú de la cuenta, hasta abrirlo.
  async fotosEscondidas(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { w: 390, h: 844, movil: true });
    const pedidas = [];
    p.on('request', (r) => { if (r.resourceType() === 'image') pedidas.push(r.url()); });
    await esperarInicio(p);
    await p.waitForSelector('[data-np="bar"] .np-cover[src]');
    await p.waitForTimeout(500);
    const grande = await p.$eval('[data-np="bar"] .np-big', (im) => im.dataset.src);
    ok(!!grande && !pedidas.includes(grande), 'móvil: la portada grande no se baja con el panel cerrado', [grande, pedidas]);
    ok(await p.$$eval('.indice .avatar-foto, .cuenta .avatar-foto', (ims) => ims.every((im) => !im.getAttribute('src'))), 'móvil: las fotos del menú y del lateral esperan');
    await p.tap('[data-np="bar"] .np-toggle');
    await p.waitForFunction((u) => document.querySelector('#np-panel .np-big')?.getAttribute('src') === u, grande, { timeout: 3000 }).catch(() => {});
    ok((await p.$eval('#np-panel .np-big', (im) => im.getAttribute('src'))) === grande, 'al abrir el panel, sí');
    ok(await p.$eval('[data-np="card"] .np-big', (im) => !im.getAttribute('src')), 'la de la tarjeta (escondida en el móvil), nunca');
    await p.tap('#np-panel .np-close');
    await p.tap('button.avatar');
    await p.waitForFunction(() => !!document.querySelector('.cuenta .avatar-foto')?.getAttribute('src'), null, { timeout: 3000 }).catch(() => {});
    ok(!!(await p.$eval('.cuenta .avatar-foto', (im) => im.getAttribute('src'))), 'la foto del menú, al abrirlo');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
    // En el escritorio la tarjeta se ve: su portada se baja sola.
    const S2 = escenario();
    const r2 = await abrir(b, S2, {});
    await esperarInicio(r2.p);
    await r2.p.waitForFunction(() => !!document.querySelector('[data-np="card"] .np-big')?.getAttribute('src'), null, { timeout: 3000 }).catch(() => {});
    ok(!!(await r2.p.$eval('[data-np="card"] .np-big', (im) => im.getAttribute('src'))), 'escritorio: la portada de la tarjeta, sí');
    await r2.ctx.close();
  },

  // Con la pestaña escondida no se pregunta a Spotify qué suena (ni las recientes tras acabar una canción); al volver, en el acto.
  async pestanaEscondida(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { reloj: 'falso' });
    await esperarInicio(p);
    const ver = (oculta) => p.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, oculta);
    await p.clock.fastForward('00:30');
    await p.waitForTimeout(200);
    const ahora = () => cuenta(S, '/me/player/currently-playing');
    const antes = ahora();
    ok(antes >= 2, 'a la vista sí se pregunta', antes);
    await ver(true);
    const n0 = ahora(), r0 = cuenta(S, '/me/player/recently-played');
    await p.evaluate(() => dispatchEvent(new Event('cuota-libre')));
    await p.clock.fastForward('05:00');
    await p.waitForTimeout(300);
    ok(ahora() === n0, 'escondida: ni una consulta de la canción en 5 minutos', [n0, ahora()]);
    ok(cuenta(S, '/me/player/recently-played') === r0, 'escondida: ni de las recientes', [r0, cuenta(S, '/me/player/recently-played')]);
    await ver(false);
    await p.waitForTimeout(300);
    ok(ahora() === n0 + 1, 'al volver, una consulta en el acto', [n0, ahora()]);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  // Lo que suena se suma en directo: con la canción sonando, los minutos de Recientes e Historial suben solos, sin
  // recargar ni volver a pedir nada a Spotify. Se elige por dónde va la canción para que el minuto cambie en unos segundos.
  async enDirecto(b) {
    const todas = sesiones50().reverse(), fins = todas.map((x) => Date.parse(x.played_at));
    const ms = todas.map((x, i) => Math.max(0, Math.min(x.track.duration_ms, i ? fins[i] - fins[i - 1] : Infinity)));
    const durTexto = (v) => { const m = Math.round(v / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
    // Hasta donde va la canción para que el total quede 3 s por debajo de cambiar de minuto (redondeando, a los 30 s).
    const progreso = (base) => (((27000 - base) % 60000) + 60000) % 60000;
    {
      const msHoy = ms.slice(-28).reduce((a, x) => a + x, 0), P = progreso(msHoy);
      const S = escenario({ recientes: 'sesiones', progreso: P });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes', reloj: AHORA_FIJO });
      await esperarInicio(p);
      await p.waitForSelector('#dias .t.vivo');
      ok((await p.$$eval('.explica li', (n) => n.length)) === 3 && (await txt(p, '.explica')).includes('50 últimas canciones'), 'Recientes explica de dónde salen sus datos');
      ok((await txt(p, '#dias .day:first-child .ses:first-child li:first-child .t')) === 'Sonando ahora', 'la canción de ahora, la primera, «Sonando ahora»');
      const sub = await txt(p, '#dias .day:first-child .sec-head p');
      ok(sub.startsWith('29 canciones ·'), 'la de ahora cuenta con las de hoy', sub);
      const antes = await txt(p, '#hero .fig');
      ok(antes === durTexto(msHoy + P), 'los minutos de hoy llevan lo que va de la canción', [antes, durTexto(msHoy + P)]);
      await p.waitForFunction((t) => document.querySelector('#hero .fig')?.textContent !== t, antes, { timeout: 15000 }).catch(() => {});
      const despues = await txt(p, '#hero .fig');
      ok(despues === durTexto(msHoy + P + 30000), 'y suben solos mientras suena, sin recargar', [antes, despues]);
      ok((await txt(p, '#dias .day:first-child .sec-head p')).includes(despues), 'la tarjeta del día también', await txt(p, '#dias .day:first-child .sec-head p'));
      ok(cuenta(S, '/me/player/recently-played?limit=50') === 1, 'sin volver a pedir las recientes', cuenta(S, '/me/player/recently-played?limit=50'));
      ok(errs.length === 0, 'sin errores de consola', errs);
      await ctx.close();
    }
    {
      const msDiario = ms.reduce((a, x) => a + x, 0), P = progreso(msDiario);
      const S = escenario({ recientes: 'sesiones', progreso: P });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', reloj: AHORA_FIJO });
      await esperarHistorial(p);
      ok((await p.$$eval('.explica li', (n) => n.length)) === 5 && /30 segundos/.test(await txt(p, '.explica')) && /más de 50 canciones/.test(await txt(p, '.explica')) && /en la nube de Escuchas/.test(await txt(p, '.explica')),
        'Historial explica el diario: las 50, lo que se pierde y que es de este navegador');
      await p.waitForFunction(() => document.querySelector('#hero-min'));
      const antes = await txt(p, '#hero-min');
      ok(antes === n$((msDiario + P) / 60000), 'los minutos del diario más lo que va de la canción', [antes, n$((msDiario + P) / 60000)]);
      await p.waitForFunction((t) => document.querySelector('#hero-min')?.textContent !== t, antes, { timeout: 15000 }).catch(() => {});
      ok((await txt(p, '#hero-min')) === n$((msDiario + P + 30000) / 60000), 'y suben solos mientras suena', [antes, await txt(p, '#hero-min')]);
      // Los que colaboran también suman: un artista que solo sale de segundo en alguna canción está en el cartel.
      const principales = new Set(todas.map((x) => x.track.artists[0].name));
      const colab = todas.flatMap((x) => x.track.artists.slice(1).map((y) => y.name)).find((n) => !principales.has(n));
      const enCartel = await p.$$eval('#cartel li', (ls) => ls.map((l) => l.querySelector('.nm, .cual a')?.textContent));
      ok(!colab || enCartel.includes(colab), `quien colabora (${colab}) también suma en el cartel`, enCartel.slice(0, 30));
      // El artista que suena también suma en su foto del cartel (y sube puestos si adelanta a otro).
      const quien = AHORA.artists[0].name, msA = todas.reduce((k, x, i) => k + (x.track.artists[0].name === quien ? ms[i] : 0), 0);
      const suyo = await p.$$eval('#cartel li', (ls, n) => ls.map((l) => [l.querySelector('.nm, .cual a')?.textContent, l.querySelector('.by, .d')?.textContent]).find((x) => x[0] === n)?.[1], quien);
      const vale = [0, 10000, 20000, 30000, 40000].map((d) => `${n$((msA + P + d) / 60000)} min`);
      ok(vale.includes(suyo), `${quien} lleva en el cartel lo que va de la canción`, [suyo, vale]);
      ok(errs.length === 0, 'sin errores de consola', errs);
      await ctx.close();
    }
    {
      // Saltar una canción con la app abierta: Spotify no la apunta, pero el diario sí y el % de saltadas lo cuenta.
      const S = escenario({ recientes: 'sesiones', progreso: 5000 });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', reloj: AHORA_FIJO });
      await esperarHistorial(p);
      const saltadas = () => p.$$eval('#stats .stat', (n) => n.find((x) => x.querySelector('.l').textContent === 'Saltadas')?.querySelector('.v').textContent);
      // Con menos de una semana de datos, el % de saltadas aún dice poco: no sale (pero se cuenta igual en el diario).
      ok((await saltadas()) === undefined && await p.isVisible('#espera-card'), 'pocos días: sin % de saltadas', await saltadas());
      S.item = CANC[3]; S.progreso = 2000;
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      for (let k = 0; k < 40; k++) {
        const ya = await p.evaluate(() => new Promise((ok) => {
          const r = indexedDB.open('escuchas');
          r.onsuccess = () => { const db = r.result; const st = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]); const all = st.getAll(); all.onsuccess = () => ok((all.result.find((x) => x && x.e)?.e ?? []).some((x) => x.m !== undefined)); };
          r.onerror = () => ok(false);
        }));
        if (ya) break;
        await p.waitForTimeout(250);
      }
      const diario = await p.evaluate(() => new Promise((ok) => {
        const r = indexedDB.open('escuchas');
        r.onsuccess = () => { const db = r.result; const st = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]); const all = st.getAll(); all.onsuccess = () => ok(all.result.find((x) => x && x.e)?.e ?? []); };
        r.onerror = () => ok([]);
      }));
      ok(diario.length === 51 && diario.filter((x) => x.m !== undefined).length === 1 && diario.find((x) => x.m !== undefined).m < 30000, 'se guarda en el diario con lo que sonó', [diario.length, diario.filter((x) => x.m !== undefined)]);
      ok(errs.length === 0, 'sin errores de consola', errs);
      await ctx.close();
    }
  },

  async recientesVacio(b) {
    const S = escenario({ recientes: 'vacio', ahora: 'nada' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes' });
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'Aún no hay escuchas' && (await p.$$('#dias .day')).length === 0, 'sin escuchas: lo dice y no pinta días');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async recientesError(b) {
    const S = escenario({ recientes: 500 });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes' });
    await esperarInicio(p);
    ok((await txt(p, '#hero .aviso b')) === 'Spotify no responde', 'aviso de fallo de Spotify');
    ok(cuenta(S, '/me/player/recently-played?limit=50') === 3, 'reintenta dos veces los fallos 5xx antes de avisar', cuenta(S, '/me/player/recently-played?limit=50'));
    S.recientes = 'sesiones';
    await p.click('#hero [data-action="reintentar"]');
    await esperarInicio(p);
    ok((await p.$$('#dias .day')).length >= 1, '«Volver a probar» lo arregla');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async pestanasCuota(b) {
    const S = escenario({ top: 'cuota', topCanciones: 'cuota' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas' });
    await esperarInicio(p);
    ok((await txt(p, '#hero .aviso b')) === 'Spotify ha cortado el grifo un rato' && await p.$eval('#cartel', (n) => n.hidden), 'Artistas: aviso de cuota y sin cartel');
    ok((await p.$$('#generos .vacio')).length === 1 && (await p.$$('#fieles .aviso')).length === 1, 'géneros y «Siempre en tu cartel» no se quedan cargando');
    await p.click('header nav a[data-tab="canciones"]');
    await esperarInicio(p);
    ok((await txt(p, '#hero .aviso b')) === 'Spotify ha cortado el grifo un rato' && await p.$eval('#setlist', (n) => n.hidden), 'Canciones: aviso de cuota y sin setlist');
    ok(cuenta(S, '/me/top/tracks?time_range=short_term') === 1, 'la cuota agotada no se reintenta');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async pestanasVacias(b) {
    const S = escenario({ top: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas' });
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'Aún no hay cartel' && await p.$eval('#cartel', (n) => n.hidden), 'Artistas vacío: lo dice y no pinta el cartel');
    ok((await txt(p, '#fieles .vacio')) === 'Aún no hay artistas en tus tres tops.' && (await txt(p, '#generos .vacio')) === 'Aún no hay artistas en tu top de este periodo.', 'ni «Siempre» ni géneros');
    await p.click('header nav a[data-tab="canciones"]');
    await esperarInicio(p);
    ok((await txt(p, '#hero .nm')) === 'Aún no hay setlist' && (await txt(p, '#rep .vacio')).startsWith('Aún no hay') && (await txt(p, '#cifras .vacio')).startsWith('Aún no hay'), 'Canciones vacío');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async pestanasLargos(b) {
    for (const [w, h, movil, nom] of [[1440, 900, false, 'escritorio'], [1280, 720, false, '1280'], [390, 844, true, 'movil']]) {
      const S = escenario({ largo: true });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', w, h, movil, dsf: 2 });
      await esperarInicio(p);
      let d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `Artistas con nombres largos: sin desborde (${nom})`, d);
      const lineas = await p.$$eval('#fieles li:not([hidden]) b', (n) => n.map((b) => Math.round(b.getBoundingClientRect().height / parseFloat(getComputedStyle(b).lineHeight))));
      ok(lineas.length === 5 && lineas.every((x) => x <= 2), `«Siempre en tu cartel»: un nombre largo ocupa dos líneas como mucho (${nom})`, lineas);
      if (movil) await captura(p, 'artistas-largos-movil', { completa: true });
      if (!movil) ok((await sticky(p)).ok, `«Sonando ahora» sigue fijo (${nom})`);
      await p.click(movil ? '.bottom-tabs a[data-tab="canciones"]' : 'header nav a[data-tab="canciones"]');
      await esperarInicio(p);
      d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `Canciones con títulos largos: sin desborde (${nom})`, d);
      if (movil) await captura(p, 'canciones-largos-movil', { completa: true });
      await p.click(movil ? '.bottom-tabs a[data-tab="recientes"]' : 'header nav a[data-tab="recientes"]');
      await esperarInicio(p);
      d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `Recientes: sin desborde (${nom})`, d);
      ok(errs.length === 0, `sin errores de consola (${nom})`, errs);
      await ctx.close();
    }
  },

  async historialVacio(b) {
    for (const [w, h, movil, nom] of [[1440, 900, false, 'escritorio'], [390, 844, true, 'movil']]) {
      const S = escenario({ recientes: 'vacio' });
      const { ctx, p, errs } = await abrir(b, S, { w, h, movil, dsf: 2 });
      await esperarInicio(p);
      const tab = `${movil ? '.bottom-tabs' : 'header nav'} a[data-tab="historial"]`;
      await p.click(tab);
      await p.waitForSelector('.subir');
      ok((await txt(p, 'h1')) === 'Tu historial' && (await p.title()) === 'Historial · Escuchas', `título y pestaña del navegador (${nom})`);
      ok((await p.getAttribute(tab, 'aria-current')) === 'page', `pestaña marcada (${nom})`);
      ok(await p.evaluate(() => document.activeElement?.id === 'vista'), `el foco va al contenido (${nom})`);
      const priv = await p.$eval('.pasos a', (a) => [a.href, a.target]);
      ok((await p.$$('.pasos li')).length === 3 && priv[0] === 'https://www.spotify.com/es/account/privacy/' && priv[1] === '_blank', `los tres pasos y el enlace a la privacidad de tu cuenta (${nom})`, priv);
      const input = await p.$eval('#fichero', (i) => ({ accept: i.accept, multiple: i.multiple, en: i.closest('label')?.id }));
      ok(input.multiple && input.accept.includes('.zip') && input.accept.includes('.json') && input.en === 'soltar', `se elige el zip o los .json, varios a la vez (${nom})`, input);
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde (${nom})`, d);
      if (!movil) {
        ok((await p.getAttribute(CARD, 'data-modo')) === 'ahora', '«Sonando ahora» sigue en el Historial');
        for (let k = 0; k < 40 && !(await p.evaluate(() => document.activeElement?.id === 'fichero')); k++) await p.keyboard.press('Tab');
        ok(await p.evaluate(() => document.activeElement?.id === 'fichero') && await p.$eval('#soltar', (n) => getComputedStyle(n).outlineStyle === 'solid'),
          'con el teclado se llega a la zona de subir y se le ve el foco');
        await p.evaluate(() => document.activeElement.blur());
      }
      await captura(p, `historial-vacio-${nom}`, { completa: true });
      await p.click(`${movil ? '.bottom-tabs' : 'header nav'} a[data-tab="inicio"]`);
      await esperarInicio(p);
      ok(cuenta(S, '/me/top/artists?time_range=short_term') === 1, `al volver a Inicio no se repiten peticiones (${nom})`);
      ok(errs.length === 0, `sin errores de consola (${nom})`, errs);
      await ctx.close();
    }
    const S2 = escenario({ recientes: 'vacio' });
    const r2 = await abrir(b, S2, { hash: '#historial' });
    await r2.p.waitForSelector('.subir');
    ok((await txt(r2.p, 'h1')) === 'Tu historial' && cuenta(S2, '/me/top') === 0, 'abrir directamente #historial: su pestaña y sin pedir tops');
    await r2.ctx.close();
  },

  async historialZip(b) {
    const h = hist();
    const S = escenario({ ahora: 'nada', recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2 });
    await p.waitForSelector('.subir');
    const t0 = Date.now();
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    const tarda = Date.now() - t0, e = HIST.esperado(HIST.plano(h.amp), h.ampPods);
    const listo = await txt(p, '#estado');
    ok(listo === `Listo: ${n$(h.amp.length)} escuchas, del ${fechaM(e.desde)} al ${fechaM(e.hasta)}.`, 'dice cuántas escuchas ha leído del zip y de cuándo a cuándo', listo);
    ok(tarda < 20000, 'lee el zip, junta y pinta en unos segundos', tarda);
    ok((await txt(p, '.title-txt .sub')).startsWith(`Desde el ${fechaM(e.desde)} · Subido el `), 'debajo del título, desde cuándo y cuándo se subió');
    ok(!(await p.$('#hero .hero-nota')), 'con el ampliado no avisa de que es solo el último año');
    const anios = await p.$$eval('#anios button', (n) => n.map((x) => `${x.textContent}${x.getAttribute('aria-pressed') === 'true' ? '*' : ''}`));
    ok(anios.join(',') === 'Todo*,2026,2025,2024,2023,2022,2021,2020,2019', 'un botón por año, con «Todo» marcado', anios);
    await comprobarHistorial(p, e, null, 'todo');
    await comprobarComo(p, h.amp, null, 'todo');
    const fotos = await p.$$eval('#t1 li, #t2 li', (n) => n.map((li) => [!!li.querySelector('img') && li.querySelector('img').complete && li.querySelector('img').naturalWidth > 0, li.querySelector('a').href]));
    ok(fotos.length === 9 && fotos.every(([f, u]) => f && u.startsWith('https://open.spotify.com/artist/')), 'el cartel, con la foto de cada artista y su enlace a Spotify', fotos);
    const conPortada = new Set(CANC.map((t) => t.name));
    const him = await p.$$eval('#himnos li', (n) => n.map((li) => ({ nm: li.querySelector('b a').textContent, img: !!li.querySelector('img'), sin: !!li.querySelector('.sin-foto'), url: li.querySelector('b a').href })));
    ok(him.every((x) => (conPortada.has(x.nm) ? x.img : x.sin) && x.url.startsWith('https://open.spotify.com/track/')), 'los himnos, con su portada (o el hueco si no tiene) y su enlace', him);
    const media = await p.$$eval('#facts li', (n) => n.map((li) => (li.querySelector('.badge') ? 'icono' : li.querySelector('img') ? 'foto' : li.querySelector('.sin-foto') ? 'sin' : '?')));
    ok(media.join(',') === `icono,icono,foto,foto,foto${e.talDia ? ',foto' : ''}`, 'las curiosidades: iconos, y la foto o la portada de quien sale', media);
    ok(cuenta(S, '/search') === 0 && cuenta(S, '/me/top') === 0, 'con el id de cada canción no hace falta buscar nada (ni pedir los tops)', [cuenta(S, '/search'), cuenta(S, '/me/top')]);
    await comprobarEdad(p, S, e, null, 'todo');
    const g = await leerGuardado(p);
    ok(g && g.n === h.amp.length && g.pods === h.ampPods.length, 'guardado en este navegador: toda la música y los pódcast', g && [g.n, g.pods]);
    ok(g && g.claves.join(',') === 'v,subido,canciones,artistaDe,ids,artistas,t,ms,c,f,x,shows,pt,pms,ps,pf', 'se guarda lo justo: cuándo, cuánto, qué canción, de quién y cómo sonó', g?.claves);
    ok(g && !/192\.0\.2|example\.com/.test(g.texto) && /Audiolibro de prueba/.test(g.texto), 'ni la IP ni el correo; el audiolibro y el pódcast en vídeo, con los pódcast');
    let d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await captura(p, 'historial-escritorio', { completa: true });

    // Un año: todo pasa a ser de ese año, por meses.
    await p.click('#anios button[data-anio="2024"]');
    await p.waitForFunction(() => document.querySelector('#hero .hero-text p')?.textContent.includes('en 2024'));
    await esperarHistorial(p);
    ok((await p.getAttribute('#anios button[data-anio="2024"]', 'aria-pressed')) === 'true' && (await p.getAttribute('#anios button[data-anio="todo"]', 'aria-pressed')) === 'false', '2024: su botón queda marcado');
    await comprobarHistorial(p, HIST.esperado(HIST.plano(h.amp), h.ampPods, 2024), 2024, '2024');
    await comprobarComo(p, h.amp, 2024, '2024');
    await comprobarEdad(p, S, HIST.esperado(HIST.plano(h.amp), h.ampPods, 2024), 2024, '2024');
    ok((await txt(p, '#cartel-h')) === 'Tu cartel de 2024', '2024: el cartel es el de ese año');
    await captura(p, 'historial-2024-escritorio', { completa: true });
    await p.click('header nav a[data-tab="inicio"]');
    await esperarInicio(p);
    await p.click('header nav a[data-tab="historial"]');
    await p.waitForFunction(() => document.querySelector('h1')?.textContent === 'Tu historial');
    await esperarHistorial(p);
    ok((await p.getAttribute('#anios button[data-anio="2024"]', 'aria-pressed')) === 'true' && (await txt(p, '#hero .hero-text p')).includes('en 2024'), 'al ir a otra pestaña y volver, sigue en 2024');
    await p.click('#anios button[data-anio="todo"]');
    await esperarHistorial(p);
    ok((await txt(p, '#hero .fig')) === n$(e.min) && (await txt(p, '#cartel-h')) === 'Tu cartel histórico', '«Todo» vuelve a todo el historial');

    // Los 100.
    const nArt = Math.min(100, e.topArt.length), nCan = Math.min(100, e.topCan.length);
    ok((await txt(p, '#ver-art')) === `Ver los ${nArt}` && (await txt(p, '#ver-can')) === `Ver las ${nCan}`, '«Ver los …» y «Ver las …» con cuántos hay', [await txt(p, '#ver-art'), await txt(p, '#ver-can')]);
    await pest(p, 'artistas');
    await p.click('#ver-art');
    const filasArt = await p.$$eval('#art-100 li', (n) => n.map((li) => [li.querySelector('.n').textContent, li.querySelector('a').textContent, li.querySelector('a').href, li.querySelector('.d').textContent]));
    ok(filasArt.length === nArt - 9 && filasArt[0][0] === '10' && filasArt[0][1] === e.topArt[9].nombre && filasArt[0][3] === `${n$(e.topArt[9].ms / 60000)} min`
      && filasArt.every((x) => x[2].startsWith('https://open.spotify.com/search/')), 'los artistas, del 10 en adelante, enlazados a Spotify', filasArt.slice(0, 2));
    ok((await p.getAttribute('#ver-art', 'aria-expanded')) === 'true' && (await txt(p, '#ver-art')) === 'Ver menos', 'y el botón pasa a «Ver menos»');
    await p.click('#ver-art');
    await pest(p, 'canciones');
    await p.click('#ver-can');
    await p.waitForTimeout(700);
    const filasCan = await p.$$eval('#can-100-l li', (n) => n.map((li) => [li.querySelector('.n').textContent, li.querySelector('a').textContent, li.querySelector('.por')?.textContent, li.querySelector('.d').textContent, li.querySelector('a').href]));
    ok(!(await p.$eval('#can-100', (n) => n.hidden)) && (await txt(p, '#can-100-h')) === `Tus ${nCan} himnos` && filasCan.length === nCan
      && filasCan[0][1] === e.topCan[0].nombre && filasCan[0][2] === e.topCan[0].artista && filasCan[0][3] === veces(e.topCan[0].veces) && filasCan.every((x) => x[4].startsWith('https://open.spotify.com/track/')),
    'tus 100 himnos, con su artista, sus veces y su enlace', filasCan.slice(0, 2));
    ok(await p.$eval('#can-100', (n) => n.getBoundingClientRect().top < innerHeight), 'al abrirlos, la lista se acerca a la vista');
    d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde con las listas abiertas', d);
    await captura(p, 'historial-himnos-100-escritorio');
    await p.click('#ver-can');
    await pest(p, 'artistas');

    // Vuelve a abrirla: el historial sigue ahí y las fotos salen de lo recordado.
    await p.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('escuchas-fichas') || '{}')).length >= 14);
    const pedidas = cuenta(S, '/tracks/') + cuenta(S, '/artists/') + cuenta(S, '/search');
    await p.reload();
    await esperarHistorial(p);
    ok((await txt(p, '#hero .fig')) === n$(e.min) && (await txt(p, '#estado')) === '', 'al volver a abrir la app, el historial sigue ahí sin subirlo otra vez');
    ok(cuenta(S, '/tracks/') + cuenta(S, '/artists/') + cuenta(S, '/search') === pedidas, 'y las fotos salen de lo recordado: ni una petición más', [pedidas, cuenta(S, '/tracks/') + cuenta(S, '/artists/') + cuenta(S, '/search')]);
    ok(await p.$$eval('#t1 img, #t2 img', (n) => n.length === 9 && n.every((i) => i.complete && i.naturalWidth > 0)), 'con las 9 fotos');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async historialCuenta(b) {
    const h = hist();
    const S = escenario({ ahora: 'nada', recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', w: 1280, h: 800, dsf: 2 });
    await p.waitForSelector('.subir');
    await subir(p, [h.jsonCuenta, h.jsonPodcast]);
    await esperarHistorial(p);
    const c = HIST.deCuenta(h), e = HIST.esperado(c.musica, c.pods);
    const listo = await txt(p, '#estado');
    ok(listo === `Listo: ${n$(c.musica.length)} escuchas, del ${fechaM(e.desde)} al ${fechaM(e.hasta)}.`, 'los datos de la cuenta, sus dos .json a la vez', listo);
    ok((await txt(p, '#hero .hero-nota')) === 'Es tu último año, el de los datos de la cuenta. Con el historial ampliado lo verías desde el primer día.', 'avisa de que es solo el último año');
    ok((await p.$$eval('#anios button', (n) => n.map((x) => x.textContent))).join(',') === 'Todo,2026,2025', 'los años: Todo, 2026 y 2025');
    await comprobarHistorial(p, e, null, 'cuenta');
    ok(await p.$eval('#como', (n) => n.hidden), 'con los datos de la cuenta no sale «cómo escuchas»: no lo traen');
    ok(await p.$$eval('#t1 img, #t2 img', (n) => n.length === 9 && n.every((i) => i.complete && i.naturalWidth > 0)) && cuenta(S, '/search?q=') > 0 && cuenta(S, '/tracks/') === 0,
      'sin ids de canción, las fotos se buscan por el nombre', [cuenta(S, '/search?q='), cuenta(S, '/tracks/')]);
    await captura(p, 'historial-cuenta-escritorio', { completa: true });

    // Llega el ampliado: se junta con lo que había.
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    const j = HIST.juntas(h), ej = HIST.esperado(j.musica, j.pods);
    const juntos = await txt(p, '#estado');
    ok(juntos === `Listo: ${n$(j.musica.length - c.musica.length)} escuchas nuevas. Tu historial va del ${fechaM(ej.desde)} al ${fechaM(ej.hasta)}.`, '«ACTUALIZAR DATOS» con el ampliado: se junta con lo que había', juntos);
    ok(!(await p.$('#hero .hero-nota')), 'y ya no avisa de que es solo el último año');
    await comprobarHistorial(p, ej, null, 'juntos');
    await comprobarComo(p, h.amp, null, 'juntos');

    // El zip de la cuenta otra vez, con un fichero que no es del historial: nada cuenta dos veces.
    await subir(p, [h.zipCuenta, h.malos.texto]);
    await esperarHistorial(p);
    const igual = await txt(p, '#estado');
    ok(igual === `No había nada nuevo: tu historial ya iba del ${fechaM(ej.desde)} al ${fechaM(ej.hasta)}. Lo que no era del historial ni se ha abierto: notas.txt.`, 'subir otra vez lo mismo: «No había nada nuevo»', igual);
    ok((await txt(p, '#hero .fig')) === n$(ej.min), 'y las cifras no cambian');
    const g = await leerGuardado(p);
    ok(g && g.n === j.musica.length && g.pods === j.pods.length && !/example\.com|Persona de prueba|usuario-prueba/.test(g.texto), 'lo guardado, sin repetidos y sin nada de Userdata.json ni Identity.json', g && [g.n, j.musica.length]);
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async historialMal(b) {
    const h = hist();
    const S = escenario({ ahora: 'nada', recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2 });
    await p.waitForSelector('.subir');
    const aviso = async (rutas) => { await subir(p, rutas); return p.$eval('#estado', (n) => [n.querySelector('.aviso b')?.textContent ?? '', n.querySelector('.aviso p')?.textContent ?? n.textContent.trim()]); };
    let a = await aviso(h.malos.texto);
    ok(a[0] === 'Ahí no está tu historial' && a[1].startsWith('Sube el zip tal como te lo manda Spotify (my_spotify_data.zip)'), 'un .txt: «Ahí no está tu historial» y qué hay que subir', a);
    a = await aviso(h.malos.sinHistorial);
    ok(a[0] === 'Ahí no está tu historial', 'un zip sin el historial, lo mismo', a);
    a = await aviso(h.malos.userdata);
    ok(a[0] === 'Ahí no está tu historial', 'Userdata.json suelto, lo mismo (y ni se abre)', a);
    ok(await p.$eval('#soltar', (n) => getComputedStyle(n).outlineStyle === 'none'), 'con el ratón, la zona de subir no se queda con el marco del foco');
    a = await aviso(h.malos.roto);
    ok(a[0] === 'No se puede abrir este zip' && a[1] === 'Parece incompleto o dañado. Descomprímelo en tu ordenador y sube los .json que trae dentro.', 'un zip a medio bajar: lo dice y cómo arreglarlo', a);
    await captura(p, 'historial-zip-roto-escritorio');
    a = await aviso(h.malos.raro);
    ok(a[0] === 'No se han podido leer' && a[1] === 'StreamingHistory_music_0.json: no tienen el formato del historial de Spotify.', 'un .json con el nombre pero que no es una lista de escuchas', a);
    a = await aviso(h.jsonPodcast);
    ok(a[0] === 'Ahí solo hay pódcast', 'solo pódcast: lo dice', a);
    ok(!!(await p.$('.subir')) && (await leerGuardado(p)) === null, 'nada de eso se guarda');
    ok(await p.$eval('#fichero', (i) => !i.disabled) && (await p.getAttribute('#soltar', 'aria-disabled')) === 'false', 'y se puede volver a probar');
    // Poquísimo: tres escuchas del formato antiguo del ampliado (endsong_).
    await subir(p, h.malos.antiguo);
    await esperarHistorial(p);
    const tres = HIST.plano(h.amp.slice(0, 3)), e = HIST.esperado(tres, []);
    ok((await txt(p, '#estado')) === `Listo: 3 escuchas, del ${fechaM(e.desde)} al ${fechaM(e.hasta)}.`, 'el formato antiguo del ampliado (endsong_…) también vale', await txt(p, '#estado'));
    await comprobarHistorial(p, e, null, 'tres escuchas');
    const alto = await p.$$eval('#himnos > li, #facts > li', (n) => n.map((li) => Math.round(li.getBoundingClientRect().height)));
    const hueco = await p.$$eval('#himnos, #facts', (n) => n.map((ol) => Math.round(ol.getBoundingClientRect().bottom - ol.lastElementChild.getBoundingClientRect().bottom)));
    ok(hueco.every((x) => x <= 1), 'himnos y curiosidades, con pocas filas, no dejan hueco al final', [alto, hueco]);
    ok(!(await p.$('#anios')) && await p.$eval('#t2', (n) => n.hidden) && await p.$eval('#ver-art', (n) => n.hidden) && await p.$eval('#ver-can', (n) => n.hidden),
      'con tan poco: ni años, ni segunda fila del cartel, ni «Ver los …»');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await captura(p, 'historial-poco-escritorio', { completa: true });
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async historialSinNombre(b) {
    // Spotify deja a veces escuchas con todo en blanco menos cuándo y cuánto: son minutos tuyos y no se pueden perder.
    const h = hist();
    const S = escenario({ ahora: 'nada', recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2 });
    await p.waitForSelector('.subir');
    await subir(p, h.sinNombre);
    await esperarHistorial(p);
    const e = HIST.esperado(HIST.plano(h.amp.slice(0, 3)), []);
    const min = await txt(p, '#hero-min');
    ok(min === HIST.num(e.min + 15), 'los 15 minutos sin nombre suman a tus minutos', [min, HIST.num(e.min + 15)]);
    const frase = await txt(p, '.hero-text p');
    ok(frase.includes('15 minutos los apuntó Spotify sin decir qué sonó: cuentan aquí, pero en ningún top.'), 'y lo dice', frase);
    const artistas = await p.$$eval('#t1 > li, #t2 > li', (n) => n.map((li) => li.textContent.trim()));
    ok(artistas.length === new Set(h.amp.slice(0, 3).map((x) => x.c.artista)).size && artistas.every((x) => x), 'en el cartel, solo los artistas con nombre', artistas);
    const g = await leerGuardado(p);
    ok(g && g.n === 3 && g.claves.includes('nt') && g.claves.includes('nms'), 'se guardan aparte (cuándo y cuánto)', g && [g.n, g.claves]);
    // Subirlo otra vez no las cuenta dos veces.
    await subir(p, h.sinNombre);
    await p.waitForFunction(() => /No había nada nuevo/.test(document.querySelector('#estado')?.textContent ?? ''));
    ok((await txt(p, '#hero-min')) === HIST.num(e.min + 15), 'subido dos veces, cuentan una', await txt(p, '#hero-min'));
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async historialBorrar(b) {
    const h = hist();
    const S = escenario({ recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2 });
    await p.waitForSelector('.subir');
    await subir(p, h.jsonCuenta);
    await esperarHistorial(p);
    await p.click('#borrar');
    ok(await p.$eval('#confirmar', (n) => !n.hidden) && await p.$eval('#borrar', (n) => n.hidden) && await p.evaluate(() => document.activeElement?.id === 'no'),
      'borrar pide confirmación, con el foco en CANCELAR');
    await p.click('#no');
    ok(await p.$eval('#confirmar', (n) => n.hidden) && await p.evaluate(() => document.activeElement?.id === 'borrar') && (await leerGuardado(p))?.n === h.cue.length,
      'CANCELAR no borra nada y devuelve el foco');
    // Si la nube no lo borra, no se dice «Borrado» ni se toca nada aquí (volvería al sincronizar).
    S.borrarFalla = true;
    await p.click('#borrar');
    await p.click('#si');
    await p.waitForFunction(() => /No se ha podido borrar de la nube/.test(document.querySelector('#confirmar p')?.textContent ?? ''));
    ok((await leerGuardado(p))?.n === h.cue.length && !(await p.$('.subir')), 'si la nube falla, avisa y no borra nada');
    S.borrarFalla = false;
    await p.click('#si');
    await p.waitForSelector('.subir');
    ok((await txt(p, '#estado')) === 'Borrado: tu historial ya no está ni en este dispositivo ni en la nube.' && (await leerGuardado(p)) === null, 'SÍ, BORRAR lo quita de este navegador y de la nube y lo dice');
    ok(await p.evaluate(() => document.activeElement?.id === 'vista'), 'y el foco vuelve al contenido');
    await captura(p, 'historial-borrado-escritorio');
    await p.reload();
    await p.waitForSelector('.subir');
    ok((await txt(p, '#estado')) === '', 'al volver a abrir la app, toca subirlo otra vez');
    ok(errs.filter((e) => !/status of 500/.test(e)).length === 0, 'sin errores de consola (salvo el 500 de la nube a propósito)', errs);
    await ctx.close();
  },

  // El diario: al abrir la app se apuntan las 50 recientes y el Historial sale con ellas aunque no haya descarga;
  // al subir la descarga se juntan (del diario, solo lo posterior), y borrar quita las dos cosas.
  async diario(b) {
    const h = hist();
    const S = escenario({ ahora: 'nada', recientes: 'sesiones' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2 });
    // Lo que tiene que contar el diario: cada una, lo que dura o hasta la siguiente (como en Recientes).
    const rec = sesiones50().map((x) => ({ fin: Date.parse(x.played_at), d: x.track.duration_ms })).sort((x, y) => x.fin - y.fin);
    const msDiario = rec.reduce((sum, x, i) => sum + Math.max(0, Math.min(x.d, i ? x.fin - rec[i - 1].fin : Infinity)), 0);
    await esperarHistorial(p);
    ok((await txt(p, '.title-txt .sub')).endsWith('· Tu diario de escuchas'), 'sin descarga, el historial sale del diario y lo dice', await txt(p, '.title-txt .sub'));
    ok((await txt(p, '#hero .fig')) === n$(msDiario / 60000), 'los minutos del diario, contando cada una hasta la siguiente', [await txt(p, '#hero .fig'), n$(msDiario / 60000)]);
    ok((await txt(p, '#hero .hero-nota')).startsWith('Es tu diario: lo que la app ha ido apuntando desde que vinculaste tu cuenta.'), 'avisa de que es el diario y de que falta la descarga');
    ok((await txt(p, '#upd')).includes('SUBIR TU DESCARGA'), 'el botón invita a subir la descarga');
    ok(cuenta(S, '/me/player/recently-played?limit=50') === 1, 'una sola petición de recientes al abrir', cuenta(S, '/me/player/recently-played?limit=50'));
    await captura(p, 'historial-diario-escritorio', { completa: true });
    // Al volver a abrir la app no se apunta nada dos veces.
    await p.reload();
    await esperarHistorial(p);
    ok((await txt(p, '#hero .fig')) === n$(msDiario / 60000), 'al volver a abrir, las mismas escuchas: no se repiten');
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    const msAmp = h.amp.reduce((sum, x) => sum + x.ms, 0);
    const sub = await txt(p, '.title-txt .sub');
    ok(sub.includes('· Subido el ') && sub.endsWith(`· Y ${rec.length} escuchas de tu diario`), 'con la descarga, dice cuántas pone el diario', sub);
    ok((await txt(p, '#hero .fig')) === n$((msAmp + msDiario) / 60000), 'los minutos: la descarga más el diario', [await txt(p, '#hero .fig'), n$((msAmp + msDiario) / 60000)]);
    ok(!(await p.$('#hero .hero-nota')), 'con el ampliado ya no hay nota');
    const g = await leerGuardado(p);
    ok(g?.n === h.amp.length, 'lo guardado es solo la descarga: el diario va aparte', [g?.n, h.amp.length]);
    await p.click('#borrar');
    await p.click('#si');
    await p.waitForSelector('.subir');
    const queda = await p.evaluate(() => new Promise((ok) => {
      const r = indexedDB.open('escuchas');
      r.onsuccess = () => { const q = r.result.transaction('historial').objectStore('historial').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result); }; };
    }));
    ok(queda.length === 0, 'borrar quita la descarga y el diario', queda);
    ok((await txt(p, '.subir')).includes('la app apunta lo que escuchas cada vez que la abres'), 'sin nada, cuenta que la app va apuntando');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // La nube: lo que subes en un dispositivo aparece en el otro (misma cuenta de Spotify), y borrar lo quita de los dos.
  async nube(b) {
    const h = hist();
    const almacen = { datos: null, peticiones: [] };
    const S1 = escenario({ ahora: 'nada', recientes: 'sesiones', nube: almacen });
    const movil = await abrir(b, S1, { hash: '#historial', w: 390, h: 844, movil: true });
    await esperarHistorial(movil.p);
    await subir(movil.p, h.zipAmpliado);
    await esperarHistorial(movil.p);
    // Se sube a los pocos segundos de guardar.
    const t0 = Date.now();
    while (!(almacen.datos && almacen.datos.length > 20000) && Date.now() - t0 < 20000) await movil.p.waitForTimeout(500);
    // Sin la nube configurada en el build (VITE_SYNC_URL), no hay nada que probar.
    if (!almacen.peticiones.length) { console.log('  (sin VITE_SYNC_URL en el build: la nube no se prueba)'); await movil.ctx.close(); return; }
    ok(!!almacen.datos, 'el móvil sube su historial a la nube', almacen.peticiones);
    ok(almacen.datos && almacen.datos[0] === 0x1f && almacen.datos[1] === 0x8b, 'va comprimido (gzip)');

    const S2 = escenario({ ahora: 'nada', recientes: 'sesiones', nube: almacen });
    const pc = await abrir(b, S2, { hash: '#historial' });
    await pc.p.waitForFunction(() => document.querySelector('.title-txt .sub')?.textContent.includes('· Subido el '), null, { timeout: 20000 });
    await esperarHistorial(pc.p);
    const g = await leerGuardado(pc.p);
    ok(g?.n === h.amp.length, 'el ordenador recibe la descarga que subiste en el móvil, entera', [g?.n, h.amp.length]);
    const msAmp = h.amp.reduce((sum, x) => sum + x.ms, 0);
    const figMovil = await txt(movil.p, '#hero .fig'), figPc = await txt(pc.p, '#hero .fig');
    ok(figMovil === figPc && figPc !== n$(0) && Number(figPc.replace(/\D/g, '')) >= Math.floor(msAmp / 60000), 'los mismos minutos en los dos', [figMovil, figPc]);

    // Borrar en el ordenador lo quita también de la nube: el móvil, al volver, no lo resucita en el ordenador.
    await pc.p.click('#borrar');
    await pc.p.click('#si');
    await pc.p.waitForSelector('.subir');
    ok(almacen.datos === null, 'borrar también lo quita de la nube', almacen.peticiones);
    ok(movil.errs.length === 0 && pc.errs.length === 0, 'sin errores de consola', [...movil.errs, ...pc.errs]);
    await movil.ctx.close();
    await pc.ctx.close();
  },

  // Contar en segundo plano: el botón pide a Spotify una llave aparte y se la da a la nube, sin tocar la sesión.
  async segundoPlano(b) {
    // La primera vez que entra la cuenta, se activa solo: rebote por Spotify y la nube recibe su llave.
    const S = escenario({ ahora: 'nada', recientes: 'vacio' });
    S.fondo = { activo: false, llave: null, peticiones: [] };
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial' });
    await p.waitForFunction(() => /Contando aunque no abras/.test(document.querySelector('#fondo-zona')?.textContent ?? ''), null, { timeout: 15000 });
    ok(S.fondo.llave?.rt === 'ref-1' && S.fondo.llave?.cid === 'prueba', 'al entrar se activa solo y la nube recibe su propia llave', S.fondo.llave);
    ok((await p.evaluate(() => location.hash)) === '#historial', 'y vuelve a la pestaña donde estaba');
    ok(/se activa solo al entrar/i.test(await txt(p, '#fondo-zona')) && (await txt(p, '#fondo-btn')) === 'Dejar de contar en segundo plano', 'avisa de que se activó solo y deja quitarlo', await txt(p, '#fondo-zona'));
    const tok = await p.evaluate(() => localStorage.getItem('ss.token'));
    ok(await p.evaluate(() => sessionStorage.getItem('ss.fondo') === null), 'la marca de la entrada se borra');
    await p.click('#fondo-btn');
    await p.waitForFunction(() => document.querySelector('#fondo-btn')?.textContent === 'Contar aunque no abra Escuchas');
    ok(S.fondo.llave === null && S.fondo.peticiones.includes('DELETE'), 'al apagarlo, la nube olvida la llave', S.fondo.peticiones);
    // Apagado a mano: al volver a abrir no se enciende solo.
    const antes = S.cuentas.length;
    await p.reload();
    await p.waitForSelector('#fondo-zona:not([hidden]) #fondo-btn');
    ok(!S.fondo.llave && S.cuentas.length === antes && (await p.evaluate(() => localStorage.getItem('ss.token'))) === tok, 'al volver a abrir no se enciende solo ni toca la sesión');
    // A mano, con el botón
    await Promise.all([p.waitForURL(/accounts\.spotify\.com\/authorize/), p.click('#fondo-btn')]);
    await p.waitForURL(`${BASE}#historial`);
    await p.waitForFunction(() => /Contando aunque no abras/.test(document.querySelector('#fondo-zona')?.textContent ?? ''), null, { timeout: 15000 });
    ok(S.fondo.llave?.rt === 'ref-1', 'el botón lo vuelve a activar');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
    // Si se cancela en Spotify, no pasa nada: la sesión sigue y no vuelve a rebotar.
    const S2 = escenario({ ahora: 'nada', recientes: 'vacio', cancelar: true });
    S2.fondo = { activo: false, llave: null, peticiones: [] };
    const r = await abrir(b, S2, { hash: '#historial' });
    await r.p.waitForSelector('#fondo-zona:not([hidden]) #fondo-btn', { timeout: 15000 });
    ok((await txt(r.p, '#fondo-btn')) === 'Contar aunque no abra Escuchas' && !S2.fondo.llave && await r.p.isVisible('.subir'), 'cancelar en Spotify deja todo como estaba');
    ok(r.errs.length === 0, 'sin errores de consola (cancelar)', r.errs);
    await r.ctx.close();
    // Sin la nube preparada (sin CLAVE_FONDO), ni rebota ni sale.
    const S3 = escenario({ ahora: 'nada', recientes: 'vacio' });
    const t = await abrir(b, S3, { hash: '#historial' });
    await t.p.waitForSelector('.subir');
    await t.p.waitForTimeout(1500);
    ok(await t.p.$eval('#fondo-zona', (e) => e.hidden) && !S3.authorize, 'si la nube no lo ofrece, ni rebota ni sale');
    await t.ctx.close();
  },

  // El panel de administración: solo para la cuenta de ADMIN_IDS; la lista de la nube y las cifras de cada uno.
  async admin(b) {
    const h = hist();
    const almacen = { datos: null, peticiones: [] };
    const S1 = escenario({ ahora: 'nada', recientes: 'vacio', nube: almacen });
    const yo = await abrir(b, S1, { hash: '#historial' });
    await yo.p.waitForSelector('.subir');
    await subir(yo.p, h.zipAmpliado);
    await esperarHistorial(yo.p);
    const t0 = Date.now();
    while (!(almacen.datos && almacen.datos.length > 20000) && Date.now() - t0 < 20000) await yo.p.waitForTimeout(500);
    if (!almacen.peticiones.length) { console.log('  (sin VITE_SYNC_URL en el build: el panel no se prueba)'); await yo.ctx.close(); return; }
    // Al abrir la app se da un toque al reloj del segundo plano, uno solo aunque sincronice varias veces.
    ok(JSON.stringify(S1.toques) === '["POST app"]', 'la app despierta al reloj de la nube una vez', S1.toques);
    await yo.ctx.close();

    // Quien no es administrador ve su id y nada más.
    const S2 = escenario({ ahora: 'nada', recientes: 'vacio', nube: almacen });
    const otro = await abrir(b, S2, { hash: '#admin' });
    await otro.p.waitForSelector('code');
    ok((await txt(otro.p, 'h1')) === 'Solo para el administrador' && (await txt(otro.p, '.card code')) === 'usuario-simulado', 'sin ser admin: solo su id');
    ok(!(await otro.p.$('.adm-lista')), 'sin ser admin: no ve la lista');
    ok(await otro.p.$eval('.cuenta-admin', (a) => a.hidden), 'sin ser admin: no sale el botón del panel');
    await otro.ctx.close();

    for (const [w, alto, movil, nom] of [[1440, 900, false, 'escritorio'], [390, 844, true, 'movil']]) {
      const S3 = escenario({ ahora: 'nada', recientes: 'vacio', nube: almacen, admin: true });
      const { ctx, p, errs } = await abrir(b, S3, { hash: '#inicio', w, h: alto, movil });
      await p.waitForSelector('.cuenta-admin:not([hidden])', { state: 'attached' });
      await p.click('button.avatar');
      await p.click('.cuenta-admin');
      await p.waitForSelector('.adm-us');
      ok(await p.$eval('#cuenta', (m) => m.hidden), `${nom}: el botón del menú lleva al panel y cierra el menú`);
      await p.waitForSelector('#adm-todos .hb li');
      ok((await txt(p, '.adm-us li:first-child .adm-u-t')).includes('Segundo plano: sí'), `${nom}: dice quién tiene el segundo plano`);
      ok((await txt(p, '.adm-reloj')).includes('por alguien al abrir la app: 4 canciones nuevas'), `${nom}: el reloj dice la última vuelta y quién la dio`, await txt(p, '.adm-reloj'));
      ok((await p.$$eval('.adm-horas li.si', (x) => x.length)) === 2 && (await p.$$eval('.adm-horas li', (x) => x.length)) === 24, `${nom}: 24 casillas, dos con vuelta`);
      ok((await txt(p, '#adm-todos .cont-rank li:first-child')).includes('2 personas'), `${nom}: los artistas de todos dicen cuánta gente los escucha`);
      ok((await txt(p, '#adm-todos > figure figcaption')).includes('el primer día con escuchas'), `${nom}: la gráfica de días empieza cuando hay datos`, await txt(p, '#adm-todos > figure figcaption'));
      // En el móvil, el nombre no se corta a una letra ni se monta con nada.
      const anchoNombre = await p.$eval('.adm-us li:first-child .adm-u-t b', (x) => x.getBoundingClientRect().width);
      ok(anchoNombre > 80, `${nom}: el nombre se lee entero`, anchoNombre);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${nom}: nada se sale de ancho`);
      await captura(p, `admin-lista-${nom}`, { completa: true });
      ok((await p.$$eval('.adm-us li', (x) => x.length)) === 2, `${nom}: dos usuarios en la lista`);
      ok((await txt(p, '.adm-us li:nth-child(2) .adm-u-t b')).startsWith('Sin nombre aún'), `${nom}: el que no tiene ficha sale sin nombre`);
      await p.fill('#adm-q', 'lucia');
      ok((await p.$$eval('.adm-us li', (x) => x.length)) === 1 && (await txt(p, '#adm-cuantos')) === '1 de 2', `${nom}: el buscador encuentra sin tildes`);
      await p.fill('#adm-q', '');
      await p.selectOption('#adm-orden', 'nombre');
      ok((await txt(p, '.adm-us li:first-child .adm-u-t b')).startsWith('Lucía'), `${nom}: ordena por nombre`);
      await p.click('.adm-us li:first-child a');
      await p.waitForSelector('.adm-ficha');
      await p.waitForSelector('.hb li', { state: 'attached' }); // en «Sus gustos», escondida hasta elegirla
      const repro = await txt(p, '.stats .stat:nth-child(2) .v');
      ok(repro !== '0', `${nom}: cifras del usuario`, repro);
      ok((await p.$$eval('.hb', (x) => x.length)) === 2, `${nom}: sus artistas y canciones`);
      ok(!!(await p.$('#adm-dias svg')), `${nom}: su gráfica de días`);
      await p.click('#pestanas [data-pest-ir="cuando"]');
      await p.waitForSelector('#adm-calor *');
      ok(!!(await p.$('#adm-calor *')), `${nom}: y la de horas, en «Cuándo escucha»`);
      ok((await p.$$eval('#pestanas [data-pest-ir]', (x) => x.map((b) => b.textContent))).join(',') === 'Resumen,Sus gustos,Cuándo escucha,Lo último', `${nom}: la ficha va en sub-pestañas`);
      await p.click('#pestanas [data-pest-ir="ultimas"]');
      ok(await p.$eval('.adm-rec', (x) => !!x.getClientRects().length) && await p.$eval('#adm-dias', (x) => !x.getClientRects().length), `${nom}: «Lo último» enseña solo lo último`);
      await captura(p, `admin-usuario-${nom}`, { completa: true });
      ok(errs.length === 0, `${nom}: sin errores de consola`, errs);
      await ctx.close();
    }
  },

  // El Wrapped: historias de lo que se mira en el Historial, con el teclado y al tocar, y el cartel como imagen.
  async wrapped(b) {
    const h = hist();
    for (const [w, alto, movil, nom] of [[1440, 900, false, 'escritorio'], [390, 844, true, 'movil']]) {
      const S = escenario({ recientes: 'vacio' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2, w, h: alto, movil, paleta: movil ? 'cobalto' : undefined });
      await p.waitForSelector('.subir');
      await subir(p, h.zipAmpliado);
      await esperarHistorial(p);
      const e = HIST.esperado(HIST.plano(h.amp), h.ampPods);
      ok((await txt(p, '#wr-h')) === 'Tu Wrapped de toda tu vida', `${nom}: la entrada al Wrapped dice de qué es`);
      await p.click('#anios button[data-anio="2024"]');
      ok((await txt(p, '#wr-h')) === 'Tu Wrapped de 2024', `${nom}: al elegir un año, el Wrapped es de ese año`);
      await p.click('#wr-abrir');
      await p.waitForSelector('dialog.wr[open]');
      const n = await p.$$eval('dialog.wr .wr-s', (x) => x.length);
      ok(n >= 9, `${nom}: unas cuantas historias`, n);
      ok(await p.evaluate(() => document.activeElement?.classList.contains('wr-sigue')), `${nom}: el foco, en «Siguiente»`);
      const e24 = HIST.esperado(HIST.plano(h.amp), h.ampPods, 2024);
      await p.keyboard.press('ArrowRight');
      const fig = await p.$eval('dialog.wr .wr-s:not([hidden]) .wr-fig', (x) => x.textContent);
      ok(fig === n$(e24.min), `${nom}: los minutos del año`, [fig, n$(e24.min)]);
      const txtMin = await p.$eval('dialog.wr .wr-s:not([hidden]) .wr-t', (x) => x.textContent);
      ok(/que en 2023\.$/.test(txtMin), `${nom}: y comparados con el año anterior`, txtMin);
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(700);
      ok((await p.$eval('dialog.wr .wr-s:not([hidden]) .wr-nm', (x) => x.textContent)) === e24.topArt[0].nombre, `${nom}: tu artista del año`);
      await captura(p, `wrapped-artista-${nom}`);
      // Tocar a la izquierda vuelve.
      const box = await p.$eval('dialog.wr .wr-pila', (x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
      await p.mouse.click(box[0] + 20, box[1] + box[3] / 2);
      ok((await p.$eval('dialog.wr .wr-s:not([hidden])', (x) => x.getAttribute('aria-label'))) === `2 de ${n}`, `${nom}: tocar a la izquierda vuelve atrás`);
      for (let i = 0; i < n; i++) await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(600);
      ok((await p.$eval('dialog.wr .wr-s:not([hidden])', (x) => x.getAttribute('aria-label'))) === `${n} de ${n}`, `${nom}: llega al cartel y no pasa de ahí`);
      await captura(p, `wrapped-cartel-${nom}`);
      const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('[data-wr="guardar"]')]);
      ok(descarga.suggestedFilename() === 'escuchas-2024.png', `${nom}: guarda el cartel como imagen`, descarga.suggestedFilename());
      const ruta = path.join(OUT, `wrapped-cartel-${nom}.png`);
      await descarga.saveAs(ruta);
      ok(fs.statSync(ruta).size > 20000, `${nom}: la imagen tiene algo dentro`, fs.statSync(ruta).size);
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !document.querySelector('dialog.wr'), null, { timeout: 3000 }).catch(() => {});
      ok(!(await p.$('dialog.wr')) && await p.evaluate(() => document.activeElement?.id === 'wr-abrir'), `${nom}: Escape cierra y el foco vuelve al botón`);
      ok(errs.length === 0, `${nom}: sin errores de consola`, errs);
      await ctx.close();
    }
  },

  // Amigos: el podio de la semana, la fila de amigos y el cara a cara con el elegido; peticiones; el enlace de otro.
  async amigos(b) {
    const tarjetaDe = (n, nombres, extra) => 'z' + zlib.deflateRawSync(Buffer.from(JSON.stringify({
      v: 1, n, g: ['urbano latino', 'pop', 'indie rock'],
      a: [...nombres.map((nm) => [AR[nm].id, nm, AR[nm].genres.includes('urbano latino') ? [0] : AR[nm].genres.includes('pop') ? [1] : [2]]), ['amigo-1', extra, [1]]],
      t: [[CANC[0].id, CANC[0].name, CANC[0].artists[0].name], ['amiga-1', 'Canción amiga', extra]],
    }))).toString('base64url');
    const sem = (dias, o = {}) => ({ dias, hoy: 3, min: dias.reduce((s, x) => s + x, 0), escuchas: 120, artistas: 40, uno: { nombre: 'Bad Bunny', parte: 0.2 }, cancion: null, madruga: 480, trasnocha: 60, racha: 4, ...o });
    const base = () => ({
      codigo: 'mio23456', minutos: true, tarjeta: true, semana: sem([90, 100, 85, 130, 0, 0, 0]), peticiones: [],
      amigos: [
        { id: 'a'.repeat(64), nombre: 'Lucía Pérez', foto: '', tarjeta: tarjetaDe('Lucía', ['Quevedo', 'Bad Bunny', 'Billie Eilish', 'Tame Impala', 'Kendrick Lamar', 'Arctic Monkeys'], 'Artista amigo 1'), act: Date.now(), desde: Date.now() - 864e5, minutos: true,
          semana: sem([60, 110, 70, 120, 0, 0, 0], { artistas: 55, uno: { nombre: 'Quevedo', parte: 0.31 }, madruga: 420, trasnocha: 90, racha: 9 }) },
        { id: 'b'.repeat(64), nombre: 'Javi', foto: '', tarjeta: tarjetaDe('Javi', ['Feid', 'Quevedo'], 'Otro'), act: Date.now(), desde: Date.now(), minutos: true, semana: sem([140, 110, 150, 90, 0, 0, 0], { uno: { nombre: 'Quevedo', parte: 0.4 } }) },
        { id: 'c'.repeat(64), nombre: 'Marta', foto: '', tarjeta: '', act: 0, desde: Date.now(), minutos: false, semana: null },
      ],
      pendientes: [{ id: 'd'.repeat(64), nombre: 'Álex', foto: '', cuando: Date.now() - 36e5 }],
      codigos: { lucia234: { id: 'a'.repeat(64), nombre: 'Lucía Pérez' }, nuevo567: { id: 'e'.repeat(64), nombre: 'Dani Gómez' }, pidio789: { id: 'f'.repeat(64), nombre: 'Sara', yaPidio: true } },
    });
    for (const [w, h, nom, movil] of [[1440, 900, 'escritorio', false], [390, 844, 'movil', true]]) {
      const S = escenario({ recientes: 'vacio' });
      S.amigos = base();
      const { ctx, p, errs } = await abrir(b, S, { hash: '#amigos', w, h, movil, dsf: 2 });
      await p.waitForSelector('#am-pct b', { timeout: 15000 });
      const podio = await p.$$eval('.am-podio-g li', (n) => n.map((li) => `${li.querySelector('i').textContent} ${li.querySelector('b').textContent} ${li.querySelector('span:not(.am-cara)').textContent}`));
      ok(JSON.stringify(podio) === JSON.stringify(['2 Tú 6 h 45 min', '1 Javi 8 h 10 min', '3 Lucía 6 h']), `${nom}: el podio, con el 1 en medio`, podio);
      ok((await txt(p, '.am-podio > p')).startsWith('Javi te saca 1 h 25 min'), `${nom}: cuánto te saca el de delante`, await txt(p, '.am-podio > p'));
      ok(JSON.stringify(await p.$$eval('.am-elige[data-id] > span:last-child', (n) => n.map((x) => x.textContent))) === '["Lucía","Javi","Marta"]', `${nom}: la fila de amigos, por su primer nombre`);
      ok((await p.getAttribute('.am-elige[data-id]', 'aria-pressed')) === 'true', `${nom}: sin elegir nada, el primero`);
      ok(/^\d{1,3} %$/.test(await txt(p, '#am-pct b')), `${nom}: vuestra compatibilidad`, await txt(p, '#am-pct b'));
      ok((await txt(p, '.am-lado.yo .am-min')) === '6 h 45 min' && (await txt(p, '.am-lado.el .am-min')) === '6 h', `${nom}: el marcador de minutos`);
      ok((await p.$$eval('.am-dias li', (n) => n.length)) === 7 && (await p.$$eval('.am-dias li.futuro', (n) => n.length)) === 3, `${nom}: siete días, los que no han llegado apagados`);
      ok((await txt(p, '.am-ley')).includes('Le ganas 3 días de 4'), `${nom}: cuántos días le ganas`, await txt(p, '.am-ley'));
      const comun = await p.$$eval('.am-comun b', (n) => n.map((x) => x.textContent));
      ok(JSON.stringify(comun) === '["Bad Bunny","Quevedo","Arctic Monkeys"]', `${nom}: en común, como en la compatibilidad`, comun);
      const duelos = await p.$$eval('.am-duelos li', (n) => n.map((li) => `${li.querySelector('b').textContent}: ${li.querySelector('.am-gana').textContent}`));
      ok(JSON.stringify(duelos) === JSON.stringify(['Más minutos: Tú', 'Más artistas distintos: Lucía', 'Más fiel a su nº 1: Lucía', 'Más días seguidos con música: Lucía', 'Quién madruga más: Lucía', 'Quién trasnocha más: Lucía']), `${nom}: los duelos`, duelos);
      ok((await txt(p, '.am-desc')).startsWith('Billie Eilish'), `${nom}: para descubrir`, await txt(p, '.am-desc'));
      ok(await p.isVisible('#am-crear .btn-crear'), `${nom}: crear playlist de los dos`);
      ok((await p.$$eval('#am-pend li', (n) => n.length)) === 1, `${nom}: la petición de Álex`);
      await p.waitForFunction(() => document.querySelector('#am-qr svg.qr'));
      ok((await txt(p, '#am-url')).endsWith('/#amigo/mio23456'), `${nom}: tu enlace de amigo`, await txt(p, '#am-url'));
      ok(cuenta(S, '/me/top/artists?time_range=medium_term') === 1, `${nom}: tus tops de 6 meses, pedidos una vez`);
      await p.waitForFunction(() => true);
      await dormir(300);
      ok(typeof S.amigos.subida === 'string' && S.amigos.subida.startsWith('z'), `${nom}: tu tarjeta sube a la nube`);
      ok(S.amigos.tz === new Date().getTimezoneOffset() || Number.isFinite(S.amigos.tz), `${nom}: pide la semana en tu hora`);
      const desb = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(desb <= 0, `${nom}: nada se sale de lado`, desb);
      await captura(p, `amigos-${nom}`, { completa: true });
      if (!movil) {
        // Elegir a Javi: su cara a cara.
        await p.click('.am-elige[data-id^="b"]');
        await p.waitForFunction(() => document.querySelector('.am-lado.el .am-kick')?.textContent === 'Javi' && document.querySelector('#am-pct b'));
        ok(true, 'al elegir a Javi, su cara a cara');
        // Marta no enseña minutos ni tiene tarjeta.
        await p.click('.am-elige[data-id^="c"]');
        await p.waitForFunction(() => document.querySelector('.am-lado.el .am-kick')?.textContent === 'Marta' && document.querySelector('#am-pct small'));
        ok((await txt(p, '.am-lado.el small')) === 'no enseña sus minutos' && (await txt(p, '#am-pct small')).includes('aún no ha abierto Amigos'), 'con quien no enseña nada, lo dice');
        // Aceptar a Álex.
        await p.click('[data-aceptar]');
        await p.waitForFunction(() => !document.querySelector('#am-pend li') && [...document.querySelectorAll('.am-elige span')].some((x) => x.textContent === 'Álex'));
        ok(S.amigos.peticiones.includes('PUT aceptar'), 'aceptar a Álex: ya está en la fila');
        // Esconder tus minutos.
        await p.click('label:has(#am-minutos)');
        await p.waitForFunction(() => document.querySelector('#am-enlace-estado')?.textContent.includes('ya no se ven'));
        ok(S.amigos.minutos === false, 'esconder tus minutos se guarda en la nube');
        // Quitar a un amigo: dos clics.
        await p.click('.am-elige[data-id^="b"]');
        await p.waitForFunction(() => document.querySelector('.am-lado.el .am-kick')?.textContent === 'Javi');
        await p.click('#am-quitar');
        ok(S.amigos.amigos.length === 4, 'el primer clic de quitar solo avisa');
        await p.click('#am-quitar');
        await p.waitForFunction(() => ![...document.querySelectorAll('.am-elige span')].some((x) => x.textContent === 'Javi'));
        ok(S.amigos.amigos.length === 3, 'el segundo, le quita');
      }
      ok(errs.length === 0, `${nom}: sin errores de consola`, errs);
      await ctx.close();
    }
    // Un lunes con dos canciones: ni «todos los días» ni «100 % fiel».
    {
      const S = escenario({ recientes: 'vacio' });
      S.amigos = base();
      const uno = { nombre: 'Quevedo', parte: 1 };
      S.amigos.semana = sem([3, 0, 0, 0, 0, 0, 0], { hoy: 0, uno, racha: 12 });
      S.amigos.amigos[0].semana = sem([9, 0, 0, 0, 0, 0, 0], { hoy: 0, uno });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial' });
      await p.waitForSelector('.subir');
      await subir(p, hist().zipAmpliado);
      await esperarHistorial(p);
      // Lucía tiene en su tarjeta a alguien que ya está en tu historial (Billie Eilish) y a un desconocido.
      await p.evaluate(() => { location.hash = '#amigos'; });
      await p.waitForSelector('#am-pct b', { timeout: 15000 });
      await p.waitForSelector('.am-desc');
      ok((await txt(p, '.am-ley')).includes('Hoy va ganando Lucía'), 'lunes: «hoy va ganando», no «todos los días»', await txt(p, '.am-ley'));
      const ds = await p.$$eval('.am-duelos b', (n) => n.map((x) => x.textContent));
      ok(!ds.includes('Más fiel a su nº 1') && ds.includes('Más minutos'), 'lunes: con menos de una hora no se mide quién es más fiel', ds);
      const paraTi = await txt(p, '.am-desc');
      ok(!paraTi.includes('Billie Eilish') && paraTi.includes('Artista amigo 1'), 'para descubrir: nadie que ya esté en tu historial', paraTi);
      ok(errs.length === 0, 'lunes: sin errores de consola', errs);
      await ctx.close();
    }
    // El enlace de otro.
    {
      const S = escenario({ recientes: 'vacio' });
      S.amigos = { ...base(), amigos: [], pendientes: [] };
      const { ctx, p, errs } = await abrir(b, S, { hash: '#amigo/nuevo567' });
      await p.waitForSelector('#am-pedir');
      ok((await txt(p, '.am-invita b')).startsWith('Dani Gómez te ha pasado su enlace') && (await txt(p, '#am-pedir')) === 'AÑADIR A DANI', 'el enlace de otro: de quién es y el botón para añadirle');
      ok((await txt(p, '.am-vacio .aviso b')) === 'Aún no tienes amigos en Escuchas', 'sin amigos, lo dice');
      await captura(p, 'amigos-invitacion-escritorio');
      await p.click('#am-pedir');
      await p.waitForFunction(() => document.querySelector('.am-invita')?.textContent.includes('Petición mandada'));
      ok(S.amigos.peticiones.includes('PUT pedir') && p.url().endsWith('#amigos'), 'pedir: la petición sale y la dirección vuelve a #amigos');
      await p.goto(`${BASE}#amigo/pidio789`);
      await p.waitForSelector('#am-pedir');
      await p.click('#am-pedir');
      await p.waitForFunction(() => document.querySelector('.am-invita')?.textContent.includes('Ya sois amigos'));
      await p.waitForFunction(() => [...document.querySelectorAll('.am-elige span')].some((x) => x.textContent === 'Sara'));
      ok(true, 'si él ya te lo había pedido, sois amigos al momento');
      await p.goto(`${BASE}#amigo/mio23456`);
      await p.waitForFunction(() => document.querySelector('.am-invita')?.textContent.includes('tu propio enlace'));
      ok(true, 'tu propio enlace, lo dice');
      const errsAntes = errs.length;
      await p.goto(`${BASE}#amigo/zzzzzzzz`);
      await p.waitForFunction(() => document.querySelector('.am-invita')?.textContent.includes('ya no vale'));
      ok(true, 'un enlace que no existe, lo dice');
      ok(errs.slice(0, errsAntes).length === 0, 'sin errores de consola (antes del 404 adrede)', errs);
      await ctx.close();
    }
    // Sin nube.
    {
      const S = escenario({ recientes: 'vacio' });
      S.sinAmigos = true;
      const { ctx, p } = await abrir(b, S, { hash: '#amigos' });
      await p.waitForSelector('#am-reintentar');
      ok((await txt(p, '#am-cuerpo .aviso b')) === 'No se puede hablar con la nube', 'sin nube, lo dice y ofrece volver a probar');
      await ctx.close();
    }
  },

  // Compatibilidad: la tarjeta de un amigo en un enlace, comparada con tus tops de 6 meses; y la tuya, para mandarla.
  async compat(b) {
    const nombres = ['Quevedo', 'Bad Bunny', 'Billie Eilish', 'Tame Impala', 'Kendrick Lamar', 'Arctic Monkeys'];
    const amigo = {
      v: 1, n: 'Lucía', g: ['urbano latino', 'pop', 'indie rock'],
      a: [...nombres.map((nm) => [AR[nm].id, nm, AR[nm].genres.includes('urbano latino') ? [0] : AR[nm].genres.includes('pop') ? [1] : [2]]), ['amigo-1', 'Artista amigo 1', [1]]],
      t: [[CANC[0].id, CANC[0].name, CANC[0].artists[0].name], ['amiga-1', 'Canción amiga', 'Artista amigo 1']],
    };
    const codigo = 'z' + zlib.deflateRawSync(Buffer.from(JSON.stringify(amigo))).toString('base64url');
    const S = escenario({ recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: `#compatibilidad/${codigo}`, dsf: 2 });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
    await p.waitForSelector('.compat-hero .fig');
    ok(/^\d{1,3} %$/.test(await txt(p, '.compat-hero .fig')), 'la compatibilidad, en tanto por ciento', await txt(p, '.compat-hero .fig'));
    ok((await txt(p, '.compat-hero .hero-text p')).includes('Tú y Lucía') && (await txt(p, '.compat-hero .hero-text p')).includes('Compartís 3 artistas'), 'con quién y cuántos artistas compartís', await txt(p, '.compat-hero .hero-text p'));
    const comun = await p.$$eval('.compat-comun li', (n) => n.map((li) => `${li.querySelector('b').textContent} · ${li.querySelector('.meta').textContent}`));
    ok(JSON.stringify(comun) === JSON.stringify(['Bad Bunny · Tu nº 1 · Su nº 2', 'Quevedo · Tu nº 4 · Su nº 1', 'Arctic Monkeys · Tu nº 5 · Su nº 6']), 'en común, por puesto de los dos', comun);
    ok((await txt(p, '.compat-puente')).includes(CANC[0].name) && (await txt(p, '.compat-puente')).endsWith('en el top de los dos.'), 'la canción puente', await txt(p, '.compat-puente'));
    const [paraTi, paraEl] = await p.$$eval('.compat-dos ol', (n) => n.map((ol) => [...ol.querySelectorAll('li')].map((li) => li.textContent)));
    ok(JSON.stringify(paraTi) === JSON.stringify(['Billie Eilish', 'Tame Impala', 'Kendrick Lamar', 'Artista amigo 1']), 'de tu amigo, para ti', paraTi);
    ok(JSON.stringify(paraEl) === JSON.stringify(['ROSALÍA', 'C. Tangana', 'Feid', 'KAROL G', 'Daft Punk']), 'tuyo, para tu amigo', paraEl);
    ok((await p.$$eval('.cara-arts li img', (n) => n.length)) === 3, 'cada artista en común, con su foto');
    ok((await txt(p, '.cara-lineup .t1')) === 'Bad Bunny' && (await txt(p, '.cara-h')).includes('Lucía'), 'cara a cara: «Tú × Lucía» y el cartel con los que compartís');
    ok(await p.waitForFunction(() => document.querySelector('.cara-portada img'), null, { timeout: 5000 }).then(() => true, () => false), 'la canción puente, con su portada');
    ok(await p.$$eval('.compat-comun a, .compat-dos a', (n) => n.every((a) => a.href.startsWith('https://open.spotify.com/'))), 'todo enlaza a Spotify');
    ok(cuenta(S, '/me/top/artists?time_range=medium_term') === 1, 'tu tarjeta sale de tus tops de 6 meses, pedidos una vez');
    await captura(p, 'compatibilidad-escritorio', { completa: true });
    // Tu tarjeta: el enlace copiado, abierto, te compara contigo mismo.
    await p.waitForSelector('#copiar:not([disabled])');
    await p.click('#copiar');
    const tuyo = await p.evaluate(() => navigator.clipboard.readText());
    ok(/^.*\/#compatibilidad\/c[A-Za-z0-9_-]{10}$/.test(tuyo) && tuyo.startsWith(ORIGIN), 'copia el enlace corto de tu tarjeta', tuyo);
    await p.fill('#codigo', tuyo);
    await p.click('#pegar button');
    await p.waitForFunction(() => document.querySelector('.compat-hero .fig')?.textContent === '100 %');
    ok((await txt(p, '.compat-hero .hero-text p')).includes('es tu propia tarjeta'), 'con tu propia tarjeta, un 100 % y lo dice');
    // El QR: se lee con un lector de QR (jsQR, si está instalado) y lleva a tu tarjeta corta, que también da un 100 %.
    await p.click('#ver-qr');
    await p.waitForSelector('dialog.qr-dlg[open] svg.qr');
    const version = Number(await p.getAttribute('dialog.qr-dlg svg.qr', 'data-version'));
    ok(version > 0 && version <= 5, 'con el enlace corto, el QR es pequeñito', version);
    ok(version > 0 && version <= 25, 'el QR es de los que la cámara lee bien (versión 25 como mucho)', version);
    let jsqr = null;
    try { jsqr = require.resolve('jsqr/dist/jsQR.js'); } catch { /* sin jsQR, no se lee */ }
    if (jsqr) {
      await p.addScriptTag({ path: jsqr });
      const leido = await p.evaluate(async () => {
        const svg = document.querySelector('dialog.qr-dlg svg.qr'), n = 600;
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
        await img.decode();
        const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), x = c.getContext('2d');
        x.drawImage(img, 0, 0, n, n);
        return window.jsQR(x.getImageData(0, 0, n, n).data, n, n)?.data ?? null;
      });
      ok(leido === tuyo, 'el QR se lee y lleva al mismo enlace corto', leido);
      await captura(p, 'compatibilidad-qr-escritorio');
      await p.click('#qr-cerrar');
      await p.waitForFunction(() => !document.querySelector('dialog.qr-dlg'), null, { timeout: 3000 }).catch(() => {});
      ok(!(await p.$('dialog.qr-dlg')) && (await p.evaluate(() => document.activeElement?.id)) === 'ver-qr', 'CERRAR quita el QR y el foco vuelve a su botón');
      await p.goto(leido);
      await p.waitForFunction(() => document.querySelector('.compat-hero .fig')?.textContent === '100 %');
      ok(true, 'la tarjeta del QR, abierta, te compara contigo mismo: 100 %');
    } else {
      await p.click('#qr-cerrar');
    }
    await p.fill('#codigo', 'esto no es nada');
    await p.click('#pegar button');
    ok((await txt(p, '#pegar-estado')).startsWith('Eso no parece una tarjeta'), 'un código que no vale, lo dice');
    const errsAntes = errs.length; // desde aquí, la nube contesta 404 y 500 adrede: esos los apunta el navegador
    await p.goto(`${BASE}#compatibilidad/cNOEXISTE00`);
    await p.waitForSelector('#resultado .aviso');
    ok((await txt(p, '#resultado .aviso b')) === 'Este enlace no se entiende', 'un enlace corto que la nube no tiene, lo dice');
    // Sin nube: el enlace largo de siempre, que sigue funcionando.
    S.sinTarjetas = true;
    await p.goto(`${BASE}#compatibilidad`);
    await p.waitForSelector('#copiar:not([disabled])');
    await p.click('#copiar');
    const largo = await p.evaluate(() => navigator.clipboard.readText());
    ok(largo.startsWith(`${ORIGIN}/#compatibilidad/z`), 'si la nube falla, se comparte el enlace largo', largo.slice(0, 60));
    await p.goto(largo);
    await p.waitForFunction(() => document.querySelector('.compat-hero .fig')?.textContent === '100 %');
    ok(true, 'y el enlace largo sigue abriéndose');
    S.sinTarjetas = false;
    await p.goto(`${BASE}#compatibilidad/zroto`);
    await p.waitForSelector('#resultado .aviso');
    ok((await txt(p, '#resultado .aviso b')) === 'Este enlace no se entiende', 'un enlace cortado, lo dice');
    await p.goto(`${BASE}#inicio`);
    await p.waitForSelector('.compat-entrada a');
    ok((await p.$eval('.compat-entrada a', (a) => a.getAttribute('href'))) === '#compatibilidad', 'desde Inicio se llega a la compatibilidad');
    ok(errs.length === errsAntes || errs.slice(errsAntes).every((e) => /Failed to load resource.*(404|500)/.test(e)), 'sin errores de consola (salvo los fallos de la nube a propósito)', errs);
    errs.length = errsAntes;
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async historialSoltar(b) {
    const h = hist();
    const S = escenario({ recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial' });
    await p.waitForSelector('.subir');
    const dt = await p.evaluateHandle(([nombre, texto]) => {
      const d = new DataTransfer();
      d.items.add(new File([texto], nombre, { type: 'application/json' }));
      return d;
    }, ['StreamingHistory_music_0.json', fs.readFileSync(h.jsonCuenta, 'utf8')]);
    await p.dispatchEvent('#soltar', 'dragover', { dataTransfer: dt });
    ok(await p.$eval('#soltar', (n) => n.classList.contains('encima')), 'al arrastrar un fichero encima, la zona se marca');
    await p.dispatchEvent('#soltar', 'dragleave', { dataTransfer: dt });
    ok(!(await p.$eval('#soltar', (n) => n.classList.contains('encima'))), 'y se desmarca al salir');
    await p.dispatchEvent('h1', 'dragover', { dataTransfer: dt });
    ok(!(await p.$eval('#soltar', (n) => n.classList.contains('encima'))), 'arrastrando por otro sitio de la pestaña no se marca');
    await p.dispatchEvent('h1', 'drop', { dataTransfer: dt });
    await esperarHistorial(p);
    const listo = await txt(p, '#estado');
    ok(listo.startsWith(`Listo: ${n$(h.cue.length)} escuchas, del `), 'soltarlo en cualquier sitio de la pestaña lo sube', listo);
    await p.evaluate(() => { document.querySelector('#estado').innerHTML = ''; });
    await p.dispatchEvent('#stats', 'drop', { dataTransfer: dt });
    await esperarEstado(p);
    ok((await txt(p, '#estado')).startsWith('No había nada nuevo'), 'y también con el historial ya subido');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // Pulido de diciembre: el bloque amarillo solo en Inicio, la cabecera ligera con su rótulo en las demás, la letra
  // de texto (Inter, la misma en todos los sistemas), «Ver los N» igual que el top de Artistas y la barra de la
  // canción que se pliega al bajar en el móvil.
  async pulido(b) {
    const S = escenario({ cincuenta: true });
    const { ctx, p, errs } = await abrir(b, S, { dsf: 1 });
    await esperarInicio(p);
    ok(!(await p.$eval('#hero', (h) => h.classList.contains('hero-ligero'))) && !(await p.$('#hero .hero-eti')), 'inicio: el bloque grande, sin rótulo');
    const fuente = await p.evaluate(() => getComputedStyle(document.body).fontFamily);
    ok(fuente.startsWith("\"Inter Variable\"") || fuente.startsWith('Inter Variable'), 'el texto, en Inter', fuente);
    ok(await p.evaluate(() => document.fonts.check("16px 'Inter Variable'")), 'Inter, cargada');
    const verArt = await txt(p, '#ver-art');
    await p.click('header nav a[data-tab="artistas"]');
    await p.waitForSelector('#hero .hero-eti');
    await p.waitForFunction(() => /^Top \d+/.test(document.querySelector('#sub')?.textContent ?? ''));
    const n = (await txt(p, '#sub')).match(/^Top (\d+)/)[1];
    await p.waitForSelector('#hero:not([aria-busy]) .hero-eti');
    ok(verArt === `Ver los ${n}`, '«Ver los N» de Inicio, el mismo número que el top de Artistas', [verArt, n]);
    const cab = await p.$eval('#hero', (h) => [h.classList.contains('hero-ligero'), getComputedStyle(h).backgroundColor, h.querySelector('.hero-eti').textContent.trim()]);
    const papel = await p.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--paper)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    ok(cab[0] && cab[1] !== papel && /El que más sube|Tu nº 1/.test(cab[2]), 'artistas: cabecera ligera, sin el amarillo, y dice qué es', [cab, papel]);
    for (const [t, eti] of [['canciones', 'Tu canción nº 1'], ['biblioteca', 'Tu primer me gusta']]) {
      await p.click(`header nav a[data-tab="${t}"]`);
      await p.waitForFunction((e) => document.querySelector('#hero .hero-eti')?.textContent.trim() === e, eti, { timeout: 8000 }).catch(() => {});
      ok((await txt(p, '#hero .hero-eti')) === eti && await p.$eval('#hero', (h) => h.classList.contains('hero-ligero')), `${t}: su rótulo, «${eti}»`, await txt(p, '#hero .hero-eti'));
    }
    // Tamaños de letra: los de la escala (y los nombres gigantes, que se ajustan a su hueco).
    await p.click('header nav a[data-tab="inicio"]');
    await esperarInicio(p);
    const tam = await p.evaluate(() => [...new Set([...document.querySelectorAll('#vista *, header *')].filter((e) => e.getClientRects().length && [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) && !e.closest('[data-fit], .tiles .nm, svg')).map((e) => getComputedStyle(e).fontSize))].sort((a, b) => parseFloat(a) - parseFloat(b)));
    ok(tam.length <= 7, 'inicio: siete tamaños de letra como mucho', tam);
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
    // En el móvil, la barra de la canción se pliega al bajar y vuelve al subir.
    const m = await abrir(b, escenario(), { hash: '#artistas', w: 390, h: 844, movil: true });
    await m.p.waitForSelector('#hero .hero-eti');
    await m.p.waitForSelector('[data-np="bar"] .np-bar');
    const barra = () => m.p.$eval('[data-np="bar"]', (el) => [document.documentElement.classList.contains('np-plegada'), getComputedStyle(el).opacity]);
    ok(!(await barra())[0], 'móvil: la barra de la canción, a la vista al entrar');
    await m.p.mouse.wheel(0, 900);
    await m.p.waitForTimeout(500);
    const abajo = await barra();
    ok(abajo[0] && abajo[1] === '0', 'móvil: al bajar, la barra de la canción se pliega', abajo);
    await m.p.mouse.wheel(0, -200);
    await m.p.waitForTimeout(500);
    const arriba = await barra();
    ok(!arriba[0] && arriba[1] === '1', 'móvil: al subir, vuelve', arriba);
    ok(excepciones(m.errs).length === 0, 'móvil: sin excepciones', m.errs);
    await m.ctx.close();
  },

  // Las pestañas de dentro de cada página, en el móvil (la Biblioteca y el Historial se prueban en los suyos).
  async pestanasMovil(b) {
    const paginas = [
      ['', 'cartel|canciones|nuevos|compat', { canciones: '#tracks', compat: '.compat-entrada' }],
      ['#artistas', 'cartel|contadas|comparar|olvidados|siempre|generos|semanas', { generos: '#generos', semanas: '#evo' }],
      ['#canciones', 'setlist|contadas|olvidadas|repetidos|cifras|epocas', { cifras: '#cifras', epocas: '#dec' }],
      ['#recientes', 'dias|horas|quien', { horas: '#horas', quien: '#quien' }],
    ];
    for (const [hash, tabs, ver] of paginas) {
      const nom = (hash || '#inicio').slice(1);
      const S = escenario();
      const { ctx, p, errs } = await abrir(b, S, { hash, w: 390, h: 844, movil: true, dsf: 2, reloj: AHORA_FIJO });
      if (!hash) await esperarInicio(p); else await esperarBiblioteca(p);
      const ts = await p.$$eval('#pestanas button:not([hidden])', (n) => n.map((x) => x.dataset.pestIr));
      ok(ts.join('|') === tabs, `${nom}: sus pestañas`, ts);
      const arriba = await p.$eval('#pestanas', (el) => el.getBoundingClientRect().bottom);
      ok(arriba < 844 - 140, `${nom}: las pestañas se ven sin bajar`, arriba);
      // Si no caben, el borde derecho se desvanece (se puede deslizar); al llegar al final, el izquierdo.
      const cabe = await p.$eval('#pestanas', (el) => el.scrollWidth <= el.clientWidth + 2);
      const borde = await p.$eval('#pestanas', (el) => [el.classList.contains('sigue-izq'), el.classList.contains('sigue-der')]);
      ok(cabe ? !borde[0] && !borde[1] : !borde[0] && borde[1], `${nom}: degradado solo si la barra sigue`, [cabe, borde]);
      if (!hash) {
        await p.$eval('#pestanas', (el) => { el.scrollLeft = el.scrollWidth; });
        await p.waitForTimeout(100);
        const fin = await p.$eval('#pestanas', (el) => [el.classList.contains('sigue-izq'), el.classList.contains('sigue-der')]);
        ok(fin[0] && !fin[1], `${nom}: al final de la barra, el degradado pasa a la izquierda`, fin);
        await p.$eval('#pestanas', (el) => { el.scrollLeft = 0; });
      }
      if (hash === '#recientes') {
        ok(await p.$eval('details.explica.plegada', (d) => !d.open && d.getBoundingClientRect().height < 50), 'recientes: «De dónde sale esto», plegado en una línea');
        await p.click('details.explica.plegada summary');
        ok(await p.isVisible('details.explica.plegada li'), 'recientes: al tocarlo, se abre');
        await p.click('details.explica.plegada summary');
      }
      await captura(p, `pestanas-${nom}-movil`);
      for (const [k, sel] of Object.entries(ver)) {
        ok(await p.isHidden(sel), `${nom}: «${k}» no se ve antes de tocarla`);
        await p.click(`#pestanas [data-pest-ir="${k}"]`);
        ok(await p.isVisible(sel) && (await p.$eval('#pestanas [aria-pressed="true"]', (x) => x.dataset.pestIr)) === k, `${nom}: al tocar «${k}», se ve`);
        const d = await desborde(p);
        ok(d.scroll <= 0 && !d.fuera.length, `${nom}: sin desborde en «${k}»`, d);
      }
      // En el escritorio: Inicio y Recientes, sin pestañas y todo a la vista; Artistas y Canciones (largas), con ellas.
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.waitForTimeout(100);
      if (['#artistas', '#canciones'].includes(hash)) ok(await p.isVisible('#pestanas') && (await p.$$eval('.pest-fuera', (n) => n.filter((x) => getComputedStyle(x).display === 'none').length)) > 0, `${nom}: en el escritorio, también con pestañas`);
      else ok(await p.isHidden('#pestanas') && (await p.$$eval('.pest-fuera', (n) => n.filter((x) => getComputedStyle(x).display === 'none').length)) === 0, `${nom}: en el escritorio, todo a la vista`);
      ok(errs.length === 0, `${nom}: sin errores de consola`, errs);
      await ctx.close();
    }
  },

  /** Lo que necesita años de datos: un día del calendario, la ficha de un artista, tus etapas y los abandonados. */
  async historialIdeas(b) {
    const h = hist();
    for (const movil of [false, true]) {
      const nom = movil ? 'móvil' : 'escritorio', cap = movil ? 'movil' : 'escritorio';
      const S = escenario({ ahora: 'nada', recientes: 'vacio' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', reloj: AHORA_FIJO, dsf: 2, ...(movil ? { w: 390, h: 844, movil: true } : {}) });
      await p.waitForSelector('.subir');
      await subir(p, h.zipAmpliado);
      await esperarHistorial(p);
      const pest = (k) => p.click(`#pestanas [data-pest-ir="${k}"]`);
      const sinDesborde = async (que) => { const d = await desborde(p); ok(d.scroll <= 0 && !d.fuera.length, `${nom}: ${que}, sin desborde`, d); };
      const nMin = (t) => Number(/([\d.]+) min/.exec(t)?.[1].replace(/\./g, ''));

      // La ficha: desde el buscador, sin tilde, contra lo calculado aparte.
      const de = 'ROSALÍA', suyas = h.amp.filter((x) => x.c.artista === de), puestas = suyas.filter((x) => x.ms >= 30000);
      await pest('artistas');
      await p.fill('#busca-art', 'rosalia');
      ok((await txt(p, '#busca-art-l li:first-child span')) === de, `${nom}: el buscador encuentra a ROSALÍA sin tilde`);
      await captura(p, `ideas-buscador-${cap}`);
      await p.press('#busca-art', 'Enter');
      await p.waitForSelector('.ficha-dlg[open]');
      const total = suyas.reduce((s, x) => s + x.ms, 0) / 60000;
      const porArtista = new Map();
      for (const x of h.amp) porArtista.set(x.c.artista, (porArtista.get(x.c.artista) ?? 0) + x.ms);
      const puesto = 1 + [...porArtista.values()].filter((v) => v > porArtista.get(de)).length;
      const cab = await txt(p, '.ficha-dlg header p');
      ok(cab === `Tu nº ${puesto} de siempre: ${n$(total)} min y ${n$(puestas.length)} reproducciones.`, `${nom}: ficha: puesto, minutos y reproducciones`, cab);
      const datos = await p.$$eval('.ficha-datos dd', (n) => n.map((x) => [x.querySelector('b').textContent, x.querySelector('span').textContent]));
      const p0 = puestas[0], pn = puestas[puestas.length - 1];
      ok(datos[0][0] === fechaM(p0.t - p0.ms) && datos[0][1] === `${p0.c.nombre}, a las ${horaM(p0.t - p0.ms)}`, `${nom}: ficha: la primera escucha`, datos[0]);
      ok(datos[2][0] === fechaM(pn.t - pn.ms) && datos[2][1] === pn.c.nombre, `${nom}: ficha: la última`, datos[2]);
      const mes = new Map(), anio = new Map();
      for (const x of suyas) { const f = HIST.madrid(x.t), k = f.y * 12 + f.m; mes.set(k, (mes.get(k) ?? 0) + x.ms); anio.set(f.y, (anio.get(f.y) ?? 0) + x.ms); }
      const [mk, mv] = [...mes].sort((x, y) => y[1] - x[1])[0];
      ok(datos[1][0].toLowerCase() === `${MESES_ES[mk % 12]} de ${Math.floor(mk / 12)}` && datos[1][1].startsWith(`${n$(mv / 60000)} min, `), `${nom}: ficha: su mejor mes`, datos[1]);
      const tab = await p.$$eval('.ficha-dlg .tabla tbody tr', (n) => n.map((tr) => [...tr.children].slice(0, 2).map((x) => x.textContent).join(':')));
      ok(tab.join() === [...anio].sort((x, y) => x[0] - y[0]).map(([k, v]) => `${k}:${n$(v / 60000)}`).join(), `${nom}: ficha: los minutos de cada año`, tab);
      await p.waitForSelector('.ficha-dlg header img');
      await cargarImagenes(p);
      ok(await p.$eval('.ficha-dlg', (d) => d.scrollWidth <= d.clientWidth), `${nom}: ficha: sin desborde`);
      await captura(p, `ideas-ficha-${cap}`);
      await p.keyboard.press('Escape');
      await p.waitForSelector('.ficha-dlg', { state: 'detached' });
      ok(await p.evaluate(() => document.activeElement?.id === 'busca-art'), `${nom}: Escape la cierra y el foco vuelve`);
      await p.fill('#busca-art', 'zzzz');
      ok((await txt(p, '#busca-art-l')).trim() === 'No hay nadie con ese nombre en tu historial.', `${nom}: sin resultados lo dice`);
      await p.fill('#busca-art', '');
      const primero = await p.getAttribute('#t1 li:first-child a', 'title');
      await p.click('#t1 li:first-child a');
      ok((await txt(p, '#ficha-h')) === primero && ctx.pages().length === 1, `${nom}: pulsar una foto del cartel abre su ficha, no Spotify`, primero);
      await p.click('.ficha-x');

      // Un día: el del 14 de febrero de 2024, elegido por fecha estando en «Todo»: trae el calendario de 2024.
      await pest('cuando');
      ok(await p.isDisabled('#dia-despues') && await p.isEnabled('#dia-antes'), `${nom}: sin día elegido, solo se puede ir hacia atrás`);
      const comprobarDia = async (clave, que) => {
        const del = h.amp.filter((x) => { const f = HIST.madrid(x.t); return Date.UTC(f.y, f.m, f.d) / 864e5 === clave; });
        const bien = del.filter((x) => x.ms >= 30000), res = await txt(p, '.dia-res');
        ok(nMin(res) === Math.round(del.reduce((s, x) => s + x.ms, 0) / 60000) && res.includes(` y ${bien.length} reproducci`), `${nom}: ${que}: minutos y reproducciones`, [res, bien.length]);
        const filas = bien.filter((x, i) => !i || bien[i - 1].c !== x.c).map((x) => `${horaM(x.t - x.ms)} ${x.c.nombre} ${x.c.artista}`);
        const ve = await p.$$eval('#dia-l li', (n) => n.map((li) => `${li.querySelector('.t').textContent} ${li.querySelector('a').textContent} ${li.querySelector('.por').textContent}`));
        ok(ve.join('|') === filas.join('|'), `${nom}: ${que}: qué sonó, en orden y con su hora`, [ve, filas]);
        ok((await p.$$('#dia-l li:not([hidden])')).length === Math.min(12, filas.length), `${nom}: ${que}: como mucho 12 a la vista`);
      };
      await p.fill('#dia-fecha', '2024-02-14');
      await p.dispatchEvent('#dia-fecha', 'change');
      ok((await txt(p, '#cal-h')) === 'Tu 2024, día a día' && (await txt(p, '.dia h3')) === 'Miércoles, 14 de febrero de 2024', `${nom}: por fecha, en su calendario`, await txt(p, '.dia h3'));
      const d14 = Date.UTC(2024, 1, 14) / 864e5;
      ok((await p.$$eval('#cal .sel', (n) => n.map((x) => x.dataset.d).join())) === String(d14), `${nom}: marcado en el calendario`);
      await comprobarDia(d14, '14 de febrero');
      await p.click(`#cal [data-d="${d14 + 6}"]`);
      ok((await txt(p, '.dia h3')) === 'Martes, 20 de febrero de 2024' && (await p.inputValue('#dia-fecha')) === '2024-02-20', `${nom}: pulsando un cuadro`);
      await comprobarDia(d14 + 6, 'pulsado');
      await p.click('#dia-despues');
      ok((await txt(p, '.dia h3')) === 'Miércoles, 21 de febrero de 2024', `${nom}: el día siguiente con música`);
      await p.$eval('#cal-card', (n) => n.scrollIntoView());
      await captura(p, `ideas-dia-${cap}`);
      await sinDesborde('el día');

      // Etapas y abandonados.
      await pest('etapas');
      const et = await p.$$eval('#etapas li', (n) => n.map((li) => [li.querySelector('.cuando').textContent, li.querySelector('b').textContent, li.querySelector('div > span:last-child').textContent]));
      console.log('   etapas', JSON.stringify(et));
      ok(et.length >= 2 && / – ahora · /.test(et[0][0]) && et[et.length - 1][0].startsWith('Mar 2019'), `${nom}: las etapas, de ahora al primer mes`, et);
      ok(et.every((x, i) => !i || x[1] !== et[i - 1][1]), `${nom}: dos etapas seguidas nunca son del mismo`, et);
      const idos = await p.$$eval('#aband li', (n) => n.map((li) => [li.querySelector('b').textContent, li.querySelector('div > span:last-child').textContent]));
      console.log('   abandonados', JSON.stringify(idos.slice(0, 4)));
      const fin = h.amp[h.amp.length - 1].t;
      const espera = [...porArtista].filter(([a, ms]) => {
        const x = h.amp.filter((y) => y.c.artista === a && y.ms >= 30000);
        return ms >= 3600e3 && x.length >= 15 && fin - x[x.length - 1].t > 180 * 864e5;
      }).sort((x, y) => y[1] - x[1]).map(([a]) => a);
      ok(idos.map((x) => x[0]).join() === espera.slice(0, 30).join(), `${nom}: los abandonados, por minutos`, [idos.map((x) => x[0]), espera]);
      await p.waitForTimeout(400);
      await cargarImagenes(p);
      await captura(p, `ideas-etapas-${cap}`, { completa: true });
      await sinDesborde('las etapas');
      await p.click('#etapas li:first-child .abre-ficha');
      ok((await txt(p, '#ficha-h')) === et[0][1], `${nom}: desde una etapa se abre su ficha`);
      await p.click('.ficha-x');
      ok(excepciones(errs).length === 0, `${nom}: sin excepciones`, errs);
      await ctx.close();
    }
  },

  async historialMovil(b) {
    const h = hist();
    const S = escenario({ recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', w: 390, h: 844, movil: true, dsf: 2, paleta: 'noche' });
    await p.waitForSelector('.subir');
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    // En el móvil, en pestañas: al entrar, «Resumen»; el mapa de calor, en «Cuándo».
    const tabsH = await p.$$eval('#pestanas button:not([hidden])', (n) => n.map((x) => x.dataset.pestIr));
    ok(tabsH.join('|') === 'resumen|artistas|etapas|canciones|comparar|cuando|como|logros|podcast', 'móvil: el historial, en pestañas', tabsH);
    ok(await p.$eval('details.explica.plegada', (d) => !d.open && d.getBoundingClientRect().height < 50), 'móvil: «De dónde sale», plegado en una línea');
    ok(await p.isVisible('#hero') && await p.isVisible('#stats') && await p.isHidden('#logros-card') && await p.isHidden('#cartel'), 'móvil: al entrar, «Resumen»: los minutos y las cifras');
    // Sin pódcast (lo normal), su pestaña se esconde; y con una pestaña escondida, antes se repintaba en bucle.
    await p.evaluate(() => { document.querySelector('#pod-card').hidden = true; });
    await p.waitForTimeout(100);
    ok(await p.isHidden('#pestanas [data-pest-ir="podcast"]'), 'móvil: sin pódcast, sin su pestaña');
    // Quieto: nada se repinta solo (antes un bucle en cada fotograma bloqueaba la barra y las pestañas de abajo).
    const cambios = await p.evaluate(() => new Promise((r) => {
      let n = 0;
      const quien = {}; window.__quien = quien; const mo = new MutationObserver((ms) => { for (const m of ms) { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement; const k = (t.closest('[id]')?.id || t.tagName) + ':' + m.type + ':' + (m.attributeName || ''); quien[k] = (quien[k] || 0) + 1; if (!t.closest('[data-np]')) n++; } });
      mo.observe(document.body, { attributes: true, childList: true, subtree: true });
      setTimeout(() => { mo.disconnect(); r(n); }, 1200);
    }));
    ok(cambios < 20, 'móvil: el historial, quieto, no se repinta solo', [cambios, await p.evaluate(() => window.__quien)]);
    const desliza = await p.evaluate(async () => {
      const bar = document.querySelector('#pestanas');
      bar.scrollLeft = bar.scrollWidth;
      await new Promise((r) => setTimeout(r, 400));
      return bar.scrollLeft;
    });
    ok(desliza > 50, 'móvil: la barra de pestañas se desliza y se queda donde la dejas', desliza);
    await p.click('#pestanas [data-pest-ir="cuando"]');
    await p.waitForSelector('#calor svg');
    const svg = await p.$eval('#calor svg', (s) => { const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    ok(svg[1] > svg[0] && (await p.$$('#calor g.cell')).length === 168, 'móvil: el mapa de calor, girado (las horas hacia abajo)', svg);
    const filas = await p.$$eval('#anios button', (n) => new Set(n.map((x) => Math.round(x.getBoundingClientRect().top))).size);
    ok(filas === 2 && await p.$eval('#anios', (n) => n.scrollWidth <= n.clientWidth), 'móvil: los años se ven todos, en dos filas', filas);
    await p.click('#pestanas [data-pest-ir="como"]');
    ok(await p.isVisible('#facts') && await p.isHidden('#cartel'), 'móvil: «Cómo escuchas» enseña sus tarjetas y no las demás');
    await captura(p, 'historial-movil-como');
    await p.click('#pestanas [data-pest-ir="artistas"]');
    ok(await p.$$eval('#facts .sin-foto, #facts img', (n) => n.every((x) => getComputedStyle(x).display !== 'inline')), 'móvil: las fotos de las curiosidades, en su sitio');
    await p.click('#ver-art');
    ok(await p.$eval('#art-100', (n) => getComputedStyle(n).gridTemplateColumns.split(' ').length === 1), 'móvil: la lista de los 100, en una columna');
    let d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'móvil: sin desborde con la lista abierta', d);
    await p.click('#ver-art');
    d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'móvil: sin desborde', d);
    await captura(p, 'historial-movil-noche', { completa: true });
    await p.click('.bottom-tabs a[data-tab="inicio"]');
    await p.waitForSelector('#vista h1');
    ok((await p.evaluate(() => location.hash)) !== '#historial' && await p.isVisible('#hero'), 'móvil: desde el historial, la barra de abajo lleva a otra pestaña');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  // La cuarta revisión (21-dic): enlaces a pestañas que tardan, pestañas a la vista, cartel sin cortar y zonas de toque.
  async historialRevision4(b) {
    const h = hist();
    for (const [w, alto, movil, nom] of [[390, 844, true, 'movil'], [737, 900, false, '737'], [1440, 900, false, 'escritorio']]) {
      const S = escenario({ recientes: 'vacio' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', w, h: alto, movil, dsf: 2 });
      await p.waitForSelector('.subir');
      await subir(p, h.zipAmpliado);
      await esperarHistorial(p);
      const y = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { anios: r('#anios').bottom, pest: r('#pestanas').top, hero: r('#hero').top, wr: r('#wr-card').top, stats: r('#stats').bottom }; });
      ok(y.pest - y.anios < 30 && y.pest < alto && y.hero > y.pest && y.wr > y.stats, `${nom}: las pestañas, justo debajo de los años, y el Wrapped al final`, y);
      await captura(p, `rev4-resumen-${nom}`, { completa: true });
      const ejes = await p.$$eval('#hero .xl', (n) => n.map((t) => t.textContent)), cifrasG = await p.$$eval('#hero .vl', (n) => n.length);
      ok(ejes.every((t) => /^’\d\d$/.test(t)) && cifrasG === 1, `${nom}: años en corto y solo el máximo con su cifra`, [ejes, cifrasG]);
      if (!movil) {
        const b9 = await p.$eval('#pestanas', (el) => { const d = el.getBoundingClientRect(); return [...el.querySelectorAll('button:not([hidden])')].every((x) => { const r = x.getBoundingClientRect(); return r.left >= d.left - 1 && r.right <= d.right + 1; }) && el.scrollWidth <= el.clientWidth + 2; });
        ok(b9, `${nom}: todas las pestañas caben, también Pódcast`);
      }
      await pest(p, 'artistas');
      // Con minutos de cinco cifras (los de Fende: 18.490).
      const corta = await p.$$eval('#t2 .by', (n) => { n[0].textContent = '18.490'; return n.map((x) => [x.textContent, x.scrollWidth > x.clientWidth + 1]); });
      ok(corta.length === 6 && corta.every(([t, c]) => !c && !/min/.test(t)), `${nom}: los minutos del 4 al 9, sin cortar`, corta);
      await captura(p, `rev4-artistas-${nom}`);
      await pest(p, 'como');
      const bar = await p.$$eval('#como-dos .hb li', (n) => n.map((li) => [li.querySelector('.bar').getBoundingClientRect().width / li.getBoundingClientRect().width, parseInt(li.querySelector('.val').textContent, 10)]));
      ok(bar.length && bar.every(([r, v]) => Math.abs(r - v / 100) < 0.2), `${nom}: las barras de «Cómo» ocupan su porcentaje`, bar);
      await captura(p, `rev4-como-${nom}`);
      if (movil) {
        await pest(p, 'cuando');
        const bajos = await p.$$eval('#cmp-seg button, details.tabla summary, #pestanas button, #anios button', (n) => n.filter((x) => x.getClientRects().length && x.getBoundingClientRect().height < 44).map((x) => x.textContent));
        await pest(p, 'comparar');
        const seg = await p.$$eval('#cmp-seg button', (n) => n.map((x) => x.getBoundingClientRect().height));
        ok(!bajos.length && seg.every((x) => x >= 44), `${nom}: lo que se toca mide 44 px o más`, [bajos, seg]);
        await captura(p, `rev4-comparar-${nom}`);
      }
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `${nom}: sin desborde`, d);
      // Abrir la app con el enlace a una pestaña cuyas piezas llegan después de pintar.
      await p.goto('about:blank');
      await p.goto(`${BASE}#historial/podcast`);
      await p.waitForSelector('#pod-card:not([hidden])', { state: 'attached' });
      await p.waitForTimeout(300);
      ok(await p.isVisible('#pod-card') && await p.isHidden('#cartel'), `${nom}: #historial/podcast abre Pódcast`);
      ok(errs.length === 0, `${nom}: sin errores de consola`, errs);
      await ctx.close();
    }
  },

  async historialSinCuenta(b) {
    // Sin entrar con Spotify: el Historial solo con el zip, con las portadas de las canciones por el oEmbed.
    const h = hist();
    const S = escenario({ recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2, sesion: false });
    await p.waitForSelector('.subir');
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    const e = HIST.esperado(HIST.plano(h.amp), h.ampPods);
    ok((await txt(p, '#hero .fig')) === n$(e.min), 'sin cuenta, las cifras salen igual');
    ok(S.api.length === 0, 'ni una petición a la API de Spotify', S.api.map((x) => x.p).slice(0, 5));
    const conPortada = new Set(CANC.map((t) => t.name));
    const him = await p.$$eval('#himnos li', (n) => n.map((li) => ({ nm: li.querySelector('b a').textContent, img: li.querySelector('img')?.src ?? '', sin: !!li.querySelector('.sin-foto'), url: li.querySelector('b a').href })));
    ok(him.length === 5 && him.every((x) => (conPortada.has(x.nm) ? x.img.startsWith('https://i.scdn.co/') : x.sin) && x.url.startsWith('https://open.spotify.com/track/')),
      'los himnos, con la portada del oEmbed (o el hueco si no la tiene) y su enlace', him);
    const tiles = await p.$$eval('#t1 li, #t2 li', (n) => n.map((li) => !!li.querySelector('.sin-foto')));
    ok(tiles.length === 9 && tiles.every(Boolean), 'los artistas, sin foto: el oEmbed no da la suya y no se pone otra');
    ok(await p.$eval('#edad-card', (n) => n.hidden), 'sin cuenta, la edad de tu música no sale (el oEmbed no da el año)');
    ok(S.oembeds > 0 && S.fuera.length === 0, 'las portadas salen del oEmbed y nada más sale fuera', [S.oembeds, S.fuera.slice(0, 3)]);
    await captura(p, 'historial-sin-cuenta-escritorio');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async historialSinApi(b) {
    const h = hist();
    const S = escenario({ ahora: 'nada', fichas: 'cuota', recientes: 'vacio', oembed: 'nada' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', dsf: 2, paleta: 'noche' });
    await p.waitForSelector('.subir');
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    const e = HIST.esperado(HIST.plano(h.amp), h.ampPods);
    ok((await txt(p, '#hero .fig')) === n$(e.min) && (await p.$$('#facts li')).length === 5 + (e.talDia ? 1 : 0), 'sin Spotify, las cifras y las curiosidades salen igual');
    const tiles = await p.$$eval('#t1 li, #t2 li', (n) => n.map((li) => [!!li.querySelector('.sin-foto'), li.querySelector('a').href]));
    ok(tiles.length === 9 && tiles.every(([s, u]) => s && u.startsWith('https://open.spotify.com/search/')), 'el cartel, con el hueco sin foto y enlazando a la búsqueda en Spotify', tiles.slice(0, 2));
    const him = await p.$$eval('#himnos li', (n) => n.map((li) => [!!li.querySelector('.sin-foto'), li.querySelector('b a').href]));
    ok(him.length === 5 && him.every(([s, u]) => s && u.startsWith('https://open.spotify.com/track/')), 'los himnos, sin portada pero enlazados a su canción', him);
    const huecos = await p.$$eval('#facts .sin-foto', (n) => n.map((x) => {
      const r = x.getBoundingClientRect(), i = x.querySelector('svg').getBoundingClientRect();
      return [getComputedStyle(x).display, Math.round(i.left + i.width / 2 - (r.left + r.width / 2)), Math.round(i.top + i.height / 2 - (r.top + r.height / 2))];
    }));
    ok(huecos.length === 3 + (e.talDia ? 1 : 0) && huecos.every(([d, x, y]) => d === 'grid' && Math.abs(x) <= 1 && Math.abs(y) <= 1), 'en las curiosidades, el icono del hueco sin foto va centrado', huecos);
    ok(await p.$eval('#edad-card', (n) => n.hidden), 'con la cuota agotada, la edad de tu música no sale');
    const pedidas = S.api.filter((x) => x.p.startsWith('/tracks/') || x.p === '/search' || x.p.startsWith('/artists/')).map((x) => x.p + x.q);
    ok(pedidas.length > 0 && new Set(pedidas).size === pedidas.length, 'la cuota agotada no se reintenta', pedidas.length);
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await captura(p, 'historial-sin-fotos-noche-escritorio', { completa: true });
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async biblioteca(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO, dsf: 2 });
    await esperarBiblioteca(p);
    const mg = meGustaSim(230), primero = mg[229], ts = mg.map((x) => x.track);
    ok((await txt(p, 'h1')) === 'Tu biblioteca' && (await p.title()) === 'Biblioteca · Escuchas', 'titular y título de la pestaña', await p.title());
    ok((await p.getAttribute('header nav a[data-tab="biblioteca"]', 'aria-current')) === 'page', 'pestaña Biblioteca marcada');
    ok(await p.isVisible('#pestanas') && await p.isHidden('#stats') && await p.isHidden('#pls') && await p.isVisible('#pest-sig'), 'en el escritorio también hay pestañas: un apartado cada vez');
    const st = await p.$$eval('#stats .stat', (n) => n.map((x) => [x.querySelector('.l').textContent, x.querySelector('.v').textContent, x.querySelector('.n').textContent]));
    ok(JSON.stringify(st) === JSON.stringify([['Me gusta', '230', `desde ${anioMadrid(Date.parse(primero.added_at))}`], ['Playlists', '16', '10 tuyas'], ['Artistas que sigues', '22', ''], ['Álbumes guardados', '20', '']]), 'las cuatro cifras', st);
    // Tu primer me gusta
    ok((await txt(p, '#hero .nm')) === 'I Wanna Be Yours' && (await p.getAttribute('#hero .nm', 'href')) === CANC[6].external_urls.spotify, 'tu primer me gusta, enlazado a la canción', await txt(p, '#hero .nm'));
    const heroP = await txt(p, '#hero p');
    ok(heroP === `Tu primer me gusta. De Arctic Monkeys. Lo guardaste el ${fechaLarga(Date.parse(primero.added_at))}; desde entonces, 229 canciones más.`, 'cuándo lo guardaste y cuántas después', heroP);
    ok((await p.getAttribute('#hero img', 'src')).includes(path.basename(D.tracks[6].cover)), 'con su portada grande', await p.getAttribute('#hero img', 'src'));
    const pedidasMg = S.api.filter((e) => e.p === '/me/tracks').map((e) => new URLSearchParams(e.q).get('offset'));
    ok(pedidasMg.length === 6 && pedidasMg.filter((o) => o === '0').length === 1 && pedidasMg.includes('229') && ['50', '100', '150', '200'].every((o) => pedidasMg.includes(o)), 'me gusta: la primera página una vez, el primero de todos y el resto de 50 en 50', pedidasMg);
    // Lo último que has guardado
    const ult = await p.$$eval('#mg-ult li', (n) => n.map((x) => [x.querySelector('b').textContent, x.querySelector('.d').textContent]));
    ok(ult.map((x) => x[0]).join('|') === 'DtMF|Columbia|La Perla|Mala Mujer|Si Antes Te Hubiera Conocido', 'lo último que has guardado, del más nuevo al más viejo', ult);
    ok(ult.map((x) => x[1]).join('|') === 'hace 2 h|hace 15 h|ayer|hace 3 días|hace 4 días', 'con cuándo lo guardaste', ult.map((x) => x[1]));
    // Playlists
    const pls = await p.$$eval('#pls-1 li', (n) => n.map((x) => [x.querySelector('.nm').textContent, [...x.querySelectorAll('.by')].map((y) => y.textContent).join(' · '), x.querySelector('a').getAttribute('href'), x.querySelector('a').target]));
    ok(pls.length === 12 && pls.map((x) => x[0]).join('|') === PLAYLISTS.slice(0, 12).map((x) => x.name).join('|'), 'las 12 primeras playlists, en el orden de tu biblioteca', pls.map((x) => x[0]));
    ok(pls[0][1] === '45 canciones · Tuya' && pls[1][1] === '50 canciones · De Spotify' && pls[4][1] === '0 canciones · Tuya' && pls[6][1] === 'De Spotify' && pls[9][1] === `27 canciones · De ${SIN_NOMBRE.id}` && pls[3][1] === '33 canciones · Colaboras · de Lucía', 'bajo cada una, cuántas canciones y de quién', pls.map((x) => x[1]));
    ok(pls.every((x) => x[2] === `#biblioteca/${PLAYLISTS.find((y) => y.name === x[0]).id}` && !x[3]), 'cada una abre su página aquí mismo', pls.slice(0, 2));
    ok((await txt(p, '#pls-sub')) === '10 son tuyas, en 1 colaboras y 5 son de otras personas.', 'cuántas son tuyas, en cuántas colaboras y cuántas de otros', await txt(p, '#pls-sub'));
    ok((await p.$$('#pls-1 .sin-foto')).length === 2, 'las dos sin portada, con su hueco');
    const chips = await p.$$eval('#pls-filtro button', (n) => n.map((x) => [x.textContent.replace(/\s+/g, ' ').trim(), x.getAttribute('aria-pressed')]));
    ok(JSON.stringify(chips) === JSON.stringify([['Todas 16', 'true'], ['Tuyas 10', 'false'], ['Colaboras 1', 'false'], ['Guardadas 5', 'false']]), 'filtro: todas, tuyas, colaboras y guardadas, con cuántas', chips);
    ok((await txt(p, '#ver-pls')) === 'Ver las 16', '«Ver las 16»');
    await pest(p, 'playlists');
    await p.click('#ver-pls');
    ok(await p.isVisible('#pls-2') && (await p.$$('#pls-2 li')).length === 4 && (await txt(p, '#ver-pls')) === 'Ver menos', 'al pulsar, las 4 que faltan');
    await p.click('#ver-pls');
    await p.click('#pls-filtro [data-filtro="mias"]');
    const mias = await p.$$eval('#pls-1 li .nm', (n) => n.map((x) => x.textContent));
    ok(mias.join('|') === PLAYLISTS.filter((x) => x.owner === YO).map((x) => x.name).join('|') && await p.isHidden('#ver-pls'), 'Tuyas: las 10, sin «Ver las…»', mias);
    await p.click('#pls-filtro [data-filtro="otros"]');
    const otras = await p.$$eval('#pls-1 li .nm', (n) => n.map((x) => x.textContent));
    ok(otras.join('|') === PLAYLISTS.filter((x) => x.fuera).map((x) => x.name).join('|'), 'Guardadas: las 5 de otros', otras);
    ok(await p.evaluate(() => document.activeElement?.dataset.filtro === 'otros' && document.activeElement.getAttribute('aria-pressed') === 'true'), 'el foco sigue en el filtro pulsado');
    await p.click('#pls-filtro [data-filtro="colabora"]');
    const colab = await p.$$eval('#pls-1 li', (n) => n.map((x) => [x.querySelector('.nm, a')?.textContent?.trim(), x.textContent.replace(/\s+/g, ' ')]));
    ok(colab.length === 1 && colab[0][1].includes('Las de Lucía') && colab[0][1].includes('Colaboras · de Lucía'), 'Colaboras: la de Lucía, y lo dice', colab);
    await p.click('#pls-filtro [data-filtro="todas"]');
    // Me gusta año a año y de qué época
    await pest(p, 'megusta');
    const anios = porAnios(mg);
    ok(JSON.stringify(await tablaDe(p, '#mg-anios')) === JSON.stringify(anios$(anios)), 'me gusta por año: las cifras de la tabla', await tablaDe(p, '#mg-anios'));
    ok((await p.$$('#mg-anios svg .col')).length === anios.length, 'una columna por año');
    const top = anios.reduce((m, x) => (x[1] > m[1] ? x : m));
    ok((await txt(p, '#mg-anios-sub')) === `El año que más: ${top[0]}, con ${top[1]} canciones.`, 'el año que más', await txt(p, '#mg-anios-sub'));
    const dec = porDecadas(ts);
    ok(JSON.stringify(await tablaDe(p, '#mg-dec')) === JSON.stringify(dec.filas), 'de qué época: canciones por década', await tablaDe(p, '#mg-dec'));
    ok((await txt(p, '#mg-dec-sub')) === `De media, salieron hace ${dec.edad} años. La más antigua: ${dec.antigua[0]}, de ${dec.antigua[1]}.`, 'edad media y la más antigua', await txt(p, '#mg-dec-sub'));
    // Los que más guardas
    const quienes = quienesMas(ts);
    ok(JSON.stringify(await barrasDe(p, '#mg-art')) === JSON.stringify(quienes), 'los que más guardas, contando a todos los de cada canción', await barrasDe(p, '#mg-art'));
    const conFoto = quienes.filter(([n]) => AR[n]).length;
    ok((await p.$$('#mg-art .hb img')).length === conFoto && (await p.$$('#mg-art .hb .sin-foto')).length === 5 - conFoto, 'con su foto si la tienen; si no, el hueco', conFoto);
    // Artistas que sigues
    const sig = await p.$$eval('#sig-1 li .nm', (n) => n.map((x) => x.textContent));
    ok(sig.join('|') === SIGO.slice(0, 16).map((a) => a.name).join('|'), 'los 16 primeros que sigues', sig);
    ok((await txt(p, '#ver-sig')) === 'Ver los 22' && (await txt(p, '#sig-sub')) === 'Sigues a 22 artistas.', '«Ver los 22»', await txt(p, '#sig-sub'));
    ok((await p.$$eval('#sig-1 a', (n) => n.every((a) => a.target === '_blank' && a.rel === 'noopener' && a.href.startsWith('https://open.spotify.com/artist/')))), 'cada artista abre su página de Spotify');
    const nosig = await p.$$eval('#nosig li', (n) => n.map((x) => `${x.querySelector('b').textContent}/${x.querySelector('b + span').textContent}`));
    ok(nosig.join(' | ') === 'Arctic Monkeys/Nº 1 de tu último año | Frank Ocean/Nº 7 de tu último año | The Weeknd/Nº 8 de tu último año | Dua Lipa/Nº 9 de tu último año | KAROL G/Nº 11 de tu último año', 'los escuchas y no los sigues: tu top del año sin los que sigues', nosig);
    const nosuen = await p.$$eval('#nosuen li b', (n) => n.map((x) => x.textContent));
    ok(nosuen.join('|') === RELLENO_ART.slice(0, 5).map((a) => a.name).join('|') && (await txt(p, '#nosuen-sub')) === 'De los 22 que sigues, 12 no salen en ninguno de tus tops.', 'los sigues y no suenan: los de prueba', [nosuen, await txt(p, '#nosuen-sub')]);
    // Álbumes
    const alb = await p.$$eval('#alb-1 li', (n) => n.map((x) => [x.querySelector('.nm').textContent, x.querySelector('.by').textContent]));
    ok(alb.length === 16 && alb[0].join('/') === 'DtMF/Bad Bunny' && alb[2].join('/') === 'La Perla/ROSALÍA, Yahritza Y Su Esencia', 'álbumes guardados, del último al primero, con quién los firma', alb.slice(0, 3));
    ok((await txt(p, '#ver-alb')) === 'Ver los 20' && (await txt(p, '#alb-sub')) === 'Del último que guardaste al primero.', '«Ver los 20»');
    // Peticiones y conjunto
    ok(cuenta(S, '/me/playlists?limit=50') === 1 && cuenta(S, '/me/albums?limit=50') === 1 && cuenta(S, '/me/following?type=artist&limit=50') === 1, 'playlists, álbumes y seguidos, una petición cada uno');
    ok(['short_term', 'medium_term', 'long_term'].every((r) => cuenta(S, `/me/top/artists?time_range=${r}`) === 1), 'tus tres tops de artistas, una vez cada uno');
    // Las parejas que caen en la misma pestaña, a la misma altura (se miran pestaña a pestaña).
    const alt = [];
    for (const k of await p.$$eval('#pestanas [data-pest-ir]', (n) => n.map((b) => b.dataset.pestIr))) {
      await pest(p, k);
      alt.push(...await p.$$eval('.two', (n) => n.map((d) => [...d.children].filter((c) => c.getClientRects().length).map((c) => Math.round(c.getBoundingClientRect().height))).filter((x) => x.length === 2)));
    }
    ok(alt.length >= 4 && alt.every((x) => x[0] === x[1]), 'tarjetas parejas a la misma altura', alt);
    ok((await rotasDe(p)).length === 0, 'ninguna imagen rota', await rotasDe(p));
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    ok(errs.length === 0, 'sin errores de consola', errs);
    ok(S.fuera.length === 0, 'nada sale a otros sitios', S.fuera);
    await p.mouse.move(0, 0);
    await captura(p, 'biblioteca-escritorio', { completa: true });
    // Tabletas: las siete pestañas arriba, sin echar el avatar de la pantalla
    const cabeceras = [];
    for (const w of [721, 768, 820, 900, 1000, 1001, 1100]) {
      await p.setViewportSize({ width: w, height: 900 });
      await p.waitForTimeout(120);
      if (w === 768 || w === 1000) await p.locator('header.top').screenshot({ path: path.join(OUT, `revisar-cabecera-${w}.png`) });
      cabeceras.push(await p.evaluate((w) => {
        const av = document.querySelector('.cuenta-wrap').getBoundingClientRect(), tabs = [...document.querySelectorAll('header nav.tabs a')];
        const ultima = tabs[tabs.length - 1].getBoundingClientRect();
        return { w, cabe: document.documentElement.scrollWidth <= w && av.right <= w && ultima.right < av.left, tabs: tabs.length };
      }, w));
    }
    ok(cabeceras.every((x) => x.cabe && x.tabs === 7), 'de 721 a 1100 px, siete pestañas arriba y el avatar dentro', cabeceras.filter((x) => !x.cabe));
    await ctx.close();

    // En el móvil, con Noche
    const S2 = escenario();
    const m = await abrir(b, S2, { hash: '#biblioteca', reloj: AHORA_FIJO, w: 390, h: 844, movil: true, paleta: 'noche', dsf: 2 });
    await esperarBiblioteca(m.p);
    const tabs = await m.p.$$eval('.bottom-tabs a', (n) => n.map((a) => [a.dataset.tab, a.getAttribute('aria-current'), a.scrollWidth <= a.clientWidth + 1, Math.round(a.getBoundingClientRect().width)]));
    ok(tabs.length === 7 && tabs.find((x) => x[0] === 'biblioteca')?.[1] === 'page' && tabs.every((x) => x[2] && x[3] >= 52), 'abajo, siete pestañas que caben, con la Biblioteca marcada', tabs);
    // En pestañas: al entrar, «Añadidas»; las cifras de arriba van en las pestañas y la barra se queda pegada al bajar.
    const visible = (sel) => m.p.$eval(sel, (el) => el.getClientRects().length > 0);
    const pulsada = () => m.p.$eval('#pestanas [aria-pressed="true"]', (b) => b.dataset.pestIr);
    ok(await visible('#pestanas') && (await pulsada()) === 'anadidas', 'en el móvil, pestañas y «Añadidas» elegida');
    ok(await visible('#an-stats') && !(await visible('#pls')) && !(await visible('#stats')) && !(await visible('#alb')), 'solo se ve lo de «Añadidas»');
    const cifras = await m.p.$$eval('#pestanas [data-cn]', (n) => Object.fromEntries(n.map((x) => [x.dataset.cn, x.textContent])));
    ok(cifras.pls === '16' && /^\d/.test(cifras.mg) && /^\d/.test(cifras.an) && /^\d/.test(cifras.sig) && /^\d/.test(cifras.alb), 'las cifras, en las pestañas', cifras);
    const alto = await m.p.evaluate(() => document.documentElement.scrollHeight);
    ok(alto < 4000, 'la pestaña «Añadidas» ya no es un scroll eterno', alto);
    await captura(m.p, 'biblioteca-pestanas-movil');
    const pegada = await m.p.evaluate(async () => {
      scrollTo(0, 900);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const hb = document.querySelector('header.top').getBoundingClientRect().bottom;
      return Math.abs(document.querySelector('#pestanas').getBoundingClientRect().top - hb);
    });
    ok(pegada <= 1, 'al bajar, las pestañas se quedan pegadas bajo la cabecera', pegada);
    await captura(m.p, 'biblioteca-pestanas-bajando-movil');
    await m.p.click('#pestanas [data-pest-ir="playlists"]');
    ok((await pulsada()) === 'playlists' && await visible('#pls') && !(await visible('#an-stats')), 'al tocar «Playlists», solo las playlists');
    ok(await m.p.evaluate(() => { const hb = document.querySelector('header.top').getBoundingClientRect().bottom; return Math.abs(document.querySelector('#pestanas').getBoundingClientRect().top - hb) <= 1; }), 'y se vuelve al principio del apartado');
    ok((await m.p.$$eval('#pls-1 li', (n) => n.length)) === 12 && (await m.p.$eval('#pls-1', (ol) => getComputedStyle(ol).gridTemplateColumns.split(' ').length)) === 3, 'playlists de tres en tres');
    ok((await txt(m.p, '#pest-sig button')).startsWith('SIGUIENTE: ME GUSTA'), 'al final, «Siguiente: Me gusta»');
    await m.p.click('#pest-sig button');
    ok((await pulsada()) === 'megusta' && await visible('#mg-ult') && !(await visible('#pls')), '«Siguiente» pasa a «Me gusta»');
    await m.p.click('#pestanas [data-pest-ir="albumes"]');
    ok(!(await visible('#pest-sig')), 'en la última pestaña no hay «Siguiente»');
    // Al abrir una playlist y volver, sigue en la misma pestaña.
    await m.p.click('#pestanas [data-pest-ir="playlists"]');
    await m.p.click('#pls-1 li a');
    await m.p.waitForSelector('#vista #hero[aria-label="La playlist"]');
    await m.p.goBack();
    await esperarBiblioteca(m.p);
    ok((await pulsada()) === 'playlists' && await visible('#pls'), 'al volver de una playlist, sigue en «Playlists»');
    for (const k of ['cruces', 'artistas']) {
      await m.p.click(`#pestanas [data-pest-ir="${k}"]`);
      await cargarImagenes(m.p);
      const d = await desborde(m.p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde en «${k}»`, d);
    }
    await m.p.click('#pestanas [data-pest-ir="megusta"]');
    const dm = await desborde(m.p);
    ok(dm.scroll <= 0 && !dm.fuera.length, 'sin desborde en el móvil', dm);
    ok(m.errs.length === 0, 'sin errores de consola (móvil)', m.errs);
    await m.p.mouse.move(0, 0);
    await captura(m.p, 'biblioteca-noche-movil', { completa: true });
    await m.ctx.close();
  },

  async bibliotecaPlaylist(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO, dsf: 2 });
    await esperarBiblioteca(p);
    await pest(p, 'playlists');
    await p.click('#pls-filtro [data-filtro="mias"]');
    await p.click('#pls-1 a[href="#biblioteca/pl-verano"]');
    await p.waitForURL(/#biblioteca\/pl-verano$/);
    await esperarBiblioteca(p);
    const dentro = dentroDe(PLAYLISTS[0]), ts = dentro.map((e) => e.item).filter((c) => c && c.type === 'track');
    const ms = dentro.reduce((a, e) => a + (e.item?.duration_ms || 0), 0);
    ok((await txt(p, 'h1')) === 'Tu playlist' && (await txt(p, '#hero .nm')) === 'Verano 2026', 'tu playlist, con su nombre en grande');
    ok((await p.title()) === 'Verano 2026 · Escuchas', 'título de la pestaña con su nombre', await p.title());
    ok((await txt(p, '#hero .pl-desc')) === 'Lo que sonó en la playa & la piscina. Más aquí', 'la descripción, como texto: sin entidades ni enlaces', await txt(p, '#hero .pl-desc'));
    ok((await txt(p, '#sub')) === `43 canciones y 1 episodio · ${durTextSim(ms)}`, 'cuántas canciones y cuánto dura', await txt(p, '#sub'));
    ok((await txt(p, '#hero p:not(.pl-desc)')) === 'Su primera canción entró el 1 de junio de 2026 y la última, el 15 de septiembre de 2026.', 'cuándo entró la primera y la última', await txt(p, '#hero p:not(.pl-desc)'));
    ok((await p.getAttribute('#hero .btn', 'href')) === 'https://open.spotify.com/playlist/pl-verano', 'ABRIR EN SPOTIFY');
    const dec = porDecadas(ts), distintos = new Set(ts.flatMap((t) => t.artists.map((a) => a.id ?? a.name))).size;
    const st = await p.$$eval('#stats .stat', (n) => n.map((s) => [s.querySelector('.l').textContent, s.querySelector('.v').textContent]));
    ok(JSON.stringify(st) === JSON.stringify([['Canciones', '43'], ['Duración', durTextSim(ms)], ['Artistas distintos', String(distintos)], ['Edad media', `${dec.edad} ${dec.edad === 1 ? 'año' : 'años'}`]]), 'las cuatro cifras de la playlist', st);
    ok(JSON.stringify(await barrasDe(p, '#pl-art')) === JSON.stringify(quienesMas(ts)), 'quién más suena, contando a todos los de cada canción', await barrasDe(p, '#pl-art'));
    ok(JSON.stringify(await tablaDe(p, '#pl-dec')) === JSON.stringify(dec.filas), 'de qué época es, por décadas', await tablaDe(p, '#pl-dec'));
    ok((await txt(p, '#pl-dec-sub')) === `De media, salieron hace ${dec.edad} años. La más antigua: ${dec.antigua[0]}, de ${dec.antigua[1]}.`, 'edad media y la más antigua', await txt(p, '#pl-dec-sub'));
    const filas1 = await p.$$eval('#pl-can-1 li b', (n) => n.map((x) => x.textContent));
    ok(filas1.join('|') === ts.slice(0, 20).map((t) => t.name).join('|'), 'las 20 primeras, en su orden, sin el episodio ni la que ya no está', filas1);
    ok((await txt(p, '#ver-can')) === 'Ver las 43' && (await txt(p, '#pl-can-sub')) === 'En el orden de la playlist, sin el episodio.', '«Ver las 43»', await txt(p, '#pl-can-sub'));
    await p.click('#ver-can');
    ok(await p.isVisible('#pl-can-2') && (await p.$$('#pl-can-2 li')).length === 23 && (await txt(p, '#pl-can-2 li .n')) === '21', 'al pulsar, las 23 que faltan, siguiendo la cuenta');
    ok(S.api.filter((e) => e.p === '/playlists/pl-verano').length === 1, 'la playlist se pide una vez');
    const alt = await p.$$eval('#pl-dos > .card', (n) => n.map((c) => Math.round(c.getBoundingClientRect().height)));
    ok(alt.length === 2 && alt[0] === alt[1], 'quién más suena y de qué época, a la misma altura', alt);
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await p.click('#ver-can');
    await p.mouse.move(0, 0);
    await captura(p, 'biblioteca-playlist-escritorio', { completa: true });
    // Volver a la biblioteca
    await p.click('.volver');
    await p.waitForURL(/#biblioteca$/);
    await esperarBiblioteca(p);
    ok((await p.getAttribute('#pls-filtro [data-filtro="mias"]', 'aria-pressed')) === 'true' && (await p.title()) === 'Biblioteca · Escuchas', 'al volver, el filtro sigue en Tuyas');
    ok(cuenta(S, '/me/playlists') === 1 && cuenta(S, '/me/tracks?limit=50&offset=0') === 1, 'al volver no se pide otra vez la biblioteca');
    // La de otro: Spotify no deja ver dentro
    await p.evaluate(() => { location.hash = '#biblioteca/pl-exitos'; });
    await esperarBiblioteca(p);
    ok((await txt(p, 'h1')) === 'Playlist de Spotify' && (await txt(p, '#sub')) === '50 canciones', 'de otro: de quién es y cuántas tiene', await txt(p, 'h1'));
    ok((await txt(p, '#hero p:not(.pl-desc)')) === 'Spotify solo deja ver lo que hay dentro de tus propias playlists. Esta es de Spotify: ábrela en Spotify para escucharla.', 'se explica que Spotify no deja ver dentro', await txt(p, '#hero p:not(.pl-desc)'));
    ok(await p.isHidden('#stats') && await p.isHidden('#pl-dos') && await p.isHidden('#pl-can'), 'sin cifras ni canciones inventadas');
    ok(cuenta(S, '/playlists/pl-exitos/') === 0, 'y no se piden sus canciones');
    await p.mouse.move(0, 0);
    await captura(p, 'biblioteca-playlist-ajena-escritorio');
    await p.evaluate(() => { location.hash = '#biblioteca/pl-indie'; });
    await esperarBiblioteca(p);
    ok((await txt(p, 'h1')) === 'Playlist de Mario (otra cuenta)' && (await txt(p, '#hero p:not(.pl-desc)')).includes('otra cuenta de Spotify con tu nombre'), 'de otra cuenta que se llama como tú: se dice', [await txt(p, 'h1'), await txt(p, '#hero p:not(.pl-desc)')]);
    await p.evaluate(() => { location.hash = '#biblioteca/pl-lucia'; });
    await esperarBiblioteca(p);
    ok((await txt(p, 'h1')) === 'Colaboras en la de Lucía' && (await txt(p, '#sub')).startsWith('33 canciones'), 'una en la que colaboras: de quién es y lo que tiene dentro', [await txt(p, 'h1'), await txt(p, '#sub')]);
    await p.evaluate(() => { location.hash = '#biblioteca/pl-novedades'; });
    await esperarBiblioteca(p);
    ok((await txt(p, '#sub')) === '' && (await txt(p, 'h1')) === 'Playlist de Spotify', 'si ni dice cuántas tiene, no se pone número');
    // Más de 100: se pide el resto; con un archivo local
    await p.evaluate(() => { location.hash = '#biblioteca/pl-gym'; });
    await esperarBiblioteca(p);
    ok(cuenta(S, '/playlists/pl-gym/items?offset=100&limit=100') === 1 && (await txt(p, '#ver-can')) === 'Ver las 130', 'más de 100: se piden las que faltan', S.api.filter((e) => e.p.startsWith('/playlists/pl-gym')).map((e) => e.p + e.q));
    const local = await p.$$eval('#pl-can-1 li, #pl-can-2 li', (n) => n.map((x) => [x.querySelector('b').textContent, x.querySelector('b a').getAttribute('href')]).find((x) => x[0] === 'Grabación del móvil'));
    ok(local?.[1] === 'https://open.spotify.com/', 'el archivo local sale, sin enlace propio', local);
    // Vacía, con la forma de antes y sin fechas
    await p.evaluate(() => { location.hash = '#biblioteca/pl-vacia'; });
    await esperarBiblioteca(p);
    ok((await txt(p, '#sub')) === 'Vacía' && (await txt(p, '#hero p')) === 'Está vacía. Cuando le añadas canciones, aquí verás lo que cuentan.' && await p.isHidden('#stats'), 'una playlist vacía lo dice');
    await p.evaluate(() => { location.hash = '#biblioteca/pl-domingo'; });
    await esperarBiblioteca(p);
    ok((await p.$$('#pl-can-1 li')).length === 15 && (await txt(p, '#stats .stat .v')) === '15', 'con la forma de antes de 2026 (tracks y track), igual');
    await p.evaluate(() => { location.hash = '#biblioteca/pl-clasicos'; });
    await esperarBiblioteca(p);
    ok((await p.$$('#hero p')).length === 0 && (await txt(p, '#stats .stat .v')) === '18', 'con fechas de relleno (1970), no se dice cuándo entraron');
    // Una que no existe
    await p.evaluate(() => { location.hash = '#biblioteca/no-existe'; });
    await esperarBiblioteca(p);
    ok((await txt(p, '#hero .nm')) === 'No está' && (await p.getAttribute('#hero .btn', 'href')) === '#biblioteca', 'una playlist que no existe: lo dice y lleva a tu biblioteca');
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();

    // En el móvil: la de alguien sin nombre (un id larguísimo) y la tuya
    const S2 = escenario();
    const m = await abrir(b, S2, { hash: '#biblioteca/pl-chill', reloj: AHORA_FIJO, w: 390, h: 844, movil: true, dsf: 2 });
    await esperarBiblioteca(m.p);
    ok((await txt(m.p, 'h1')) === `Playlist de ${SIN_NOMBRE.id}`, 'sin nombre, el id de quien la hizo');
    const dm = await desborde(m.p);
    ok(dm.scroll <= 0 && !dm.fuera.length, 'el id larguísimo se parte, sin desborde', dm);
    await m.p.evaluate(() => { location.hash = '#biblioteca/pl-verano'; });
    await esperarBiblioteca(m.p);
    const dm2 = await desborde(m.p);
    ok(dm2.scroll <= 0 && !dm2.fuera.length, 'tu playlist en el móvil, sin desborde', dm2);
    ok(m.errs.length === 0, 'sin errores de consola (móvil)', m.errs);
    await m.p.mouse.move(0, 0);
    await captura(m.p, 'biblioteca-playlist-movil', { completa: true });
    await m.ctx.close();
  },

  async bibliotecaPermiso(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', scope: SCOPES_VIEJOS, dsf: 2 });
    await p.waitForSelector('#permiso');
    await p.evaluate(() => document.fonts.ready);
    ok((await txt(p, '#permiso .nm')) === 'Falta un permiso' && await p.isVisible('#permiso [data-action="login"]'), 'sesión de antes de la Biblioteca: se explica y se ofrece volver a entrar');
    ok(['/me/playlists', '/me/tracks', '/me/albums', '/me/following', '/playlists/'].every((x) => cuenta(S, x) === 0), 'sin el permiso no se pide nada de la biblioteca');
    await p.mouse.move(0, 0);
    await captura(p, 'biblioteca-permiso-escritorio');
    await Promise.all([p.waitForURL(/accounts\.spotify\.com\/authorize/), p.click('#permiso [data-action="login"]')]);
    await p.waitForURL(`${BASE}#biblioteca`);
    await esperarBiblioteca(p);
    ok(S.authorize?.scope === SCOPES, 'vuelve a entrar pidiendo también los permisos de la biblioteca', S.authorize?.scope);
    ok((await txt(p, '#st-pls .v')) === '16' && (await txt(p, 'h1')) === 'Tu biblioteca', 'y vuelve a la Biblioteca, ya con todo');
    const tok = await p.evaluate(() => JSON.parse(localStorage.getItem('ss.token')));
    ok(tok?.scope === SCOPES, 'el token nuevo lleva los permisos nuevos', tok?.scope);
    ok(await p.evaluate(() => sessionStorage.getItem('ss.volver') === null), 'a dónde volver se borra al usarlo');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
    // Con los permisos en regla pero Spotify dice 403: lo mismo
    const S2 = escenario({ biblioteca: 403 });
    const r = await abrir(b, S2, { hash: '#biblioteca' });
    await r.p.waitForSelector('#permiso');
    ok((await txt(r.p, '#permiso .nm')) === 'Falta un permiso', 'si Spotify responde 403, también se pide volver a entrar');
    ok(excepciones(r.errs).length === 0, 'sin excepciones (403)', r.errs);
    await r.ctx.close();
    // Desde otra pestaña, entrar con los permisos viejos no rompe nada: Inicio sale como siempre
    const S3 = escenario();
    const r3 = await abrir(b, S3, { scope: SCOPES_VIEJOS });
    await esperarInicio(r3.p);
    ok((await txt(r3.p, '#hero .nm')) === 'ROSALÍA' && cuenta(S3, '/me/playlists') === 0, 'con los permisos viejos, el resto de pestañas sigue igual');
    await r3.ctx.close();
  },

  async bibliotecaVacia(b) {
    const S = escenario({ biblioteca: 'vacia' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO, dsf: 2 });
    await esperarBiblioteca(p);
    ok((await txt(p, '#hero .nm')) === 'Aún no hay me gusta' && await p.$eval('#hero', (h) => h.classList.contains('hero-vacio')), 'sin me gusta: lo dice');
    ok((await p.$$eval('#stats .v', (n) => n.map((x) => x.textContent))).join() === '0,0,0,0', 'cifras a cero');
    ok((await txt(p, '#pls-1 .vacio')) === 'Aún no tienes playlists: ni tuyas ni de otros que sigas.' && await p.isHidden('#pls-filtro') && await p.isHidden('#ver-pls'), 'sin playlists: lo dice, sin filtro ni «Ver»');
    const anchos = [];
    for (const k of ['playlists', 'artistas', 'albumes']) {
      await pest(p, k);
      anchos.push(...await p.$$eval('.tiles > .vacio', (n) => n.filter((li) => li.getClientRects().length).map((li) => {
        const col = parseFloat(getComputedStyle(li.parentElement).gridTemplateColumns);
        return [Math.round(li.getBoundingClientRect().width), Math.round(col)];
      })));
    }
    ok(anchos.length === 3 && anchos.every(([w, col]) => w > 3 * col), 'cada vacío ocupa la fila, no una columna de fichas', anchos);
    ok((await txt(p, '#mg-ult .vacio')) === 'Aún no has guardado ninguna canción.', 'sin lo último guardado');
    ok((await p.$$('#mg-anios .vacio, #mg-dec .vacio, #mg-art .vacio')).length === 3, 'los gráficos de me gusta, vacíos y explicados');
    ok((await txt(p, '#sig-1 .vacio')) === 'Aún no sigues a ningún artista.' && (await txt(p, '#nosuen .vacio')) === 'Aún no sigues a ningún artista.', 'sin artistas seguidos');
    ok((await p.$$('#nosig li b')).length === 5, 'los escuchas y no los sigues: los cinco primeros de tu top');
    ok((await txt(p, '#alb-1 .vacio')) === 'Aún no has guardado ningún álbum.', 'sin álbumes');
    ok(cuenta(S, '/me/tracks') === 1, 'sin me gusta, una sola petición');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    ok(errs.length === 0, 'sin errores de consola', errs);
    await p.mouse.move(0, 0);
    await captura(p, 'biblioteca-vacia-escritorio', { completa: true });
    await ctx.close();
    // Fallan las playlists: aviso con «Volver a probar» y, al pulsarlo, las playlists
    const S2 = escenario({ bibFalla: { playlists: 3 } });
    const r = await abrir(b, S2, { hash: '#biblioteca', reloj: AHORA_FIJO });
    await esperarBiblioteca(r.p);
    await pest(r.p, 'playlists');
    ok(await r.p.isVisible('#pls-1 .aviso') && (await txt(r.p, '#st-pls .v')) === '—' && await r.p.isHidden('#pls-filtro'), 'si fallan las playlists: aviso, y la cifra sin dato');
    const anchoAviso = await r.p.$eval('#pls-1 .li-aviso', (li) => Math.round(li.getBoundingClientRect().width / li.parentElement.getBoundingClientRect().width * 100));
    ok(anchoAviso === 100, 'el aviso ocupa toda la tarjeta, no una columna de fichas', anchoAviso);
    await r.p.locator('#pls').screenshot({ path: path.join(OUT, 'revisar-fallo-playlists.jpg'), type: 'jpeg', quality: 86 });
    ok((await txt(r.p, '#st-mg .v')) === '230' && (await r.p.$$('#sig-1 li')).length === 16, 'lo demás sale igual');
    await r.p.click('#pls-1 [data-action="reintentar"]');
    await r.p.waitForSelector('#pls-1 li a');
    ok((await r.p.$$('#pls-1 li')).length === 12 && (await txt(r.p, '#st-pls .v')) === '16' && await r.p.isVisible('#pls-filtro'), 'al volver a probar, las playlists');
    ok(cuenta(S2, '/me/playlists') === 4, 'tres intentos con el fallo y uno al volver a probar', cuenta(S2, '/me/playlists'));
    ok(excepciones(r.errs).length === 0, 'sin excepciones', r.errs);
    await r.ctx.close();
  },

  // Los gráficos se adaptan si la ventana se estrecha (o se gira el móvil): ninguno se sale de su tarjeta.
  async graficosEncogen(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO });
    await esperarBiblioteca(p);
    await p.waitForFunction(() => !document.querySelector('#an-stats[aria-busy], #an-gen[aria-busy], #an-art[aria-busy]'), null, { timeout: 15000 });
    const salidos = () => p.$$eval('figure.chart svg', (n) => n.filter((svg) => {
      const f = svg.closest('figure').getBoundingClientRect(), r = svg.getBoundingClientRect();
      return r.width > 0 && (r.right > f.right + 1 || r.left < f.left - 1);
    }).map((svg) => svg.getAttribute('aria-label')));
    const total = await p.$$eval('figure.chart svg', (n) => n.length);
    ok(total >= 1, 'hay gráficos en Biblioteca', total);
    // «Mes a mes» y «Año a año» son una sola tarjeta con un selector: se ve una gráfica cada vez.
    ok(await p.isVisible('#an-meses') && !(await p.isVisible('#an-anios')), 'cuándo añades: por mes a la vista');
    await p.click('[data-selector] button[data-ver="anios"]');
    await p.waitForFunction(() => document.querySelector('#an-anios svg'), null, { timeout: 5000 }).catch(() => {});
    ok(!(await p.isVisible('#an-meses')) && await p.isVisible('#an-anios svg') && await p.isVisible('#an-anios-sub'), 'cuándo añades: por año al pulsar', await txt(p, '#an-anios-sub'));
    for (const [w, h] of [[1340, 900], [1100, 900], [820, 1000], [390, 844], [844, 390], [1440, 900]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(250);
      const fuera = await salidos();
      ok(fuera.length === 0, `a ${w} px ningún gráfico se sale`, fuera);
      const anchoPagina = await p.evaluate(() => document.documentElement.scrollWidth);
      ok(anchoPagina <= w, `a ${w} px la página no se desborda a lo ancho`, anchoPagina);
      if (process.env.FOTOS_GRAFICOS) { await p.$eval('#an', (n) => n.scrollIntoView()); await captura(p, `graficos-${w}`); }
    }
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async bibliotecaAnadidas(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO, dsf: 2 });
    await esperarBiblioteca(p);
    await p.waitForFunction(() => !document.querySelector('#an-stats[aria-busy], #an-gen[aria-busy], #an-art[aria-busy]'), null, { timeout: 15000 });
    // Lo esperado, sacado de las mismas playlists simuladas: tuyas o colaborativas, solo canciones, solo las que añadiste tú.
    const mias = PLAYLISTS.filter((x) => x.owner === YO || x.colaborativa);
    const anad = mias.flatMap((x) => dentroDe(x).map((it) => ({ x, it, c: it.item ?? it.track }))
      .filter(({ it, c }) => c && c.type !== 'episode' && it.added_by.id === YO.id));
    const conFecha = anad.filter(({ it }) => Date.parse(it.added_at) >= Date.UTC(2008, 0, 1));
    const st = await p.$$eval('#an-stats .stat', (n) => n.map((x) => [x.querySelector('.l').textContent, x.querySelector('.v').textContent, x.querySelector('.n').textContent]));
    const enPls = new Set(anad.map(({ x }) => x.id)).size;
    ok(st[0][0] === 'Canciones añadidas' && st[0][1] === anad.length.toLocaleString('es-ES') && st[0][2] === `en ${enPls} playlists`, 'cuántas has añadido tú y en cuántas playlists', [st[0], anad.length, enPls]);
    const esteAnio = conFecha.filter(({ it }) => anioMadrid(Date.parse(it.added_at)) === anioMadrid(AHORA_FIJO)).length;
    ok(st[3][1] === String(esteAnio), 'las de este año', [st[3], esteAnio]);
    ok(anad.some(({ x }) => x.id === 'pl-asturias') && anad.filter(({ x }) => x.id === 'pl-asturias').length === 10, 'de la colaborativa, solo las 10 que añadiste tú (las de Lucía, no)');
    const meses = await p.$$eval('#an-meses table tbody tr', (n) => n.map((r) => [...r.cells].map((c) => c.textContent)));
    ok(meses.length === 12 && /diciembre de 2026$/.test(meses[11][0]), 'doce meses, hasta este', meses.map((m) => m[0]));
    const anios = await p.$$eval('#an-anios table tbody tr', (n) => n.map((r) => Number(r.cells[1].textContent.replace(/\./g, ''))));
    ok(anios.reduce((a, x) => a + x, 0) === conFecha.length, 'año a año suman todas las que tienen fecha (las de «1970» no)', [anios, conFecha.length]);
    const ult = await p.$$eval('#an-ult li', (n) => n.map((x) => x.querySelector('.meta > span:last-child').textContent));
    ok(ult.length === 5 && ult.every((x) => x.startsWith('En ')), 'lo último, con la playlist', ult);
    // A quién más añades: cada canción una vez, aunque esté en varias playlists.
    const art = await p.$$eval('#an-art .hb li', (n) => n.map((x) => [x.querySelector('.lab').textContent, Number(x.querySelector('.val').textContent.replace(/\./g, ''))]));
    const unicas = new Map(anad.map(({ c }) => [c.id ?? `${c.name}|${c.artists.map((a) => a.name).join(',')}`, c]));
    const deArt = (nombre) => [...unicas.values()].filter((c) => c.artists.some((a) => a.name === nombre)).length;
    ok(art.length && art.every(([nombre, n]) => n === deArt(nombre)), 'a quién más añades: canciones distintas, no cada vez que la añades', [art, art.map(([nm]) => deArt(nm))]);
    const donde = await p.$$eval('#an-pls li', (n) => n.map((x) => [x.querySelector('.lab').textContent, x.querySelector('a').getAttribute('href'), x.querySelector('a').target]));
    ok(donde[0][0] === 'Gym' && donde[0][1] === '#biblioteca/pl-gym' && !donde[0][2], 'dónde más añades: Gym, y abre la playlist aquí', donde);
    const rep = await p.$$eval('#an-rep li .d', (n) => n.map((x) => x.textContent));
    const repPls = await p.$$eval('#an-rep li', (n) => n.map((li) => [...li.querySelectorAll('.en-pls a')].map((a) => [a.textContent, a.getAttribute('href')])));
    ok(repPls.length && repPls.every((x, i) => x.length >= 2 && x.length === parseInt(rep[i]) && x.every(([t, h]) => t && h.startsWith('#biblioteca/'))), 'las que repites: en qué playlists, cada una enlazada', repPls);
    ok(rep.length >= 1 && rep.every((x) => /^\d+ playlists$/.test(x)), 'las que repites, con en cuántas playlists', rep);
    ok((await p.$$('#an-gen .hb li')).length > 0, 'tus géneros, de los artistas a los que más añades');
    // Cada playlist tuya se pide una vez, y las de otros, no.
    ok(cuenta(S, '/playlists/pl-gym/items') === 3 && cuenta(S, '/playlists/pl-exitos') === 0 && cuenta(S, '/playlists/pl-vacia') === 0, 'se leen tus playlists, página a página (las de otros y las vacías, no)', [cuenta(S, '/playlists/pl-gym/items'), cuenta(S, '/playlists/pl-exitos')]);
    // Al volver otro día, lo que no ha cambiado no se vuelve a pedir.
    const antes = cuenta(S, '/playlists/');
    await p.reload();
    await esperarBiblioteca(p);
    await p.waitForFunction(() => !document.querySelector('#an-stats[aria-busy], #an-gen[aria-busy], #an-art[aria-busy]'), null, { timeout: 15000 });
    ok(cuenta(S, '/playlists/') === antes && (await txt(p, '#an-st-total .v')) === st[0][1], 'al recargar, las playlists que no han cambiado salen sin pedirlas', [antes, cuenta(S, '/playlists/')]);
    ok(errs.length === 0, 'sin errores en la consola', errs);
    await ctx.close();
  },

  async bibliotecaCruce(b) {
    // Sin historial: la invitación a subirlo. Con él: lo que añades frente a lo que escuchas.
    const h = hist();
    const S = escenario({ recientes: 'vacio' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO, dsf: 2 });
    await esperarBiblioteca(p);
    await p.waitForFunction(() => !document.querySelector('#an-stats[aria-busy]') && !document.querySelector('#cr-sin[hidden]'), null, { timeout: 15000 });
    ok(await p.$eval('#cr-par', (n) => n.hidden) && (await p.getAttribute('#cr-sin a', 'href')) === '#historial', 'sin historial: en vez del cruce, cómo tenerlo');
    await pest(p, 'cruces');
    await p.click('#cr-sin a');
    await p.waitForSelector('.subir');
    await subir(p, h.zipAmpliado);
    await esperarHistorial(p);
    await p.click('header nav a[data-tab="biblioteca"]');
    await esperarBiblioteca(p);
    await pest(p, 'cruces');
    await p.waitForFunction(() => !document.querySelector('#cr-pon[aria-busy], #cr-faltan[aria-busy], #cr-par[hidden]') && !document.querySelector('#cr-faltan .sk'), null, { timeout: 15000 });

    // Lo esperado, con las mismas reglas: cada canción por su id (o artista y título), las escuchas de 30 s o más.
    const seg = (t) => Math.floor(t / 1000) * 1000, clave = (nombre, artista) => `${artista.toLowerCase()}|${nombre.toLowerCase()}`;
    const amp = [...h.amp].sort((x, y) => x.t - y.t);
    const desde = seg(amp[0].t) - amp[0].ms, hasta = seg(amp[amp.length - 1].t);
    const kH = (e) => e.c.id || clave(e.c.nombre, e.c.artista);
    const cuando = new Map();
    for (const e of amp) if (e.ms >= 30000) { const k = kH(e); if (!cuando.has(k)) cuando.set(k, []); cuando.get(k).push(seg(e.t)); }
    const porClave = new Map(amp.map((e) => [clave(e.c.nombre, e.c.artista), kH(e)]));
    const ids = new Set(amp.map((e) => e.c.id).filter(Boolean));
    const deT = (t) => (t.id && ids.has(t.id) ? t.id : porClave.get(clave(t.name, t.artists[0]?.name ?? '')));
    const mias = PLAYLISTS.filter((x) => x.owner === YO || x.colaborativa);
    const anad = mias.flatMap((x) => dentroDe(x).map((it) => ({ x, it, c: it.item ?? it.track }))
      .filter(({ it, c }) => c && c.type !== 'episode' && it.added_by.id === YO.id));
    const primera = new Map();
    for (const { x, it, c } of anad) {
      const ms0 = Date.parse(it.added_at), ms = ms0 >= Date.UTC(2008, 0, 1) ? ms0 : null;
      const k = c.id ?? clave(c.name, c.artists[0]?.name ?? ''), y = primera.get(k);
      if (!y || (ms !== null && (y.ms === null || ms < y.ms))) primera.set(k, { t: c, ms, pl: x.name });
    }
    let consideradas = 0, puestas = 0;
    const conVeces = [], enPls = new Set();
    for (const a of primera.values()) {
      const k = deT(a.t);
      if (k !== undefined) enPls.add(k);
      const l = k === undefined ? [] : cuando.get(k) ?? [];
      const v = a.ms === null ? l.length : l.filter((t) => t > a.ms).length;
      if (a.ms !== null && a.ms >= desde && a.ms <= hasta - 30 * 864e5) { consideradas++; if (v > 0) puestas++; }
      if (v > 0) conVeces.push({ nombre: a.t.name, v, pl: a.pl });
    }
    const top = conVeces.sort((x, y) => y.v - x.v).slice(0, 5);
    const sub = await txt(p, '#cr-pon-sub');
    const subE = consideradas >= 5 ? `De lo que añadiste desde el ${fechaM(desde)}, vuelves a poner el ${Math.round((puestas / consideradas) * 100)} %. Las que más:` : 'Las que más has puesto después de añadirlas.';
    ok(sub === subE, 'cuánto de lo que añades vuelves a poner', [sub, subE, consideradas, puestas]);
    const pon = await p.$$eval('#cr-pon li', (n) => n.map((li) => [li.querySelector('b a')?.textContent, li.querySelector('.d')?.textContent]));
    ok(JSON.stringify(pon.map((x) => x[1])) === JSON.stringify(top.map((x) => veces(x.v))) && pon.every(([nm, d]) => top.some((x) => x.nombre === nm && veces(x.v) === d)),
      'las que más pones después de añadirlas', [pon, top]);
    const vecesAnio = new Map(), nombreDe = new Map();
    for (const e of amp) {
      if (seg(e.t) <= hasta - 365 * 864e5 || e.ms < 30000 || enPls.has(kH(e))) continue;
      vecesAnio.set(kH(e), (vecesAnio.get(kH(e)) ?? 0) + 1);
      nombreDe.set(kH(e), e.c.nombre);
    }
    const faltanE = [...vecesAnio].filter(([, v]) => v >= 3).sort((x, y) => y[1] - x[1]).slice(0, 5);
    const faltan = await p.$$eval('#cr-faltan li', (n) => n.map((li) => [li.querySelector('b a')?.textContent, li.querySelector('.d')?.textContent, !!li.querySelector('img, .sin-foto')]));
    const nombresEnPls = new Set(anad.map(({ c }) => c.name));
    ok(faltan.length === faltanE.length && JSON.stringify(faltan.map((x) => x[1])) === JSON.stringify(faltanE.map(([, v]) => veces(v)))
      && faltan.every(([nm, , f]) => f && !nombresEnPls.has(nm) && [...vecesAnio].some(([k, v]) => nombreDe.get(k) === nm && veces(v) === faltan.find((x) => x[0] === nm)[1])),
    'te faltan en tus playlists: las que más pones sin tenerlas, con su portada', [faltan, faltanE.map(([k, v]) => [nombreDe.get(k), v])]);
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    await p.$eval('#cr-par', (n) => n.scrollIntoView());
    await captura(p, 'biblioteca-cruce-escritorio');
    ok(errs.length === 0, 'sin errores en la consola', errs);
    await ctx.close();
  },

  async bibliotecaEnorme(b) {
    const S = escenario({ biblioteca: 'enorme' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO });
    await esperarBiblioteca(p);
    await p.waitForFunction(() => !document.querySelector('#an-stats[aria-busy], #an-ult[aria-busy]'), null, { timeout: 20000 });
    const ult = await p.$$eval('#an-ult li .meta > span:last-child', (n) => n.map((x) => x.textContent));
    ok(ult[0].startsWith('En Enorme'), 'de una playlist de 1.230, sale lo último que añadiste (al final de todo)', ult);
    const pags = S.api.filter((e) => e.p === '/playlists/pl-enorme/items').length;
    ok(pags === 25, 'la enorme, en 25 páginas de 50', pags);
    ok(errs.length === 0, 'sin errores en la consola', errs);
    await ctx.close();
  },

  async bibliotecaMuchas(b) {
    const S = escenario({ biblioteca: 'muchas' });
    const { ctx, p, errs } = await abrir(b, S, { hash: '#biblioteca', reloj: AHORA_FIJO });
    await esperarBiblioteca(p);
    const mg = meGustaSim(5130);
    ok(cuenta(S, '/me/playlists') === 2 && cuenta(S, '/me/following') === 3, 'las playlists en dos páginas y los que sigues en tres', [cuenta(S, '/me/playlists'), cuenta(S, '/me/following')]);
    const despues = S.api.filter((e) => e.p === '/me/following').map((e) => new URLSearchParams(e.q).get('after'));
    ok(JSON.stringify(despues) === JSON.stringify([null, MAS_SIGO[49].id, MAS_SIGO[99].id]), 'siguiendo el cursor de Spotify', despues);
    const offs = S.api.filter((e) => e.p === '/me/tracks').map((e) => Number(new URLSearchParams(e.q).get('offset')));
    ok(offs.length === 101 && offs.includes(5129) && Math.max(...offs.filter((o) => o !== 5129)) === 4950, 'de 5130 me gusta se leen 5000 y, aparte, el primero de todos', [offs.length, Math.max(...offs)]);
    const st = await p.$$eval('#stats .v', (n) => n.map((x) => x.textContent));
    ok(st.join('|') === [n$(5130), '75', '120', '75'].join('|'), 'las cifras, las de Spotify', st);
    ok((await txt(p, '#hero p')).endsWith(`desde entonces, ${n$(5129)} canciones más.`), 'el primer me gusta, aunque no entre en los 5000');
    await pest(p, 'megusta');
    ok((await txt(p, '#mg-anios figcaption')).endsWith(`Cuentan tus ${n$(5000)} me gusta más recientes.`) && (await txt(p, '#mg-dec-sub')).endsWith(`Cuentan tus ${n$(5000)} me gusta más recientes.`), 'se dice que cuentan los 5000 más recientes');
    ok(JSON.stringify(await tablaDe(p, '#mg-anios')) === JSON.stringify(anios$(porAnios(mg.slice(0, 5000)))), 'me gusta por año, de los 5000', await tablaDe(p, '#mg-anios'));
    ok((await txt(p, '#ver-pls')) === 'Ver las 75' && (await txt(p, '#ver-sig')) === 'Ver los 120' && (await txt(p, '#sig-sub')) === 'Sigues a 120 artistas.', '«Ver las 75» y «Ver los 120»');
    ok((await txt(p, '#alb-sub')) === 'Tienes 75: aquí, los 50 últimos que guardaste.' && (await txt(p, '#ver-alb')) === 'Ver los 50', 'de 75 álbumes, los 50 últimos, y se dice');
    ok((await txt(p, '#nosuen-sub')) === 'De los 120 que sigues, 110 no salen en ninguno de tus tops.', 'los sigues y no suenan, de los 120', await txt(p, '#nosuen-sub'));
    await pest(p, 'playlists');
    await p.click('#ver-pls');
    ok((await p.$$('#pls-2 li')).length === 63, 'al pulsar, las 63 playlists que faltan');
    const d = await desborde(p);
    ok(d.scroll <= 0 && !d.fuera.length, 'sin desborde', d);
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
  },

  async teclado(b) {
    const S = escenario();
    const { ctx, p } = await abrir(b, S);
    await esperarInicio(p);
    await p.keyboard.press('Tab');
    ok(await p.evaluate(() => document.activeElement?.classList.contains('saltar')), 'el primer Tab va a «Saltar al contenido»');
    ok(await p.$eval('.saltar', (n) => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'y se ve al tener el foco');
    await p.keyboard.press('Enter');
    ok(await p.evaluate(() => document.activeElement?.id === 'vista'), 'Saltar lleva al contenido');
    await ctx.close();
  },

  // Pantalla ancha (1920×1080): cada pestaña, entera, para ver que el contenido llena el ancho sin huecos.
  async ancho(b) {
    for (const tab of ['inicio', 'artistas', 'canciones', 'recientes', 'biblioteca', 'historial']) {
      const S = escenario({ recientes: tab === 'historial' ? 'vacio' : 'sesiones' });
      const { ctx, p, errs } = await abrir(b, S, { w: 1920, h: 1080, hash: tab === 'inicio' ? '' : `#${tab}`, reloj: AHORA_FIJO });
      if (tab === 'historial') { await p.waitForSelector('.subir'); await subir(p, hist().zipAmpliado); await esperarHistorial(p); }
      else if (tab === 'biblioteca') await esperarBiblioteca(p);
      else if (tab === 'inicio') await esperarInicio(p);
      else { await p.waitForFunction(() => !document.querySelector('#vista [aria-busy="true"], #vista .sk'), null, { timeout: 20000 }); await p.evaluate(() => document.fonts.ready); await cargarImagenes(p); await p.waitForTimeout(400); }
      const d = await desborde(p);
      ok(d.scroll === 0 && d.fuera.length === 0, `nada se sale a 1920 (${tab})`, d);
      ok(excepciones(errs).length === 0, `sin excepciones (${tab})`, errs);
      const ind = await p.evaluate(() => ({ vis: getComputedStyle(document.querySelector('.indice')).display, fichas: document.querySelectorAll('.ficha').length,  txt: document.querySelector('.rail')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 300) }));
      ok(ind.vis === 'grid' && ind.fichas === 1, `ficha a la izquierda (${tab})`, ind);
      // Tu nº 1, tu canción y tus géneros ya tienen su pestaña: aquí no se repiten.
      ok(!/Tu nº 1|Tu canción/.test(ind.txt) && /Hoy llevas/.test(ind.txt) && /Este mes/.test(ind.txt) && /Comparar periodos/.test(ind.txt) && /Atajos/.test(ind.txt), `«Tu mes» y los atajos (${tab})`, ind.txt);
      const cabe = await p.$eval('.indice', (n) => n.scrollHeight - n.clientHeight);
      ok(cabe <= 1, `la columna de la izquierda cabe entera a 1920×1080 (${tab})`, cabe);
      await captura(p, `ancho-${tab}`, { completa: true });
      await ctx.close();
    }
  },

  // «Hoy llevas» (pantalla ancha) sale de todo el historial, no de las 50 últimas: escuchas de hoy más antiguas que
  // las 50 y de días atrás del mes, metidas en el diario, suman al momento.
  async hoy(b) {
    const S = escenario({ recientes: 'sesiones' });
    const { ctx, p, errs } = await abrir(b, S, { w: 1920, h: 1080, reloj: AHORA_FIJO });
    await esperarInicio(p);
    await p.waitForFunction(() => /\d/.test(document.querySelector('.rail-hoy b')?.textContent ?? ''));
    await p.waitForTimeout(300);
    const leer = () => p.evaluate(() => ({ hoy: document.querySelector('.rail-hoy b').textContent, sub: document.querySelector('.rail-hoy > span').textContent, mes: document.querySelector('.rail-cmp b').textContent, cmp: document.querySelector('.rail-cmp > span').textContent }));
    const min = (t) => { const m = /(?:(\d+)\sh\s)?(\d+)\smin/.exec(t); return m ? (+(m[1] ?? 0)) * 60 + +m[2] : NaN; };
    const antes = await leer();
    ok(!/50/.test(antes.sub) && /\d/.test(antes.mes) && /noviembre/.test(antes.cmp), 'ya no habla de las 50 últimas: dice lo del mes, frente a noviembre', antes);
    const extra = [
      ['2026-12-09T03:00:00+01:00', 200000], ['2026-12-09T04:00:00+01:00', 200000], ['2026-12-09T05:00:00+01:00', 200000],
      ['2026-12-03T12:00:00+01:00', 240000], ['2026-12-03T13:00:00+01:00', 240000], ['2026-11-30T12:00:00+01:00', 600000],
    ].map(([f, d], i) => ({ f: Date.parse(f), d, n: `Vieja ${i}`, a: 'Alguien', id: `vieja-${i}` }));
    await p.evaluate((extra) => new Promise((ok, mal) => {
      const r = indexedDB.open('escuchas');
      r.onerror = () => mal(r.error);
      r.onsuccess = () => {
        const db = r.result, st = db.transaction('historial', 'readwrite').objectStore('historial'), g = st.get('diario:usuario-prueba');
        g.onsuccess = () => {
          const e = [...extra, ...g.result.e].sort((x, y) => x.f - y.f);
          const w = st.put({ v: 1, e }, 'diario:usuario-prueba');
          w.onsuccess = () => { db.close(); dispatchEvent(new CustomEvent('diario', { detail: 'usuario-prueba' })); ok(); };
          w.onerror = () => mal(w.error);
        };
      };
    }), extra);
    await p.waitForFunction((h) => document.querySelector('.rail-hoy b').textContent !== h, antes.hoy);
    const despues = await leer();
    ok(min(despues.hoy) - min(antes.hoy) === 10, 'hoy suma las de esta madrugada, más antiguas que las 50', [antes, despues]);
    ok(min(despues.mes) - min(antes.mes) === 18, 'el mes suma también las de días atrás (y no las de noviembre)', [antes, despues]);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await captura(p, 'ancho-hoy-llevas');
    await ctx.close();
  },

  // Las mejoras del 14-dic: sesiones plegadas en Recientes, canciones olvidadas, crear playlists con un clic y
  // comparar periodos en el Historial.
  async mejoras(b) {
    {
      const S = escenario({ ahora: 'nada', recientes: 'sesiones' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#recientes', reloj: AHORA_FIJO });
      await esperarInicio(p);
      await p.waitForSelector('#dias .ses');
      const pl = await p.$$eval('#dias .ses', (n) => n.map((x) => x.classList.contains('plegada')));
      ok(pl.length === 5 && pl[0] === false && pl.slice(1).every(Boolean), 'recientes: solo la sesión más reciente abierta', pl);
      ok(!(await p.isVisible('#dias .ses.plegada ol')), 'recientes: las plegadas, solo su cabecera');
      const seg = '#dias .day:first-child .ses:nth-of-type(2)';
      await p.click(`${seg} button.ses-h`);
      ok(await p.isVisible(`${seg} ol`) && (await p.getAttribute(`${seg} button.ses-h`, 'aria-expanded')) === 'true', 'recientes: se abre al pulsar su cabecera');
      await p.evaluate(() => dispatchEvent(new CustomEvent('envivo', { detail: { acabo: false, saltada: false } })));
      await p.waitForTimeout(300);
      ok(await p.isVisible(`${seg} ol`), 'recientes: la abierta a mano sigue abierta al repintar');
      await captura(p, 'mejoras-recientes-plegadas');
      ok(excepciones(errs).length === 0, 'recientes: sin excepciones', errs);
      await ctx.close();
    }
    {
      const S = escenario({ olvidadas: true });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#canciones' });
      await esperarInicio(p);
      await pest(p, 'olvidadas');
      await p.waitForFunction(() => !document.querySelector('#olv[aria-busy]'));
      const olv = await p.$$eval('#olv li b', (n) => n.map((x) => x.textContent));
      ok(olv.length === 10 && olv[0] === RELLENO_CAN[0].name && /12 canciones estaban/.test(await txt(p, '#olv-p')), 'olvidadas: las del año que no están en 4 semanas (10 a la vista)', [olv, await txt(p, '#olv-p')]);
      await p.click('#crear-olv .btn-crear');
      await p.waitForSelector('#crear-olv a.btn', { timeout: 8000 }).catch(() => {});
      const posts = S.api.filter((e) => e.metodo === 'POST');
      ok(posts[0]?.p === '/me/playlists' && posts[0].cuerpo?.name === 'Tus olvidadas' && posts[0].cuerpo?.public === false, 'crear: una playlist privada «Tus olvidadas»', posts.map((e) => e.p));
      const uris = posts.filter((e) => e.p === '/playlists/pl-nueva/items').flatMap((e) => e.cuerpo.uris);
      ok(uris.length === 12 && uris.every((u) => u.startsWith('spotify:track:')), 'crear: con las 12 olvidadas', uris.length);
      ok((await p.getAttribute('#crear-olv a.btn', 'href')) === 'https://open.spotify.com/playlist/pl-nueva' && /^Hecha: «Tus olvidadas»/.test(await txt(p, '#crear-olv .crear-nota')), 'crear: luego, el enlace para abrirla', await txt(p, '#crear-olv .crear-nota'));
      await p.$eval('#olv-card', (e) => e.scrollIntoView());
      await captura(p, 'mejoras-olvidadas');
      ok(excepciones(errs).length === 0, 'olvidadas: sin excepciones', errs);
      await ctx.close();
    }
    {
      // Una sesión de antes del permiso de crear: el primer clic explica y el segundo lleva a Spotify.
      const S = escenario();
      const { ctx, p } = await abrir(b, S, { hash: '#canciones', scope: SCOPES.replace(' playlist-modify-private', '') });
      await esperarInicio(p);
      await p.waitForFunction(() => !document.querySelector('#crear-top .btn-crear[disabled]'));
      await p.click('#crear-top .btn-crear');
      ok(/permiso nuevo/.test(await txt(p, '#crear-top .crear-nota')) && S.api.every((e) => e.metodo !== 'POST'), 'sin permiso: lo explica y no crea nada', await txt(p, '#crear-top .crear-nota'));
      await p.click('#crear-top .btn-crear');
      await p.waitForTimeout(1500);
      ok(/playlist-modify-private/.test(S.authorize?.scope ?? ''), 'sin permiso: el segundo clic lo pide en Spotify', S.authorize?.scope);
      await ctx.close();
    }
    {
      const S = escenario({ recientes: 'sesiones' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial/comparar', reloj: AHORA_FIJO });
      await esperarHistorial(p);
      ok(await p.isVisible('#cmp-card') && (await txt(p, '#cmp-h')) === 'Este mes frente a noviembre', 'comparar: #historial/comparar abre esa pestaña', await txt(p, '#cmp-h'));
      ok((await p.$$('#cmp-art li')).length === 5 && (await p.$$('#cmp-can li')).length === 5, 'comparar: tus 5 artistas y tus 5 canciones');
      await p.click('#cmp-seg button[data-u="semana"]');
      ok((await txt(p, '#cmp-h')) === 'Esta semana frente a la semana pasada', 'comparar: por semana', await txt(p, '#cmp-h'));
      await captura(p, 'mejoras-comparar');
      await pest(p, 'resumen');
      ok(await p.isVisible('#espera-card') && /^Vuelve en \d+ días?$/.test(await txt(p, '#espera-h')), 'pocos días: «vuelve en X días»', await txt(p, '#espera-h'));
      ok(excepciones(errs).length === 0, 'comparar: sin excepciones', errs);
      await ctx.close();
    }
  },

  // Segunda revisión del 14-dic: sub-pestañas de Canciones en el escritorio, textos plegados, «—», olvidadas con su
  // artista aún en el top, días completos, barra de abajo, degradado, tamaños en la escala, Comparar, olvidados y racha.
  async revision2(b) {
    {
      const S = escenario({ olvidadas: true, ahora: 'nada', recientes: 'sesiones' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#canciones' });
      await esperarInicio(p);
      ok(await p.isVisible('#pestanas'), 'canciones (escritorio): con sub-pestañas');
      ok(await p.isVisible('#setlist') && !(await p.isVisible('#contadas')) && !(await p.isVisible('#olv-card')), 'canciones (escritorio): solo se ve Tu setlist');
      await p.waitForSelector('details.cont-desde:not([hidden])');
      ok(!(await p.$eval('details.cont-desde', (d) => d.open)) && !(await p.isVisible('.cont-desde-txt')), 'canciones: «cómo leer estas cifras», plegado');
      await p.click('details.cont-desde summary');
      ok(/El orden es el que da Spotify/.test(await txt(p, '.cont-desde-txt')), 'canciones: se abre con la explicación', await txt(p, '.cont-desde-txt'));
      await p.click('details.cont-desde summary');
      await p.waitForSelector('#t1 .cont:not(:empty)', { timeout: 15000 });
      const conts = await p.$$eval('#t1 .cont, #t2 .cont', (n) => n.map((x) => x.textContent));
      ok(!conts.some((c) => c.startsWith('Sin contar')), 'canciones: nada visible dice «Sin contar aún»', conts);
      await captura(p, 'rev2-canciones-escritorio');
      const alto = await p.evaluate(() => document.documentElement.scrollHeight / innerHeight);
      ok(alto < 3.2, 'canciones (escritorio): ya no son 5 pantallas', alto.toFixed(1));
      await pest(p, 'olvidadas');
      await p.waitForFunction(() => !document.querySelector('#olv[aria-busy]'));
      const olv = await p.$$eval('#olv li', (n) => n.map((x) => [x.querySelector('b')?.textContent, x.querySelector('.olv-sigue')?.textContent ?? '']));
      const conNota = olv.filter(([, n]) => n);
      ok(conNota.length > 0 && conNota.length < olv.length && conNota.every(([, n]) => /^(Bad Bunny|ROSALÍA|Quevedo|Feid|KAROL G) sigue en tu top del mes con \d+ canci(ón|ones)$/.test(n)), 'olvidadas: las de artistas que siguen en tu top del mes, con su nota', olv);
      ok(/canción a canción/.test(await txt(p, '#olv-p')), 'olvidadas: lo explica', await txt(p, '#olv-p'));
      await p.$eval('#olv-card', (e) => e.scrollIntoView());
      await captura(p, 'rev2-olvidadas');
      ok(excepciones(errs).length === 0, 'canciones: sin excepciones', errs);
      await ctx.close();
    }
    {
      const S = escenario({ ahora: 'nada', recientes: 'sesiones', cincuenta: true });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', reloj: AHORA_FIJO });
      await esperarInicio(p);
      await pest(p, 'comparar');
      ok(await p.isVisible('#cmp-card'), 'artistas: pestaña Comparar');
      await p.waitForSelector('#cmp-art:not([aria-busy]) li');
      ok((await p.$$('#cmp-art li:not(.vacio)')).length > 0 && /frente a/.test(await txt(p, '#cmp-h')), 'artistas › comparar: tus artistas del mes', await txt(p, '#cmp-h'));
      await p.click('#cmp-seg button[data-u="semana"]');
      ok((await txt(p, '#cmp-h')) === 'Esta semana frente a la semana pasada', 'artistas › comparar: por semana', await txt(p, '#cmp-h'));
      await captura(p, 'rev2-artistas-comparar');
      await pest(p, 'olvidados');
      await p.waitForSelector('#olvidados:not([aria-busy])');
      const ol = await p.$$eval('#olvidados li', (n) => n.map((x) => x.textContent));
      ok(ol.length > 0 && (ol[0].includes('en tu año') || /No has olvidado/.test(ol[0])), 'artistas: olvidados', ol.slice(0, 3));
      await captura(p, 'rev2-artistas-olvidados');
      await p.goto(p.url().replace(/#.*$/, '#inicio'));
      await esperarInicio(p);
      await p.waitForSelector('#racha:not([hidden])', { timeout: 10000 }).catch(() => {});
      ok(await p.isVisible('#racha'), 'inicio: sale tu racha');
      ok(/seguidos con música|Hoy has puesto música/.test(await txt(p, '#racha .racha-txt b')) && /Próximo logro/.test(await txt(p, '#racha .racha-logro')), 'inicio: racha y próximo logro', await txt(p, '#racha'));
      await captura(p, 'rev2-inicio-racha');
      ok(excepciones(errs).length === 0, 'artistas: sin excepciones', errs);
      await ctx.close();
    }
    {
      const S = escenario({ recientes: 'sesiones' });
      const { ctx, p, errs } = await abrir(b, S, { hash: '#historial', reloj: AHORA_FIJO, w: 390, h: 844, movil: true, dsf: 2 });
      await esperarHistorial(p);
      const espera = await txt(p, '#espera-p');
      ok(/días? completos?|ni un día completo/.test(espera), 'historial: «días completos»', espera);
      const sub = await txt(p, '.title-row .sub'), hero = await txt(p, '#hero');
      const veces = (sub + hero).split(/[Dd]esde el \d/).length - 1;
      ok(veces <= 1, 'historial: «Desde el…» una sola vez arriba', [sub, hero]);
      // La barra de sub-pestañas no cabe: degradado a la derecha.
      const barra = await p.$eval('#pestanas', (x) => ({ der: x.classList.contains('sigue-der'), cabe: x.scrollWidth <= x.clientWidth + 2, mask: getComputedStyle(x).maskImage || getComputedStyle(x).webkitMaskImage }));
      ok(barra.cabe || (barra.der && /gradient/.test(barra.mask)), 'historial (móvil): degradado en el borde de las sub-pestañas', barra);
      await p.$eval('#pestanas', (e) => e.scrollIntoView({ block: 'center' }));
      await captura(p, 'rev2-historial-movil');
      // La barra de abajo: entre palabra y palabra, aire.
      const huecos = await p.$$eval('.bottom-tabs a span', (n) => n.map((x) => x.getBoundingClientRect()).map((r, i, a) => (i ? r.left - a[i - 1].right : 99)));
      ok(Math.min(...huecos) >= 8, 'móvil: las palabras de la barra de abajo no se tocan (390 px)', huecos.map(Math.round));
      await p.setViewportSize({ width: 360, height: 780 });
      await p.waitForTimeout(100);
      const h360 = await p.$$eval('.bottom-tabs a span', (n) => n.map((x) => x.getBoundingClientRect()).map((r, i, a) => (i ? r.left - a[i - 1].right : 99)));
      ok(Math.min(...h360) >= 4, 'móvil: tampoco a 360 px (siete pestañas)', h360.map(Math.round));
      await captura(p, 'rev2-barra-abajo-360');
      ok(excepciones(errs).length === 0, 'historial: sin excepciones', errs);
      await ctx.close();
    }
    {
      // A 280 px, los nombres de las fotos encogen saltando por la escala (12/14/16/20/28…), nunca 13, 15, 19 px.
      const S = escenario({ cincuenta: true, largo: true });
      const { ctx, p, errs } = await abrir(b, S, { w: 280, h: 700, movil: true });
      await esperarInicio(p);
      const escala = new Set([12, 14, 16, 20, 28, 40, 64]);
      for (const tab of ['inicio', 'artistas']) {
        if (tab !== 'inicio') { await p.click(`.bottom-tabs a[data-tab="${tab}"]`); await p.waitForSelector('#t1 .nm'); await p.waitForTimeout(400); }
        const tam = await p.$$eval('.tiles .nm', (n) => n.filter((x) => x.getClientRects().length).map((x) => parseFloat(getComputedStyle(x).fontSize)));
        const fuera = [...new Set(tam)].filter((x) => !escala.has(x));
        ok(tam.length > 0 && !fuera.length, `280 px (${tab}): los nombres, en tamaños de la escala`, [...new Set(tam)]);
      }
      ok(excepciones(errs).length === 0, '280 px: sin excepciones', errs);
      await ctx.close();
    }
  },

  // Veces y minutos contados por la app desde que vinculaste: junto a cada puesto del top y en su pestaña propia.
  async contadas(b) {
    const S = escenario({ ahora: 'nada', recientes: 'sesiones' });
    const rec = sesiones50().map((x) => ({ fin: Date.parse(x.played_at), d: x.track.duration_ms, a: x.track.artists.map((y) => y.name), id: x.track.id, n: x.track.name }))
      .sort((x, y) => x.fin - y.fin);
    const porA = new Map(), porC = new Map();
    rec.forEach((x, i) => {
      const ms = Math.max(0, Math.min(x.d, i ? x.fin - rec[i - 1].fin : Infinity));
      for (const a of new Set(x.a)) { const o = porA.get(a) ?? { v: 0, ms: 0 }; o.ms += ms; if (ms >= 30000) o.v++; porA.set(a, o); }
      const o = porC.get(x.id) ?? { v: 0, ms: 0, n: x.n }; o.ms += ms; if (ms >= 30000) o.v++; porC.set(x.id, o);
    });
    const mejorA = [...porA].sort((x, y) => y[1].ms - x[1].ms || y[1].v - x[1].v)[0];
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', dsf: 2 });
    await p.waitForSelector('#t1 .cont:not(:empty)', { timeout: 15000 });
    ok(/^Cómo leer estas cifrasEl orden es el que da Spotify para tus últimas 4 semanas, sin cifras\. Las veces y minutos los cuenta la app desde el \d+ de \S+ de \d{4}, cuando vinculaste tu cuenta: .*iguales en 4 semanas, 6 meses y 1 año/.test(await txt(p, '#cartel .cont-desde')), 'artistas: separa el orden de Spotify y lo que cuenta la app, con la fecha', await txt(p, '#cartel .cont-desde'));
    // Un periodo que empieza después de vincular: solo cuenta lo de dentro (el diario de prueba es de varios días).
    const antes = await txt(p, '#contadas-sub');
    await p.evaluate(() => { const r = indexedDB.open('escuchas'); r.onsuccess = () => {
      const st = r.result.transaction('historial', 'readwrite').objectStore('historial'), g = st.get('diario:usuario-prueba');
      g.onsuccess = () => { const e = g.result.e.map((x, i) => (i < 5 ? { ...x, f: x.f - 40 * 864e5 } : x)).sort((a, b) => a.f - b.f); st.put({ v: 1, e }, 'diario:usuario-prueba').onsuccess = () => { r.result.close(); dispatchEvent(new CustomEvent('diario', { detail: 'usuario-prueba' })); }; };
    }; });
    await p.waitForFunction((a) => document.querySelector('#contadas-sub')?.textContent !== a, antes, { timeout: 5000 }).catch(() => {});
    ok(/los cuenta la app en las últimas 4 semanas, desde el /.test(await txt(p, '#cartel .cont-desde')), 'artistas: vinculado antes del periodo, cuenta solo el periodo', await txt(p, '#cartel .cont-desde'));
    ok(/^Por minutos, en las últimas 4 semanas \(desde el /.test(await txt(p, '#contadas-sub')), 'artistas: la pestaña dice que es del periodo', await txt(p, '#contadas-sub'));
    await p.click('.seg button[data-range="long_term"]');
    await p.waitForFunction(() => /desde el .*cuando vinculaste/.test(document.querySelector('#contadas-sub')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
    ok(/cuando vinculaste tu cuenta/.test(await txt(p, '#contadas-sub')), 'artistas: con 1 año, otra vez desde que vinculaste', await txt(p, '#contadas-sub'));
    const caps = await p.$$eval('#t1 li, #t2 li, #t3 li', (ls) => ls.map((l) => [l.querySelector('.nm')?.textContent, l.querySelector('.cont')?.textContent]));
    const bien = caps.filter(([nm, c]) => {
      const o = porA.get(nm);
      return o ? c === `${o.v} ${o.v === 1 ? 'vez' : 'veces'} · ${o.ms < 60000 ? '<1' : Math.round(o.ms / 60000)} min` : c === '—Sin contar aún';
    });
    ok(caps.length > 0 && bien.length === caps.length, 'artistas: cada puesto con sus veces y minutos', caps.filter((x) => !bien.includes(x)).slice(0, 4));
    ok(caps.some(([nm]) => porA.has(nm)), 'artistas: alguno del top está en el diario', caps.slice(0, 5));
    ok((await txt(p, '#hero .hero-cont')).length > 0, 'artistas: el de arriba también lleva su cifra', await txt(p, '#hero .hero-cont'));
    await pest(p, 'contadas');
    await p.waitForSelector('#contadas-cuerpo .cont-rank li');
    ok((await txt(p, "#contadas-cuerpo .cont-rank li:first-child b")) === mejorA[0] && (await txt(p, "#contadas-cuerpo .cont-rank li:first-child .v")).startsWith(`${mejorA[1].v} veces`), 'artistas: la pestaña ordena por minutos', [await txt(p, '#contadas-cuerpo .cont-rank li:first-child'), mejorA]);
    ok(/desde el \d+ de \S+ de \d{4}, cuando vinculaste tu cuenta/.test(await txt(p, '#contadas-sub')), 'artistas: la pestaña dice desde cuándo', await txt(p, '#contadas-sub'));
    await captura(p, 'contadas-artistas', { completa: true });
    await p.goto(p.url().replace(/#.*$/, '#canciones'));
    await p.waitForSelector('#t1 .cont:not(:empty)', { timeout: 15000 });
    const cs = await p.$$eval('#t1 li, #t2 li', (ls) => ls.map((l) => [l.querySelector('a')?.getAttribute('href'), l.querySelector('.cont')?.textContent]));
    const bienC = cs.filter(([u, c]) => {
      const o = porC.get(String(u).split('/').pop());
      return o ? c === `${o.v} ${o.v === 1 ? 'vez' : 'veces'} · ${o.ms < 60000 ? '<1' : Math.round(o.ms / 60000)} min` : c === '—Sin contar aún';
    });
    ok(cs.length > 0 && bienC.length === cs.length, 'canciones: cada puesto con sus veces y minutos', cs.filter((x) => !bienC.includes(x)).slice(0, 4));
    await captura(p, 'contadas-canciones', { completa: true });
    await pest(p, 'contadas');
    await p.waitForSelector('#contadas-cuerpo .cont-rank li');
    await captura(p, 'contadas-canciones-pestana', { completa: true });
    // Venías de Artistas: cuando el diario apunta algo, aquí se repinta el ranking de canciones, no el de artistas.
    await p.evaluate(() => dispatchEvent(new CustomEvent('diario', { detail: 'usuario-prueba' })));
    await p.waitForTimeout(800);
    const filas = await p.$$eval('#contadas-cuerpo .cont-rank li', (ls) => ls.map((l) => !!l.querySelector('.by')));
    ok(filas.length > 0 && filas.every(Boolean), 'canciones: tras apuntar, el ranking sigue siendo de canciones (no el de Artistas)', filas);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  // Lo que suena ahora cuenta al momento: pasados los 30 s ya es una vez más, y los minutos van subiendo.
  async contadasVivo(b) {
    const t = CANC[1];
    const S = escenario({ ahora: 'sonando', progreso: 40000, item: t, recientes: 'sesiones' });
    // Se entra por Artistas y se pasa a Canciones: lo de Artistas no tiene que seguir pintando aquí.
    const { ctx, p, errs } = await abrir(b, S, { hash: '#artistas', dsf: 2 });
    await p.waitForSelector('#contadas-cuerpo .cont-rank li', { state: 'attached', timeout: 15000 }).catch(() => {});
    await p.goto(p.url().replace(/#.*$/, '#canciones'));
    const sel = `#t1 li:has(a[href$="${t.id}"]) .cont`;
    // Lo que ya tenía el diario de esa canción (las 50 recientes), sin la de ahora.
    const rec = sesiones50().map((x) => ({ fin: Date.parse(x.played_at), d: x.track.duration_ms, id: x.track.id })).sort((x, y) => x.fin - y.fin);
    let v = 0;
    rec.forEach((x, i) => { const ms = Math.max(0, Math.min(x.d, i ? x.fin - rec[i - 1].fin : Infinity)); if (x.id === t.id && ms >= 30000) v++; });
    await p.waitForFunction(([s, n]) => (document.querySelector(s)?.textContent ?? '').startsWith(`${n} veces`), [sel, v + 1], { timeout: 15000 }).catch(() => {});
    const c = await txt(p, sel);
    ok(c.startsWith(`${v + 1} ${v + 1 === 1 ? 'vez' : 'veces'} · `) && c.endsWith('· sonando'), 'la que suena (40 s) ya cuenta una vez más y dice «sonando»', [c, v]);
    await p.waitForTimeout(6000);
    const filas = await p.$$eval('#contadas-cuerpo .cont-rank li', (ls) => ls.map((l) => !!l.querySelector('.by')));
    ok(filas.length > 0 && filas.every(Boolean), 'viniendo de Artistas y sonando algo, el ranking de Canciones sigue siendo de canciones', filas);
    await captura(p, 'contadas-sonando');
    // Sin recargar: cambia la canción y la nueva empieza a contar sola al pasar de los 30 s.
    const t2 = CANC[2], sel2 = `#t1 li:has(a[href$="${t2.id}"]) .cont`;
    const antes2 = await txt(p, sel2);
    S.item = t2; S.progreso = 5000;
    await p.waitForFunction((s) => /sonando/.test(document.querySelector(s)?.textContent ?? ''), sel2, { timeout: 40000 }).catch(() => {});
    ok(/sonando/.test(await txt(p, sel2)) && !/sonando/.test(await txt(p, sel)), 'sin recargar: la nueva dice «sonando» y la de antes ya no', [antes2, await txt(p, sel2), await txt(p, sel)]);
    S.progreso = 45000;
    await p.waitForFunction(([s, a]) => { const x = document.querySelector(s)?.textContent ?? ''; return /sonando/.test(x) && x.split(' ')[0] !== a.split(' ')[0]; }, [sel2, antes2], { timeout: 40000 }).catch(() => {});
    ok((await txt(p, sel2)).split(' ')[0] !== antes2.split(' ')[0], 'sin recargar: pasados los 30 s cuenta una vez más', [antes2, await txt(p, sel2)]);
    ok(excepciones(errs).length === 0, 'sin excepciones', errs);
    await ctx.close();
  },

  async sinid(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { sesion: false, dsf: 2 });
    await p.waitForSelector('.config');
    await p.evaluate(() => document.fonts.ready);
    ok(!(await p.$('[data-action="login"]')), 'sin Client ID no hay botón de entrar');
    ok((await txt(p, '.config')).includes(BASE), 'enseña la Redirect URI exacta');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await captura(p, 'entrar-sin-client-id-escritorio');
    await ctx.close();
  },
};

(async () => {
  const b = await chromium.launch();
  const nombres = SOLO.length ? SOLO : Object.keys(ESCENARIOS).filter((n) => n !== 'sinid');
  for (const n of nombres) {
    actual = n;
    const t0 = Date.now();
    console.log(`▶ ${n}`);
    try {
      await ESCENARIOS[n](b);
    } catch (e) {
      ok(false, `el escenario ${n} se rompió: ${e.message.split('\n')[0]}`);
    }
    const mios = resultados.filter((r) => r.esc === n);
    console.log(`  ${mios.filter((r) => r.ok).length}/${mios.length} bien · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  await b.close();
  const mal = resultados.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'informe.json'), JSON.stringify(resultados, null, 1));
  console.log(`\n${resultados.length - mal.length}/${resultados.length} comprobaciones bien`);
  for (const r of mal) console.log(`✗ [${r.esc}] ${r.msg}`, r.extra === undefined ? '' : JSON.stringify(r.extra).slice(0, 300));
  process.exit(mal.length ? 1 : 0);
})();
