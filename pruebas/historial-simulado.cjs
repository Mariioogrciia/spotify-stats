// Un historial de escuchas INVENTADO para las pruebas, siempre el mismo, con el formato de la descarga de datos de
// Spotify: el historial ampliado (Streaming_History_Audio_*.json) y el de los datos de la cuenta
// (StreamingHistory_music_*.json y StreamingHistory_podcast_*.json), cada uno en su zip como los manda Spotify.
// Usa los artistas y canciones del juego de datos de las maquetas y, para lo demás, «Canción de prueba» y «Artista de
// prueba» (sin portada ni foto: nunca se inventa una). Las IP son de documentación (192.0.2.x) y el correo de
// Userdata.json es de ejemplo: la app no debe guardar las unas ni abrir el otro.
// También calcula, por su cuenta y sin el código de la app, las cifras que la app tiene que enseñar.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

// ---------- La hora de Madrid, con la regla de la UE (cambio el último domingo de marzo y de octubre, a la 1:00 UTC) ----------
function desfase(ms) {
  const y = new Date(ms).getUTCFullYear();
  const ultimoDomingo = (m) => { const d = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, d.getUTCDate() - d.getUTCDay(), 1); };
  return ms >= ultimoDomingo(2) && ms < ultimoDomingo(9) ? 7200e3 : 3600e3;
}
/** Año, mes (0-11), día, hora, minuto y día de la semana (lunes 0) en Madrid. */
function madrid(ms) {
  const l = new Date(ms + desfase(ms));
  return { y: l.getUTCFullYear(), m: l.getUTCMonth(), d: l.getUTCDate(), h: l.getUTCHours(), min: l.getUTCMinutes(), sem: (l.getUTCDay() + 6) % 7 };
}
/** El instante (ms) de una hora de Madrid (los segundos pueden pasarse de 59: se suman). */
function deMadrid(y, m, d, h, min, s = 0) {
  const w = Date.UTC(y, m, d, h, min, s);
  return w - desfase(w - 3600e3);
}
const fechaMadrid = (ms, conAnio = true) =>
  new Date(ms).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) });

