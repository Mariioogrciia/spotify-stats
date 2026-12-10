// Prueba la app de verdad (el build servido con vite preview) contra un Spotify SIMULADO: la entrada con PKCE,
// la renovación del token, la Web API con sus errores (403, 429, sin red…) y las portadas.
// Todo lo que devuelve es de prueba: los artistas y canciones del juego de datos de las maquetas, con sus
// portadas guardadas en design/maquetas/img. Las capturas llevan la etiqueta «DATOS SIMULADOS».
//
// Necesita Playwright con Chromium. Uso:
//   VITE_SPOTIFY_CLIENT_ID=prueba npm run build && npm run preview     (en otra terminal)
//   node pruebas/spotify-simulado.cjs [carpeta de capturas] [escenario,escenario…]
// El escenario «sinid» va aparte: con un build sin VITE_SPOTIFY_CLIENT_ID.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
const SCOPES = 'user-read-private user-top-read user-read-recently-played user-read-currently-playing user-read-playback-state';
const scdn = (rel) => 'https://i.scdn.co/image/' + path.basename(rel);
const idDe = (url) => url.split('/').pop();
const ARTISTAS = D.artists.map((a) => ({
  id: idDe(a.url), name: a.name, type: 'artist', uri: `spotify:artist:${idDe(a.url)}`, genres: [],
  images: [{ url: scdn(a.img), width: 640, height: 640 }, { url: scdn(a.img320), width: 320, height: 320 }],
  external_urls: { spotify: a.url },
}));
const AR = Object.fromEntries(ARTISTAS.map((a) => [a.name, a]));
const cancion = (t) => ({
  type: 'track', id: idDe(t.url), name: t.name, duration_ms: t.ms, explicit: !!t.explicit, uri: `spotify:track:${idDe(t.url)}`,
  artists: t.artists.split(', ').map((n) => ({ id: AR[n]?.id ?? null, name: n, type: 'artist' })),
  album: { name: t.name, images: [{ url: scdn(t.cover), width: 640, height: 640 }, { url: scdn(t.cover300), width: 300, height: 300 }, { url: scdn(t.cover64), width: 64, height: 64 }] },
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
const recientes = (n) => Array.from({ length: n }, (_, i) => ({
  track: CANC[(i * 3 + 1) % 10], played_at: new Date(Date.now() - (4 + i * 3.7) * 60000 - 20000).toISOString(), context: null,
}));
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

function escenario(o = {}) {
  return {
    me: 200, nombre: 'Mario', top: 'ok', ahora: 'sonando', item: null, progreso: 81000, cola: 'ok', recientes: 'ok', largo: false,
    refresh: 'ok', validos: new Set(['tok-1']), n: 2, api: [], cuentas: [], imagenes: 0, fuera: [], authorize: null, ritmo: 0,
    retraso: null, sinRed: null, cancelar: false, invalidarTrasMe: false, ...o,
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
  S.fuera.push(req.url());
  return route.abort();
}

function imagen(route, u, S) {
  S.imagenes++;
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
  if (p === '/me') {
    if (S.me === 403) return r(403, { error: { status: 403, message: 'Check settings on developer.spotify.com/dashboard, the user may not be registered.' } });
    const res = r(200, {
      id: 'usuario-prueba', account_id: 'usuario-prueba', display_name: S.nombre, images: [], type: 'user',
      uri: 'spotify:user:usuario-prueba', external_urls: { spotify: 'https://open.spotify.com/user/usuario-prueba' },
    });
    if (S.invalidarTrasMe) S.validos.delete(tok);
    return res;
  }
  if (p === '/me/top/artists' || p === '/me/top/tracks') {
    const rango = q.get('time_range') || 'medium_term', art = p.endsWith('artists');
    if (S.retraso?.[rango]) await dormir(S.retraso[rango]);
    if (art && S.top === 'cuota') return r(429, { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } });
    if (art && S.top === 'ritmo' && S.ritmo++ === 0) return r(429, { error: { status: 429, message: 'API rate limit exceeded' } }, { 'retry-after': '1' });
    if (S.top === 'vacio') return r(200, pagina([]));
    let items = (art ? TOP_ART : TOP_CAN)[rango];
    if (S.largo) items = art ? [...LARGOS, ...items.slice(2)] : [CANCION_LARGA, ...items.slice(1)];
    return r(200, pagina(items.slice(0, Number(q.get('limit') || 20))));
  }
  if (p === '/me/player/currently-playing') {
    if (S.ahora === 'nada') return r(204);
    const base = { timestamp: Date.now(), context: null, actions: { disallows: {} } };
    if (S.ahora === 'episodio') return r(200, { ...base, is_playing: true, progress_ms: 600000, currently_playing_type: 'episode', item: EPISODIO });
    if (S.ahora === 'anuncio') return r(200, { ...base, is_playing: true, progress_ms: 4000, currently_playing_type: 'ad', item: null });
    return r(200, { ...base, is_playing: S.ahora === 'sonando', progress_ms: S.progreso, currently_playing_type: 'track', item: S.item ?? AHORA });
  }
  if (p === '/me/player/queue') {
    if (S.cola === 403) return r(403, { error: { status: 403, message: 'Forbidden' } });
    return r(200, { currently_playing: S.item ?? AHORA, queue: S.cola === 'vacia' ? [] : COLA });
  }
  if (p === '/me/player/recently-played') {
    const lim = Number(q.get('limit') || 20);
    return r(200, { href: 'https://api.spotify.com/v1/me/player/recently-played', items: S.recientes === 'vacio' ? [] : recientes(lim), limit: lim, next: null, cursors: null });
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

async function abrir(b, S, { w = 1440, h = 900, sesion = true, paleta, hash = '', movil = false, oscuro = false, scope = SCOPES, caducado = false, dsf = 1 } = {}) {
  if (!sesion) { S.validos = new Set(); S.n = 1; }
  const token = { access_token: 'tok-1', refresh_token: 'ref-1', expires_at: caducado ? Date.now() - 1000 : Date.now() + 3.6e6, scope };
  const ctx = await b.newContext({
    viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: movil, hasTouch: movil,
    colorScheme: oscuro ? 'dark' : 'light', locale: 'es-ES', timezoneId: 'Europe/Madrid',
    storageState: sesion ? { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: 'ss.token', value: JSON.stringify(token) }] }] } : undefined,
  });
  await ctx.route('**/*', (route) => enrutar(route, S));
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(`${m.type()}: ${m.text()}`); });
  await p.goto(BASE + (paleta ? `?paleta=${paleta}` : '') + hash);
  return { ctx, p, errs };
}

