import { clearPlays, computeStats, loadPlays, parseFiles, savePlays, years, type Play } from '../history';
import { state } from '../store';
import { animateIn, bars, esc, fmtDate, fmtDuration, fmtNum, icon, num, segmented, stat } from '../ui';
import { pageHead } from './common';

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function dropZone(compact = false): string {
  return `<div class="drop ${compact ? 'compact' : ''}" id="drop">
    ${icon('upload')}
    <p><strong>Arrastra aquí tus ficheros JSON</strong> o <label class="link">elígelos<input type="file" id="files" accept=".json,application/json" multiple class="sr-only" /></label></p>
    ${compact ? '' : `<ol class="howto">
      <li>Entra en spotify.com → <em>Cuenta</em> → <em>Seguridad y privacidad</em> → <em>Descargar tus datos</em>.</li>
      <li>Marca <strong>Historial de reproducción ampliado</strong> y confirma el correo. Puede tardar hasta 30 días.</li>
      <li>Descomprime el ZIP y sube los <code>Streaming_History_Audio_*.json</code>.</li></ol>
      <p class="muted small">Los ficheros no salen de tu navegador.</p>`}
  </div>`;
}

export async function renderHistory(el: HTMLElement, rerender: () => void) {
  if (state.plays === null) state.plays = (await loadPlays().catch(() => undefined)) ?? [];
  const plays = state.plays;
  if (!plays.length) {
    el.innerHTML = pageHead('Historial completo', 'Toda tu vida en Spotify') +
      `<p class="lead muted">La API no da minutos ni veces escuchadas. Tu descarga de datos sí.</p>` + dropZone();
    bindDrop(el, rerender);
    return;
  }
  const ys = years(plays);
  if (state.year !== 'all' && !ys.includes(state.year)) state.year = 'all';
  const s = computeStats(plays, state.year);
  const hours = Math.round(s.totalMs / 3_600_000);
  const series = state.year === 'all' ? perYear(s.byMonth) : s.byMonth;
  const labels = series.map((m) => state.year === 'all' ? m.label
    : new Date(m.label + '-01T12:00').toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''));
  const opts: [string, string][] = [['all', 'Todo'], ...ys.map((y): [string, string] => [String(y), String(y)])];

  el.innerHTML = pageHead('Historial completo', state.year === 'all' ? 'Toda tu vida en Spotify' : `Tu ${state.year}`,
      segmented('year', opts, String(state.year))) + `
    <p class="muted lead">Del ${fmtDate(s.from)} al ${fmtDate(s.to)}.</p>
    <div class="headline reveal"><span class="headline-n">${num(hours)}</span><span class="headline-l">horas escuchadas<br><span class="muted">${fmtNum(Math.round(s.totalMs / 60000))} minutos</span></span></div>
    <div class="stats">
      ${stat('reproducciones', num(s.plays), 'de más de 30 s')}
      ${stat('canciones distintas', num(s.uniqueTracks))}
      ${stat('artistas distintos', num(s.uniqueArtists))}
      ${stat('días escuchando', num(s.activeDays), `racha máxima: ${s.longestStreak} días`)}
      ${stat('saltadas', num(Math.round(s.skipRate * 100), '%'))}
      ${s.podcastMs ? stat('de podcasts', esc(fmtDuration(s.podcastMs))) : ''}
      ${s.bestDay ? stat('tu día más intenso', `<span class="stat-text">${esc(fmtDate(s.bestDay.date + 'T12:00'))}</span>`, fmtDuration(s.bestDay.ms)) : ''}
    </div>
    <div class="split">
      ${bars(s.byHour, s.byHour.map((_, i) => (i % 3 === 0 ? String(i) : '')), fmtDuration, 'A qué hora escuchas')}
      ${bars(s.byWeekday, WEEKDAYS, fmtDuration, 'Qué día de la semana')}
    </div>
    ${bars(series.map((m) => m.ms), labels, fmtDuration, state.year === 'all' ? 'Año a año' : 'Mes a mes')}
    <div class="split">
      <section class="panel"><h2>Artistas</h2>${rankList(s.topArtists.slice(0, 20).map((r) => [r.name, '', r.ms, fmtDuration(r.ms)]))}</section>
      <section class="panel"><h2>Canciones</h2>${rankList(s.topTracks.slice(0, 20).map((r) => [r.name, r.sub ?? '', r.plays, `${fmtNum(r.plays)}×`]))}</section>
    </div>
    <div class="split">
      ${s.topAlbums.length ? `<section class="panel"><h2>Álbumes</h2>${rankList(s.topAlbums.slice(0, 12).map((r) => [r.name, r.sub ?? '', r.ms, fmtDuration(r.ms)]))}</section>` : ''}
      ${s.topPodcasts.length ? `<section class="panel"><h2>Podcasts</h2>${rankList(s.topPodcasts.slice(0, 12).map((r) => [r.name, '', r.ms, fmtDuration(r.ms)]))}</section>` : ''}
    </div>
    <details class="more"><summary>Añadir más ficheros o borrar</summary>${dropZone(true)}
      <button class="btn-ghost" data-action="clear-history">Borrar el historial guardado</button></details>`;
  animateIn(el);
  bindDrop(el, rerender);
}

function rankList(rows: [string, string, number, string][]): string {
  const max = Math.max(...rows.map((r) => r[2]), 1);
  return `<ol class="rank stagger">${rows.map(([t, sub, v, label], i) => `
    <li class="reveal"><span class="t-n">${i + 1}</span>
      <div class="t-main"><div class="t-title">${esc(t)}</div>${sub ? `<div class="t-sub">${esc(sub)}</div>` : ''}
        <div class="meter"><div style="--v:${(v / max).toFixed(3)}"></div></div></div>
      <span class="rank-v">${esc(label)}</span></li>`).join('')}</ol>`;
}

function perYear(byMonth: { label: string; ms: number }[]) {
  const m = new Map<string, number>();
  for (const x of byMonth) { const y = x.label.slice(0, 4); m.set(y, (m.get(y) ?? 0) + x.ms); }
  return [...m.entries()].map(([label, ms]) => ({ label, ms }));
}

function bindDrop(el: HTMLElement, rerender: () => void) {
  const drop = el.querySelector<HTMLElement>('#drop');
  const input = el.querySelector<HTMLInputElement>('#files');
  if (!drop || !input) return;
  const take = async (list: FileList | null) => {
    if (!list?.length) return;
    drop.classList.add('busy');
    drop.innerHTML = '<p class="pulse">Leyendo tu historial…</p>';
    const { plays } = await parseFiles([...list]);
    if (!plays.length) { drop.innerHTML = '<p class="note error">No he encontrado reproducciones en esos ficheros.</p>'; return; }
    state.plays = merge(state.plays ?? [], plays);
    await savePlays(state.plays).catch(() => { /* si no cabe, al menos se ve en esta sesión */ });
    rerender();
  };
  input.addEventListener('change', () => void take(input.files));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); void take(e.dataTransfer?.files ?? null); });
}

function merge(a: Play[], b: Play[]): Play[] {
  const seen = new Set(a.map((p) => `${p.t}|${p.track}|${p.ms}`));
  return [...a, ...b.filter((p) => !seen.has(`${p.t}|${p.track}|${p.ms}`))].sort((x, y) => x.t - y.t);
}

export async function clearHistory() {
  await clearPlays();
  state.plays = [];
}
