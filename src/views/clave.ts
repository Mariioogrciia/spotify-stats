// «Tu propia clave»: cómo crear tu app en developer.spotify.com y pegar aquí su Client ID, para entrar sin que nadie
// te dé de alta. Se llega con #tu-clave (o #tu-clave/<Client ID>, el enlace que un amigo te manda con la suya).
import { clavePropia, esClientId, guardarClavePropia, hayClaveApp, redirectUri } from '../auth';
import { pieAutor } from '../autor';
import { marca } from '../logo';
import { esNativa } from '../nativo';
import { logoCredito } from '../paleta';
import { esc, icon } from '../ui';

const PANEL = 'https://developer.spotify.com/dashboard';

/** La dirección pública de la web (para los enlaces que se comparten); en la app, solo si se ha configurado. */
export function urlPublica(): string | null {
  const publica = import.meta.env.VITE_URL_PUBLICA as string | undefined;
  if (publica) return publica.replace(/\/?$/, '/');
  if (esNativa) return null;
  return `${location.origin}${location.pathname}`;
}

const enlaceClave = (id: string) => { const u = urlPublica(); return u ? `${u}#tu-clave/${id}` : null; };

async function copiar(texto: string, boton: HTMLButtonElement) {
  try { await navigator.clipboard.writeText(texto); } catch {
    // Sin permiso para el portapapeles: se selecciona para copiarlo a mano.
    const r = document.createRange();
    r.selectNodeContents(boton.previousElementSibling ?? boton);
    getSelection()?.removeAllRanges(); getSelection()?.addRange(r);
    return;
  }
  const antes = boton.textContent;
  boton.textContent = 'COPIADO';
  setTimeout(() => { boton.textContent = antes; }, 1600);
}

/** `propuesta`: el Client ID que trae el enlace (#tu-clave/<id>), para dejarlo ya pegado. */
export function pintarClave(app: HTMLElement, propuesta = '', { alGuardar }: { alGuardar: () => void }) {
  const actual = clavePropia();
  const valor = esClientId(propuesta) ? propuesta : actual ?? '';
  const deAmigo = esClientId(propuesta) && propuesta.toLowerCase() !== actual;
  const uri = redirectUri();
  app.innerHTML = `
    <header class="top"><a class="brand" href="#">${marca}</a></header>
    <main class="entrar clave">
      <section class="card hero">
        <div class="entrar-texto">
          <h1>Tu propia clave.</h1>
          <p>Spotify solo deja entrar a 5 cuentas en cada app en pruebas. Con una app tuya no esperas a que nadie te dé de alta: se crea en un minuto y todo sigue pasando en tu navegador.</p>
          ${deAmigo ? `<p class="clave-amigo">${icon('check')} Te han pasado su clave: ya está pegada abajo. Solo entra si su dueño ha añadido tu correo de Spotify en «User Management».</p>` : ''}
          <ol class="clave-pasos">
            <li><span>Entra en <a href="${PANEL}" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> con tu cuenta de Spotify (tiene que ser Premium) y pulsa <b>«Create app»</b>. Nombre y descripción, los que quieras.</span></li>
            <li><span>En <b>«Redirect URIs»</b> pega esta dirección y pulsa «Add»:</span>
              <div class="clave-copia"><code>${esc(uri)}</code><button class="btn btn-line" type="button" data-copiar="${esc(uri)}">COPIAR</button></div></li>
            <li><span>En «Which API/SDKs are you planning to use?» marca <b>«Web API»</b>, acepta las condiciones y guarda.</span></li>
            <li><span>Copia el <b>«Client ID»</b> que sale arriba y pégalo aquí:</span>
              <form class="clave-form" novalidate>
                <label class="sr" for="clave-id">Client ID</label>
                <input id="clave-id" name="id" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" placeholder="32 letras y números" value="${esc(valor)}">
                <button class="btn btn-ink" type="submit">GUARDAR Y ENTRAR ${icon('out')}</button>
              </form>
              <p class="estado" id="clave-estado" role="status"></p></li>
          </ol>
          <p class="entrar-nota">El Client ID no es secreto: se guarda solo en este dispositivo. Para que entren hasta 5 amigos con tu app, añade su correo de Spotify en «User Management» y pásales tu enlace.</p>
          ${actual ? `<div class="clave-tuya"><b>Tu enlace para amigos</b>${enlaceClave(actual) ? `<div class="clave-copia"><code>${esc(enlaceClave(actual)!)}</code><button class="btn btn-line" type="button" data-copiar="${esc(enlaceClave(actual)!)}">COPIAR</button></div>` : ''}
            ${hayClaveApp() ? '<button class="btn btn-line" type="button" data-action="quitar-clave">VOLVER A LA CLAVE DE ESCUCHAS</button>' : ''}</div>` : ''}
          <div class="actions"><a class="btn btn-line" href="#">VOLVER</a></div>
        </div>
      </section>
      <footer class="credit">Datos de <img class="logo-credito" src="${logoCredito()}" alt="Spotify" width="96" height="26"></footer>
      ${pieAutor()}
    </main>`;

  app.querySelectorAll<HTMLButtonElement>('[data-copiar]').forEach((b) => b.addEventListener('click', () => void copiar(b.dataset.copiar!, b)));
  const form = app.querySelector<HTMLFormElement>('.clave-form')!;
  const input = form.querySelector('input')!;
  const estado = app.querySelector<HTMLElement>('#clave-estado')!;
  input.addEventListener('input', () => { estado.textContent = ''; input.removeAttribute('aria-invalid'); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = input.value.trim();
    if (!esClientId(id)) {
      input.setAttribute('aria-invalid', 'true');
      estado.textContent = id ? 'Eso no parece un Client ID: son 32 letras (a-f) y números. Cópialo de «Settings» en tu app.' : 'Pega primero el Client ID de tu app.';
      input.focus();
      return;
    }
    guardarClavePropia(id);
    alGuardar();
  });
  app.querySelector('[data-action="quitar-clave"]')?.addEventListener('click', () => {
    guardarClavePropia(null);
    location.hash = '';
  });
}
