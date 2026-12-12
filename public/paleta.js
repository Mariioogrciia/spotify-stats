// Va aparte (no dentro del HTML) para que la CSP pueda decir script-src 'self' sin hashes.
// La paleta antes de pintar, para que no parpadee: la de ?paleta= (capturas), la elegida o la del sistema.
(() => {
  const ok = ['cartel', 'riso', 'cobalto', 'noche'];
  const q = new URLSearchParams(location.search).get('paleta');
  let s = null;
  try { s = localStorage.getItem('escuchas-paleta'); } catch (e) { /* sin guardado */ }
  document.documentElement.dataset.paleta = ok.includes(q) ? q : ok.includes(s) ? s
    : matchMedia('(prefers-color-scheme: dark)').matches ? 'noche' : 'cartel';
})();
