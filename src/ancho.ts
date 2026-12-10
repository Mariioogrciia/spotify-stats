// Pantallas anchas (≥ 1600 px): a la izquierda, tu ficha y, debajo, una de tres cosas (prototipo para elegir):
//   ?rail=mes      → «Tu mes»: tu nº 1, tu canción del mes, tus géneros y lo que llevas hoy.
//   ?rail=accesos  → accesos: Compatibilidad, tu historial, la paleta y abrir Spotify.
//   ?rail=solo     → solo la ficha, fija.
// Se guarda en este dispositivo; ?rail=no vuelve a la de por defecto («mes»).
import { recientes } from './diario';
import { aplicarPaleta, paletaActual, PALETAS, type Paleta } from './paleta';
import { durText, esc, icon } from './ui';
import { enlace, enlaceArtista, foto, nombres, topArtistas, topCanciones } from './views/piezas';

type Rail = 'mes' | 'accesos' | 'solo';
const RAILS: Rail[] = ['mes', 'accesos', 'solo'];

export function railActual(): Rail {
  const u = new URL(location.href), q = u.searchParams.get('rail');
  if (q !== null) {
    if ((RAILS as string[]).includes(q)) localStorage.setItem('ss.rail', q); else localStorage.removeItem('ss.rail');
    u.searchParams.delete('rail');
    history.replaceState(history.state, '', u);
  }
  const v = localStorage.getItem('ss.rail');
  return (RAILS as string[]).includes(v ?? '') ? (v as Rail) : 'mes';
}

export function montarRail(caja: HTMLElement, signal: AbortSignal) {
  // Solo se ve en pantallas anchas: hasta entonces no pide nada.
  const mq = matchMedia('(min-width: 1600px)');
  if (mq.matches) pintarRail(caja, signal);
  else mq.addEventListener('change', () => { if (mq.matches && !caja.dataset.rail) pintarRail(caja, signal); }, { signal });
}

function pintarRail(caja: HTMLElement, signal: AbortSignal) {
  const r = railActual();
  caja.dataset.rail = r;
  if (r === 'mes') void tuMes(caja, signal);
  if (r === 'accesos') accesos(caja, signal);
}

async function tuMes(caja: HTMLElement, signal: AbortSignal) {
  caja.innerHTML = `<section class="rail-card" aria-labelledby="mes-h"><h2 id="mes-h">Tu mes</h2><div class="sk" style="height:180px"></div></section>`;
  const [ar, ca, rec] = await Promise.all([
    topArtistas('short_term').catch(() => null), topCanciones('short_term').catch(() => null), recientes().catch(() => null),
  ]);
  if (signal.aborted) return;
  const a = ar?.items?.[0], t = ca?.items?.[0];
  const cuenta = new Map<string, number>();
  for (const x of ar?.items?.slice(0, 20) ?? []) for (const g of x.genres ?? []) cuenta.set(g, (cuenta.get(g) ?? 0) + 1);
  const generos = [...cuenta].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([g]) => g);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const ms = (rec?.items ?? []).filter((x) => Date.parse(x.played_at) >= hoy.getTime()).reduce((s, x) => s + x.track.duration_ms, 0);
  const fila = (img: string, et: string, nm: string, sub: string, href: string) =>
    `<a class="rail-fila" href="${esc(href)}" target="_blank" rel="noopener">${img}<span><small>${et}</small><b>${esc(nm)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></a>`;
  caja.innerHTML = `<section class="rail-card" aria-labelledby="mes-h"><h2 id="mes-h">Tu mes</h2>
    ${a ? fila(foto(a.images, 48, { icono: 'mic', cls: 'redonda' }), 'Tu nº 1', a.name, '', enlaceArtista(a)) : ''}
    ${t ? fila(foto(t.album.images, 48), 'Tu canción', t.name, nombres(t), enlace(t.external_urls)) : ''}
    ${generos.length ? `<div class="rail-gen"><small>Lo que más suena</small><ul>${generos.map((g) => `<li>${esc(g)}</li>`).join('')}</ul></div>` : ''}
    <div class="rail-hoy"><small>Hoy llevas</small><b>${ms ? esc(durText(ms)) : '0 min'}</b><span>de música, según tus últimas 50 escuchas</span></div>
  </section>`;
}

function accesos(caja: HTMLElement, signal: AbortSignal) {
  const btn = (href: string, ic: string, txt: string, sub: string, fuera = false) =>
    `<a class="rail-acc" href="${href}"${fuera ? ' target="_blank" rel="noopener"' : ''}>${icon(ic)}<span><b>${txt}</b><span>${sub}</span></span></a>`;
  caja.innerHTML = `<section class="rail-card" aria-labelledby="acc-h"><h2 id="acc-h">Atajos</h2>
    ${btn('#compatibilidad', 'corazon', 'Compatibilidad', 'Compárate con un amigo')}
    ${btn('#historial', 'clock', 'Tu historial', 'Tu Wrapped de toda tu vida')}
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