const txt = (p, sel) => p.$eval(sel, (n) => n.textContent.trim());
const excepciones = (errs) => errs.filter((e) => e.startsWith('pageerror'));

async function cargarImagenes(p) {
  await p.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
    await Promise.all([...document.images].filter((i) => i.getAttribute('src')).map((i) => i.decode().catch(() => {})));
  });
}

async function esperarInicio(p) {
  await p.waitForSelector('#hero .nm, #hero .aviso');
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
  await etiquetar(p);
  await p.screenshot({ path: path.join(OUT, `${nombre}.jpg`), type: 'jpeg', quality: 86, fullPage: completa });
}

const CARD = '[data-np="card"]';
const cuenta = (S, pre) => S.api.filter((e) => (e.p + e.q).startsWith(pre)).length;

// ---------- Escenarios ----------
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
      const d = await desborde(p);
      ok(d.scroll <= 0 && !d.fuera.length, `sin desborde (${nom})`, d);
      const colgados = await p.$$eval('.tier .dot', (n) => n.filter((x) => !x.classList.contains('eol')).map((x) => {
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
    ok(a.scope === SCOPES, 'authorize: los 5 permisos justos', a.scope);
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
        ok(nuevos.join(' | ') === 'Bizarrap/nº 6 este mes | Aitana/nº 10 este mes | Tame Impala/nº 12 este mes | Billie Eilish/nº 17 este mes | Kendrick Lamar/nº 18 este mes', 'nuevos del mes', nuevos);
        ok(!(await p.$('.sec-head a')), 'sin enlaces a pestañas que aún no están');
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
        const bg = await p.evaluate((c) => getComputedStyle(document.querySelector(c)).getPropertyValue('--np-bg').trim(), CARD);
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
    ok(await p.isVisible(`${CARD} .np-hueco`) && await p.isVisible(`${CARD} .np-open`), 'hueco con icono y ABRIR SPOTIFY');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await captura(p, 'sonando-nada-escritorio');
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
    ok((await txt(p, '#hero .aviso b')) === 'Esto no está disponible ahora mismo', 'cuota agotada: aviso en el nº 1');
    ok(await p.isHidden('#resto'), 'sin el resto del cartel');
    ok(cuenta(S, '/me/top/artists?time_range=short_term') === 1, 'la cuota agotada no se reintenta', cuenta(S, '/me/top/artists?time_range=short_term'));
    ok((await p.$$eval('#tracks li', (n) => n.length)) === 5, 'las canciones salen igual');
    ok((await txt(p, '#new .aviso b')) === 'Esto no está disponible ahora mismo', '«Nuevos» también avisa');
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

  async pronto(b) {
    const S = escenario();
    const { ctx, p, errs } = await abrir(b, S, { dsf: 2 });
    await esperarInicio(p);
    await p.click('header nav a[data-tab="artistas"]');
    await p.waitForSelector('.pronto');
    ok((await txt(p, 'h1')) === 'Tus artistas' && (await p.title()) === 'Artistas · Escuchas', 'Artistas: título y pestaña del navegador');
    ok((await p.getAttribute('header nav a[data-tab="artistas"]', 'aria-current')) === 'page', 'pestaña marcada');
    ok(await p.evaluate(() => document.activeElement?.id === 'vista'), 'el foco va al contenido');
    ok((await p.getAttribute(CARD, 'data-modo')) === 'ahora', '«Sonando ahora» sigue en las otras pestañas');
    await captura(p, 'pronto-escritorio');
    for (const [tab, h1] of [['canciones', 'Tus canciones'], ['recientes', 'Recientes'], ['historial', 'Tu historial']]) {
      await p.evaluate((t) => { location.hash = t; }, tab);
      await p.waitForFunction((t) => document.querySelector('h1')?.textContent === t, h1);
      ok(true, `${tab}: «${h1}»`);
    }
    await p.click('.pronto a.btn');
    await p.waitForSelector('#hero .nm');
    ok(p.url().endsWith('#inicio') && (await p.title()) === 'Escuchas', 'IR A INICIO vuelve');
    ok(cuenta(S, '/me/top/artists?time_range=short_term') === 1, 'al volver a Inicio no se repiten peticiones');
    ok(errs.length === 0, 'sin errores de consola', errs);
    await ctx.close();
    const S2 = escenario();
    const r2 = await abrir(b, S2, { hash: '#historial' });
    await r2.p.waitForSelector('.pronto');
    ok((await txt(r2.p, 'h1')) === 'Tu historial' && cuenta(S2, '/me/top') === 0, 'abrir directamente #historial: su pestaña y sin pedir tops');
    await r2.ctx.close();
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