function azar(semilla) {
  let a = semilla;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const elegir = (rnd, xs, peso) => {
  let r = rnd() * xs.reduce((s, x) => s + peso(x), 0);
  for (const x of xs) { r -= peso(x); if (r < 0) return x; }
  return xs[xs.length - 1];
};

// Cuánto pesa cada artista cada año, de 2019 a 2026: unos llegan, otros se van y Bad Bunny no falla nunca.
const PESOS = {
  'Bad Bunny': [8, 9, 9, 10, 9, 10, 9, 8], 'Arctic Monkeys': [10, 9, 8, 6, 4, 3, 3, 2], 'ROSALÍA': [3, 4, 5, 8, 9, 9, 10, 9],
  'C. Tangana': [6, 7, 8, 5, 4, 3, 3, 2], 'Quevedo': [0, 0, 0, 3, 8, 7, 6, 6], 'Daft Punk': [7, 6, 5, 3, 2, 2, 2, 1],
  'Frank Ocean': [5, 5, 4, 3, 3, 2, 2, 2], 'Tame Impala': [4, 4, 4, 3, 2, 2, 2, 3], 'KAROL G': [0, 1, 2, 4, 5, 4, 5, 6],
  'Feid': [0, 0, 1, 2, 3, 4, 4, 5], 'Rauw Alejandro': [0, 1, 2, 3, 3, 3, 2, 2], 'Myke Towers': [1, 2, 2, 2, 2, 2, 2, 2],
  'Bizarrap': [0, 0, 1, 2, 2, 2, 3, 4], 'Aitana': [1, 1, 1, 1, 1, 2, 2, 3], 'Dua Lipa': [2, 3, 3, 2, 2, 1, 1, 1],
  'The Weeknd': [3, 4, 3, 2, 2, 2, 1, 1], 'Billie Eilish': [2, 2, 2, 2, 2, 4, 4, 3], 'Kendrick Lamar': [1, 1, 1, 1, 1, 1, 2, 4],
};
const RITMO = [0.55, 0.85, 0.9, 1, 0.95, 1.1, 1.05, 0.95];
const ID22 = (s) => s.replace(/[^0-9A-Za-z]/g, '').padEnd(22, '0').slice(0, 22);

/**
 * Las canciones del historial: las de las maquetas (con su id) y «Canción de prueba» de cada artista. Las de los
 * artistas de las maquetas también las conoce el Spotify simulado (sin portada); las de los de prueba, no (dan 404 y
 * la app tiene que buscarlas por el nombre, sin encontrarlas).
 */
function catalogo(CANC, AR) {
  const canciones = [];
  for (const t of CANC) canciones.push({ id: t.id, nombre: t.name, artista: t.artists[0].name, ms: t.duration_ms, peso: 6, album: t.album.name });
  let k = 0;
  for (const nombre of Object.keys(PESOS)) {
    if (!AR[nombre]) throw new Error(`sin artista ${nombre}`);
    for (let i = 1; i <= 6; i++) {
      k++;
      canciones.push({ id: ID22(`hist${String(k).padStart(3, '0')}prueba`), nombre: `Canción de prueba ${k}`, artista: nombre, ms: 150000 + ((k * 7919) % 110000), peso: 2 / i, album: 'Disco de prueba', conocida: true });
    }
  }
  for (let a = 1; a <= 60; a++) {
    for (let i = 1; i <= 3; i++) {
      k++;
      canciones.push({ id: ID22(`hist${String(k).padStart(3, '0')}otra`), nombre: `Canción de prueba ${k}`, artista: `Artista de prueba ${a}`, ms: 140000 + ((k * 6007) % 120000), peso: 1 / i, album: 'Disco de prueba' });
    }
  }
  return canciones;
}

/** Todas las escuchas, del 3 de marzo de 2019 al 8 de diciembre de 2026, de la más antigua a la más reciente. */
function escuchas(canciones) {
  const rnd = azar(2019);
  const porArtista = new Map();
  for (const c of canciones) porArtista.set(c.artista, [...(porArtista.get(c.artista) ?? []), c]);
  const artistas = [...porArtista.keys()];
  const pesoArtista = (a, y) => (PESOS[a] ? PESOS[a][y - 2019] : 0.15);
  const musica = [], pods = [];
  // Cuándo acaba la última sesión: la siguiente empieza al menos diez minutos después (nunca dos a la vez).
  let libre = 0;
  const tocar = (inicio, y) => {
    let t = Math.max(inicio, libre + 600e3);
    const n = 3 + Math.floor(rnd() * 12);
    for (let k = 0; k < n; k++) {
      const a = elegir(rnd, artistas, (x) => pesoArtista(x, y));
      const c = elegir(rnd, porArtista.get(a), (x) => x.peso);
      const r = rnd(), salta = c.nombre === 'BIRDS OF A FEATHER' ? 0.55 : 0.17;
      const ms = r < salta ? Math.floor(rnd() * 29000) : r < salta + 0.06 ? 30000 + Math.floor(rnd() * (c.ms - 30000)) : c.ms;
      t += ms;
      musica.push({ t, ms, c });
      t += 1000 + Math.floor(rnd() * 4000);
    }
    libre = t;
  };
  // La primera, de C. Tangana, el 3 de marzo de 2019 a las 8:14.
  const primera = canciones.find((c) => c.nombre === 'Mala Mujer');
  const ini = deMadrid(2019, 2, 3, 8, 14, 5);
  musica.push({ t: ini + primera.ms, ms: primera.ms, c: primera });
  libre = ini + primera.ms;
  // Del 2 de enero al 23 de mayo de 2024 no falla ni un día; el resto, alguno se queda sin música.
  const racha = [Date.UTC(2024, 0, 2), Date.UTC(2024, 4, 23)];
  for (let dia = Date.UTC(2019, 2, 3); dia <= Date.UTC(2026, 11, 8); dia += 864e5) {
    const f = new Date(dia), y = f.getUTCFullYear(), m = f.getUTCMonth(), d = f.getUTCDate(), sem = (f.getUTCDay() + 6) % 7;
    const enRacha = dia >= racha[0] && dia <= racha[1];
    if (!enRacha && rnd() < 0.13) continue;
    const finde = sem >= 5, ritmo = RITMO[y - 2019];
    const franjas = finde ? [[12, 30, 0.55], [18, 0, 0.6], [23, 20, 0.85]] : [[8, 0, 0.8], [14, 30, 0.45], [19, 30, 0.65], [22, 30, 0.55]];
    if (sem === 4) franjas.push([23, 10, 0.6]);
    let alguna = false;
    for (const [h, min, p] of franjas) {
      if (rnd() > p * ritmo && !(enRacha && !alguna)) continue;
      alguna = true;
      tocar(deMadrid(y, m, d, h, min, Math.floor(rnd() * 3600)), y);
    }
    // Pódcast un par de tardes por semana.
    if (rnd() < 0.3) {
      const ms = 1200000 + Math.floor(rnd() * 1800000);
      pods.push({ t: deMadrid(y, m, d, 17, 0) + ms, ms, show: 'Programa de prueba', ep: `Episodio de prueba ${pods.length + 1}` });
    }
  }
  musica.sort((a, b) => a.t - b.t);
  return { musica, pods };
}

// ---------- Ficheros como los de Spotify ----------
const iso = (ms) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');
const VACIO = {
  master_metadata_track_name: null, master_metadata_album_artist_name: null, master_metadata_album_album_name: null, spotify_track_uri: null,
  episode_name: null, episode_show_name: null, spotify_episode_uri: null, audiobook_title: null, audiobook_uri: null,
  audiobook_chapter_uri: null, audiobook_chapter_title: null,
};
const registro = (t, ms, k) => ({
  ts: iso(t), platform: k % 3 ? 'android' : 'osx', ms_played: ms, conn_country: 'ES', ip_addr: `192.0.2.${(k % 250) + 1}`, ...VACIO,
  reason_start: k % 5 ? 'trackdone' : 'clickrow', reason_end: ms < 30000 ? (k % 7 ? 'fwdbtn' : 'backbtn') : k % 13 ? 'trackdone' : 'endplay',
  shuffle: k % 2 === 0, skipped: ms < 30000, offline: k % 17 === 0, offline_timestamp: null, incognito_mode: false,
});
const ampliado = (e, k) => ({
  ...registro(e.t, e.ms, k), master_metadata_track_name: e.c.nombre, master_metadata_album_artist_name: e.c.artista,
  master_metadata_album_album_name: e.c.album, spotify_track_uri: `spotify:track:${e.c.id}`,
});
const ampliadoPodcast = (e, k) => ({
  ...registro(e.t, e.ms, k), episode_name: e.ep, episode_show_name: e.show, spotify_episode_uri: 'spotify:episode:episodioprueba000000001', skipped: false, reason_end: 'endplay',
});
const finCuenta = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');

function crearZip(entradas) {
  const partes = [], central = [];
  let off = 0;
  for (const e of entradas) {
    const nombre = Buffer.from(e.nombre, 'utf8'), datos = Buffer.isBuffer(e.datos) ? e.datos : Buffer.from(e.datos, 'utf8');
    const comp = zlib.deflateRawSync(datos), crc = zlib.crc32(datos);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0x6000, 10); local.writeUInt16LE(0x5b89, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(datos.length, 22); local.writeUInt16LE(nombre.length, 26); local.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt16LE(0x6000, 12); cen.writeUInt16LE(0x5b89, 14); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20);
    cen.writeUInt32LE(datos.length, 24); cen.writeUInt16LE(nombre.length, 28); cen.writeUInt32LE(off, 42);
    partes.push(local, nombre, comp);
    central.push(cen, nombre);
    off += 30 + nombre.length + comp.length;
  }
  const cd = Buffer.concat(central), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(entradas.length, 8); fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(off, 16);
  return Buffer.concat([...partes, cd, fin]);
}

