// En el móvil, abajo se apilaban la barra de «Sonando ahora» y la de las pestañas (unos 130 px). Al bajar por la
// página, la de la canción se pliega detrás de las pestañas; al subir un poco (o al llegar al final) vuelve.
// Solo pone una clase en <html>: lo que se mueve lo dice sonando.css, y solo en el móvil.

const UMBRAL = 8;

export function plegarAlBajar() {
  let antes = scrollY, pend = false;
  const raiz = document.documentElement;
  const mirar = () => {
    pend = false;
    const y = scrollY, d = y - antes;
    if (Math.abs(d) < UMBRAL) return;
    const fin = innerHeight + y >= document.documentElement.scrollHeight - 4;
    raiz.classList.toggle('np-plegada', d > 0 && y > 80 && !fin);
    antes = y;
  };
  addEventListener('scroll', () => { if (!pend) { pend = true; requestAnimationFrame(mirar); } }, { passive: true });
  // Al cambiar de pestaña la página vuelve arriba: la barra, a la vista.
  addEventListener('hashchange', () => { raiz.classList.remove('np-plegada'); antes = scrollY; });
}
