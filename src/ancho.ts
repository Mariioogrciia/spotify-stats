// Pantallas anchas (≥ 1600 px): a la izquierda, tu ficha y debajo «Tu mes» (lo que llevas hoy y este mes frente
// al anterior) y los atajos (Compatibilidad, tu historial, abrir Spotify y la paleta).
import { apuntar, conDiario, recientes } from './diario';
import { msAhora, sinApuntar, sonandoAhora } from './envivo';
import { cargarDiario, cargarHistorial } from './history';
import { state } from './store';
import { aplicarPaleta, paletaActual, PALETAS, type Paleta } from './paleta';
import type { PlayHistory } from './api';
import { durText, icon } from './ui';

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
  accesos(caja.querySelector('.rail-atajos')!, signal);
}

async function tuMes(caja: HTMLElement, signal: AbortSignal, otraVez = false) {
  if (!otraVez) caja.innerHTML = `<section class="rail-card" aria-labelledby="mes-h"><h2 id="mes-h">Tu mes</h2><div class="sk" style="height:120px"></div></section>`;
  const rec = await recientes().catch(() => null);
  if (signal.aborted) return;
  // Tu nº 1, tu canción y tus géneros ya tienen su pestaña (Inicio, Canciones y Artistas): aquí, solo lo que no
  // sale en ninguna otra parte a la vista: lo que llevas hoy y este mes frente al anterior.
  caja.innerHTML = `<section class="rail-card" aria-labelledby="mes-h"><h2 id="mes-h">Tu mes</h2>
    <div class="rail-hoy" aria-live="polite"><small>Hoy llevas</small><b>…</b><span>de música</span></div>
    <div class="rail-cmp"><small>Este mes</small><b class="rail-cmp-v">…</b><span class="rail-cmp-d"></span></div>
    <a class="rail-mas" href="#historial/comparar">Comparar periodos ${icon('out')}</a>
  </section>`;
  void contarHoy(caja.querySelector<HTMLElement>('.rail-hoy')!, rec?.items ?? [], signal, caja.querySelector<HTMLElement>('.rail-cmp')!);
}

/**
 * Lo que llevas hoy y este mes, con todo tu historial: el zip que subiste, tu diario (lo apuntado en cada
 * dispositivo y en la nube, saltadas incluidas) y lo que suena ahora y Spotify aún no ha apuntado. Cada escucha
 * cuenta lo que sonó (como en el Historial) y solo la parte que cae dentro de hoy o del mes. Se pone al día cuando el
 * diario apunta algo y, mientras suena una canción, cada segundo.
 */
async function contarHoy(el: HTMLElement, items: PlayHistory[], signal: AbortSignal, cmp?: HTMLElement) {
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
    // El mes anterior hasta el mismo día y la misma hora (o su último día, si es más corto): así se compara igual.
    const ya = new Date(), a0 = new Date(ya.getFullYear(), ya.getMonth() - 1, 1);
    const finMesAnt = new Date(ya.getFullYear(), ya.getMonth(), 0).getDate();
    const a1 = new Date(ya.getFullYear(), ya.getMonth() - 1, Math.min(ya.getDate(), finMesAnt), ya.getHours(), ya.getMinutes()).getTime();
    let msHoy = 0, msMes = 0, msAnt = 0, hayAnt = false;
    if (g) {
      for (let i = g.t.length - 1; i >= 0; i--) {
        const fin = g.t[i] * 1000;
        if (fin <= a0.getTime()) break;
        if (fin > mes) { msMes += dentro(fin, g.ms[i], mes); msHoy += dentro(fin, g.ms[i], hoy); }
        else if (fin <= a1) msAnt += g.ms[i];
      }
      // Solo se compara si tus datos llegan al principio del mes anterior.
      hayAnt = g.t.length > 0 && g.t[0] * 1000 - g.ms[0] <= a0.getTime();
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
      const sub = new Date().getDate() === 1 || !m || cmp ? 'de música' : tm;
      if (sp.textContent !== sub) sp.textContent = sub;
      if (cmp) {
        const v = cmp.querySelector('b')!, d = cmp.querySelector('span')!;
        const tv = m ? durText(m) : '0 min';
        if (v.textContent !== tv) v.textContent = tv;
        const nombre = a0.toLocaleDateString('es-ES', { month: 'long' });
        const pct = msAnt ? Math.round(((m - msAnt) / msAnt) * 100) : null;
        const td = !hayAnt || !msAnt ? `En ${nombre} aún no había datos con los que comparar.`
          : `${pct! > 0 ? '↑' : pct! < 0 ? '↓' : '='} ${Math.abs(pct!)} % frente a ${nombre} hasta el mismo día (${durText(msAnt)}).`;
        if (d.textContent !== td) { d.textContent = td; cmp.dataset.sube = pct === null ? '' : pct > 0 ? '1' : pct < 0 ? '-1' : '0'; }
      }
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
    ${btn('#amigos', 'amigos', 'Amigos', 'Tu pandilla')}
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