/** El fin del historial ampliado (se pidió antes, el 28 de noviembre) y el día desde el que traen los datos de la cuenta. */
const FIN_AMPLIADO = Date.UTC(2026, 10, 28, 22, 59);
const DESDE_CUENTA = Date.UTC(2025, 11, 8, 23, 0);
/** Las escuchas de los datos de la cuenta llevan la hora al minuto. */
const alMinuto = (e) => ({ ...e, t: Math.floor(e.t / 60000) * 60000 });

/** Escribe en una carpeta temporal los zips y los .json sueltos. Devuelve sus rutas y las escuchas de cada uno. */
function preparar(CANC, AR) {
  const canciones = catalogo(CANC, AR);
  const { musica, pods } = escuchas(canciones);
  const amp = musica.filter((e) => e.t <= FIN_AMPLIADO), ampPods = pods.filter((e) => e.t <= FIN_AMPLIADO);
  const cue = musica.filter((e) => e.t > DESDE_CUENTA), cuePods = pods.filter((e) => e.t > DESDE_CUENTA);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'escuchas-historial-'));

  // El ampliado, en trozos como los de Spotify, mezclando música y pódcast, con una entrada de audiolibro (va con los
  // pódcast, por su título) y, aparte, un fichero de vídeos (un pódcast en vídeo, que también cuenta).
  const registros = [...amp.map((e, k) => ({ t: e.t, r: ampliado(e, k) })), ...ampPods.map((e, k) => ({ t: e.t, r: ampliadoPodcast(e, k) }))]
    .sort((a, b) => a.t - b.t).map((x) => x.r);
  const libro = { t: Math.floor(Date.parse(registros[500].ts) / 1000) * 1000 - 60000, ms: 1800000, show: 'Audiolibro de prueba' };
  registros.splice(500, 0, { ...registro(libro.t, libro.ms, 7), audiobook_title: libro.show });
  const trozos = [];
  for (let i = 0; i < registros.length; i += 15000) {
    const r = registros.slice(i, i + 15000), y0 = r[0].ts.slice(0, 4), y1 = r[r.length - 1].ts.slice(0, 4);
    trozos.push({ nombre: `Spotify Extended Streaming History/Streaming_History_Audio_${y0 === y1 ? y0 : `${y0}-${y1}`}_${trozos.length}.json`, datos: JSON.stringify(r, null, 1) });
  }
  const enVideo = { t: Math.floor(amp[10].t / 1000) * 1000 + 3600e3, ms: 1500000, show: 'Programa de prueba', ep: 'Episodio en vídeo' };
  const video = [ampliadoPodcast(enVideo, 1)];
  ampPods.push(libro, enVideo);
  ampPods.sort((a, b) => a.t - b.t);
  const zipAmpliado = path.join(dir, 'my_spotify_data.zip');
  fs.writeFileSync(zipAmpliado, crearZip([
    ...trozos,
    { nombre: 'Spotify Extended Streaming History/Streaming_History_Video_2024.json', datos: JSON.stringify(video) },
    { nombre: 'Spotify Extended Streaming History/ReadMeFirst_ExtendedStreamingHistory.pdf', datos: Buffer.from('%PDF-1.4 de prueba') },
  ]));

  // Los datos de la cuenta: el último año, con la hora al minuto, más ficheros personales que no se deben abrir.
  const cuentaMusica = cue.map((e) => ({ endTime: finCuenta(e.t), artistName: e.c.artista, trackName: e.c.nombre, msPlayed: e.ms }));
  const cuentaPodcast = cuePods.map((e) => ({ endTime: finCuenta(e.t), podcastName: e.show, episodeName: e.ep, msPlayed: e.ms }));
  const jsonCuenta = path.join(dir, 'StreamingHistory_music_0.json'), jsonPodcast = path.join(dir, 'StreamingHistory_podcast_0.json');
  fs.writeFileSync(jsonCuenta, JSON.stringify(cuentaMusica, null, 2));
  fs.writeFileSync(jsonPodcast, JSON.stringify(cuentaPodcast, null, 2));
  const zipCuenta = path.join(dir, 'cuenta', 'my_spotify_data.zip');
  fs.mkdirSync(path.dirname(zipCuenta));
  fs.writeFileSync(zipCuenta, crearZip([
    { nombre: 'Spotify Account Data/StreamingHistory_music_0.json', datos: JSON.stringify(cuentaMusica, null, 2) },
    { nombre: 'Spotify Account Data/StreamingHistory_podcast_0.json', datos: JSON.stringify(cuentaPodcast, null, 2) },
    { nombre: 'Spotify Account Data/Userdata.json', datos: JSON.stringify({ username: 'usuario-prueba', email: 'persona@example.com', country: 'ES' }) },
    { nombre: 'Spotify Account Data/Identity.json', datos: JSON.stringify({ displayName: 'Persona de prueba' }) },
  ]));

  // Lo que no vale: un zip roto, un zip sin historial, un .json que no es del historial, otro con el nombre pero sin
  // escuchas y un .txt. Y uno del formato antiguo del ampliado (endsong_), que sí vale.
  const malos = {
    roto: path.join(dir, 'roto', 'my_spotify_data.zip'), sinHistorial: path.join(dir, 'otro', 'fotos.zip'),
    userdata: path.join(dir, 'Userdata.json'), raro: path.join(dir, 'raro', 'StreamingHistory_music_0.json'), texto: path.join(dir, 'notas.txt'),
    antiguo: path.join(dir, 'antiguo', 'endsong_0.json'),
  };
  for (const f of Object.values(malos)) fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(malos.roto, fs.readFileSync(zipCuenta).subarray(0, 4000));
  fs.writeFileSync(malos.sinHistorial, crearZip([{ nombre: 'fotos/leeme.txt', datos: 'nada' }]));
  fs.writeFileSync(malos.userdata, JSON.stringify({ email: 'persona@example.com' }));
  fs.writeFileSync(malos.raro, JSON.stringify({ hola: 'esto no es una lista' }));
  fs.writeFileSync(malos.texto, 'notas');
  fs.writeFileSync(malos.antiguo, JSON.stringify(amp.slice(0, 3).map((e, k) => ampliado(e, k))));
  // Las mismas tres y dos que Spotify apunta con todo en blanco menos cuándo y cuánto (10 y 5 minutos): cuentan.
  const sinNombre = path.join(dir, 'sin-nombre', 'Streaming_History_Audio_2019_0.json');
  fs.mkdirSync(path.dirname(sinNombre));
  const tras = Math.floor(amp[2].t / 1000) * 1000;
  fs.writeFileSync(sinNombre, JSON.stringify([...amp.slice(0, 3).map((e, k) => ampliado(e, k)), registro(tras + 700e3, 600000, 1), registro(tras + 1100e3, 300000, 2)]));

  return { dir, sinNombre, zipAmpliado, zipCuenta, jsonCuenta, jsonPodcast, malos, canciones, amp, ampPods, cue, cuePods };
}

