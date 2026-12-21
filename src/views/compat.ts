// Compatibilidad: comparte tu tarjeta de gustos en un enlace y, al abrir la de un amigo, cuánto os parecéis.
// #compatibilidad sin más: tu tarjeta y dónde pegar la suya. #compatibilidad/<código>: la comparación.
import { claveNombre } from '../nombre';
import { artistasOidos } from '../conocidos';
import { acortar, codificar, comparar, decodificar, frase, hacerTarjeta, rellenarGeneros, tarjetaCorta, type Tarjeta } from '../compat';
import { generosDe } from '../generos';
import { esNativa } from '../nativo';
import { state } from '../store';
import type { Artist } from '../api';
import { getTrack } from '../api';
import { esc, icon, pickImage, primerNombre } from '../ui';
import { conAviso, credito, foto, FUERA, siFalla, topArtistas, topCanciones } from './piezas';

const clave = claveNombre;

const SPOTIFY = 'https://open.spotify.com/';
let turno = 0;

/** Mi tarjeta, con los tops de 6 meses (los mismos que ya se piden en Inicio y Artistas). */
export async function miTarjeta(): Promise<Tarjeta> {
  const [a, t] = await Promise.all([topArtistas('medium_term'), topCanciones('medium_term')]);
  // Los géneros llegan de MusicBrainz por detrás: la tarjeta los espera, que sin ellos la cifra sale otra.
  const artistas = a?.items ?? [];
  const mapa = await generosDe(artistas.filter((x) => !x.genres?.length).map((x) => x.id));
  const conG = artistas.map((x) => (x.genres?.length ? x : { ...x, genres: mapa.get(x.id) ?? [] }));
  return hacerTarjeta(primerNombre(state.user) || 'Alguien', conG, t?.items ?? []);
}

/** La dirección para compartir: la pública si se ha configurado; en la web, esta misma; en la app, solo el código. */
function enlaceDe(codigo: string): string | null {
  const publica = import.meta.env.VITE_URL_PUBLICA as string | undefined;
  if (publica) return `${publica.replace(/\/?$/, '/')}#compatibilidad/${codigo}`;
  if (esNativa) return null;
  return `${location.origin}${location.pathname}#compatibilidad/${codigo}`;
}

