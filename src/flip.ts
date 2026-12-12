// Animación de reordenar (FLIP): se mide dónde está cada fila antes de volver a pintar y, ya pintado, cada una sale
// desde su sitio de antes y se desliza al nuevo. Así, si un artista adelanta a otro, se ve cómo le pasa por encima.
// Cada fila se reconoce por su data-k o por el enlace que lleva (dentro de la misma tarjeta).

type Medidas = Map<string, { x: number; y: number; rk: string }>;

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

const puesto = (el: HTMLElement) => el.querySelector('.rk, .n')?.textContent?.trim() ?? '';

/** Dónde está ahora cada fila. */
export function medir(root: ParentNode): Medidas {
  const m: Medidas = new Map();
  for (const [k, el] of claves(root)) {
    const r = el.getBoundingClientRect();
    if (r.width || r.height) m.set(k, { x: r.left, y: r.top, rk: puesto(el) });
  }
  return m;
}

/** Desliza cada fila desde donde estaba (`antes`) hasta donde está ahora; las nuevas aparecen. */
export function animar(root: ParentNode, antes: Medidas) {
  if (quieto() || !antes.size) return;
  for (const [k, el] of claves(root)) {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const v = antes.get(k);
    if (!v) {
      el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'ease-out' });
      continue;
    }
    const dx = v.x - r.left, dy = v.y - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    const sube = dy > 1 || (Math.abs(dy) <= 1 && dx > 1);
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

/** Mide, pinta (`pintarlo` debe dejarlo pintado en el acto o en microtareas) y anima en el siguiente fotograma. */
export function conFlip(root: HTMLElement, pintarlo: () => void) {
  const antes = medir(root);
  pintarlo();
  requestAnimationFrame(() => animar(root, antes));
}
