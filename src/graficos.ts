// Gráficos del panel en SVG y HTML a mano: columnas, barras y un mapa de calor de un solo tono, su tabla gemela y un
// único tooltip.
// Marcas finas con la punta redondeada de 4 px y la base recta; los textos van en los colores de texto.
import { esc } from './ui';

export const num = (n: number) => Math.round(n).toLocaleString('es-ES');

// ---- Tooltip: el valor primero y la etiqueta después, con ratón y con teclado. ----
// Es solo una ayuda visual: lo mismo está en el texto de cada barra y en la tabla de cada gráfico.
let tip: HTMLDivElement | null = null;
/** El elemento que enseña el tooltip porque tiene el foco (con el ratón no hay). */
let conFoco: Element | null = null;

function moverTip(x: number, y: number) {
  if (!tip) return;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.transform = `translate(${Math.min(innerWidth - w - 8, Math.max(8, x - w / 2))}px, ${Math.max(8, y - h - 14)}px)`;
}

function ponerTip(t: Element, x: number, y: number) {
  if (!tip) return;
  const [valor, etiqueta] = (t.getAttribute('data-tip') ?? '').split('|');
  const b = document.createElement('b');
  b.textContent = valor;
  tip.replaceChildren(b, document.createTextNode(etiqueta ?? ''));
  tip.classList.add('on');
  moverTip(x, y);
}

export const ocultarTip = () => tip?.classList.remove('on');

function instalarTip() {
  if (tip) return;
  tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);
  const objetivo = (e: Event) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);
  addEventListener('pointerover', (e) => { const t = objetivo(e); if (t) { conFoco = null; ponerTip(t, e.clientX, e.clientY); } });
  addEventListener('pointermove', (e) => { if (!conFoco && tip?.classList.contains('on')) moverTip(e.clientX, e.clientY); });
  addEventListener('pointerout', (e) => {
    const r = e.relatedTarget;
    if (!conFoco && !(r instanceof Element && r.closest('[data-tip]'))) ocultarTip();
  });
  addEventListener('focusin', (e) => {
    const t = objetivo(e);
    if (!t) return;
    conFoco = t;
    const r = t.getBoundingClientRect();
    ponerTip(t, r.left + r.width / 2, r.top);
  });
  addEventListener('focusout', () => { conFoco = null; ocultarTip(); });
  // Al desplazarse, el del ratón se esconde; el del teclado acompaña a su elemento (enfocarlo ya puede desplazar la página).
  addEventListener('scroll', () => {
    if (!conFoco?.isConnected || !tip?.classList.contains('on')) { ocultarTip(); return; }
    const r = conFoco.getBoundingClientRect();
    moverTip(r.left + r.width / 2, r.top);
  }, { passive: true, capture: true });
}

// ---- Vista de tabla: el gemelo accesible de cada gráfico. ----
export const tabla = (titulo: string, cabecera: string[], filas: string[][]) =>
  `<details class="tabla"><summary>Ver como tabla</summary><table><caption class="sr">${esc(titulo)}</caption><thead><tr>${
    cabecera.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    filas.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')
  }</tbody></table></details>`;

// ---- Columnas: un solo tono, como mucho 24 px de ancho. ----
export interface Columna { valor: number; tip: string }
export interface OpcionesColumnas {
  alto: number;
  titulo: string;
  /** Texto bajo cada columna (vacío para no poner nada). */
  etiqueta: (i: number) => string;
  /** Columnas que llevan su cifra encima. */
  cifras: Set<number>;
  formato: (v: number) => string;
  marca: string; eje: string; valor: string; linea: string;
}

/** Pinta las columnas en `el` y las vuelve a pintar si cambia su ancho. El SVG va al 100 % (no con el ancho medido):
 *  si se midió con la tarjeta más ancha, no se sale de ella ni le impide encoger mientras se vuelve a pintar. */
export function columnas(el: HTMLElement, items: Columna[], o: OpcionesColumnas) {
  instalarTip();
  let ancho = 0;
  const pintar = () => {
    if (!el.isConnected) { ro.disconnect(); return; }
    const W = Math.round(el.clientWidth), H = o.alto, arriba = 24, base = H - 24;
    if (!W || W === ancho) return;
    ancho = W;
    const banda = W / items.length, bw = Math.min(24, Math.max(4, banda * 0.62));
    const max = Math.max(...items.map((d) => d.valor)) || 1;
    let s = `<svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.titulo)}">`;
    s += `<line x1="0" x2="${W}" y1="${base + 0.5}" y2="${base + 0.5}" stroke="${o.linea}" stroke-width="1"/>`;
    items.forEach((d, i) => {
      const cx = banda * i + banda / 2, x = cx - bw / 2, hh = ((base - arriba) * d.valor) / max, y = base - hh;
      const r = Math.min(4, hh, bw / 2);
      s += `<g class="col" data-tip="${esc(d.tip)}"><rect class="hit" x="${banda * i + 1}" y="0" width="${Math.max(0, banda - 2)}" height="${base}" rx="4" fill="transparent"/>`;
      if (hh > 0.5) s += `<path class="m" fill="${o.marca}" d="M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bw - r}Q${x + bw} ${y} ${x + bw} ${y + r}V${base}Z"/>`;
      s += '</g>';
      if (o.cifras.has(i)) s += `<text class="vl" x="${cx}" y="${y - 7}" text-anchor="middle" fill="${o.valor}">${esc(o.formato(d.valor))}</text>`;
      const lab = o.etiqueta(i);
      if (lab) s += `<text class="xl" x="${cx}" y="${H - 6}" text-anchor="middle" fill="${o.eje}">${esc(lab)}</text>`;
    });
    el.innerHTML = `${s}</svg>`;
  };
  const ro = new ResizeObserver(pintar);
  ro.observe(el);
  pintar();
}

