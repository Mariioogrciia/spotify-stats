// Tu Wrapped cuando quieras: lo que cuenta tu historial (de un año o de todo) en historias a pantalla completa, una
// cifra por pantalla, y al final un cartel que se guarda como imagen para compartirlo. Avanza al tocar o con las
// flechas; no pasa solo, para que cada uno lo lea a su ritmo. Las fotos y portadas van enteras y sin nada encima.
import { fichaArtista, fichaCancion, type Ficha } from './fichas';
import { DIAS, num } from './graficos';
import { resumir, type Historial, type Resumen } from './history';
import logoBlanco from './assets/spotify-logo-blanco.svg';
import { conPunto, esc, icon, pickImage } from './ui';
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
/** Cada letra en su caja, para poder voltearla (el texto sigue siendo el mismo). */
const letras = (t: string) => [...t].map((c, k) => (c === ' ' ? ' ' : `<span class="wr-ch" style="--k:${k}">${esc(c)}</span>`)).join('');
const cifra = (n: string, extra = '') => `<p class="wr-fig wr-llena${extra}">${letras(n)}</p>`;

/** Tres cifras en fila, con su rótulo debajo, como la ficha técnica de un disco. Las cifras voltean al entrar. */
const datos = (xs: [string, string][]) => `<dl class="wr-datos">${xs.map(([v, t]) => `<div><dd>${letras(v)}</dd><dt>${esc(t)}</dt></div>`).join('')}</dl>`;
/** Barras en fila (meses, días…): la más alta (o la `marcada`) en el color de la paleta. `ks` son los rótulos de debajo. */
const barras = (vs: number[], ks: string[], etiqueta: string, cls: string, marcada?: number) => {
  const max = Math.max(...vs) || 1, pico = marcada ?? vs.indexOf(max);
  return `<div class="wr-barritas ${cls}" role="img" aria-label="${esc(etiqueta)}">${vs.map((v, k) =>
    `<span style="--k:${k}"><i${k === pico ? ' class="pico"' : ''} style="--v:${Math.max(0.03, v / max).toFixed(3)}"></i><b>${esc(ks[k] ?? '')}</b></span>`).join('')}</div>`;
};
const barra = (p: number) => `<span class="wr-barra" style="--p:${Math.max(0.04, p).toFixed(3)}" aria-hidden="true"></span>`;
const MESES = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Las historias que se pueden contar con lo que hay: cada una solo si tiene datos. */
function historias(r: Resumen, h: Historial): Historia[] {
  const g = h.g, xs: Historia[] = [];
  const autor = (c: number) => g.artistas[g.artistaDe[c]];
  const fa = (a: number, c: number) => fichaArtista(g.artistas[a], c >= 0 ? g.ids[c] || undefined : undefined);
  const fc = (c: number) => fichaCancion(g.canciones[c], autor(c), g.ids[c] || undefined);

  xs.push({ tono: 'papel', tipo: 'portada', html: `
    <p class="wr-marca">Escuchas<i></i></p>
    ${portadaBarras(r)}
    ${datos([[num(r.reproducciones), 'reproducciones'], [num(r.canciones), 'canciones'], [num(r.artistas), 'artistas']])}
    <h2 class="wr-titulo"><span class="wr-l">${r.anio === null ? 'Toda' : 'Tu'}</span>${r.anio === null
      ? '<span class="wr-l">tu</span><span class="wr-l wr-fig wr-llena">vida</span>'
      : `<span class="wr-l wr-fig wr-llena">${letras(String(r.anio))}</span>`}<span class="wr-l">en música</span></h2>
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
      html: `<h2 class="wr-frase">Quien más sonó</h2>${hueco('wr-big', 'mic')}<p class="wr-nm wr-llena">${letras(g.artistas[a1.a])}</p>${abrir}
        <p class="wr-t">${num(a1.ms / 60000)} minutos: el ${num((a1.ms / r.ms) * 100)} % de todo lo que escuchaste.</p>
        ${datos([[num(a1.ms / 60000), 'minutos'], [`${num((a1.ms / r.ms) * 100)} %`, 'de tu música'], [num(a1.ms / 3.6e6), 'horas']])}`,
      fichas: [{ sel: '.wr-big', f: fa(a1.a, a1.c) }],
    });
  }
  if (r.topArtistas.length >= 3) {
    const top = r.topArtistas.slice(0, 5);
    xs.push({
      tono: 'fondo', tipo: 'lista',
      html: `<h2 class="wr-frase">Tu cartel</h2><ol class="wr-top">${top.map((x, i) =>
        `<li style="--k:${i}"><span class="wr-n">${i + 1}</span>${hueco(`wr-mini wr-a${i}`, 'mic')}<b>${esc(g.artistas[x.a])}${barra(x.ms / top[0].ms)}</b><span class="wr-v">${num(x.ms / 60000)} min</span></li>`).join('')}</ol>`,
      fichas: top.map((x, i) => ({ sel: `.wr-a${i}`, f: fa(x.a, x.c) })),
    });
  }
  const [c1] = r.topCanciones;
  if (c1) {
    xs.push({
      tono: 'tinta', tipo: 'foto',
      html: `<h2 class="wr-frase">Tu himno</h2>${hueco('wr-big', 'note')}<p class="wr-nm wr-llena">${letras(g.canciones[c1.c])}</p>${abrir}
        <p class="wr-t">De ${esc(conPunto(autor(c1.c)))} La pusiste ${veces(c1.veces)}.</p>
        ${datos([[num(c1.veces), c1.veces === 1 ? 'vez' : 'veces'], [num(c1.ms / 60000), 'minutos'], [num(c1.veces / Math.max(1, (r.hasta - r.desde) / 864e5) * 7), 'a la semana']])}`,
      fichas: [{ sel: '.wr-big', f: fc(c1.c) }],
    });
  }
  if (r.topCanciones.length >= 3) {
    const top = r.topCanciones.slice(0, 5);
    xs.push({
      tono: 'fondo', tipo: 'lista',
      html: `<h2 class="wr-frase">Lo que más pusiste</h2><ol class="wr-top">${top.map((x, i) =>
        `<li style="--k:${i}"><span class="wr-n">${i + 1}</span>${hueco(`wr-mini wr-c${i}`, 'note')}<b>${esc(g.canciones[x.c])}<small>${esc(autor(x.c))}</small>${barra(x.veces / top[0].veces)}</b><span class="wr-v">${veces(x.veces)}</span></li>`).join('')}</ol>`,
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
    const porDia = r.calor.map((f) => f.reduce((a, b) => a + b, 0));
    xs.push({ tono: 'papel', tipo: 'horas', html: `<h2 class="wr-frase">Tu momento</h2>
      ${barras(porDia, ['L', 'M', 'X', 'J', 'V', 'S', 'D'], 'Minutos por día de la semana', 'wr-semana', pd)}
      <p class="wr-nm">Los ${esc(dia.endsWith('s') ? dia : `${dia}s`)}, a las ${ph}:00</p>
      <div class="wr-graf" role="img" aria-label="Minutos por hora del día">
        <div class="wr-horas">${porHora.map((v, hr) => `<i${hr === picoH ? ' class="pico"' : ''} style="--k:${hr};--v:${Math.max(0.02, v / maxH).toFixed(3)}"></i>`).join('')}</div>
        <p class="wr-ejes" aria-hidden="true"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></p>
      </div>
      <p class="wr-t">Es la hora en la que más música suena en tu semana.</p>` });
  }
  if (r.diaRecord) {
    const { dia, ms, c } = r.diaRecord;
    xs.push({ tono: 'tinta', tipo: 'cifra', html: `<h2 class="wr-frase">Tu día récord</h2>
      ${cifra(num(ms / 60000))}<p class="wr-u">minutos en un solo día</p>
      <a class="wr-cancion" ${FUERA}>${hueco('wr-mini wr-rec', 'note')}<b>${esc(g.canciones[c])}<small>${esc(autor(c))}</small></b></a>
      <p class="wr-t">Fue el ${esc(fechaDia(dia))}. Lo que más sonó: ${esc(g.canciones[c])}, de ${esc(conPunto(autor(c)))}</p>`,
      fichas: [{ sel: '.wr-rec', f: fc(c) }] });
  }
  if (r.racha) {
    xs.push({ tono: 'fondo', tipo: 'cifra', html: `<h2 class="wr-frase">Tu racha más larga</h2>
      ${cifra(num(r.racha.dias))}<p class="wr-u">días seguidos con música</p>
      <div class="wr-dias wr-dias-racha" aria-hidden="true">${Array.from({ length: Math.min(366, r.racha.dias) }, (_, k) => `<i style="--k:${Math.floor(k / 4)}"></i>`).join('')}</div>
      <p class="wr-t">Del ${esc(fechaDia(r.racha.desde))} al ${esc(fechaDia(r.racha.hasta))}.</p>` });
  }
  if (r.nuevos) {
    const { cuantos, a, c, ms } = r.nuevos;
    xs.push({
      tono: 'papel', tipo: 'foto',
      html: `<h2 class="wr-frase">Tu descubrimiento</h2>${hueco('wr-big', 'mic')}<p class="wr-nm wr-llena">${letras(g.artistas[a])}</p>${abrir}
        <p class="wr-t">Antes de ${r.anio} no te había sonado nunca y le diste ${num(ms / 60000)} minutos. Ese año descubriste ${num(cuantos)} ${cuantos === 1 ? 'artista' : 'artistas'}.</p>
        ${datos([[num(ms / 60000), 'minutos'], [num(cuantos), cuantos === 1 ? 'descubierto' : 'descubiertos'], [String(r.anio), 'su año']])}`,
      fichas: [{ sel: '.wr-big', f: fa(a, c) }],
    });
  }
  xs.push({ tono: 'fondo', tipo: 'cartel', html: cartelHtml(r, h) });
  return xs;
}

/** La portada: tus meses (o tus años, si se mira toda la vida) en barras. */
function portadaBarras(r: Resumen): string {
  if (r.unidad === 'mes' && r.anio !== null) {
    const anio = r.anio;
    const vs = MESES.map((_, m) => r.periodos.find((p) => p.clave === anio * 12 + m)?.ms ?? 0);
    return barras(vs, MESES, 'Minutos por mes', 'wr-meses');
  }
  if (r.periodos.length < 2) return '';
  const ks = r.periodos.map((p) => (r.unidad === 'mes' ? MESES[p.clave % 12] : `’${String(p.clave).slice(-2)}`));
  return barras(r.periodos.map((p) => p.ms), ks, r.unidad === 'mes' ? 'Minutos por mes' : 'Minutos por año', 'wr-meses');
}

/** La última: el cartel tal cual se guarda (la imagen se dibuja al llegar), con los botones para guardarlo o compartirlo. */
function cartelHtml(r: Resumen, h: Historial): string {
  const g = h.g;
  const alt = `Cartel de ${r.anio === null ? 'toda tu vida' : r.anio}: ${num(r.ms / 60000)} minutos de música. Artistas: ${
    r.topArtistas.slice(0, 5).map((x) => g.artistas[x.a]).join(', ')}. Canciones: ${r.topCanciones.slice(0, 5).map((x) => g.canciones[x.c]).join(', ')}.`;
  return `<h2 class="wr-frase">${r.anio === null ? 'Toda tu vida' : `Tu ${r.anio}`}, en un cartel</h2>
    <img class="wr-cartel" alt="${esc(alt)}" width="1080" height="1920">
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
    el.classList.add('wr-midiendo');
    // Con un cuerpo enorme el texto siempre desborda, y scroll* da lo que mide sin contar animaciones.
    el.style.fontSize = '1000px';
    const alto = modo === 'alto';
    const mide = alto ? el.scrollHeight : el.scrollWidth;
    const hueco = alto ? el.clientHeight : el.clientWidth;
    el.classList.remove('wr-midiendo');
    if (!hueco || !mide) { el.style.fontSize = ''; continue; }
    const px = Math.floor((1000 * hueco) / mide);
    el.style.fontSize = `${Math.max(min, Math.min(max, px))}px`;
    if (px < min) el.classList.add('wr-parte');
  }
}


const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const CURVA = 'cubic-bezier(.7, 0, .2, 1)';

/** Pasar de historia. Con fotos o portadas en pantalla (que no se pueden deformar), la nueva entra barriendo desde
 *  el lado hacia el que vas. Si no las hay, en 3D: la nueva cae como la solapa de un panel de estación (o sube, si
 *  vas hacia atrás). La vieja ya está oculta para los lectores de pantalla; solo se sigue viendo hasta que acaba. */
function cambio(vieja: HTMLElement, nueva: HTMLElement, adelante: boolean): Animation[] {
  vieja.classList.add('wr-sale');
  vieja.setAttribute('aria-hidden', 'true');
  nueva.style.zIndex = '1';
  const fin = () => { vieja.classList.remove('wr-sale'); vieja.removeAttribute('aria-hidden'); nueva.style.zIndex = ''; };
  const conFotos = [vieja, nueva].some((x) => x.querySelector('.wr-img'));
  let sale: Animation, entra: Animation;
  if (!conFotos) {
    const t = { duration: 760, easing: 'cubic-bezier(.3, 1.25, .4, 1)' };
    sale = vieja.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'perspective(1200px) translateZ(-120px)', filter: 'brightness(.35)' }], { duration: 760, easing: CURVA });
    entra = nueva.animate([
      { transform: `perspective(1200px) rotateX(${adelante ? 96 : -96}deg)`, transformOrigin: adelante ? '50% 0' : '50% 100%', filter: 'brightness(.6)' },
      { transform: 'perspective(1200px) rotateX(0)', transformOrigin: adelante ? '50% 0' : '50% 100%', filter: 'brightness(1)' }], t);
  } else {
    const t = { duration: 640, easing: CURVA };
    sale = vieja.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: `translateX(${adelante ? -30 : 30}%)`, filter: 'brightness(.5)' }], t);
    entra = nueva.animate([{ clipPath: adelante ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], t);
  }
  entra.onfinish = fin;
  entra.oncancel = fin;
  return [sale, entra];
}

