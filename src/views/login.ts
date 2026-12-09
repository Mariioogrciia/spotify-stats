import { redirectUri } from '../auth';
import { esc } from '../ui';

export function loginView(hasClientId: boolean, error = ''): string {
  return `<div class="login">
    <div class="vinyl" aria-hidden="true"><div class="vinyl-label"></div></div>
    <div class="login-body">
      <p class="eyebrow">Tus estadísticas, sin esperar a diciembre</p>
      <h1 class="login-title">Tu música,<br>en números.</h1>
      <p class="muted lead">Artistas y canciones que más escuchas, lo último que ha sonado y, con tu descarga de datos, cada minuto de tu historia en Spotify.</p>
      ${error}
      ${hasClientId
        ? `<button class="btn-primary" data-action="login">Continuar con Spotify</button>
           <p class="muted small">Inicias sesión en la web de Spotify. Sin contraseñas aquí ni servidores: todo se queda en tu navegador.</p>`
        : `<div class="note"><strong>Falta conectar la app con Spotify.</strong>
            <ol><li>Crea una app en developer.spotify.com/dashboard (marca «Web API»).</li>
            <li>Añade esta Redirect URI: <code>${esc(redirectUri())}</code></li>
            <li>Pon el Client ID en <code>.env.local</code> como <code>VITE_SPOTIFY_CLIENT_ID</code> y reinicia.</li></ol></div>`}
      <button class="btn-link" data-tab="historial">O explora tu historial descargado sin iniciar sesión →</button>
    </div>
  </div>`;
}
