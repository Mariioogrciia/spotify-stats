// Imágenes que solo se descargan cuando se ven. `loading="lazy"` no basta: el navegador baja igual las que están
// escondidas con display:none (el menú de la cuenta, el panel de «Sonando ahora» en el móvil, la ficha del lateral
// en pantallas estrechas). Un IntersectionObserver no da por vista una imagen sin caja, así que esas esperan.
const vistas = new WeakSet<Element>();
const observadas = new WeakSet<Element>();
let io: IntersectionObserver | null = null;

function poner(im: HTMLImageElement) {
  const src = im.dataset.src;
  if (src && im.getAttribute('src') !== src) im.src = src;
}

function observador() {
  io ??= new IntersectionObserver((es) => {
    for (const e of es) {
      const im = e.target as HTMLImageElement;
      if (e.isIntersecting) { vistas.add(im); poner(im); } else vistas.delete(im);
    }
  }, { rootMargin: '300px' });
  return io;
}

/** Pone `url` en la imagen en cuanto se vea (o ya, si se está viendo). Sirve para cambiarla varias veces. */
export function fotoCuandoSeVea(im: HTMLImageElement, url: string) {
  im.dataset.src = url;
  if (typeof IntersectionObserver === 'undefined') { poner(im); return; }
  if (vistas.has(im)) poner(im);
  if (!observadas.has(im)) { observadas.add(im); observador().observe(im); }
}

/** Las `<img data-src>` de dentro de `raiz` esperan a verse para descargarse. */
export function fotosCuandoSeVean(raiz: ParentNode) {
  raiz.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((im) => fotoCuandoSeVea(im, im.dataset.src!));
}