export function pintarCompat(vista: HTMLElement, { alCaducar }: { alCaducar: () => void }, codigo: string) {
  const yo = ++turno;
  vista.innerHTML = `
    <div class="title-row"><div><h1>Compatibilidad</h1><p class="sub">Cuánto os parecéis tu amigo y tú, con los últimos 6 meses de cada uno.</p></div></div>
    <div id="resultado" class="compat-res"></div>
    <div class="two">
      <section class="card compat-tarjeta" aria-labelledby="mia-h">
        <div class="sec-head"><div><h2 id="mia-h">Tu tarjeta</h2><p>Mándasela a quien quieras. Al abrirla con su cuenta verá cuánto os parecéis.</p></div></div>
        <div><div class="actions"><button class="btn btn-ink" type="button" id="compartir" disabled>COMPARTIR MI TARJETA</button>
          <button class="btn btn-line" type="button" id="copiar" disabled>COPIAR</button>
          <button class="btn btn-line" type="button" id="ver-qr" hidden>VER QR</button></div>
        <p class="estado" id="mia-estado" role="status">Preparando tu tarjeta…</p></div>
      </section>
      <section class="card" aria-labelledby="otra-h">
        <div class="sec-head"><div><h2 id="otra-h">La de tu amigo</h2><p>Pega aquí el enlace o el código que te ha mandado.</p></div></div>
        <div><form class="compat-pegar" id="pegar">
          <label class="sr" for="codigo">Enlace o código de la tarjeta</label>
          <input id="codigo" name="codigo" type="text" autocomplete="off" spellcheck="false" placeholder="https://…#compatibilidad/c…">
          <button class="btn btn-ink" type="submit">COMPARAR</button>
        </form>
        <p class="estado" id="pegar-estado" role="status"></p></div>
      </section>
    </div>
    ${credito()}`;
  const q = (id: string) => vista.querySelector<HTMLElement>(`#${id}`)!;
  const vigente = () => yo === turno && vista.isConnected;

  q('pegar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const txt = (q('codigo') as HTMLInputElement).value;
    const t = await decodificar(txt);
    if (!t) { q('pegar-estado').textContent = 'Eso no parece una tarjeta de Escuchas. Copia el enlace entero que te han mandado.'; return; }
    location.hash = `#compatibilidad/${txt.trim().replace(/^.*#compatibilidad\//, '')}`;
  });

  const mia = miTarjeta();
  mia.then(async (t) => {
    if (!vigente()) return;
    // El enlace corto, guardado en la nube; si la nube no contesta, el largo de siempre (también vale).
    const largo = await codificar(t);
    const corto = await acortar(largo);
    if (!vigente()) return;
    const cod = corto ?? largo, url = enlaceDe(cod);
    const texto = url ?? cod;
    const estado = q('mia-estado');
    estado.textContent = t.a.length ? '' : 'Aún no hay tops de 6 meses en tu cuenta: tu tarjeta irá casi vacía.';
    const compartir = q('compartir') as HTMLButtonElement, copiar = q('copiar') as HTMLButtonElement;
    compartir.disabled = copiar.disabled = false;
    const mensaje = `¿Cuánto nos parecemos en música? Ábrelo en Escuchas: ${texto}`;
    if (!navigator.share) compartir.hidden = true;
    compartir.addEventListener('click', () => {
      navigator.share({ title: 'Mi tarjeta de Escuchas', text: mensaje }).catch(() => {});
    });
    // El QR, solo si hay una dirección que abrir: con el enlace corto o, sin nube, con la tarjeta corta, para que se lea bien.
    const qr = q('ver-qr') as HTMLButtonElement;
    if (url) {
      qr.hidden = false;
      qr.addEventListener('click', async () => abrirQr(corto ? url : enlaceDe(await codificar(tarjetaCorta(t)))!, qr));
    }
    copiar.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(texto); estado.textContent = url ? 'Enlace copiado.' : 'Código copiado: tu amigo lo pega en «La de tu amigo».'; }
      catch { estado.textContent = texto; }
    });
  }).catch((e) => { if (vigente()) siFalla(e, alCaducar, () => conAviso(q('mia-estado'), e, () => pintarCompat(vista, { alCaducar }, codigo))); });

  if (codigo) void resultado(q('resultado'), codigo, mia, vigente, alCaducar, () => pintarCompat(vista, { alCaducar }, codigo));
}

