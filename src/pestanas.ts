// Pestañas dentro de cada página, solo en el móvil (≤ 720 px): las páginas largas eran mucho scroll para llegar a
// las estadísticas. La barra se queda pegada bajo la cabecera al bajar y se ve un apartado cada vez; al final de
// cada uno, «Siguiente». En el escritorio no hay barra y se ve todo, como siempre (lo hace el CSS: .pest-fuera
// solo esconde dentro del @media del móvil).
// Cada pieza de la página lleva data-pest="<clave>"; lo que no lo lleva (la portada, avisos…) se ve siempre.
// Una pestaña cuyas piezas están todas escondidas (dentro de un [hidden], p. ej. sin datos) no sale en la barra.

/** [clave, nombre, cifra]: la cifra es un data-cn que la página rellena cuando la tiene. */
export type Pestanas = readonly (readonly [string, string, string?])[];

/** La pestaña elegida en cada página: se mantiene al ir y volver. */
const elegida = new Map<string, string>();
const vigilantes = new WeakMap<HTMLElement, MutationObserver>();

export const htmlPestanas = (pagina: string, ps: Pestanas, etiqueta: string) => {
  const k = elegida.get(pagina) ?? ps[0][0];
  return `<div class="chips pestanas" id="pestanas" role="group" aria-label="${etiqueta}">${
    ps.map(([c, nombre, cn]) => `<button type="button" data-pest-ir="${c}" aria-pressed="${c === k}">${nombre}${cn ? ` <span class="cn" data-cn="${cn}"></span>` : ''}</button>`).join('')}</div>`;
};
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
  const ir = (k: string, subir: boolean) => {
    const vs = visibles();
    if (!vs.some(([x]) => x === k)) k = vs[0]?.[0] ?? ps[0][0];
    elegida.set(pagina, k);
    vista.querySelectorAll<HTMLElement>('[data-pest]').forEach((el) => el.classList.toggle('pest-fuera', el.dataset.pest !== k));
    barra.querySelectorAll<HTMLButtonElement>('[data-pest-ir]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.pestIr === k));
      b.hidden = !hay(b.dataset.pestIr!);
    });
    barra.hidden = vs.length < 2;
    const otra = vs[vs.findIndex(([x]) => x === k) + 1];
    sig.innerHTML = otra && vs.length > 1 ? `<button class="btn btn-ink" type="button" data-pest-ir="${otra[0]}">SIGUIENTE: ${otra[1].toUpperCase()} ›</button>` : '';
    // La pestaña elegida, a la vista en la barra; y si se había bajado, al principio del apartado.
    const b = barra.querySelector<HTMLElement>(`[data-pest-ir="${k}"]`);
    if (b && barra.clientWidth) barra.scrollTo({ left: b.offsetLeft - (barra.clientWidth - b.offsetWidth) / 2 });
    if (subir && barra.getClientRects().length) {
      const alto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 0;
      const y = barra.getBoundingClientRect().top + scrollY - alto;
      if (scrollY > y) scrollTo({ top: y });
    }
  };
  // En la barra y en «Siguiente», que se crean con cada pintada (la vista se reutiliza: no debe acumular escuchas).
  for (const el of [barra, sig]) el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pest-ir]');
    if (b) ir(b.dataset.pestIr!, true);
  });
  // Si una pieza aparece o desaparece (llegan los datos), la barra se pone al día.
  vigilantes.get(vista)?.disconnect();
  let pend = false;
  const mo = new MutationObserver(() => {
    if (pend) return;
    pend = true;
    requestAnimationFrame(() => { pend = false; if (barra.isConnected) ir(elegida.get(pagina) ?? ps[0][0], false); else mo.disconnect(); });
  });
  mo.observe(vista, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  vigilantes.set(vista, mo);
  ir(elegida.get(pagina) ?? ps[0][0], false);
}
