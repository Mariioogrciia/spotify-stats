// Pantallas anchas (≥ 1600 px): a la izquierda, tu ficha y debajo «Tu mes» (tu nº 1, tu canción, tus géneros
// y lo que llevas hoy y este mes) y los atajos (Compatibilidad, tu historial, abrir Spotify y la paleta).
import { apuntar, conDiario, recientes } from './diario';
import { msAhora, sinApuntar, sonandoAhora } from './envivo';
import { cargarDiario, cargarHistorial } from './history';
import { state } from './store';
import { aplicarPaleta, paletaActual, PALETAS, type Paleta } from './paleta';
import type { PlayHistory } from './api';
import { durText, esc, icon } from './ui';
import { enlace, enlaceArtista, foto, nombres, topArtistas, topCanciones } from './views/piezas';

export function montarRail(caja: HTMLElement, signal: AbortSignal) {
  // Solo se ve en pantallas anchas: hasta entonces no pide nada.
  const mq = matchMedia('(min-width: 1600px)');
  if (mq.matches) pintarRail(caja, signal);
  else mq.addEventListener('change', () => { if (mq.matches && !caja.dataset.listo) pintarRail(caja, signal); }, { signal });
}

function pintarRail(caja: HTMLElement, signal: AbortSignal) {
  caja.dataset.listo = '1';
  caja.innerHTML = '<div class="rail-mes"></div><div class="rail-atajos"></div>';
  // Cada pintada de «Tu mes» con su señal: si Spotify cambia tu top mientras miras (src/frescos.ts), se vuelve a
  // pintar sin esqueleto y lo de la vez anterior (el reloj de «Hoy llevas») se suelta.
  const mes = caja.querySelector<HTMLElement>('.rail-mes')!;
  let vez = new AbortController();
  const otra = (de: boolean) => {
    vez.abort();
    vez = new AbortController();
    const v = vez;
    signal.addEventListener('abort', () => v.abort(), { once: true });
    void tuMes(mes, v.signal, de);
  };
  otra(false);
  addEventListener('tops', () => otra(true), { signal });
  addEventListener('generos', () => otra(true), { signal }); // los géneros llegan después (src/generos.ts)
  accesos(caja.querySelector('.rail-atajos')!, signal);
}

async function tuMes(caja: HTMLElement, signal: AbortSignal, otraVez = false) {
  if (!otraVez) caja.innerHTML = `<section class="rail-card" aria-labelledby="mes-h"><h2 id="mes-h">Tu mes</h2><div class="sk" style="height:180px"></div></section>`;
  const [ar, ca, rec] = await Promise.all([
    topArtistas('short_term').catch(() => null), topCanciones('short_term').catch(() => null), recientes().catch(() => null),
  ]);
  if (signal.aborted) return;
  const a = ar?.items?.[0], t = ca?.items?.[0];
  const cuenta = new Map<string, number>();
  for (const x of ar?.items?.slice(0, 20) ?? []) for (const g of x.genres ?? []) cuenta.set(g, (cuenta.get(g) ?? 0) + 1);
  const generos = [...cuenta].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([g]) => g);
  const fila = (img: string, et: string, nm: string, sub: string, href: string) =>
    `<a class="rail-fila" href="${esc(href)}" target="_blank" rel="noopener">${img}<span><small>${et}</small><b>${esc(nm)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></a>`;
  caja.innerHTML = `<section class="rail-card" aria-labelledby="mes-h"><h2 id="mes-h">Tu mes</h2>
    ${a ? fila(foto(a.images, 48, { icono: 'mic', cls: 'redonda' }), 'Tu nº 1', a.name, '', enlaceArtista(a)) : ''}
    ${t ? fila(foto(t.album.images, 48), 'Tu canción', t.name, nombres(t), enlace(t.external_urls)) : ''}
    ${generos.length ? `<div class="rail-gen"><small>Lo que más suena</small><ul>${generos.map((g) => `<li>${esc(g)}</li>`).join('')}</ul></div>` : ''}
    <div class="rail-hoy" aria-live="polite"><small>Hoy llevas</small><b>…</b><span>de música</span></div>
  </section>`;
  void contarHoy(caja.querySelector<HTMLElement>('.rail-hoy')!, rec?.items ?? [], signal);
}

/**
 * Lo que llevas hoy y este mes, con todo tu historial: el zip que subiste, tu diario (lo apuntado en cada
 * dispositivo y en la nube, saltadas incluidas) y lo que suena ahora y Spotify aún no ha apuntado. Cada escucha
 * cuenta lo que sonó (como en el Historial) y solo la parte que cae dentro de hoy o del mes. Se pone al día cuando el
 * diario apunta algo y, mientras suena una canción, cada segundo.
 */
