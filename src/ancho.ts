// Pantallas anchas (≥ 1600 px): a la izquierda, tu ficha y el índice de la página, que marca dónde estás.

/** El índice de la página: un enlace por cada sección (cada h2 de la vista), y el de la sección que estás viendo, marcado. */
export function montarIndice(vista: HTMLElement, nav: HTMLElement, signal: AbortSignal) {
  const lista = nav.querySelector('ol')!;
  let secciones: { el: HTMLElement; a: HTMLAnchorElement }[] = [];
  let pendiente = 0;

  // Una entrada por fila de la vista (una pareja de tarjetas cuenta como una, con el título de la primera), sin las
  // llamadas a la acción (Wrapped, Compatibilidad). Las filas de un grupo («Lo que añades…») salen debajo de él,
  // sangradas, y solo mientras estás dentro: así el índice se queda corto.
  const rehacer = () => {
    pendiente = 0;
    const filas: { el: HTMLElement; txt: string; hija: boolean }[] = [];
    for (const el of vista.children as HTMLCollectionOf<HTMLElement>) {
      if (el.hidden || !el.offsetParent || el.matches('.hero, .wr-entrada')) continue;
      const h = [...el.querySelectorAll<HTMLElement>('h2')].find((x) => !x.closest('[hidden]') && x.offsetParent && x.textContent!.trim());
      if (!h) continue;
      filas.push({ el, txt: h.textContent!.trim(), hija: el.matches('.an-par, .cr-sin') });
    }
    const firma = filas.map((f) => f.txt).join('|');
    if (firma === lista.dataset.firma) return;
    lista.dataset.firma = firma;
    lista.replaceChildren();
    let grupo: HTMLLIElement | null = null;
    secciones = filas.map(({ el, txt, hija }, i) => {
      if (!el.id) el.id = `sec-${i + 1}`;
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `#${el.id}`;
      a.textContent = txt;
      if (el.matches('.an-cab')) { li.className = 'grupo'; grupo = li; }
      else if (!hija) grupo = null;
      a.addEventListener('click', (e) => {
        e.preventDefault();
        el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      });
      li.append(a);
      if (hija && grupo) {
        let ol = grupo.querySelector('ol');
        if (!ol) { ol = document.createElement('ol'); grupo.append(ol); }
        ol.append(li);
      } else lista.append(li);
      return { el, a };
    });
    nav.classList.toggle('sin-secciones', secciones.length < 2);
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
    // El grupo en el que estás se abre; los demás se quedan solo con su título.
    lista.querySelectorAll(':scope > .grupo').forEach((g) => g.classList.toggle('abierto', !!activa && g.contains(activa.a)));
  };

  const mo = new MutationObserver(() => { if (!pendiente) pendiente = window.setTimeout(rehacer, 250); });
  mo.observe(vista, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  let raf = 0;
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; marcar(); }); }, { passive: true, signal });
  addEventListener('resize', () => { if (!pendiente) pendiente = window.setTimeout(rehacer, 250); }, { signal });
  signal.addEventListener('abort', () => { mo.disconnect(); clearTimeout(pendiente); });
  rehacer();
}