/** Cada cifra voltea en 3D unas cuantas veces, como la solapa de un panel de estación, y se para.
 *  Lo que se ve al voltear va por encima (`data-r`); el texto de verdad no cambia. */
function solapas(el: HTMLElement) {
  if (quieto()) return;
  const sec = el.closest<HTMLElement>('.wr-s')!;
  [...el.querySelectorAll<HTMLElement>('.wr-ch')].forEach((ch, k) => {
    const fin = ch.textContent ?? '', digito = /\d/.test(fin);
    let vueltas = digito ? 2 + k : 1;
    const media = (a: string, b: string, ms: number, easing: string) => ch.animate([{ transform: a }, { transform: b }], { duration: ms, easing });
    const vuelta = () => {
      if (sec.hidden) { delete ch.dataset.r; return; }
      media('rotateX(0)', 'rotateX(90deg)', 70, 'ease-in').onfinish = () => {
        vueltas--;
        if (vueltas > 0) ch.dataset.r = String(Math.floor(Math.random() * 10)); else delete ch.dataset.r;
        media('rotateX(-90deg)', 'rotateX(0)', vueltas > 0 ? 80 : 260, vueltas > 0 ? 'ease-out' : 'cubic-bezier(.3, 1.6, .5, 1)').onfinish = () => { if (vueltas > 0) vuelta(); };
      };
    };
    if (digito) ch.dataset.r = String(Math.floor(Math.random() * 10));
    setTimeout(vuelta, 300 + k * 60);
  });
}


