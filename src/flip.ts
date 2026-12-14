// Animación de reordenar (FLIP): se mide dónde está cada fila antes de volver a pintar y, ya pintado, cada una sale
// desde su sitio de antes y se desliza al nuevo. Así, si un artista adelanta a otro, se ve cómo le pasa por encima.
// Cada fila se reconoce por su data-k o por el enlace que lleva (dentro de la misma tarjeta).

import { icon } from './ui';

type Medidas = Map<string, { x: number; y: number; rk: string; i: number }>;

const SEL = 'li';
const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function claves(root: ParentNode): Map<string, HTMLElement> {
  const out = new Map<string, HTMLElement>(), repes = new Set<string>();
  for (const el of root.querySelectorAll<HTMLElement>(SEL)) {
    const a = el.dataset.k ?? el.querySelector('a')?.getAttribute('href');
    if (!a || el.closest('[hidden]')) continue;
    const k = `${el.closest('section')?.id ?? ''}|${a}`;
    if (out.has(k)) repes.add(k);
    out.set(k, el);
  }
  for (const k of repes) out.delete(k); // repetida en la misma tarjeta: no se sabe cuál es cuál
  return out;
}

/** El orden dentro de su lista (los «Antes sonó», las sesiones…: lo que no lleva número de puesto). */
const sitio = (el: HTMLElement) => (el.parentElement ? [...el.parentElement.children].indexOf(el) : -1);
const puesto = (el: HTMLElement) => el.querySelector('.rk, .n')?.textContent?.trim() ?? '';

/**
 * Las flechas de lo que acaba de subir o bajar en directo (▲2, ▼1): se quedan un minuto y medio, también si la lista
 * se vuelve a pintar entre medias (en el Historial se repinta cada minuto mientras suena).
 */
const DURA = 90_000;
const flechas = new Map<string, { d: number; hasta: number }>();
function ponerFlecha(el: HTMLElement, d: number) {
  const rk = el.querySelector('.rk, .n');
  if (!rk || !d) return;
  el.querySelector('.flip-mov')?.remove();
  const n = Math.abs(d);
  // En las listas de filas va delante de la cifra de la derecha (minutos, veces): al lado del número lo tapaba.
  const dato = el.querySelector(':scope > .d, :scope > .v');
  (dato ?? rk).insertAdjacentHTML(dato ? 'afterbegin' : 'afterend', d > 0
    ? `<span class="mv up flip-mov"><span aria-hidden="true">${icon('up')}${n}</span><span class="sr">Acaba de subir ${n}</span></span>`
    : `<span class="mv down flip-mov"><span aria-hidden="true">${icon('dn')}${n}</span><span class="sr">Acaba de bajar ${n}</span></span>`);
}

/** Dónde está ahora cada fila. */
export function medir(root: ParentNode): Medidas {
  const m: Medidas = new Map();
  for (const [k, el] of claves(root)) {
    const r = el.getBoundingClientRect();
    if (r.width || r.height) m.set(k, { x: r.left, y: r.top, rk: puesto(el), i: sitio(el) });
  }
  return m;
}

/** Desliza cada fila desde donde estaba (`antes`) hasta donde está ahora; las nuevas aparecen. */
export function animar(root: ParentNode, antes: Medidas) {
  if (!antes.size) return;
  const ahora = Date.now();
  for (const [k, el] of claves(root)) {
    // Flecha si cambió de puesto (o si ya la tenía hace poco y la lista se ha vuelto a pintar).
    const v0 = antes.get(k), p0 = parseInt(v0?.rk ?? '', 10), p1 = parseInt(puesto(el), 10);
    if (v0 && p0 && p1 && p0 !== p1) {
      const viejo = flechas.get(k), d = (p0 - p1) + (viejo && viejo.hasta > ahora ? viejo.d : 0);
      flechas.set(k, { d, hasta: ahora + DURA });
    }
    const f = flechas.get(k);
    if (f && f.hasta > ahora) ponerFlecha(el, f.d);
    else if (f) flechas.delete(k);
  }
  if (quieto()) return;
  for (const [k, el] of claves(root)) {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const v = antes.get(k);
    if (!v) {
      el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'ease-out' });
      continue;
    }
    // Solo se mueve lo que ha cambiado de puesto (o de sitio en su lista, si no lleva número): si todo se corre un poco
    // porque una foto tarda en cargar o una tarjeta de arriba cambia de alto, no hay que animarlo.
    const p0 = parseInt(v.rk, 10), p1 = parseInt(puesto(el), 10), conPuesto = !!p0 && !!p1;
    const de = conPuesto ? p0 : v.i, a = conPuesto ? p1 : sitio(el);
    if (de === a) continue;
    const dx = v.x - r.left, dy = v.y - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    const sube = a < de && (conPuesto || dy > 1);
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    // La que sube va por encima de las demás y se ilumina un momento.
    if (sube) {
      el.classList.remove('flip-sube');
      void el.offsetWidth;
      el.classList.add('flip-sube');
      setTimeout(() => el.classList.remove('flip-sube'), 1700);
    }
  }
}

/**
 * Vuelve a poner las flechas vigentes en lo que se acaba de cambiar sin pasar por animar (una foto que llega tarde
 * y sustituye a su fila, por ejemplo).
 */
export function reponerFlechas(root: ParentNode) {
  const ahora = Date.now();
  for (const [k, el] of claves(root)) {
    const f = flechas.get(k);
    if (f && f.hasta > ahora && !el.querySelector('.flip-mov')) ponerFlecha(el, f.d);
  }
}

/** Quita las flechas cuando caducan, sin esperar a que se vuelva a pintar. */
setInterval(() => {
  const ahora = Date.now();
  for (const [k, f] of flechas) if (f.hasta <= ahora) flechas.delete(k);
  document.querySelectorAll<HTMLElement>('.flip-mov').forEach((x) => {
    const li = x.closest<HTMLElement>('li');
    const k = li && [...flechas.keys()].find((c) => c.endsWith(`|${li.dataset.k ?? li.querySelector('a')?.getAttribute('href')}`));
    if (!k) x.remove();
  });
}, 5_000);

/** Mide, pinta (`pintarlo` debe dejarlo pintado en el acto o en microtareas) y anima en el siguiente fotograma. */
export function conFlip(root: HTMLElement, pintarlo: () => void) {
  const antes = medir(root);
  pintarlo();
  requestAnimationFrame(() => animar(root, antes));
}