// ---- Barras horizontales de un tono, con la cifra en la punta. ----
export interface Barra {
  nombre: string;
  valor: number;
  /** Foto pequeña: undefined, sin hueco; '' o null, el hueco vacío (nunca una foto inventada). */
  img?: string | null;
  /** Enlace a Spotify del nombre. */
  url?: string;
}

/** `unidad(n)` da la cifra con su palabra («3 canciones»): para el tooltip y los lectores de pantalla. */
export function barras(filas: Barra[], unidad: (n: number) => string): string {
  instalarTip();
  const max = Math.max(1, ...filas.map((r) => r.valor));
  return `<ol class="hb">${filas.map((r) => {
    const foto = r.img === undefined ? ''
      : r.img ? `<img src="${esc(r.img)}" alt="" width="32" height="32" loading="lazy">` : '<span class="sin-foto" aria-hidden="true"></span>';
    const lab = `${foto}<span>${esc(r.nombre)}</span>`;
    return `<li${r.url ? '' : ' tabindex="0"'} data-tip="${esc(`${unidad(r.valor)}|${r.nombre}`)}">${
      r.url ? `<a class="lab" href="${esc(r.url)}" target="_blank" rel="noopener">${lab}</a>` : `<span class="lab">${lab}</span>`
    }<span class="tr"><span class="bar" style="width:calc((100% - 40px) * ${(r.valor / max).toFixed(4)})"></span><span class="val" aria-hidden="true">${num(r.valor)}</span><span class="sr">${esc(unidad(r.valor))}</span></span></li>`;
  }).join('')}</ol>`;
}

// ---- Mapa de calor día × hora: un solo tono, de --heat-0 (nada) a --heat-5 (lo que más). ----
// En pantallas estrechas se gira: las horas van hacia abajo y los días a lo ancho.
export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const INICIALES = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** «38 min»; lo que no llega a un minuto no se redondea a cero. */
export const minutos = (min: number) => (min > 0 && min < 1 ? 'menos de 1 min' : `${num(min)} min`);

/** `min[día][hora]`: minutos, con el lunes como día 0. Se vuelve a pintar si cambia el ancho. */
export function mapaDeCalor(el: HTMLElement, min: number[][], titulo: string) {
  instalarTip();
  const max = Math.max(...min.flat());
  const nivel = (v: number) => (v <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 5)));
  let ancho = 0;
  const pintar = () => {
    if (!el.isConnected) { ro.disconnect(); return; }
    const W = Math.round(el.clientWidth);
    if (!W || W === ancho) return;
    ancho = W;
    const girado = W < 560, filas = girado ? 24 : 7, cols = girado ? 7 : 24, izq = girado ? 34 : 22, arriba = 22;
    const cw = Math.floor((W - izq) / cols), ch = girado ? 17 : 30, H = arriba + filas * ch;
    let s = `<svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">`;
    for (const h of [0, 6, 12, 18]) {
      s += girado
        ? `<text class="yl" x="0" y="${arriba + h * ch + ch / 2 + 4}" fill="var(--text-2)">${h} h</text>`
        : `<text class="xl" x="${izq + h * cw + 1}" y="13" fill="var(--text-2)">${h} h</text>`;
    }
    INICIALES.forEach((d, i) => {
      s += girado
        ? `<text class="xl" x="${izq + i * cw + cw / 2}" y="13" text-anchor="middle" fill="var(--text-2)">${d}</text>`
        : `<text class="yl" x="0" y="${arriba + i * ch + ch / 2 + 4}" fill="var(--text-2)">${d}</text>`;
    });
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const v = min[d][h], x = izq + (girado ? d : h) * cw, y = arriba + (girado ? h : d) * ch;
        s += `<g class="cell" data-tip="${esc(`${minutos(v)}|${DIAS[d]}, de ${h}:00 a ${h + 1}:00`)}"><rect x="${x}" y="${y}" width="${cw}" height="${ch}" fill="transparent"/><rect class="c" x="${x + 1}" y="${y + 1}" width="${Math.max(0, cw - 2)}" height="${ch - 2}" rx="3" fill="var(--heat-${nivel(v)})"/></g>`;
      }
    }
    el.innerHTML = `${s}</svg>`;
  };
  const ro = new ResizeObserver(pintar);
  ro.observe(el);
  pintar();
}

/** La leyenda de la rampa: de menos a más. Es solo visual: los minutos de cada casilla están en la tabla. */
export const leyendaCalor = () =>
  `<div class="scale" aria-hidden="true"><span>Menos</span>${[0, 1, 2, 3, 4, 5].map((k) => `<i style="background:var(--heat-${k})"></i>`).join('')}<span>Más</span></div>`;
