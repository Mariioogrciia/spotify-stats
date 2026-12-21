// Gráficos del panel en SVG y HTML a mano: columnas, barras y un mapa de calor de un solo tono, su tabla gemela y un
// único tooltip.
// Marcas finas con la punta redondeada de 4 px y la base recta; los textos van en los colores de texto.
import { esc } from './ui';

export const num = (n: number) => Math.round(n).toLocaleString('es-ES');
/** Un año en corto, para los ejes: ’17. */
export const anioCorto = (y: number) => `’${String(y).slice(-2)}`;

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
      if (o.cifras.has(i)) {
        // En la primera o la última columna, la cifra se corre lo justo para no salirse del gráfico (unos 8 px por letra).
        const txt = o.formato(d.valor), medio = Math.min(W / 2, txt.length * 4);
        s += `<text class="vl" x="${Math.min(W - medio, Math.max(medio, cx))}" y="${y - 7}" text-anchor="middle" fill="${o.valor}">${esc(txt)}</text>`;
      }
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

/** `unidad(n)` da la cifra con su palabra («3 canciones»): para el tooltip y los lectores de pantalla. Con `pct`, los
 *  valores son porcentajes: cada barra se mide sobre 100 (no sobre la mayor) y va debajo de su nombre, a todo el ancho. */
export function barras(filas: Barra[], unidad: (n: number) => string, pct = false): string {
  instalarTip();
  const max = pct ? 100 : Math.max(1, ...filas.map((r) => r.valor));
  return `<ol class="hb${pct ? ' pct' : ''}">${filas.map((r) => {
    const foto = r.img === undefined ? ''
      : r.img ? `<img src="${esc(r.img)}" alt="" width="32" height="32" loading="lazy">` : '<span class="sin-foto" aria-hidden="true"></span>';
    const lab = `${foto}<span>${esc(r.nombre)}</span>`;
    return `<li${r.url ? '' : ' tabindex="0"'} data-tip="${esc(`${unidad(r.valor)}|${r.nombre}`)}">${
      r.url ? `<a class="lab" href="${esc(r.url)}" target="_blank" rel="noopener">${lab}</a>` : `<span class="lab">${lab}</span>`
    }<span class="tr"><span class="bar" style="width:calc((100% - 40px) * ${(r.valor / max).toFixed(4)})"></span><span class="val" aria-hidden="true">${num(r.valor)}${pct ? ' %' : ''}</span><span class="sr">${esc(unidad(r.valor))}</span></span></li>`;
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

// ---- Calendario de un año: un cuadrado por día, con la rampa del mapa de calor. ----
// Los niveles van por cuartiles de los días con música (si no, el día récord apagaría todos los demás).
// En pantallas estrechas va en dos mitades, una debajo de otra.
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `porDia`: ms de cada día (días desde 1970, en hora local). Pinta el año `anio` en `el`. */
/** Con `el.dataset.sel` (un día) se marca ese cuadro; cada uno lleva su día en data-d. */
/** `cubre`: los días (primero y último) que cubre el historial; los de fuera van sin rellenar. */
export function calendario(el: HTMLElement, porDia: Map<number, number>, anio: number, titulo: string, fechaDe: (dia: number) => string, cubre: [number, number]) {
  instalarTip();
  const ini = Date.UTC(anio, 0, 1) / 864e5, fin = Date.UTC(anio + 1, 0, 1) / 864e5;
  const wd0 = (new Date(ini * 864e5).getUTCDay() + 6) % 7, semanas = Math.floor((fin - 1 - ini + wd0) / 7) + 1;
  const valores = [...porDia].filter(([d, v]) => d >= ini && d < fin && v > 0).map(([, v]) => v).sort((a, b) => a - b);
  const corte = [0.25, 0.5, 0.75, 0.95].map((q) => valores[Math.min(valores.length - 1, Math.floor(q * valores.length))] ?? 0);
  const nivel = (v: number) => (v <= 0 ? 0 : 1 + corte.filter((c) => v > c).length);
  let ancho = 0;
  const pintar = () => {
    if (!el.isConnected) { ro.disconnect(); return; }
    const W = Math.round(el.clientWidth);
    if (!W || W === ancho) return;
    ancho = W;
    // Si no cabe con cuadros de 10 px, el año va en dos mitades, una debajo de otra (enero a junio y julio a diciembre).
    const izq = 24, arriba = 18, julio = Math.floor((Date.UTC(anio, 6, 1) / 864e5 - ini + wd0) / 7);
    const partes: [number, number][] = (W - izq) / semanas < 10 ? [[0, julio], [julio, semanas]] : [[0, semanas]];
    const anchoParte = Math.max(...partes.map(([a, b]) => b - a));
    const cw = Math.min(20, Math.floor((W - izq) / anchoParte)), alto = arriba + 7 * cw + 14, H = partes.length * alto - 14;
    let s = `<svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">`;
    partes.forEach(([a], k) => {
      ['L', 'X', 'V'].forEach((d, j) => {
        s += `<text class="yl" x="0" y="${k * alto + arriba + j * 2 * cw + cw / 2 + 4}" fill="var(--text-2)">${d}</text>`;
      });
      for (let m = k * 6; m < (partes.length === 1 ? 12 : k * 6 + 6); m++) {
        const w = Math.floor((Date.UTC(anio, m, 1) / 864e5 - ini + wd0) / 7);
        s += `<text class="xl" x="${izq + (w - a) * cw}" y="${k * alto + 12}" fill="var(--text-2)">${MESES_CORTOS[m]}</text>`;
      }
    });
    for (let d = ini; d < fin; d++) {
      const n = d - ini + wd0, w = Math.floor(n / 7), wd = n % 7, v = porDia.get(d) ?? 0;
      const k = partes.findIndex(([a, b]) => w >= a && w < b);
      const x = izq + (w - partes[k][0]) * cw, y = k * alto + arriba + wd * cw;
      if (d < cubre[0] || d > cubre[1]) {
        s += `<rect x="${x + 1.5}" y="${y + 1.5}" width="${Math.max(0, cw - 3)}" height="${Math.max(0, cw - 3)}" rx="2" fill="none" stroke="var(--line)"/>`;
        continue;
      }
      s += `<rect class="c${el.dataset.sel === String(d) ? ' sel' : ''}" data-d="${d}" data-tip="${esc(`${minutos(v / 60000)}|${fechaDe(d)}`)}" x="${x + 1}" y="${y + 1}" width="${Math.max(0, cw - 2)}" height="${Math.max(0, cw - 2)}" rx="2" fill="var(--heat-${nivel(v)})"/>`;
    }
    el.innerHTML = `${s}</svg>`;
  };
  const ro = new ResizeObserver(pintar);
  ro.observe(el);
  pintar();
}