async function contarHoy(el: HTMLElement, items: PlayHistory[], signal: AbortSignal) {
  const cuenta = state.user?.account_id || state.user?.id || '';
  // Las 50 últimas, al diario primero: así lo de hoy está aunque sea la primera vez que abres la app.
  if (cuenta && items.length) await apuntar(cuenta, items).catch(() => 0);
  let reloj = 0, vez = 0;
  const pintar = async () => {
    const yo = ++vez;
    const [base, apuntes] = await Promise.all([
      cuenta ? cargarHistorial(cuenta).catch(() => null) : null, cuenta ? cargarDiario(cuenta).catch(() => []) : [],
    ]);
    if (signal.aborted || yo !== vez || !el.isConnected) return;
    const g = conDiario(base, apuntes).g;
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const hoy = d.getTime(); d.setDate(1);
    const mes = d.getTime();
    // Solo la parte de cada escucha que cae desde `desde` (una que empezó antes de medianoche cuenta lo de hoy).
    const dentro = (fin: number, ms: number, desde: number) => (fin <= desde ? 0 : Math.min(ms, fin - desde));
    let msHoy = 0, msMes = 0;
    if (g) {
      for (let i = g.t.length - 1; i >= 0; i--) {
        const fin = g.t[i] * 1000;
        if (fin <= mes) break;
        msMes += dentro(fin, g.ms[i], mes); msHoy += dentro(fin, g.ms[i], hoy);
      }
    }
    // Lo que ha sonado con la app abierta y aún no está apuntado (la canción de ahora, hasta donde va).
    const finBase = base && base.t.length ? base.t[base.t.length - 1] * 1000 : -Infinity;
    const apuntadas = [{ id: '', fin: finBase }, ...apuntes.slice(-60).map((x) => ({ id: x.id || `${x.n}·${x.d}`, fin: x.f }))];
    const falta = sinApuntar(apuntadas);
    for (const o of falta) {
      if (o.vivo) continue;
      msMes += dentro(o.ini + o.ms, o.ms, mes); msHoy += dentro(o.ini + o.ms, o.ms, hoy);
    }
    const vivo = falta.find((o) => o.vivo);
    const ini = vivo ? Math.max(vivo.ini, hoy) : 0, desdeVivo = vivo ? msAhora() - vivo.ms : 0;
    const b = el.querySelector('b')!, sp = el.querySelector('span')!;
    const tic = () => {
      if (!el.isConnected || signal.aborted) { clearInterval(reloj); return; }
      // La de ahora: lo que lleva sonando (desde medianoche si empezó antes).
      const ahora = vivo ? Math.max(0, Math.min(msAhora() - desdeVivo, Date.now() - ini)) : 0;
      const h = msHoy + ahora, m = msMes + ahora;
      const th = h ? durText(h) : '0 min', tm = `de música. Este mes, ${durText(m).replace(/ /g, '\u00a0')}`;
      if (b.textContent !== th) b.textContent = th;
      const sub = new Date().getDate() === 1 || !m ? 'de música' : tm;
      if (sp.textContent !== sub) sp.textContent = sub;
    };
    clearInterval(reloj);
    tic();
    if (vivo && sonandoAhora()) reloj = window.setInterval(tic, 1000);
  };
  const otraVez = (e: Event) => { const c = (e as CustomEvent<unknown>).detail; if (typeof c !== 'string' || c === cuenta) void pintar(); };
  for (const ev of ['diario', 'historial-nube', 'historial-subido', 'envivo']) addEventListener(ev, otraVez, { signal });
  signal.addEventListener('abort', () => clearInterval(reloj));
  await pintar();
}

function accesos(caja: HTMLElement, signal: AbortSignal) {
  const btn = (href: string, ic: string, txt: string, _sub: string, fuera = false) =>
    `<a class="rail-acc" href="${href}"${fuera ? ' target="_blank" rel="noopener"' : ''}>${icon(ic)}<b>${txt}</b></a>`;
  caja.innerHTML = `<section class="rail-card" aria-labelledby="acc-h"><h2 id="acc-h">Atajos</h2>
    ${btn('#compatibilidad', 'corazon', 'Compatibilidad', 'Compárate con un amigo')}
    ${btn('#historial', 'clock', 'Tu historial y tu Wrapped', '')}
    ${btn('https://open.spotify.com', 'out', 'Abrir Spotify', 'En otra pestaña', true)}
    <fieldset class="rail-pal"><legend>Paleta</legend><div>${PALETAS.map(([k, l]) => `<label><input type="radio" name="rail-pal" value="${k}"${k === paletaActual() ? ' checked' : ''}><span class="pal-mini" data-paleta="${k}" aria-hidden="true"><i></i><i></i><i></i></span><span class="nm">${l}</span></label>`).join('')}</div></fieldset>
  </section>`;
  caja.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name !== 'rail-pal') return;
    aplicarPaleta(t.value as Paleta, true);
    const otro = document.querySelector<HTMLInputElement>(`#cuenta input[name="paleta"][value="${t.value}"]`);
    if (otro) otro.checked = true;
  }, { signal });
}
