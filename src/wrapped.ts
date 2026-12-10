// Tu Wrapped cuando quieras: lo que cuenta tu historial (de un año o de todo) en historias a pantalla completa, una
// cifra por pantalla, y al final un cartel que se guarda como imagen para compartirlo. Avanza al tocar o con las
// flechas; no pasa solo, para que cada uno lo lea a su ritmo. Las fotos y portadas van enteras y sin nada encima.
import { fichaArtista, fichaCancion, type Ficha } from './fichas';
import { DIAS, num } from './graficos';
import { resumir, type Historial, type Resumen } from './history';
import logoBlanco from './assets/spotify-logo-blanco.svg';
import logoNegro from './assets/spotify-logo-negro.svg';
import { coloresDe } from './color';
import { esc, icon, pickImage } from './ui';
import { FUERA } from './views/piezas';

interface Historia { tono: 'papel' | 'tinta' | 'fondo'; tipo: 'portada' | 'cifra' | 'foto' | 'lista' | 'horas' | 'cartel'; html: string; fichas?: { sel: string; f: Promise<Ficha> }[] }

const fechaDia = (dia: number) =>
  new Date(dia * 864e5).toLocaleDateString('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fecha = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const veces = (n: number) => (n === 1 ? 'una vez' : `${num(n)} veces`);

/** Un hueco para la foto o portada que llega luego de Spotify (o se queda con el icono si no la hay). */
const hueco = (cls: string, icono: 'mic' | 'note') => `<span class="wr-img ${cls}" aria-hidden="true">${icon(icono)}</span>`;
/** Todo lo de Spotify enlaza a Spotify: el enlace sale cuando se sabe adónde. */
const abrir = `<a class="wr-abrir" ${FUERA} hidden>ABRIR SPOTIFY ${icon('out')}</a>`;
/** Una cifra que llena el ancho (o el alto, según el estilo): el cuerpo lo pone `llenar()` al enseñarla. */
const cifra = (n: string, extra = '') => `<p class="wr-fig wr-llena${extra}">${esc(n)}</p>`;

/** Las 24 horas en un reloj: un radio por hora, más largo cuanta más música. */
function reloj(porHora: number[], max: number, pico: number): string {
  const rayos = porHora.map((v, hr) => {
    const ang = (hr / 24) * Math.PI * 2 - Math.PI / 2, r0 = 40, r1 = r0 + Math.max(4, (v / max) * 54);
    const p = (r: number) => `${(100 + Math.cos(ang) * r).toFixed(1)} ${(100 + Math.sin(ang) * r).toFixed(1)}`;
    return `<path d="M${p(r0)}L${p(r1)}"${hr === pico ? ' class="pico"' : ''}/>`;
  }).join('');
  const marca = (hr: number, t: string) => {
    const ang = (hr / 24) * Math.PI * 2 - Math.PI / 2;
    return `<text x="${(100 + Math.cos(ang) * 28).toFixed(1)}" y="${(100 + Math.sin(ang) * 28 + 3).toFixed(1)}">${t}</text>`;
  };
  return `<svg class="wr-reloj" viewBox="0 0 200 200" aria-hidden="true">${rayos}${marca(0, '0')}${marca(6, '6')}${marca(12, '12')}${marca(18, '18')}</svg>`;
}

/** Las historias que se pueden contar con lo que hay: cada una solo si tiene datos. */
function historias(r: Resumen, h: Historial): Historia[] {
  const g = h.g, xs: Historia[] = [];
  const autor = (c: number) => g.artistas[g.artistaDe[c]];
  const fa = (a: number, c: number) => fichaArtista(g.artistas[a], c >= 0 ? g.ids[c] || undefined : undefined);
  const fc = (c: number) => fichaCancion(g.canciones[c], autor(c), g.ids[c] || undefined);

  xs.push({ tono: 'papel', tipo: 'portada', html: `
    <p class="wr-marca">Escuchas<i></i></p>
    <h2 class="wr-titulo"><span class="wr-l">${r.anio === null ? 'Toda' : 'Tu'}</span>${r.anio === null
      ? '<span class="wr-l">tu</span><span class="wr-l wr-fig wr-llena">vida</span>'
      : `<span class="wr-l wr-fig wr-llena">${r.anio}</span>`}<span class="wr-l">en música</span></h2>
    <p class="wr-t">Del ${esc(fecha(r.desde))} al ${esc(fecha(r.hasta))}.</p>
    <p class="wr-pista" aria-hidden="true">Toca para seguir ${icon('atras', 'ico wr-flecha')}</p>` });

  const min = r.ms / 60000;
  let comparar = '';
  if (r.anio !== null && h.anios.includes(r.anio - 1)) {
    const antes = resumir(h, r.anio - 1).ms;
    if (antes > 0) {
      const pct = Math.round(((r.ms - antes) / antes) * 100);
      comparar = pct === 0 ? ` Lo mismo que en ${r.anio - 1}.` : ` Un ${Math.abs(pct)} % ${pct > 0 ? 'más' : 'menos'} que en ${r.anio - 1}.`;
    }
  }
  const dias = min / 1440;
  const nDias = Math.min(60, Math.max(1, Math.round(dias)));
  xs.push({ tono: 'tinta', tipo: 'cifra', html: `<h2 class="wr-frase">Le diste al play</h2>
    ${cifra(num(min))}<p class="wr-u">minutos de música</p>
    ${dias >= 1 ? `<div class="wr-dias" aria-hidden="true">${Array.from({ length: nDias }, (_, k) => `<i style="--k:${k}"></i>`).join('')}</div>` : ''}
    <p class="wr-t">${dias >= 1 ? `Son ${num(dias)} ${Math.round(dias) === 1 ? 'día' : 'días'} seguidos sin parar.` : `Son ${num(min / 60)} horas sin parar.`}${esc(comparar)}</p>` });

  const [a1] = r.topArtistas;
  if (a1) {
    xs.push({
      tono: 'papel', tipo: 'foto',
      html: `<h2 class="wr-frase">Quien más sonó</h2>${hueco('wr-big', 'mic')}<p class="wr-nm wr-llena">${esc(g.artistas[a1.a])}</p>${abrir}
        <p class="wr-t">${num(a1.ms / 60000)} minutos: el ${num((a1.ms / r.ms) * 100)} % de todo lo que escuchaste.</p>`,
      fichas: [{ sel: '.wr-big', f: fa(a1.a, a1.c) }],
    });
  }
  if (r.topArtistas.length >= 3) {
    const top = r.topArtistas.slice(0, 5);
    xs.push({
      tono: 'fondo', tipo: 'lista',
      html: `<h2 class="wr-frase">Tu cartel</h2><ol class="wr-top">${top.map((x, i) =>
        `<li><span class="wr-n">${i + 1}</span>${hueco(`wr-mini wr-a${i}`, 'mic')}<b>${esc(g.artistas[x.a])}</b><span class="wr-v">${num(x.ms / 60000)} min</span></li>`).join('')}</ol>`,
      fichas: top.map((x, i) => ({ sel: `.wr-a${i}`, f: fa(x.a, x.c) })),
    });
  }
  const [c1] = r.topCanciones;
  if (c1) {
    xs.push({
      tono: 'tinta', tipo: 'foto',
      html: `<h2 class="wr-frase">Tu himno</h2>${hueco('wr-big', 'note')}<p class="wr-nm wr-llena">${esc(g.canciones[c1.c])}</p>${abrir}
        <p class="wr-t">De ${esc(autor(c1.c))}. La pusiste ${veces(c1.veces)}.</p>`,
      fichas: [{ sel: '.wr-big', f: fc(c1.c) }],
    });
  }
  if (r.topCanciones.length >= 3) {
    const top = r.topCanciones.slice(0, 5);
    xs.push({
      tono: 'fondo', tipo: 'lista',
      html: `<h2 class="wr-frase">Lo que más pusiste</h2><ol class="wr-top">${top.map((x, i) =>
        `<li><span class="wr-n">${i + 1}</span>${hueco(`wr-mini wr-c${i}`, 'note')}<b>${esc(g.canciones[x.c])}<small>${esc(autor(x.c))}</small></b><span class="wr-v">${veces(x.veces)}</span></li>`).join('')}</ol>`,
      fichas: top.map((x, i) => ({ sel: `.wr-c${i}`, f: fc(x.c) })),
    });
  }

  // Tu momento: el día de la semana y la hora con más minutos, y las 24 horas sumando todos los días.
  let pd = 0, ph = 0;
  r.calor.forEach((f, d) => f.forEach((v, hr) => { if (v > r.calor[pd][ph]) { pd = d; ph = hr; } }));
  const porHora = Array.from({ length: 24 }, (_, hr) => r.calor.reduce((s, f) => s + f[hr], 0));
  const maxH = Math.max(...porHora) || 1;
  const picoH = porHora.indexOf(maxH);
  if (r.ms > 0) {
    const dia = DIAS[pd].toLowerCase();
    xs.push({ tono: 'papel', tipo: 'horas', html: `<h2 class="wr-frase">Tu momento</h2>
      <p class="wr-nm">Los ${esc(dia.endsWith('s') ? dia : `${dia}s`)}, a las ${ph}:00</p>
      <div class="wr-graf" role="img" aria-label="Minutos por hora del día">
        <div class="wr-horas">${porHora.map((v, hr) => `<i${hr === picoH ? ' class="pico"' : ''} style="--k:${hr};--v:${Math.max(0.02, v / maxH).toFixed(3)}"></i>`).join('')}</div>
        <p class="wr-ejes" aria-hidden="true"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></p>
        ${reloj(porHora, maxH, picoH)}
      </div>
      <p class="wr-t">Es la hora en la que más música suena en tu semana.</p>` });
  }
  if (r.diaRecord) {
    const { dia, ms, c } = r.diaRecord;
    xs.push({ tono: 'tinta', tipo: 'cifra', html: `<h2 class="wr-frase">Tu día récord</h2>
      ${cifra(num(ms / 60000))}<p class="wr-u">minutos en un solo día</p>
      <p class="wr-t">Fue el ${esc(fechaDia(dia))}. Lo que más sonó: ${esc(g.canciones[c])}, de ${esc(autor(c))}.</p>` });
  }
  if (r.racha) {
    xs.push({ tono: 'fondo', tipo: 'cifra', html: `<h2 class="wr-frase">Tu racha</h2>
      ${cifra(num(r.racha.dias))}<p class="wr-u">días seguidos con música</p>
      <p class="wr-t">Del ${esc(fechaDia(r.racha.desde))} al ${esc(fechaDia(r.racha.hasta))}.</p>` });
  }
  if (r.nuevos) {
    const { cuantos, a, c, ms } = r.nuevos;
    xs.push({
      tono: 'papel', tipo: 'foto',
      html: `<h2 class="wr-frase">Tu descubrimiento</h2>${hueco('wr-big', 'mic')}<p class="wr-nm wr-llena">${esc(g.artistas[a])}</p>${abrir}
        <p class="wr-t">Antes de ${r.anio} no te había sonado nunca y le diste ${num(ms / 60000)} minutos. Ese año descubriste ${num(cuantos)} ${cuantos === 1 ? 'artista' : 'artistas'}.</p>`,
      fichas: [{ sel: '.wr-big', f: fa(a, c) }],
    });
  }
  xs.push({ tono: 'tinta', tipo: 'cartel', html: cartelHtml(r, h) });
  return xs;
}

/** La última: el resumen en un cartel, con los botones para guardarlo o compartirlo. */
function cartelHtml(r: Resumen, h: Historial): string {
  const g = h.g;
  const fila = (n: number, t: string) => `<li><span class="wr-n">${n}</span><span class="wr-q">${esc(t)}</span></li>`;
  return `<h2 class="wr-frase">${r.anio === null ? 'Toda tu vida' : `Tu ${r.anio}`}, en un cartel</h2>
    <div class="wr-cartel">
      <p class="wr-c-marca">Escuchas<i></i></p>
      <p class="wr-c-anio">${r.anio === null ? 'Mi historia' : `Mi ${r.anio}`}</p>
      <p class="wr-fig wr-llena">${num(r.ms / 60000)}</p><p class="wr-u">minutos de música</p>
      <div class="wr-cols">
        <div><h3>Artistas</h3><ol>${r.topArtistas.slice(0, 5).map((x, i) => fila(i + 1, g.artistas[x.a])).join('')}</ol></div>
        <div><h3>Canciones</h3><ol>${r.topCanciones.slice(0, 5).map((x, i) => fila(i + 1, g.canciones[x.c])).join('')}</ol></div>
      </div>
    </div>
    <div class="wr-acciones">
      <button class="btn wr-btn" type="button" data-wr="guardar">${icon('subir', 'ico wr-bajar')} GUARDAR IMAGEN</button>
      <button class="btn wr-btn-line" type="button" data-wr="compartir" hidden>${icon('out')} COMPARTIR</button>
    </div>
    <p class="wr-estado" role="status"></p>`;
}

/** Las cifras y nombres grandes, del tamaño que llena su hueco: a lo ancho o, si el estilo las pone de pie, a lo alto. */
function llenar(sec: HTMLElement) {
  for (const el of sec.querySelectorAll<HTMLElement>('.wr-llena')) {
    const cs = getComputedStyle(el), modo = cs.getPropertyValue('--llenar').trim();
    if (!modo || modo === 'no') { el.style.fontSize = ''; continue; }
    const max = parseFloat(cs.getPropertyValue('--llenar-max')) || 400, min = parseFloat(cs.getPropertyValue('--llenar-min')) || 28;
    el.classList.remove('wr-parte');
    // Con un cuerpo enorme el texto siempre desborda, y scroll* da lo que mide sin contar animaciones.
    el.style.fontSize = '1000px';
    const alto = modo === 'alto';
    const mide = alto ? el.scrollHeight : el.scrollWidth;
    const hueco = alto ? el.clientHeight : el.clientWidth;
    if (!hueco || !mide) { el.style.fontSize = ''; continue; }
    const px = Math.floor((1000 * hueco) / mide);
    el.style.fontSize = `${Math.max(min, Math.min(max, px))}px`;
    if (px < min) el.classList.add('wr-parte');
  }
}

let abierto: HTMLDialogElement | null = null;

/** Abre el Wrapped de lo que se está mirando en el Historial (un año o todo). Al cerrar, el foco vuelve a `origen`. */
export function abrirWrapped(r: Resumen, h: Historial, origen: HTMLElement) {
  abierto?.remove();
  const xs = historias(r, h);
  const titulo = r.anio === null ? 'Tu Wrapped de toda tu vida' : `Tu Wrapped de ${r.anio}`;
  const d = document.createElement('dialog');
  // Prototipo: tres estilos para elegir (?wr=a|b|c en la dirección).
  const estilo = /^[abc]$/.test(new URLSearchParams(location.search).get('wr') ?? '') ? new URLSearchParams(location.search).get('wr')! : 'a';
  d.className = `wr wr-estilo-${estilo}`;
  d.setAttribute('aria-label', titulo);
  d.innerHTML = `
    <div class="wr-barras" aria-hidden="true">${xs.map(() => '<i><b></b></i>').join('')}</div>
    <button class="wr-cerrar" type="button" aria-label="Cerrar">${icon('cerrar')}</button>
    <div class="wr-pila">${xs.map((x, i) =>
      `<section class="wr-s wr-${x.tono} wr-tipo-${x.tipo}" role="group" aria-roledescription="historia" aria-label="${i + 1} de ${xs.length}" hidden>${x.html}</section>`).join('')}</div>
    <button class="wr-ir wr-atras" type="button" aria-label="Anterior">${icon('atras')}</button>
    <button class="wr-ir wr-sigue" type="button" aria-label="Siguiente">${icon('atras')}</button>`;
  document.body.append(d);
  abierto = d;
  const ss = [...d.querySelectorAll<HTMLElement>('.wr-s')], barras = [...d.querySelectorAll<HTMLElement>('.wr-barras i')];

  // Las fotos y portadas, cuando lleguen: enteras, sin recortar ni nada encima.
  xs.forEach((x, i) => x.fichas?.forEach(({ sel, f }) => {
    void f.then((fi) => {
      const el = ss[i].querySelector<HTMLElement>(sel), src = pickImage(fi.imgs, el?.classList.contains('wr-big') ? 320 : 64);
      const enlace = el?.classList.contains('wr-big') ? ss[i].querySelector<HTMLAnchorElement>('.wr-abrir') : null;
      if (enlace && fi.url) { enlace.href = fi.url; enlace.hidden = false; }
      if (!el || !src) return;
      const im = new Image();
      im.alt = ''; im.src = src; im.width = im.height = el.classList.contains('wr-big') ? 320 : 64;
      im.referrerPolicy = 'no-referrer';
      im.addEventListener('load', () => { el.replaceChildren(im); el.classList.add('con-foto'); }, { once: true });
      // El fondo, del color de la foto (lo permite Spotify): en la historia de la foto y, la del nº 1, en todo el Wrapped.
      if (el.classList.contains('wr-big')) {
        void coloresDe(src).then((c) => {
          ss[i].style.setProperty('--foto-bg', c.bg);
          ss[i].style.setProperty('--foto-tint', c.tint);
          if (!d.style.getPropertyValue('--wr-tono')) { d.style.setProperty('--wr-tono', c.bg); d.style.setProperty('--wr-tono-tint', c.tint); }
          if (actual === i) pintarChrome();
        });
      }
    }).catch(() => {});
  }));

  let actual = -1;
  /** Las barras y botones, del color del texto de la historia que se ve. */
  const pintarChrome = () => { if (actual >= 0) d.style.setProperty('--wr-fg', getComputedStyle(ss[actual]).color); };
  const ir = (i: number) => {
    if (i < 0 || i >= ss.length || i === actual) return;
    if (actual >= 0) ss[actual].hidden = true;
    actual = i;
    ss[i].hidden = false;
    llenar(ss[i]);
    pintarChrome();
    barras.forEach((b, k) => b.classList.toggle('hecha', k <= i));
    d.querySelector<HTMLButtonElement>('.wr-atras')!.disabled = i === 0;
    d.querySelector<HTMLButtonElement>('.wr-sigue')!.disabled = i === ss.length - 1;
  };
  const cerrar = () => d.close();
  const alCambiar = () => { if (actual >= 0) llenar(ss[actual]); };
  addEventListener('resize', alCambiar);
  void document.fonts.ready.then(alCambiar);
  d.addEventListener('close', () => { removeEventListener('resize', alCambiar); d.remove(); if (abierto === d) abierto = null; origen.focus(); });
  d.querySelector('.wr-cerrar')!.addEventListener('click', cerrar);
  d.querySelector('.wr-atras')!.addEventListener('click', () => ir(actual - 1));
  d.querySelector('.wr-sigue')!.addEventListener('click', () => ir(actual + 1));
  // Tocar la historia: la mitad izquierda vuelve, la derecha sigue (como en las historias de siempre).
  d.querySelector('.wr-pila')!.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    ir((e as MouseEvent).clientX < box.left + box.width / 3 ? actual - 1 : actual + 1);
  });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); ir(actual + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); ir(actual - 1); }
  });

  // El cartel: guardar la imagen (o compartirla, donde el navegador sabe compartir ficheros).
  const nombre = `escuchas-${r.anio ?? 'toda-tu-vida'}.png`;
  const estado = d.querySelector<HTMLElement>('.wr-estado')!;
  const compartir = d.querySelector<HTMLButtonElement>('[data-wr="compartir"]')!;
  const prueba = new File([''], nombre, { type: 'image/png' });
  compartir.hidden = !(navigator.canShare?.({ files: [prueba] }));
  d.querySelector('[data-wr="guardar"]')!.addEventListener('click', async () => {
    try {
      const blob = await imagenCartel(r, h);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nombre;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      estado.textContent = `Guardada: ${nombre}.`;
    } catch { estado.textContent = 'No se ha podido hacer la imagen en este navegador.'; }
  });
  compartir.addEventListener('click', async () => {
    try {
      const blob = await imagenCartel(r, h);
      await navigator.share({ files: [new File([blob], nombre, { type: 'image/png' })], title: titulo });
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') estado.textContent = 'No se ha podido compartir. Prueba a guardar la imagen.';
    }
  });

  d.showModal();
  ir(0);
  d.querySelector<HTMLButtonElement>('.wr-sigue')!.focus();
}