let abierto: HTMLDialogElement | null = null;

/** Abre el Wrapped de lo que se está mirando en el Historial (un año o todo). Al cerrar, el foco vuelve a `origen`. */
export function abrirWrapped(r: Resumen, h: Historial, origen: HTMLElement) {
  abierto?.remove();
  const xs = historias(r, h);
  const titulo = r.anio === null ? 'Tu Wrapped de toda tu vida' : `Tu Wrapped de ${r.anio}`;
  const d = document.createElement('dialog');
  d.className = 'wr';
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
      const el = ss[i].querySelector<HTMLElement>(sel);
      // La grande, a 320; el nº 1 de los tops, a 160; las demás, a 64.
      const lado = el?.classList.contains('wr-big') ? 320 : el?.closest('li:first-child') ? 160 : 64;
      const src = pickImage(fi.imgs, lado);
      const enlace = el?.classList.contains('wr-big') ? ss[i].querySelector<HTMLAnchorElement>('.wr-abrir') : null;
      if (enlace && fi.url) { enlace.href = fi.url; enlace.hidden = false; }
      const cancion = el?.closest<HTMLAnchorElement>('a.wr-cancion');
      if (cancion && fi.url) cancion.href = fi.url;
      if (!el || !src) return;
      const im = new Image();
      im.alt = ''; im.src = src; im.width = im.height = lado;
      im.referrerPolicy = 'no-referrer';
      im.addEventListener('load', () => { el.replaceChildren(im); el.classList.add('con-foto'); }, { once: true });
    }).catch(() => {});
  }));

  let actual = -1;
  /** Las barras y botones, del color del texto de la historia que se ve. */
  const pintarChrome = () => { if (actual >= 0) d.style.setProperty('--wr-fg', getComputedStyle(ss[actual]).color); };
  let paso: Animation[] = [];
  const ir = (i: number) => {
    if (i < 0 || i >= ss.length || i === actual) return;
    paso.forEach((a) => a.finish());
    const antes = actual, nueva = ss[i];
    actual = i;
    nueva.hidden = false;
    llenar(nueva);
    pintarChrome();
    if (antes >= 0) {
      const vieja = ss[antes];
      vieja.hidden = true;
      if (!quieto()) paso = cambio(vieja, nueva, i > antes);
    }
    nueva.querySelectorAll<HTMLElement>('.wr-tipo-cifra > .wr-fig, .wr-datos dd').forEach(solapas);
    if (i === ss.length - 1) pintarCartel();
    barras.forEach((b, k) => b.classList.toggle('hecha', k <= i));
    d.querySelector<HTMLButtonElement>('.wr-atras')!.disabled = i === 0;
    d.querySelector<HTMLButtonElement>('.wr-sigue')!.disabled = i === ss.length - 1;
  };
  const cerrar = () => d.close();
  const alCambiar = () => { if (actual >= 0) llenar(ss[actual]); };
  addEventListener('resize', alCambiar);
  void document.fonts.ready.then(alCambiar);
  // El cartel se dibuja una vez, al llegar a él (o al guardarlo), y la misma imagen sirve para verlo, guardarlo y compartirlo.
  let cartel: Promise<Blob> | null = null, verCartel = '';
  const hacerCartel = () => (cartel ??= imagenCartel(r, h));
  const pintarCartel = () => {
    const im = d.querySelector<HTMLImageElement>('img.wr-cartel');
    if (!im || verCartel) return;
    void hacerCartel().then((b) => { verCartel = URL.createObjectURL(b); im.src = verCartel; }).catch(() => {});
  };
  d.addEventListener('close', () => { if (verCartel) URL.revokeObjectURL(verCartel); removeEventListener('resize', alCambiar); d.remove(); if (abierto === d) abierto = null; origen.focus(); });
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
      const blob = await hacerCartel();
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
      const blob = await hacerCartel();
      await navigator.share({ files: [new File([blob], nombre, { type: 'image/png' })], title: titulo });
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') estado.textContent = 'No se ha podido compartir. Prueba a guardar la imagen.';
    }
  });

  d.showModal();
  ir(0);
  d.querySelector<HTMLButtonElement>('.wr-sigue')!.focus();
}