// ---------- Las cifras esperadas, calculadas aquí y no con el código de la app ----------
const num = (n) => Math.round(n).toLocaleString('es-ES');

/** `escuchas`: { t (ms), ms, nombre, artista }; `pods`: { t, ms }. `anio`: null para todo. */
function esperado(escuchas, pods, anio = null) {
  const todas = escuchas.map((e) => ({ ...e, l: madrid(e.t) }));
  const xs = todas.filter((e) => anio === null || e.l.y === anio);
  const ms = xs.reduce((s, e) => s + e.ms, 0);
  const repro = xs.filter((e) => e.ms >= 30000);
  const clave = (e) => `${e.artista.toLowerCase()}|${e.nombre.toLowerCase()}`;
  const porArtista = new Map(), veces = new Map(), msC = new Map(), saltos = new Map();
  for (const e of xs) {
    porArtista.set(e.artista.toLowerCase(), (porArtista.get(e.artista.toLowerCase()) ?? 0) + e.ms);
    msC.set(clave(e), (msC.get(clave(e)) ?? 0) + e.ms);
    if (e.ms >= 30000) veces.set(clave(e), (veces.get(clave(e)) ?? 0) + 1);
    else saltos.set(clave(e), (saltos.get(clave(e)) ?? 0) + 1);
  }
  const nombreDe = new Map(xs.map((e) => [e.artista.toLowerCase(), e.artista]));
  const cancionDe = new Map(xs.map((e) => [clave(e), e]));
  const topArt = [...porArtista].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ nombre: nombreDe.get(k), ms: v }));
  const topCan = [...veces].sort((a, b) => b[1] - a[1] || msC.get(b[0]) - msC.get(a[0]))
    .map(([k, v]) => ({ nombre: cancionDe.get(k).nombre, artista: cancionDe.get(k).artista, veces: v, clave: k }));
  // Minutos por año (o por mes) y el mapa de calor.
  const porAnio = new Map(), porMes = new Map(), calor = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const e of xs) {
    porAnio.set(e.l.y, (porAnio.get(e.l.y) ?? 0) + e.ms);
    porMes.set(e.l.y * 12 + e.l.m, (porMes.get(e.l.y * 12 + e.l.m) ?? 0) + e.ms);
    calor[e.l.sem][e.l.h] += e.ms;
  }
  const porAnios = anio === null && porAnio.size >= 3;
  const deUnidad = porAnios ? porAnio : porMes;
  const claves = [...deUnidad.keys()], lo = Math.min(...claves), hi = Math.max(...claves);
  const periodos = Array.from({ length: hi - lo + 1 }, (_, k) => ({ clave: lo + k, ms: deUnidad.get(lo + k) ?? 0 }));
  const mejor = periodos.reduce((a, b) => (b.ms > a.ms ? b : a));
  let pico = [0, 0];
  calor.forEach((f, d) => f.forEach((v, h) => { if (v > calor[pico[0]][pico[1]]) pico = [d, h]; }));
  // Racha: días de Madrid seguidos con alguna reproducción.
  const dias = [...new Set(repro.map((e) => Date.UTC(e.l.y, e.l.m, e.l.d) / 864e5))].sort((a, b) => a - b);
  let racha = { n: 0 };
  for (let k = 0, ini = 0; k < dias.length; k++) {
    if (k && dias[k] !== dias[k - 1] + 1) ini = k;
    if (k - ini + 1 > racha.n) racha = { n: k - ini + 1, desde: dias[ini], hasta: dias[k] };
  }
  // El más fiel: el que más años (o meses) sale en el top 5 de cada uno.
  const porPeriodo = new Map();
  for (const e of xs) {
    const k = porAnios ? e.l.y : e.l.y * 12 + e.l.m, a = e.artista.toLowerCase();
    if (!porPeriodo.has(k)) porPeriodo.set(k, new Map());
    porPeriodo.get(k).set(a, (porPeriodo.get(k).get(a) ?? 0) + e.ms);
  }
  const enTop = new Map();
  for (const m of porPeriodo.values()) for (const [a] of [...m].sort((x, y) => y[1] - x[1]).slice(0, 5)) enTop.set(a, (enTop.get(a) ?? 0) + 1);
  const [fielK, fielN] = [...enTop].sort((x, y) => y[1] - x[1] || porArtista.get(y[0]) - porArtista.get(x[0]))[0];
  const [masSaltada, vecesSaltada] = [...saltos].sort((a, b) => b[1] - a[1])[0] ?? [];
  const p = repro[0];
  const podMs = pods.filter((e) => anio === null || madrid(e.t).y === anio).reduce((s, e) => s + e.ms, 0);
  // Los ficheros llevan la hora al segundo (o al minuto): el principio de una escucha es ese fin menos lo que sonó.
  const seg = (t) => Math.floor(t / 1000) * 1000;
  return {
    ms, min: ms / 60000, podMin: podMs / 60000, porAnios, periodos, mejor, calor,
    escuchas: xs.length, reproducciones: repro.length, canciones: veces.size, artistas: new Set(repro.map((e) => e.artista.toLowerCase())).size,
    saltadas: Math.round(((xs.length - repro.length) / xs.length) * 100), topArt, topCan, pico, racha,
    fiel: { nombre: nombreDe.get(fielK), en: fielN, de: porPeriodo.size },
    masSaltada: cancionDe.get(masSaltada)?.nombre, vecesSaltada, saltadaEnTop: topCan.slice(0, 100).some((x) => x.clave === masSaltada),
    primera: p && { nombre: p.nombre, inicio: seg(p.t) - p.ms }, desde: seg(xs[0].t) - xs[0].ms, hasta: seg(xs[xs.length - 1].t),
    talDia: anio === null ? talDia(xs, Date.now()) : null,
    xs, todas, pods: pods.filter((e) => anio === null || madrid(e.t).y === anio),
  };
}

