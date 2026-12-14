// Inicio de sesión con Spotify usando Authorization Code + PKCE.
// No hace falta servidor ni client secret: todo vive en el navegador.
// En las apps (Android/iOS) la entrada se abre fuera y Spotify vuelve por un esquema propio: ver nativo.ts.
import { abrirFuera, esNativa, URI_NATIVA } from './nativo';

// El Client ID de Escuchas (el del build). Cada uno puede traer el suyo («Tu propia clave»): Spotify deja entrar
// solo a 5 cuentas por app en modo de pruebas, así que con una app propia no se depende de que te den de alta.
const CLIENT_ID_APP = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined;
const PROPIA_KEY = 'ss.clientId';
/** Un Client ID de Spotify: 32 caracteres hexadecimales. */
export const esClientId = (s: string) => /^[0-9a-f]{32}$/i.test(s.trim());
/** El Client ID propio guardado en este dispositivo, si hay. */
export function clavePropia(): string | null {
  const v = localStorage.getItem(PROPIA_KEY);
  return v && esClientId(v) ? v : null;
}
/** Si la app trae su propio Client ID (sin él, hace falta el tuyo para entrar). */
export const hayClaveApp = () => !!CLIENT_ID_APP;
const clientId = () => clavePropia() ?? CLIENT_ID_APP;
/**
 * Guarda (o quita, con null) tu Client ID. La sesión va atada al Client ID con el que se entró (se renueva con
 * él), así que al cambiarlo se cierra.
 */
export function guardarClavePropia(id: string | null): void {
  if (id && !esClientId(id)) throw new Error('Client ID no válido');
  if ((id?.trim().toLowerCase() ?? null) === clavePropia()?.toLowerCase()) return;
  logout();
  if (id) localStorage.setItem(PROPIA_KEY, id.trim().toLowerCase());
  else localStorage.removeItem(PROPIA_KEY);
}
// Solo lo que se usa: tops, lo último que sonó, lo que suena, la cola («Después») y, para la Biblioteca,
// tus playlists (también las privadas y las colaborativas), tus me gusta y álbumes guardados y a quién sigues.
// Solo escribe una cosa, y solo cuando tú lo pulsas: crear una playlist privada nueva («Tus olvidadas», tu top…).
// No toca tus playlists de antes, tus me gusta ni a quién sigues.
export const PERMISOS_BIBLIOTECA = ['playlist-read-private', 'playlist-read-collaborative', 'user-library-read', 'user-follow-read'];
export const PERMISO_CREAR = 'playlist-modify-private';
const SCOPES = [
  'user-read-private',
  'user-top-read',
  'user-read-recently-played',
  'user-read-currently-playing',
  'user-read-playback-state',
  ...PERMISOS_BIBLIOTECA,
  PERMISO_CREAR,
].join(' ');

const TOKEN_KEY = 'ss.token';
const VERIFIER_KEY = 'ss.verifier';
const STATE_KEY = 'ss.state';
/** La pestaña desde la que se fue a entrar (por ejemplo, para dar un permiso nuevo): se vuelve a ella. */
const VOLVER_KEY = 'ss.volver';
/** Si la entrada en curso es para dar a la nube su propia llave (segundo plano) y no para la sesión de aquí. */
const FONDO_KEY = 'ss.fondo';

interface StoredToken {
  access_token: string;
  refresh_token?: string;
  expires_at: number; // epoch ms
  scope?: string;
}

/** No se pudo hablar con Spotify (sin red). No es motivo para cerrar la sesión. */
export class SinConexion extends Error {}

/** La vuelta de Spotify no acabó en sesión: un título y qué hacer, para enseñarlos tal cual. */
export class EntradaFallida extends Error {
  constructor(public titulo: string, texto: string) {
    super(texto);
    this.name = 'EntradaFallida';
  }
}

// En la app, el navegador de la entrada es otro: el verifier tiene que sobrevivir a que el sistema cierre la app.
const temporal = (): Storage => (esNativa ? localStorage : sessionStorage);
// Cada vuelta de Spotify se canjea una sola vez (en la app puede llegar por dos caminos a la vez).
const canjeadas = new Set<string>();

export function redirectUri(): string {
  if (esNativa) return URI_NATIVA;
  return new URL(import.meta.env.BASE_URL, window.location.origin).toString();
}

export function hasClientId(): boolean {
  return !!clientId();
}

/** Si hay una sesión guardada en este navegador (aunque haya caducado). */
export const haySesion = () => readToken() !== null;