/** El cartel como imagen vertical (1080 × 1920, para historias), con la rejilla de las historias: tus minutos de pie a la
 *  izquierda, en el color de la paleta, y a la derecha una ficha con filetes: tu año, tus artistas y tus canciones. Solo texto. */
async function imagenCartel(r: Resumen, h: Historial): Promise<Blob> {
  const g = h.g, css = getComputedStyle(document.documentElement);
  const fondo = '#0d0d10', texto = '#f4f2ee';
  const papel = css.getPropertyValue('--paper').trim();
  // El color de la paleta para la cifra, solo si se lee bien sobre el negro; si no, el del texto.
  const acento = papel && contraste(papel, fondo) >= 3 ? papel : texto;
  const W = 1080, H = 1920, M = 72;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d')!;
  await document.fonts.load("900 100px 'Big Shoulders Display Variable'");
  await Promise.all([400, 700, 800].map((w) => document.fonts.load(`${w} 40px 'Inter Variable'`)));
  await document.fonts.ready;
  const display = (px: number, peso = 900) => `${peso} ${px}px 'Big Shoulders Display Variable', 'Arial Narrow', sans-serif`;
  const sans = (px: number, peso = 700) => `${peso} ${px}px 'Inter Variable', "Helvetica Neue", Helvetica, Arial, sans-serif`;
  /** Recorta con «…» si no cabe en `ancho`. */
  const corta = (s: string, ancho: number) => {
    let t = s;
    while (t.length > 1 && x.measureText(t).width > ancho) t = t.slice(0, -2) + '…';
    return t;
  };

  x.fillStyle = fondo; x.fillRect(0, 0, W, H);
  x.textBaseline = 'alphabetic';

  // La cifra, de pie: se lee de abajo arriba y ocupa todo el alto que puede sin pasarse de la columna.
  const COL = 400, mins = num(r.ms / 60000);
  let px = 550;
  x.font = display(px);
  while (px > 120 && x.measureText(mins).width > H - 2 * M) { px -= 6; x.font = display(px); }
  x.save();
  x.translate(M + px * 0.72, H - M);
  x.rotate(-Math.PI / 2);
  x.fillStyle = acento;
  x.fillText(mins, 0, 0);
  x.restore();

  // La ficha, a la derecha.
  const X = M + COL + 36, ANCHO = W - M - X;
  const filete = (y: number, grueso = 3) => { x.fillStyle = texto; x.fillRect(X, y, ANCHO, grueso); };
  x.fillStyle = texto; x.font = display(56);
  x.fillText('ESCUCHAS', X, M + 46);
  x.beginPath(); x.arc(X + x.measureText('ESCUCHAS').width + 12, M + 40, 7, 0, Math.PI * 2); x.fill();

  let y = 214;
  filete(y);
  x.font = sans(64); x.fillText(corta(r.anio === null ? 'Mi historia' : `Mi ${r.anio}`, ANCHO), X, y + 76);
  y += 120;
  filete(y);
  x.font = sans(34); x.fillText('minutos de música', X, y + 50);
  y += 96;

  const lista = (titulo: string, filas: string[]) => {
    filete(y);
    x.fillStyle = texto; x.font = sans(28); x.fillText(titulo, X, y + 44);
    y += 62;
    filas.forEach((f, i) => {
      x.fillStyle = 'rgb(244 242 238 / .28)'; x.fillRect(X, y, ANCHO, 1.5);
      x.fillStyle = acento; x.font = display(54); x.fillText(String(i + 1), X, y + 58);
      x.fillStyle = texto; x.font = sans(32); x.fillText(corta(f, ANCHO - 62), X + 62, y + 50);
      y += 72;
    });
    y += 30;
  };
  lista('Artistas', r.topArtistas.slice(0, 5).map((a) => g.artistas[a.a]));
  lista('Canciones', r.topCanciones.slice(0, 5).map((c) => g.canciones[c.c]));

  const datos = [r.racha ? `${num(r.racha.dias)} días seguidos con música` : '', r.diaRecord ? `Récord: ${num(r.diaRecord.ms / 60000)} min en un día` : ''].filter(Boolean);
  if (datos.length) {
    filete(y);
    x.fillStyle = texto; x.font = sans(28, 600);
    datos.forEach((t, i) => x.fillText(corta(t, ANCHO), X, y + 46 + i * 42));
  }
  // Datos de Spotify, con su logo entero (sobre negro puede ir el blanco).
  filete(H - M - 100, 1.5);
  x.fillStyle = texto; x.font = sans(28, 600); x.fillText('Datos de', X, H - M - 12);
  const logo = await cargarImagen(logoBlanco);
  const lw = 200, lh = (logo.naturalHeight / logo.naturalWidth) * lw || 55;
  x.drawImage(logo, X + 128, H - M - 12 - lh * 0.78, lw, lh);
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
