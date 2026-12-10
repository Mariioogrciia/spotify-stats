// Entrar: la portada de la app sin sesión. Un cartel con lo que vas a ver y el botón para entrar con Spotify.
import { redirectUri } from '../auth';
import { pieAutor } from '../autor';
import { logoCredito } from '../paleta';
import { esc, icon } from '../ui';
import { avisoHtml } from './avisos';

const punto = '<span class="dot" aria-hidden="true"></span>';

/**
 * `reintentar`: la sesión sigue guardada y el fallo es pasajero (sin red, Spotify caído o con prisa),
 * así que en vez de volver a entrar se ofrece probar otra vez.
 */
export function pintarEntrar(app: HTMLElement, { conClientId, error, reintentar = false }: { conClientId: boolean; error?: unknown; reintentar?: boolean }) {
  app.innerHTML = `
    <header class="top"><a class="brand" href="${esc(redirectUri())}">Escuchas</a></header>
    <main class="entrar">
      <section class="card hero">
        <div class="entrar-texto">
          <h1>Tu cartel, cuando tú quieras.</h1>
          <p>Tus artistas y canciones de las últimas 4 semanas, de 6 meses y del último año, y lo que suena ahora. Sin esperar a diciembre.</p>
          ${error ? avisoHtml(error, { donde: 'cuenta', reintentar }) : ''}
          ${reintentar ? '' : conClientId ? `
          <div class="actions"><button class="btn btn-ink" type="button" data-action="login">CONTINUAR CON SPOTIFY ${icon('out')}</button></div>
          <p class="entrar-nota">Entras en la web de Spotify. Aquí no hay contraseñas ni servidor: lo que ves se queda en este navegador.</p>` : `
          <div class="config">
            <b>Falta conectar la app con Spotify</b>
            <ol>
              <li>Crea una app en developer.spotify.com/dashboard y marca «Web API».</li>
              <li>En «Redirect URIs» añade <code>${esc(redirectUri())}</code></li>
              <li>Copia <code>.env.example</code> a <code>.env.local</code>, pon el Client ID en <code>VITE_SPOTIFY_CLIENT_ID</code> y vuelve a arrancar.</li>
            </ol>
          </div>`}
        </div>
        <ul class="entrar-cartel" aria-label="Lo que vas a ver">
          <li class="tier t1">Tu nº 1</li>
          <li class="tier t2">Tu cartel${punto}Tus canciones</li>
          <li class="tier t3">Lo que suena${punto}Los nuevos del mes</li>
          <li class="tier t4">4 semanas${punto}6 meses${punto}1 año</li>
        </ul>
      </section>
      <footer class="credit">Datos de <img class="logo-credito" src="${logoCredito()}" alt="Spotify" width="96" height="26"></footer>
      ${pieAutor()}
    </main>`;
}
