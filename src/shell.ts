// Armazón de la app con sesión: cabecera con pestañas y cuenta, la columna de la vista, «Sonando ahora»
import { clavePropia } from './auth';
// (tarjeta en escritorio, barra en el móvil) y las pestañas de abajo del móvil.
import type { User } from './api';
import { montarRail } from './ancho';
import { pieAutor } from './autor';
import { fotosCuandoSeVean } from './perezosa';
import { marca } from './logo';
import { aplicarPaleta, paletaActual, PALETAS, type Paleta } from './paleta';
import { TABS, type Tab } from './store';
import { esc, icon, pickImage, primerNombre } from './ui';

let quitar: AbortController | null = null;

export interface Shell { vista: HTMLElement; tarjeta: HTMLElement; barra: HTMLElement }

export function pintarShell(app: HTMLElement, user: User, { salir }: { salir: () => void }): Shell {
  quitarShell();
  quitar = new AbortController();
  const { signal } = quitar;
  const nombre = user.display_name?.trim() || user.id;
  const inicial = esc([...nombre][0]?.toUpperCase() ?? '·');
  // La foto de tu perfil de Spotify encima de la inicial: si no hay o no carga, se queda la inicial.
  // La del menú y la de la ficha del lateral están escondidas casi siempre: esperan a verse para descargarse.
  const foto = (css: number, escondida = false) => {
    const src = pickImage(user.images, css);
    return src ? `<img class="avatar-foto" ${escondida ? 'data-src' : 'src'}="${esc(src)}" alt="" width="${css}" height="${css}" referrerpolicy="no-referrer">` : '';
  };
  app.innerHTML = `
    <button class="saltar" type="button">Saltar al contenido</button>
    <header class="top">
      <a class="brand" href="#inicio">${marca}</a>
      <nav class="tabs" aria-label="Secciones">${TABS.map(([id, l]) => `<a href="#${id}" data-tab="${id}">${l}</a>`).join('')}</nav>
      <span class="spacer"></span>
      <div class="cuenta-wrap">
        <span class="cab-nm" aria-hidden="true">${esc(primerNombre(user) || nombre)}${icon('down')}</span>
        <button class="avatar" type="button" aria-label="Tu cuenta y la paleta" aria-haspopup="dialog" aria-expanded="false" aria-controls="cuenta">${inicial}${foto(36)}</button>
        <div class="cuenta" id="cuenta" role="dialog" aria-label="Tu cuenta" hidden>
          <div class="cuenta-quien"><span class="avatar" aria-hidden="true">${inicial}${foto(44, true)}</span><div><b>${esc(nombre)}</b><span>${clavePropia() ? 'Con tu propia clave de Spotify' : 'Con tu cuenta de Spotify'}</span></div></div>
          <fieldset class="paletas"><legend>Paleta</legend>
            <div class="pal-grid">${PALETAS.map(([k, l]) => `<label class="pal"><input type="radio" name="paleta" value="${k}"${k === paletaActual() ? ' checked' : ''}><span class="pal-mini" data-paleta="${k}" aria-hidden="true"><i></i><i></i><i></i></span><span class="pal-nm">${l}${icon('check')}</span></label>`).join('')}</div>
            <p class="pal-nota">Cada uno elige la suya. Se guarda en este dispositivo.</p>
          </fieldset>
          <a class="cuenta-admin" href="#admin" hidden>${icon('chart')}Panel de administración</a>
          <button class="cuenta-salir" type="button">Cerrar sesión</button>
        </div>
      </div>
    </header>
    <main>
      <div class="layout">
        <aside class="indice" aria-label="Tu perfil"><div class="ficha"><span class="avatar" aria-hidden="true">${inicial}${foto(96, true)}</span><b>${esc(nombre)}</b><span>${clavePropia() ? 'Con tu propia clave de Spotify' : 'Con tu cuenta de Spotify'}</span></div><div class="rail"></div></aside>
        <div class="content" id="vista" tabindex="-1"></div>
        <aside data-np="card"></aside>
        ${pieAutor()}
      </div>
    </main>
    <aside data-np="bar" class="only-mobile"></aside>
    <nav class="bottom-tabs" aria-label="Secciones">${TABS.map(([id, l, ic, corto]) => `<a href="#${id}" data-tab="${id}"${corto ? ` title="${l}"` : ''}>${icon(ic)}<span>${corto ?? l}</span></a>`).join('')}</nav>`;

  const vista = app.querySelector<HTMLElement>('#vista')!;
  app.querySelectorAll<HTMLImageElement>('.avatar-foto').forEach((im) => im.addEventListener('error', () => im.remove(), { once: true, signal }));
  fotosCuandoSeVean(app);
  app.querySelector('.saltar')!.addEventListener('click', () => vista.focus(), { signal });
  montarRail(app.querySelector<HTMLElement>('.rail')!, signal);

  // Menú de la cuenta: quién eres, la paleta y cerrar sesión.
  const wrap = app.querySelector<HTMLElement>('.cuenta-wrap')!;
  const btn = wrap.querySelector<HTMLButtonElement>('button.avatar')!;
  const menu = wrap.querySelector<HTMLElement>('.cuenta')!;
  const abrir = (on: boolean) => {
    menu.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) menu.querySelector<HTMLInputElement>('input:checked')?.focus();
  };
  btn.addEventListener('click', () => abrir(menu.hidden), { signal });
  wrap.querySelector('.cab-nm')!.addEventListener('click', () => btn.click(), { signal });
  document.addEventListener('click', (e) => { if (!menu.hidden && !wrap.contains(e.target as Node)) abrir(false); }, { signal });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { abrir(false); btn.focus(); } }, { signal });
  menu.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'paleta') aplicarPaleta(t.value as Paleta, true);
  }, { signal });
  menu.querySelector('.cuenta-salir')!.addEventListener('click', salir, { signal });
  menu.querySelector('.cuenta-admin')!.addEventListener('click', () => abrir(false), { signal });

  // La tarjeta fija va justo bajo la cabecera: se mide su alto real.
  const top = app.querySelector<HTMLElement>('header.top')!;
  const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--head-h', `${top.getBoundingClientRect().height}px`));
  ro.observe(top);
  signal.addEventListener('abort', () => ro.disconnect());

  return { vista, tarjeta: app.querySelector<HTMLElement>('[data-np="card"]')!, barra: app.querySelector<HTMLElement>('[data-np="bar"]')! };
}

export function quitarShell() {
  quitar?.abort();
  quitar = null;
}

export function marcarPestana(tab: Tab) {
  document.documentElement.dataset.pestana = tab; // en la app, el pie con tus redes solo sale en Inicio (bordes.css)
  document.querySelectorAll<HTMLAnchorElement>('[data-tab]').forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}
