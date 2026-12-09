// Inicio de sesión con Spotify usando Authorization Code + PKCE.
// No hace falta servidor ni client secret: todo vive en el navegador.

const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined;
const SCOPES = [
  'user-read-private',
  'user-top-read',
  'user-read-recently-played',
  'user-read-currently-playing',
  'user-library-read',
  'user-follow-read',
  'playlist-read-private',
].join(' ');

const TOKEN_KEY = 'ss.token';
const VERIFIER_KEY = 'ss.verifier';
const STATE_KEY = 'ss.state';

interface StoredToken {
  access_token: string;
  refresh_token?: string;
  expires_at: number; // epoch ms
}

export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).toString();
}

export function hasClientId(): boolean {
  return !!CLIENT_ID;
}

function randomString(bytes: number): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  return base64url(arr);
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
}

async function requestToken(body: Record<string, string>): Promise<StoredToken> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID ?? '', ...body }),
  });
  if (!res.ok) throw new Error(`Spotify rechazó el token (${res.status}): ${await res.text()}`);
  const json = await res.json();
  const prev = readToken();
  const token: StoredToken = {
    access_token: json.access_token,
    // Al refrescar, Spotify a veces no devuelve un refresh_token nuevo.
    refresh_token: json.refresh_token ?? prev?.refresh_token,
    expires_at: Date.now() + (json.expires_in - 60) * 1000,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token;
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
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  window.history.replaceState({}, '', redirectUri());
  if (error) throw new Error(`Spotify dijo: ${error}`);
  if (!verifier || state !== expected) throw new Error('El inicio de sesión no coincide; vuelve a intentarlo.');
  await requestToken({
    grant_type: 'authorization_code',
    code: code!,
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  });
}

/** Devuelve un access token válido, refrescándolo si ha caducado. */
export async function getAccessToken(): Promise<string | null> {
  const token = readToken();
  if (!token) return null;
  if (Date.now() < token.expires_at) return token.access_token;
  if (!token.refresh_token) { logout(); return null; }
  try {
    const fresh = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh_token });
    return fresh.access_token;
  } catch {
    logout();
    return null;
  }
}
