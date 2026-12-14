// Textos grandes que tienen que caber: el nombre del nº 1, los nombres bajo las fotos y los puntos del cartel.

/** Baja el cuerpo hasta que el nombre entra en una línea; si ni así, lo deja partir en dos. */
function fit(el: HTMLElement) {
  if (!el.clientWidth) return;
  const movil = innerWidth <= 720;
  const min = movil ? 36 : 52;
  let s = Number(el.dataset.fit) * (movil ? 0.62 : 1);
  el.classList.remove('partido');
  el.style.fontSize = `${s}px`;
  while (el.scrollWidth > el.clientWidth + 1 && s > min) { s -= 2; el.style.fontSize = `${s}px`; }
  if (el.scrollWidth > el.clientWidth + 1) el.classList.add('partido');
}

/** La escala de tamaños de base.css (--fs-1..7): al encoger se salta de uno a otro, nunca a medias (13, 15, 19 px…). */
const ESCALA = [64, 40, 28, 20, 16, 14, 12];

/**
 * Si un nombre no cabe bajo su foto (SUPERESTRELLA), baja el cuerpo al tamaño de la escala de debajo (hasta un 70 %).
 * Si ni así: en una línea, los puntos suspensivos; si el nombre puede ocupar varias, se parte la palabra.
 */
function encoger(root: ParentNode) {
  for (const el of root.querySelectorAll<HTMLElement>('.tiles .nm')) {
    el.style.fontSize = '';
    el.classList.remove('parte');
    const base = parseFloat(getComputedStyle(el).fontSize);
    for (const s of ESCALA.filter((x) => x < base && x >= base * 0.7)) {
      if (el.scrollWidth <= el.clientWidth + 1) break;
      el.style.fontSize = `${s}px`;
    }
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).whiteSpace !== 'nowrap') el.classList.add('parte');
  }
}

/** Un punto separador nunca se queda colgando al final de una línea del cartel. */
function puntos(root: ParentNode) {
  const dots = [...root.querySelectorAll<HTMLElement>('.tier .dot')];
  dots.forEach((d) => d.classList.remove('eol'));
  // Lo que va a cada lado del punto puede ser texto suelto: se mide con un Range.
  const mitad = (n: Node) => {
    const r = document.createRange();
    r.selectNode(n);
    const b = r.getBoundingClientRect();
    return b.top + b.height / 2;
  };
  for (const d of dots) {
    const antes = d.previousSibling, despues = d.nextSibling;
    if (antes && despues && Math.abs(mitad(antes) - mitad(despues)) > 4) d.classList.add('eol');
  }
}

export function ajustarTextos(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-fit]').forEach(fit);
  encoger(root);
  puntos(root);
}