// ---- Carrera (bump chart): el puesto de unos pocos en cada periodo, del 1 arriba al 10 abajo. ----
// Fuera del top 10 la línea se corta. Colores fijos por serie; la leyenda va aparte, en HTML, con los mismos.
export const COLORES_SERIE = ['var(--ink)', 'var(--red)', '#2A9D8F', '#B7791F', '#7B61FF'];
export interface Serie { nombre: string; puestos: (number | null)[] }

export function carrera(el: HTMLElement, series: Serie[], etiqueta: (i: number) => string, periodo: (i: number) => string, titulo: string) {
  instalarTip();
  const n = series[0]?.puestos.length ?? 0;
  let ancho = 0;
  const pintar = () => {
    if (!el.isConnected) { ro.disconnect(); return; }
    const W = Math.round(el.clientWidth);
    if (!W || W === ancho || n < 2) return;
    ancho = W;
    const izq = 44, der = 18, arriba = 12, paso = 26, base = arriba + 9 * paso, H = base + 34;
    const x = (i: number) => izq + ((W - izq - der) * i) / (n - 1), y = (p: number) => arriba + (p - 1) * paso;
    let s = `<svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">`;
    for (const p of [1, 5, 10]) {
      s += `<line x1="${izq}" x2="${W - der}" y1="${y(p) + 0.5}" y2="${y(p) + 0.5}" stroke="var(--line)" stroke-width="1"/>`;
      s += `<text class="yl" x="0" y="${y(p) + 4}" fill="var(--text-2)">nº${p}</text>`;
    }
    // Una etiqueta de cada `cada`, contando desde la última, para que no se pisen.
    const cada = Math.max(1, Math.ceil(44 / ((W - izq - der) / (n - 1))));
    for (let i = 0; i < n; i++) {
      const lab = (n - 1 - i) % cada === 0 ? etiqueta(i) : '';
      if (lab) s += `<text class="xl" x="${x(i)}" y="${H - 8}" text-anchor="middle" fill="var(--text-2)">${esc(lab)}</text>`;
    }
    // Las series del final primero: la nº 1 queda encima.
    [...series].reverse().forEach((se, kr) => {
      const k = series.length - 1 - kr, color = COLORES_SERIE[k % COLORES_SERIE.length];
      let d = '', dentro = false;
      se.puestos.forEach((p, i) => {
        if (p === null) { dentro = false; return; }
        d += `${dentro ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p)}`;
        dentro = true;
      });
      s += `<g class="serie"><path d="${d}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
      se.puestos.forEach((p, i) => {
        if (p !== null) s += `<circle data-tip="${esc(`nº ${p}|${se.nombre}, ${periodo(i)}`)}" cx="${x(i).toFixed(1)}" cy="${y(p)}" r="5" fill="${color}" stroke="var(--bg)" stroke-width="2"/>`;
      });
      s += '</g>';
    });
    el.innerHTML = `${s}</svg>`;
  };
  const ro = new ResizeObserver(pintar);
  ro.observe(el);
  pintar();
}
