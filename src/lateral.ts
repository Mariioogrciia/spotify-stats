// El reproductor de al lado en escritorio (más de 1100 px): ocupa un tercio del ancho. Cuando no suena nada se
// pliega solo a la barra de abajo (la misma del móvil) y el contenido gana todo el ancho; también se puede plegar o
// abrir a mano, y eso se recuerda en este dispositivo.
//   auto     → abierto solo mientras suena algo (o está en pausa); plegado con «nada» o «lo último que sonó».
//   abierto  → siempre al lado.
//   cerrado  → siempre en la barra de abajo.
type Pref = 'auto' | 'abierto' | 'cerrado';
const CLAVE = 'ss.lateral.v1';
/** Lo último que se supo (si sonaba algo): así, al abrir la app, no da un salto mientras se pregunta a Spotify. */
const CLAVE_ULTIMO = 'ss.lateral.suena';

let suena = leer(CLAVE_ULTIMO) !== '0';

function leer(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function guardar(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* sin sitio: solo esta vez */ }
}

export function prefLateral(): Pref {
  const p = leer(CLAVE);
  return p === 'abierto' || p === 'cerrado' ? p : 'auto';
}

export function lateralPlegado(): boolean {
  const p = prefLateral();
  return p === 'cerrado' || (p === 'auto' && !suena);
}

function aplicar() {
  const de = document.documentElement, antes = de.classList.contains('np-cerrado'), ahora = lateralPlegado();
  if (antes === ahora) return;
  de.classList.toggle('np-cerrado', ahora);
  dispatchEvent(new Event('lateral')); // los gráficos se vuelven a medir con el ancho nuevo
}

/** «Sonando ahora» avisa de lo que hay: algo (sonando o en pausa) o nada / lo último que sonó. */
export function lateralSegun(modo: string) {
  if (modo === 'cargando') { aplicar(); return; }
  suena = modo === 'ahora';
  guardar(CLAVE_ULTIMO, suena ? '1' : '0');
  aplicar();
}

/** El botón de plegar de la tarjeta. */
export function plegarLateral() {
  guardar(CLAVE, 'cerrado');
  aplicar();
}

/** El botón de abrir al lado de la barra: si suena algo vuelve a lo automático; si no, se queda abierto. */
export function abrirLateral() {
  guardar(CLAVE, suena ? 'auto' : 'abierto');
  aplicar();
}