/** Tal día como hoy (en Madrid): lo que más pusiste ese día en el año más reciente anterior al de hoy que tenga algo. */
function talDia(xs, hoyMs) {
  const hoy = madrid(hoyMs);
  for (let y = hoy.y - 1; y >= xs[0].l.y; y--) {
    if (new Date(Date.UTC(y, hoy.m, hoy.d)).getUTCDate() !== hoy.d) continue;
    const del = xs.filter((e) => e.l.y === y && e.l.m === hoy.m && e.l.d === hoy.d);
    const veces = new Map(), msC = new Map(), nombre = new Map();
    for (const e of del) {
      const k = `${e.artista.toLowerCase()}|${e.nombre.toLowerCase()}`;
      msC.set(k, (msC.get(k) ?? 0) + e.ms);
      if (!nombre.has(k)) nombre.set(k, e.nombre);
      if (e.ms >= 30000) veces.set(k, (veces.get(k) ?? 0) + 1);
    }
    if (!veces.size) continue;
    const [k, n] = [...veces].sort((a, b) => b[1] - a[1] || msC.get(b[0]) - msC.get(a[0]))[0];
    return { hace: hoy.y - y, dia: Date.UTC(y, hoy.m, hoy.d) / 864e5, nombre: nombre.get(k), veces: n, ms: del.reduce((s, e) => s + e.ms, 0) };
  }
  return null;
}

const plano = (xs) => xs.map((e) => ({ t: e.t, ms: e.ms, nombre: e.c.nombre, artista: e.c.artista }));
/** Lo que queda al subir solo los datos de la cuenta. */
const deCuenta = (h) => ({ musica: plano(h.cue.map(alMinuto)), pods: h.cuePods.map(alMinuto) });
/** Lo que queda al subir el ampliado y los datos de la cuenta: de los segundos, solo lo posterior al ampliado. */
function juntas(h) {
  const fin = Math.floor(Math.max(...h.amp.map((e) => e.t), ...h.ampPods.map((e) => e.t)) / 1000) * 1000;
  return {
    musica: plano([...h.amp, ...h.cue.map(alMinuto).filter((e) => e.t > fin)]),
    pods: [...h.ampPods, ...h.cuePods.map(alMinuto).filter((e) => e.t > fin)],
  };
}

module.exports = { preparar, esperado, juntas, deCuenta, plano, madrid, fechaMadrid, num, crearZip };
