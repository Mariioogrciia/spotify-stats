// Pantallas anchas (≥ 1600 px). Prototipo con dos formas de aprovechar el ancho, para elegir:
//   ?ancho=a → más ancho: la columna y «Sonando ahora» crecen hasta 1760 px.
//   ?ancho=b → índice: a la izquierda, un índice fijo de la página («En esta página») que marca dónde estás.
// Se guarda en este dispositivo; ?ancho=no lo quita.
const CLAVE = 'ss.ancho';

export function aplicarAncho() {
  const u = new URL(location.href), q = u.searchParams.get('ancho');
  if (q !== null) {
    if (q === 'a' || q === 'b') localStorage.setItem(CLAVE, q); else localStorage.removeItem(CLAVE);
    u.searchParams.delete('ancho');
    history.replaceState(history.state, '', u);
  }
  const v = localStorage.getItem(CLAVE);
  if (v) document.documentElement.dataset.ancho = v; else delete document.documentElement.dataset.ancho;
}

/** El índice de la página: un enlace por cada sección (cada h2 de la vista), y el de la sección que estás viendo, marcado. */
export function montarIndice(vista: HTMLElement, nav: HTMLElement, signal: AbortSignal) {
  const lista = nav.querySelector('ol')!;
  let secciones: { el: HTMLElement; a: HTMLAnchorElement }[] = [];
  let pendiente = 0;

  const rehacer = () => {
    pendiente = 0;
    const hs = [...vista.querySelectorAll<HTMLElement>('h2')].filter((h) => !h.closest('.hero, [hidden], details') && h.textContent!.trim() && h.offsetParent);
    const firma = hs.map((h) => h.textContent!.trim()).join('|');
    if (firma === lista.dataset.firma) return;
    lista.dataset.firma = firma;
    lista.replaceChildren();
    secciones = hs.map((h, i) => {
      const el = h.closest<HTMLElement>('.card, .sec-head') ?? h;
      if (!el.id) el.id = `sec-${i + 1}`;
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `#${el.id}`;
      a.textContent = h.textContent!.trim();
      if (h.closest('.an-cab')) li.className = 'grupo';
      a.addEventListener('click', (e) => {
        e.preventDefault();
        el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        el.querySelector<HTMLElement>('h2')?.focus?.({ preventScroll: true });
      });
      li.append(a);
      lista.append(li);
      return { el, a };
    });
    nav.hidden = secciones.length < 2;
    marcar();
  };

  const marcar = () => {
    const linea = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) + 140;
    let activa = secciones[0];
    for (const s of secciones) if (s.el.getBoundingClientRect().top <= linea) activa = s;
    // Al llegar al final de la página, la última.
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) activa = secciones[secciones.length - 1];
    for (const s of secciones) {
      if (s === activa) s.a.setAttribute('aria-current', 'location'); else s.a.removeAttribute('aria-current');
    }
  };

  const mo = new MutationObserver(() => { if (!pendiente) pendiente = window.setTimeout(rehacer, 250); });
  mo.observe(vista, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  let raf = 0;
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; marcar(); }); }, { passive: true, signal });
  addEventListener('resize', () => { if (!pendiente) pendiente = window.setTimeout(rehacer, 250); }, { signal });
  signal.addEventListener('abort', () => { mo.disconnect(); clearTimeout(pendiente); });
  rehacer();
}