function randomString(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

function base64url(buf: Uint8Array): string {
  let s = '';
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function challengeFrom(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/**
 * Pide a Spotify una llave aparte para la nube (escuchas en segundo plano): es otra entrada, con su propio refresh
 * token, para que la nube y este dispositivo no se pisen al renovar. Al volver, se recoge con `tomarLlaveFondo`.
 */
export async function loginFondo(): Promise<void> {
  await login(true);
}
let llaveFondo: { rt: string; cid: string } | null = null;
/** Si se acaba de volver de Spotify con la llave para la nube (aún sin entregar). */
export const tieneLlaveFondo = () => llaveFondo !== null;
/** La llave para la nube que acaba de llegar de Spotify (una sola vez). */
export function tomarLlaveFondo() {
  const l = llaveFondo;
  llaveFondo = null;
  return l;
}

export async function login(fondo = false): Promise<void> {
  const CLIENT_ID = clientId();
  if (!CLIENT_ID) throw new Error('Falta el Client ID de Spotify');
  const verifier = randomString(64);
  const state = randomString(16);
  temporal().setItem(VERIFIER_KEY, verifier);
  temporal().setItem(STATE_KEY, state);
  if (fondo) temporal().setItem(FONDO_KEY, '1');
  else temporal().removeItem(FONDO_KEY);
  if (window.location.hash) temporal().setItem(VOLVER_KEY, window.location.hash);
  else temporal().removeItem(VOLVER_KEY);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challengeFrom(verifier),
    scope: SCOPES,
    state,
  });
  const url = `https://accounts.spotify.com/authorize?${params}`;
  if (esNativa) await abrirFuera(url);
  else window.location.assign(url);
}

export function logout(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem('escuchas-pausada'); // la canción en pausa de «Sonando ahora» es de esta cuenta
  temporal().removeItem(VERIFIER_KEY);
  temporal().removeItem(STATE_KEY);
}

async function pedirToken(body: Record<string, string>): Promise<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }> {
  let res: Response;
  try {
    res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId() ?? '', ...body }),
    });
  } catch {
    throw new SinConexion('Sin conexión con Spotify');
  }
  if (!res.ok) throw new Error(`Spotify rechazó el token (${res.status}): ${await res.text()}`);
  return res.json();
}

async function requestToken(body: Record<string, string>): Promise<StoredToken> {
  const json = await pedirToken(body);
  const prev = readToken();
  const token: StoredToken = {
    access_token: json.access_token,
    // Al renovar, Spotify a veces no devuelve un refresh_token nuevo.
    refresh_token: json.refresh_token ?? prev?.refresh_token,
    expires_at: Date.now() + (json.expires_in - 60) * 1000,
    scope: json.scope ?? prev?.scope,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token;
}

/** Si la sesión tiene ese permiso. Las sesiones guardadas sin la lista de permisos cuentan como que sí. */
export function tienePermiso(scope: string): boolean {
  const t = readToken();
  return !t?.scope || t.scope.split(' ').includes(scope);
}

function readToken(): StoredToken | null {
  const raw = localStorage.getItem(TOKEN_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw) as StoredToken; } catch { return null; }
}

/**
 * Si volvemos de Spotify con ?code=..., lo canjea por un token. En la web la vuelta es la propia página;
 * en la app llega aparte (`com.mariioogrciia.escuchas://callback?code=...`) y se pasa aquí.
 */
export async function handleRedirect(href: string = window.location.href): Promise<void> {
  if (canjeadas.has(href)) return;
  const url = new URL(href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (!code && !error) return;
  canjeadas.add(href);
  const state = url.searchParams.get('state');
  const verifier = temporal().getItem(VERIFIER_KEY);
  const expected = temporal().getItem(STATE_KEY);
  const volver = temporal().getItem(VOLVER_KEY) ?? '';
  const fondo = temporal().getItem(FONDO_KEY) === '1';
  temporal().removeItem(FONDO_KEY);
  temporal().removeItem(VERIFIER_KEY);
  temporal().removeItem(STATE_KEY);
  temporal().removeItem(VOLVER_KEY);
  const pestana = /^#[\w/-]*$/.test(volver) ? volver : '';
  // En la app la página no se ha ido a ningún sitio: solo se vuelve a la pestaña de antes.
  if (esNativa) { if (pestana) window.history.replaceState({}, '', pestana); }
  else window.history.replaceState({}, '', redirectUri() + pestana);
  // Lo del segundo plano no toca la sesión: si sale mal, se queda sin activar y ya está.
  if (fondo && (error || !verifier || state !== expected)) return;
  if (error === 'access_denied') throw new EntradaFallida('Has cancelado la entrada', 'No pasa nada: cuando quieras, vuelve a probar.');
  if (error) throw new EntradaFallida('Spotify no ha dejado entrar', `Spotify respondió «${error}». Vuelve a probar en un momento.`);
  if (!verifier || state !== expected) {
    throw new EntradaFallida('La entrada no coincide', 'Empezaste a entrar en otra pestaña o ha pasado demasiado rato. Vuelve a probar desde aquí.');
  }
  const canje = { grant_type: 'authorization_code', code: code!, redirect_uri: redirectUri(), code_verifier: verifier };
  try {
    if (fondo) {
      // La llave es para la nube: la sesión de este dispositivo se queda como estaba.
      const j = await pedirToken(canje).catch(() => null);
      if (j?.refresh_token) llaveFondo = { rt: j.refresh_token, cid: clientId() ?? '' };
      return;
    }
    await requestToken(canje);
  } catch (e) {
    if (e instanceof SinConexion) throw e;
    throw new EntradaFallida('No se pudo completar la entrada', 'Spotify no aceptó el código de entrada. Vuelve a probar.');
  }
}

// Una sola renovación a la vez: Spotify puede cambiar el refresh_token al renovar, y dos a la vez se pisarían.
let renovando: Promise<StoredToken | null> | null = null;

/**
 * Devuelve un access token válido, renovándolo si ha caducado. `rechazado` es el que Spotify acaba de
 * rechazar con un 401: se renueva aunque no haya caducado, salvo que otra petición ya lo haya cambiado.
 */
export async function getAccessToken(rechazado?: string): Promise<string | null> {
  const token = readToken();
  if (!token) return null;
  if (Date.now() < token.expires_at && token.access_token !== rechazado) return token.access_token;
  if (!token.refresh_token) { logout(); return null; }
  renovando ??= requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh_token })
    .catch((e) => {
      if (e instanceof SinConexion) throw e; // sin red: la sesión sigue, se vuelve a probar luego
      logout();
      return null;
    })
    .finally(() => { renovando = null; });
  return (await renovando)?.access_token ?? null;
}
