// Paletas: cada uno elige la suya en el menú de la cuenta y se guarda en su dispositivo.
// Si nunca ha elegido, sigue al sistema (oscuro → Noche, claro → Cartel). Un ?paleta= en la dirección manda
// sin guardarse (sirve para capturas); al elegir otra en el menú, se quita.
import logoBlanco from './assets/spotify-logo-blanco.svg';
import logoNegro from './assets/spotify-logo-negro.svg';

export const PALETAS = [['cartel', 'Cartel'], ['riso', 'Riso'], ['cobalto', 'Cobalto'], ['noche', 'Noche']] as const;
export type Paleta = (typeof PALETAS)[number][0];

const CLAVE = 'escuchas-paleta';
const esPaleta = (p: unknown): p is Paleta => PALETAS.some(([k]) => k === p);

export const paletaActual = (): Paleta => {
  const p = document.documentElement.dataset.paleta;
  return esPaleta(p) ? p : 'cartel';
};

function guardada(): Paleta | null {
  try {
    const s = localStorage.getItem(CLAVE);
    return esPaleta(s) ? s : null;
  } catch {
    return null;
  }
}

/** El logo del crédito: el verde de Spotify solo va sobre blanco o negro; sobre los demás fondos, monocromo. */
export const logoCredito = () => (paletaActual() === 'noche' ? logoBlanco : logoNegro);

export function pintarLogos(root: ParentNode = document) {
  root.querySelectorAll<HTMLImageElement>('img.logo-credito').forEach((im) => { im.src = logoCredito(); });
}

/** La barra del navegador en el móvil, del color del fondo. */
export function colorDeBarra() {
  const meta = document.querySelector('meta[name="theme-color"]');
  const fondo = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  if (meta && fondo) meta.setAttribute('content', fondo);
}

export function aplicarPaleta(p: Paleta, guardar: boolean) {
  const html = document.documentElement;
  if (guardar) {
    try { localStorage.setItem(CLAVE, p); } catch { /* sin guardado: vale para esta visita */ }
    const u = new URL(location.href);
    if (u.searchParams.has('paleta')) { u.searchParams.delete('paleta'); history.replaceState(history.state, '', u); }
  }
  if (html.dataset.paleta === p) return;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    html.classList.add('paleta-cambia');
    setTimeout(() => html.classList.remove('paleta-cambia'), 450);
  }
  html.dataset.paleta = p;
  pintarLogos();
  colorDeBarra();
}

/** Mientras no haya una elegida, si el sistema pasa a oscuro o a claro, la paleta le sigue. */
export function seguirAlSistema() {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    if (!guardada() && !new URLSearchParams(location.search).has('paleta')) aplicarPaleta(e.matches ? 'noche' : 'cartel', false);
  });
}
