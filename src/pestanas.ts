// Pestañas dentro de cada página: las páginas largas eran mucho scroll para llegar a las estadísticas. La barra se
// queda pegada bajo la cabecera al bajar y se ve un apartado cada vez; al final de cada uno, «Siguiente».
// En el móvil (≤ 720 px) van en todas las páginas. En el escritorio solo en las larguísimas (Biblioteca e Historial,
// con `siempre`); en las demás no hay barra y se ve todo (lo hace el CSS: .pest-fuera solo esconde dentro del
// @media del móvil o con una barra .siempre a la vista).
// Cada pieza de la página lleva data-pest="<clave>"; lo que no lo lleva (la portada, avisos…) se ve siempre.
// Una pestaña cuyas piezas están todas escondidas (dentro de un [hidden], p. ej. sin datos) no sale en la barra.

import { ajustarTextos } from './fit';

/** [clave, nombre, cifra]: la cifra es un data-cn que la página rellena cuando la tiene. */
export type Pestanas = readonly (readonly [string, string, string?])[];

/** La pestaña elegida en cada página: se mantiene al ir y volver. */
const elegida = new Map<string, string>();
const vigilantes = new WeakMap<HTMLElement, MutationObserver>();

export const htmlPestanas = (pagina: string, ps: Pestanas, etiqueta: string, siempre = false) => {
  const k = elegida.get(pagina) ?? ps[0][0];
  return `<div class="chips pestanas${siempre ? ' siempre' : ''}" id="pestanas" role="group" aria-label="${etiqueta}">${
    ps.map(([c, nombre, cn]) => `<button type="button" data-pest-ir="${c}" aria-pressed="${c === k}">${nombre}${cn ? ` <span class="cn" data-cn="${cn}"></span>` : ''}</button>`).join('')}</div>`;
};
/** Abre una página en una pestaña concreta (un enlace como #historial/comparar). */
export function elegirPestana(pagina: string, k: string) { elegida.set(pagina, k); }

export const htmlSiguiente = () => '<div class="pest-sig" id="pest-sig"></div>';

/** Pone una cifra en su pestaña (vacía si no hay dato). */
export function cifraPestana(vista: ParentNode, cn: string, v: string) {
  const el = vista.querySelector(`#pestanas [data-cn="${cn}"]`);
  if (el) el.textContent = v === '—' ? '' : v;
}

export function activarPestanas(vista: HTMLElement, pagina: string, ps: Pestanas) {
  const barra = vista.querySelector<HTMLElement>('#pestanas'), sig = vista.querySelector<HTMLElement>('#pest-sig');
  if (!barra || !sig) return;
  const piezas = (k: string) => [...vista.querySelectorAll<HTMLElement>(`[data-pest="${k}"]`)];
  const hay = (k: string) => piezas(k).some((el) => !el.closest('[hidden]'));
  const visibles = () => ps.filter(([k]) => hay(k));
  // Solo se toca el DOM cuando algo cambia: el vigilante de abajo mira el atributo hidden, y volver a ponerlo igual
  // también cuenta como cambio (era un bucle en cada fotograma que no dejaba deslizar la barra ni tocar las pestañas).
  const poner = (el: HTMLElement, oculto: boolean) => { if (el.hidden !== oculto) el.hidden = oculto; };
  let actual = '';
  // Si la pestaña pedida aún no tiene piezas (los datos llegan después: #historial/podcast), se enseña la primera pero no
  // se olvida la pedida: `elegida` solo cambia al tocar otra, y el vigilante de abajo abre la buena cuando aparece.
  const ir = (k: string, subir: boolean) => {
    const vs = visibles();
    if (!vs.some(([x]) => x === k)) k = vs[0]?.[0] ?? ps[0][0];
    const cambia = k !== actual;
    actual = k;
    vista.querySelectorAll<HTMLElement>('[data-pest]').forEach((el) => {
      const fuera = el.dataset.pest !== k;
      if (el.classList.contains('pest-fuera') !== fuera) el.classList.toggle('pest-fuera', fuera);
    });
    barra.querySelectorAll<HTMLButtonElement>('[data-pest-ir]').forEach((b) => {
      const si = String(b.dataset.pestIr === k);
      if (b.getAttribute('aria-pressed') !== si) b.setAttribute('aria-pressed', si);
      poner(b, !hay(b.dataset.pestIr!));
    });
    poner(barra, vs.length < 2);
    const otra = vs[vs.findIndex(([x]) => x === k) + 1];
    const html = otra && vs.length > 1 ? `<button class="btn btn-ink" type="button" data-pest-ir="${otra[0]}">SIGUIENTE: ${otra[1].toUpperCase()} ›</button>` : '';
    if (sig.dataset.html !== html) { sig.dataset.html = html; sig.innerHTML = html; }
    requestAnimationFrame(bordes);
    if (!cambia) return;
    // Los nombres que estaban escondidos no se podían medir: se ajustan a su hueco al verse.
    ajustarTextos(vista);
    // La pestaña elegida, a la vista en la barra (solo al cambiar: si no, no se podría deslizar); y si se había
    // bajado, al principio del apartado.
    const b = barra.querySelector<HTMLElement>(`[data-pest-ir="${k}"]`);
    if (b && barra.clientWidth) barra.scrollTo({ left: b.offsetLeft - (barra.clientWidth - b.offsetWidth) / 2 });
    if (subir && barra.getClientRects().length) {
      const alto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 0;
      const y = barra.getBoundingClientRect().top + scrollY - alto;
      if (scrollY > y) scrollTo({ top: y });
    }
  };
  // Si la barra no cabe, un degradado en el borde por donde sigue avisa de que se puede deslizar.
  const bordes = () => {
    const m = barra.scrollWidth - barra.clientWidth;
    const izq = m > 2 && barra.scrollLeft > 2, der = m > 2 && barra.scrollLeft < m - 2;
    if (barra.classList.contains('sigue-izq') !== izq) barra.classList.toggle('sigue-izq', izq);
    if (barra.classList.contains('sigue-der') !== der) barra.classList.toggle('sigue-der', der);
  };
  barra.addEventListener('scroll', bordes, { passive: true });
  new ResizeObserver(bordes).observe(barra);
  // En la barra y en «Siguiente», que se crean con cada pintada (la vista se reutiliza: no debe acumular escuchas).
  for (const el of [barra, sig]) el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pest-ir]');
    if (!b) return;
    elegida.set(pagina, b.dataset.pestIr!);
    ir(b.dataset.pestIr!, true);
  });
  // Si una pieza aparece o desaparece (llegan los datos), la barra se pone al día.
  vigilantes.get(vista)?.disconnect();
  let pend = false;
  const mo = new MutationObserver((ms) => {
    if (pend || ms.every((m) => barra.contains(m.target) || sig.contains(m.target))) return;
    pend = true;
    requestAnimationFrame(() => { pend = false; if (barra.isConnected) ir(elegida.get(pagina) ?? ps[0][0], false); else mo.disconnect(); });
  });
  mo.observe(vista, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  vigilantes.set(vista, mo);
  ir(elegida.get(pagina) ?? ps[0][0], false);
}