/** El cartel como imagen vertical (1080 × 1920, para historias): un cartel de concierto, solo texto, en los colores de la paleta.
 *  Arriba tu año y tus minutos; en medio tus artistas como en el cartel de un festival; abajo tus canciones. */
async function imagenCartel(r: Resumen, h: Historial): Promise<Blob> {
  const g = h.g, css = getComputedStyle(document.documentElement);
  const color = (v: string) => css.getPropertyValue(v).trim();
  const fondo = color('--paper'), texto = color('--on-paper');
  // El rojo de los puntos y los números, solo si se lee bien sobre el papel; si no, el del texto.
  const acento = contraste(color('--red'), fondo) >= 3 ? color('--red') : texto;
  const W = 1080, H = 1920, M = 80, ANCHO = W - 2 * M;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d')!;
  await document.fonts.load("900 100px 'Big Shoulders Display Variable'");
  await document.fonts.ready;
  const display = (px: number, peso = 900) => `${peso} ${px}px 'Big Shoulders Display Variable', 'Arial Narrow', sans-serif`;
  const sans = (px: number, peso = 700) => `${peso} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  /** Recorta con «…» si no cabe en `ancho`. */
  const corta = (s: string, ancho: number) => {
    let t = s;
    while (t.length > 1 && x.measureText(t).width > ancho) t = t.slice(0, -2) + '…';
    return t;
  };
  /** El cuerpo más grande (hasta `max`) con el que `s` cabe en `ancho`. */
  const cabe = (s: string, ancho: number, max: number, min = 40, peso = 900) => {
    let px = max;
    x.font = display(px, peso);
    while (px > min && x.measureText(s).width > ancho) { px -= 4; x.font = display(px, peso); }
    return px;
  };
  const punto = (cx: number, cy: number, rad: number) => { x.fillStyle = acento; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill(); };
  const filete = (y: number) => { x.fillStyle = texto; x.fillRect(M, y, ANCHO, 6); };

  x.fillStyle = fondo; x.fillRect(0, 0, W, H);
  x.textBaseline = 'alphabetic';
  // La marca, como en la cabecera de la app: el nombre y su punto.
  x.fillStyle = texto; x.font = display(60);
  x.fillText('ESCUCHAS', M, M + 52);
  punto(M + x.measureText('ESCUCHAS').width + 14, M + 44, 8);

  x.fillStyle = texto;
  const anio = r.anio === null ? 'MI HISTORIA' : `MI ${r.anio}`;
  x.font = display(cabe(anio, ANCHO, 170));
  x.fillText(anio, M - 4, 300);
  const mins = num(r.ms / 60000);
  x.font = display(cabe(mins, ANCHO + 8, 400));
  x.fillText(mins, M - 6, 640);
  x.font = display(64);
  x.fillText('MINUTOS DE MÚSICA', M, 720);
  filete(760);

  // Los artistas, como el cartel de un festival: el nº 1 a lo grande y los demás en filas que bajan, con puntos.
  const arts = r.topArtistas.slice(0, 5).map((a) => g.artistas[a.a].toUpperCase());
  let y = 788;
  x.textAlign = 'center';
  const fila = (nombres: string[], max: number) => {
    if (!nombres.length) return;
    const sep = 56;
    let px = max, total = 0;
    for (;; px -= 4) {
      x.font = display(px);
      total = nombres.reduce((s, n) => s + x.measureText(n).width, 0) + sep * (nombres.length - 1);
      if (total <= ANCHO || px <= 44) break;
    }
    y += px * 0.92;
    let cx = W / 2 - Math.min(total, ANCHO) / 2;
    x.textAlign = 'left';
    nombres.forEach((n, i) => {
      const t = corta(n, ANCHO / nombres.length);
      x.fillStyle = texto; x.fillText(t, cx, y);
      cx += x.measureText(t).width;
      if (i < nombres.length - 1) { punto(cx + sep / 2, y - px * 0.36, px * 0.09); cx += sep; }
    });
    y += px * 0.14;
  };
  fila(arts.slice(0, 1), 220);
  y += 12;
  fila(arts.slice(1, 3), 110);
  fila(arts.slice(3, 5), 80);
  y = Math.max(y + 34, 1230);
  filete(y);

  // Las canciones, en lista: número y título.
  y += 82;
  x.textAlign = 'left';
  x.fillStyle = texto; x.font = display(64);
  x.fillText('CANCIONES', M, y);
  y += 22;
  r.topCanciones.slice(0, 5).forEach((c, i) => {
    y += 58;
    x.fillStyle = acento; x.font = display(56); x.fillText(String(i + 1), M, y + 2);
    x.fillStyle = texto; x.font = sans(40); x.fillText(corta(g.canciones[c.c], ANCHO - 70), M + 62, y);
  });

  if (r.racha || r.diaRecord) {
    x.fillStyle = texto; x.font = sans(34, 600);
    const partes = [r.racha ? `${num(r.racha.dias)} días seguidos` : '', r.diaRecord ? `récord: ${num(r.diaRecord.ms / 60000)} min en un día` : ''].filter(Boolean);
    x.fillText(corta(partes.join(' · '), ANCHO), M, H - M - 86);
  }
  // Datos de Spotify, con su logo entero y monocromo (el verde solo va sobre blanco o negro).
  x.fillStyle = texto; x.font = sans(32, 600); x.fillText('Datos de', M, H - M - 8);
  const claro = luminancia(texto) > 0.4;
  const logo = await cargarImagen(claro ? logoBlanco : logoNegro);
  const lw = 230, lh = (logo.naturalHeight / logo.naturalWidth) * lw || 63;
  x.drawImage(logo, M + 150, H - M - 8 - lh * 0.78, lw, lh);
  return new Promise((ok, mal) => cv.toBlob((b) => (b ? ok(b) : mal(new Error('Sin imagen'))), 'image/png'));
}

const cargarImagen = (src: string) => new Promise<HTMLImageElement>((ok, mal) => {
  const im = new Image();
  im.onload = () => ok(im);
  im.onerror = mal;
  im.src = src;
});

/** Luminancia relativa (0 negro, 1 blanco) de cualquier color CSS: el lienzo lo pasa antes a #rrggbb. */
function luminancia(color: string): number {
  const x = document.createElement('canvas').getContext('2d')!;
  x.fillStyle = '#000';
  x.fillStyle = color;
  const m = /^#([0-9a-f]{6})$/i.exec(String(x.fillStyle));
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
/** Contraste WCAG entre dos colores. */
const contraste = (a: string, b: string) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
