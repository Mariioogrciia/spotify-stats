// Inicio de sesión con Spotify usando Authorization Code + PKCE.
// No hace falta servidor ni client secret: todo vive en el navegador.

const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined;
// Solo lo que se usa: tops, lo último que sonó, lo que suena, la cola («Después») y, para la Biblioteca,
// tus playlists (también las privadas y las colaborativas), tus me gusta y álbumes guardados y a quién sigues.
// Todo es de lectura: Escuchas no cambia nada de tu cuenta.
export const PERMISOS_BIBLIOTECA = ['playlist-read-private', 'playlist-read-collaborative', 'user-library-read', 'user-follow-read'];
const SCOPES = [
  'user-read-private',
  'user-top-read',
  'user-read-recently-played',
  'user-read-currently-playing',
  'user-read-playback-state',
  ...PERMISOS_BIBLIOTECA,
].join(' ');

const TOKEN_KEY = 'ss.token';
const VERIFIER_KEY = 'ss.verifier';
const STATE_KEY = 'ss.state';
/** La pestaña desde la que se fue a entrar (por ejemplo, para dar un permiso nuevo): se vuelve a ella. */
const VOLVER_KEY = 'ss.volver';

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

export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).toString();
}

export function hasClientId(): boolean {
  return !!CLIENT_ID;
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

export async function login(): Promise<void> {
  if (!CLIENT_ID) throw new Error('Falta VITE_SPOTIFY_CLIENT_ID');
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  if (window.location.hash) sessionStorage.setItem(VOLVER_KEY, window.location.hash);
  else sessionStorage.removeItem(VOLVER_KEY);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challengeFrom(verifier),
    scope: SCOPES,
    state,
  });
  window.location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

export function logout(): void {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
}

async function requestToken(body: Record<string, string>): Promise<StoredToken> {
  let res: Response;
  try {
    res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID ?? '', ...body }),
    });
  } catch {
    throw new SinConexion('Sin conexión con Spotify');
  }
  if (!res.ok) throw new Error(`Spotify rechazó el token (${res.status}): ${await res.text()}`);
  const json = await res.json();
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

/** Si volvemos de Spotify con ?code=..., lo canjea por un token. */
export async function handleRedirect(): Promise<void> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (!code && !error) return;
  const state = url.searchParams.get('state');
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  const expected = sessionStorage.getItem(STATE_KEY);
  const volver = sessionStorage.getItem(VOLVER_KEY) ?? '';
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VOLVER_KEY);
  window.history.replaceState({}, '', redirectUri() + (/^#[\w/-]*$/.test(volver) ? volver : ''));
  if (error === 'access_denied') throw new EntradaFallida('Has cancelado la entrada', 'No pasa nada: cuando quieras, vuelve a probar.');
  if (error) throw new EntradaFallida('Spotify no ha dejado entrar', `Spotify respondió «${error}». Vuelve a probar en un momento.`);
  if (!verifier || state !== expected) {
    throw new EntradaFallida('La entrada no coincide', 'Empezaste a entrar en otra pestaña o ha pasado demasiado rato. Vuelve a probar desde aquí.');
  }
  try {
    await requestToken({
      grant_type: 'authorization_code',
      code: code!,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    });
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
