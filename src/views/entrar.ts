// Entrar: la portada de la app sin sesión. Un cartel con lo que vas a ver y el botón para entrar con Spotify.
import { enApp } from '../amigos';
import { clavePropia, redirectUri } from '../auth';
import { pieAutor } from '../autor';
import { marca } from '../logo';
import { esNativa } from '../nativo';
import { logoCredito } from '../paleta';
import { esc, icon } from '../ui';
import { avisoHtml } from './avisos';

const punto = '<span class="dot" aria-hidden="true"></span>';

/**
 * `reintentar`: la sesión sigue guardada y el fallo es pasajero (sin red, Spotify caído o con prisa),
 * así que en vez de volver a entrar se ofrece probar otra vez.
 */
export function pintarEntrar(app: HTMLElement, { conClientId, error, reintentar = false }: { conClientId: boolean; error?: unknown; reintentar?: boolean }) {
  const propia = !!clavePropia();
  // Con el enlace de un amigo en un iPhone, quien ya tiene la app no necesita entrar aquí.
  const enlaceApp = enApp(location.hash.match(/^#amigo\/(\w+)$/)?.[1]?.toLowerCase() ?? '');
  app.innerHTML = `
    <header class="top"><a class="brand" href="${esNativa ? '#' : esc(redirectUri())}">${marca}</a></header>
    <main class="entrar">
      <section class="card hero">
        <div class="entrar-texto">
          <h1>Tu cartel, cuando tú quieras.</h1>
          <p>Tus artistas y canciones de las últimas 4 semanas, de 6 meses y del último año, y lo que suena ahora. Sin esperar a diciembre.</p>
          ${error ? avisoHtml(error, { donde: 'cuenta', reintentar }) : ''}
          ${reintentar ? '' : conClientId ? `
          <div class="actions"><button class="btn btn-ink" type="button" data-action="login">CONTINUAR CON SPOTIFY ${icon('out')}</button>${enlaceApp ? `<a class="btn btn-line" href="${enlaceApp}">ABRIR EN LA APP</a>` : ''}</div>
          <p class="entrar-nota">Entras en la web de Spotify. Aquí no hay contraseñas. Tu historial se guarda en la nube de Escuchas para verlo en todos tus dispositivos, y el dueño de la app puede consultarlo. La nube apunta cada hora lo que escuchas aunque no abras la app; se quita en Historial.</p>` : `
          <div class="actions"><a class="btn btn-ink" href="#tu-clave">CONECTAR CON MI CLAVE ${icon('out')}</a></div>
          <p class="entrar-nota">Para entrar, crea en un minuto tu app en developer.spotify.com y pega aquí su Client ID. Te guiamos paso a paso.</p>`}
          ${reintentar ? '' : `<ul class="entrar-otras">
            ${conClientId ? `<li>¿No te deja entrar? <a href="#tu-clave">${propia ? 'Cambia tu propia clave' : 'Usa tu propia clave'}</a></li>` : ''}
            <li>¿Sin cuenta? <a href="#historial">Sube el zip de tus datos de Spotify</a> y mira tu historial.</li>
          </ul>`}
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