/** El QR de tu tarjeta en un diálogo: negro sobre blanco en cualquier paleta, con su margen, para la cámara. */
/** El QR de una dirección, en SVG: negro sobre blanco en cualquier paleta, con su margen, para la cámara. */
export async function qrSvg(url: string, etiqueta: string): Promise<string> {
  const { encode } = await import('uqr');
  try {
    const { data, size, version } = encode(url, { ecc: 'L', border: 4 });
    let d = '';
    data.forEach((fila, y) => fila.forEach((negro, x) => { if (negro) d += `M${x} ${y}h1v1h-1z`; }));
    return `<svg class="qr" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(etiqueta)}" data-version="${version}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  } catch {
    return '<p class="vacio">No cabe en un QR. Compártelo con el enlace.</p>';
  }
}

async function abrirQr(url: string, volver: HTMLElement) {
  const svg = await qrSvg(url, 'Código QR de tu tarjeta');
  const dlg = document.createElement('dialog');
  dlg.className = 'qr-dlg';
  dlg.setAttribute('aria-labelledby', 'qr-h');
  dlg.innerHTML = `<h2 id="qr-h">Tu tarjeta en QR</h2>${svg}
    <p>Que tu amigo lo escanee con la cámara del móvil y lo abra con su cuenta.</p>
    <button class="btn btn-ink" type="button" id="qr-cerrar">CERRAR</button>`;
  document.body.append(dlg);
  const cerrar = () => dlg.close();
  dlg.querySelector('#qr-cerrar')!.addEventListener('click', cerrar);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) cerrar(); });
  dlg.addEventListener('close', () => { dlg.remove(); volver.focus(); });
  dlg.showModal();
}

async function resultado(el: HTMLElement, codigo: string, mia: Promise<Tarjeta>, vigente: () => boolean, alCaducar: () => void, otraVez: () => void) {
  el.innerHTML = '<section class="card hero hero-num" aria-busy="true"><div class="hero-text" aria-hidden="true"><span class="sk sk-nm"></span><span class="sk sk-l"></span></div></section>';
  let suya = await decodificar(codigo);
  if (!vigente()) return;
  if (!suya) {
    el.innerHTML = `<section class="card"><div class="aviso">${icon('alerta')}<b>Este enlace no se entiende</b><p>Puede que se haya cortado al copiarlo. Pide a tu amigo que te lo mande otra vez.</p></div></section>`;
    return;
  }
  let yo: Tarjeta;
  try { yo = await mia; } catch (e) { if (vigente()) siFalla(e, alCaducar, () => conAviso(el, e, otraVez)); return; }
  if (!vigente()) return;
  // Una tarjeta hecha antes de que llegaran los géneros: se le ponen aquí, de MusicBrainz, por id de artista.
  const sinG = suya.a.filter((x) => x[0] && !x[2].length).map((x) => x[0]);
  if (sinG.length) { suya = rellenarGeneros(suya, await generosDe(sinG)); if (!vigente()) return; }
  const oidos = await artistasOidos();
  if (!vigente()) return;
  const c = comparar(yo, suya, oidos), n = esc(suya.n);
  const misma = JSON.stringify(yo.a) === JSON.stringify(suya.a);
  // Las fotos: las de tus artistas (los de 6 meses, ya pedidos). Los en común están en tu top, así que casi siempre hay.
  const tops = await topArtistas('medium_term').catch(() => null);
  if (!vigente()) return;
  const fotos = new Map<string, Artist>();
  for (const a of tops?.items ?? []) { fotos.set(a.id, a); fotos.set(clave(a.name), a); }
  const fotoDe = (id: string, nombre: string, css: number) => foto((fotos.get(id) ?? fotos.get(clave(nombre)))?.images, css, { icono: 'mic', alt: '' });
  const art = (id: string, nombre: string) => `<a href="${esc(id ? `${SPOTIFY}artist/${id}` : `${SPOTIFY}search/${encodeURIComponent(nombre)}`)}" ${FUERA}>${esc(nombre)}</a>`;
  const lista = (xs: { id: string; nombre: string }[]) => xs.length ? `<ol class="compat-lista">${xs.map((x) => `<li>${art(x.id, x.nombre)}</li>`).join('')}</ol>` : '<p class="vacio">Nada: os lo sabéis todo el uno del otro.</p>';
  const p = c.puente;
  const yoNombre = esc(yo.n), miFoto = pickImage(state.user?.images, 96);
  const inicial = (x: string) => esc([...x.trim()][0]?.toLocaleUpperCase('es') ?? '?');
  const circulo = (cls: string, quien: string, av: string, top: string | undefined, quienTop: string) => `
    <div class="cara-c ${cls}"><span class="cara-av">${av}</span><b>${quien}</b>${top ? `<small>${quienTop} nº 1<br>${esc(top)}</small>` : ''}</div>`;
  // Los tres primeros en común, como cabezas de cartel (el primero, más grande).
  const cartel = c.artistas.slice(0, 3);
  el.innerHTML = `
    <section class="card compat-hero cara" aria-label="Vuestra compatibilidad: ${c.pct} %">
      <div class="cara-venn">
        ${circulo('yo', 'Tú', miFoto ? `<img src="${esc(miFoto)}" alt="" width="96" height="96">` : inicial(yoNombre), yo.a[0]?.[1], 'Tu')}
        ${circulo('el', n, inicial(suya.n), suya.a[0]?.[1], 'Su')}
        <span class="fig" data-pct="${c.pct}">${c.pct} %</span>
      </div>
      <div class="hero-text cara-txt">
        <span class="cara-kicker">Escuchas presenta</span>
        <h2 class="cara-h">Tú <span aria-hidden="true">×</span><span class="sr">y</span> ${n}</h2>
        <span class="cara-sello">${esc(frase(c.pct))}</span>
        <p>Tú y ${n}${misma ? ' (es tu propia tarjeta: claro que sois iguales)' : ''}.
          ${c.artistas.length ? `Compartís ${c.artistas.length === 1 ? 'un artista' : `${c.artistas.length} artistas`} en vuestros tops` : 'No compartís ningún artista en vuestros tops'}${c.generos.length ? ` y os va ${esc(c.generos.slice(0, 2).join(' y '))}` : ''}.</p>
        ${cartel.length ? `<p class="cara-lineup" aria-label="En común"><span class="t1">${esc(cartel[0].nombre)}</span>${cartel.length > 1 ? `<span class="t2">${cartel.slice(1).map((x) => esc(x.nombre)).join('<i aria-hidden="true"></i>')}</span>` : ''}</p>` : ''}
        ${p ? `<p class="compat-puente">${p.id ? fotoPortada(p.id) : icon('note')}<span><small>Vuestra canción puente</small><a href="${esc(p.id ? `${SPOTIFY}track/${p.id}` : `${SPOTIFY}search/${encodeURIComponent(`${p.nombre} ${p.artista}`)}`)}" ${FUERA}><b>${esc(p.nombre)}</b></a>, de ${esc(p.artista)}${p.deLosDos ? ', en el top de los dos.' : `, de las que más pone ${n}.`}</span></p>` : ''}
      </div>
    </section>
    <section class="card">
      <div class="sec-head"><div><h2>En común</h2><p>Los artistas que estáis los dos. La barra dice a quién le tira más: cuanto más amarilla, más arriba en tu top.</p></div></div>
      ${c.artistas.length ? `<ol class="compat-comun cara-arts">${c.artistas.slice(0, 8).map((x) => `<li>${fotoDe(x.id, x.nombre, 240)}<div><b>${art(x.id, x.nombre)}</b><span class="meta">Tu nº ${x.tuPuesto} · Su nº ${x.suPuesto}</span><i class="tira" style="--p:${Math.round(100 * x.suPuesto / (x.tuPuesto + x.suPuesto))}%" aria-hidden="true"></i></div></li>`).join('')}</ol>`
        : '<p class="vacio">Ninguno todavía. Abajo tenéis por dónde empezar.</p>'}
      ${c.generos.length ? `<h3 class="compat-h3">Géneros que compartís</h3><p class="compat-gen">${c.generos.map((g) => `<span>${esc(g)}</span>`).join('')}</p>` : ''}
    </section>
    <section class="card">
      <div class="sec-head"><div><h2>Para descubrir</h2><p>Lo suyo que tú no has escuchado, y lo tuyo que no está en su top.</p></div></div>
      <div class="compat-dos"><div><h3 class="compat-h3">De ${n}, para ti</h3>${lista(c.paraTi)}</div><div><h3 class="compat-h3">Tuyo, para ${n}</h3>${lista(c.paraEl)}</div></div>
    </section>`;
  contar(el.querySelector<HTMLElement>('.cara .fig')!, c.pct);
  if (p?.id) void ponerPortada(el, p.id, vigente);
}

/** La cifra sube de 0 a su valor (sin movimiento si el sistema lo pide). */
function contar(fig: HTMLElement, pct: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || pct === 0) return;
  const t0 = performance.now(), dura = 900;
  const paso = (t: number) => {
    if (!fig.isConnected) return;
    const k = Math.min(1, (t - t0) / dura), v = Math.round(pct * (1 - (1 - k) ** 3));
    fig.textContent = `${v} %`;
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** El hueco de la portada de la canción puente; se llena cuando llega de Spotify. */
const fotoPortada = (id: string) => `<span class="cara-portada" data-track="${esc(id)}">${icon('note')}</span>`;
async function ponerPortada(el: HTMLElement, id: string, vigente: () => boolean) {
  const mias = await topCanciones('medium_term').catch(() => null);
  const t = mias?.items?.find((x) => x.id === id) ?? await getTrack(id).catch(() => null);
  const hueco = el.querySelector<HTMLElement>(`.cara-portada[data-track="${CSS.escape(id)}"]`);
  const src = pickImage(t?.album?.images, 64);
  if (!vigente() || !hueco || !src) return;
  hueco.innerHTML = `<img src="${esc(src)}" alt="" width="64" height="64">`;
}
