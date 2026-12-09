// «Sonando ahora» de las maquetas. En la app real los datos salen de /me/player/currently-playing,
// /me/player/queue (lo que viene después) y /me/player/recently-played (lo que sonó antes).
(function () {
  const q = new URLSearchParams(location.search);
  const rate = Number(q.get('rate') || 1);          // para el vídeo
  const list = [D.now, ...D.tracks.filter((t) => t.url !== D.now.url)];
  let i = 0, pos = Number(q.get('t') || 61) * 1000, last = performance.now(), shown = -1;
  const roots = [...document.querySelectorAll('[data-np]')];
  if (!roots.length) return;
  const eq = '<span class="np-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  const logo = '<img class="np-logo" src="logo/Full_Logo_White_RGB.svg" alt="Spotify">';
  const track = (cls) => `<div class="np-track ${cls}" role="progressbar" aria-label="Progreso de la canción (solo informativo)" aria-valuemin="0"><i class="np-fill"></i></div>`;
  const full = (withRecent) => `
    <img class="np-big" alt="">
    <div class="np-p-text">
      <div class="np-p-head"><h2 class="np-p-title"></h2>${eq}</div>
      <p class="np-p-artist"></p>
    </div>
    ${track('np-track-lg')}
    <div class="np-times"><span class="np-el"></span><span class="np-du"></span></div>
    <div class="np-foot"><a class="np-open np-open-btn" target="_blank" rel="noopener">ABRIR SPOTIFY ${icon('out')}</a>${logo}</div>
    <h3 class="np-h3">Después</h3><ol class="np-list np-queue"></ol>
    ${withRecent ? '<h3 class="np-h3">Antes sonó</h3><ol class="np-list np-recent"></ol>' : ''}`;
  for (const r of roots) {
    if (r.dataset.np === 'card') { r.innerHTML = full(false); r.setAttribute('aria-label', 'Sonando ahora'); continue; }
    r.setAttribute('aria-label', 'Sonando ahora');
    r.innerHTML = `
      <div class="np-bar">
        <button class="np-toggle" type="button" aria-expanded="false" aria-controls="np-panel">
          <img class="np-cover" alt="">
          <span class="np-meta"><span class="np-title-row"><b class="np-title"></b>${eq}</span><span class="np-artist"></span></span>
        </button>
        <div class="np-prog">${track('')}<span class="np-time"></span></div>
        <div class="np-next">Después: <b class="np-next-v"></b></div>
        <a class="np-open" target="_blank" rel="noopener">ABRIR SPOTIFY ${icon('out')}</a>
        ${logo}
      </div>
      <div class="np-panel" id="np-panel" role="dialog" aria-label="Sonando ahora" hidden>
        <button class="np-close" type="button" aria-label="Cerrar">${icon('down')}</button>
        ${full(true)}
      </div>`;
    const panel = r.querySelector('.np-panel'), tg = r.querySelector('.np-toggle');
    const set = (open) => { panel.hidden = !open; tg.setAttribute('aria-expanded', String(open)); r.classList.toggle('open', open); };
    tg.addEventListener('click', () => set(panel.hidden));
    r.querySelector('.np-close').addEventListener('click', () => { set(false); tg.focus(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { set(false); tg.focus(); } });
  }
  const all = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]);
  const row = (t, right) => `<li><img src="${t.cover300}" alt=""><div><b>${esc(t.name)}</b><span>${esc(t.artists)}</span></div><em>${right}</em></li>`;
  const ago = ['hace 4 min', 'hace 7 min'];

  function render(swap) {
    const t = list[i], n = list.length;
    const next = [1, 2, 3].map((k) => list[(i + k) % n]);
    // La tarjeta de escritorio enseña toda la cola que cabe (la API da hasta 20); el panel de la barra, tres.
    const cola = Array.from({ length: Math.min(10, n - 1) }, (_, k) => list[(i + k + 1) % n]);
    const prev = [1, 2].map((k) => list[(i - k + n) % n]);
    all('.np-cover').forEach((im) => { im.src = t.cover300; im.alt = `Portada de ${t.name}`; });
    all('.np-big').forEach((im) => { im.src = t.cover; im.alt = `Portada de ${t.name}`; });
    all('.np-title, .np-p-title').forEach((el) => { el.textContent = t.name; });
    all('.np-artist, .np-p-artist').forEach((el) => { el.textContent = t.artists; });
    all('.np-open').forEach((a) => { a.href = t.url; });
    all('.np-next-v').forEach((el) => { el.textContent = `${next[0].name} · ${next[0].artists}`; });
    for (const r of roots) r.querySelectorAll('.np-queue').forEach((el) => { el.innerHTML = (r.dataset.np === 'card' ? cola : next).map((x) => row(x, clock(x.ms))).join(''); });
    ajustarCola();
    all('.np-recent').forEach((el) => { el.innerHTML = prev.map((x, k) => row(x, ago[k])).join(''); });
    all('.np-du').forEach((el) => { el.textContent = clock(t.ms); });
    all('.np-track').forEach((el) => el.setAttribute('aria-valuemax', String(Math.round(t.ms / 1000))));
    if (swap) for (const r of roots) { r.classList.remove('np-swap'); void r.offsetWidth; r.classList.add('np-swap'); }
    artColor(t.cover300).then((rgb) => {
      const c = barColors(rgb);
      for (const r of roots) { r.style.setProperty('--np-bg', c.bg); r.style.setProperty('--np-tint', c.tint); r.style.setProperty('--np-line', c.line); }
    });
  }
  // Deja en la cola de la tarjeta solo las canciones que caben enteras y reparte el hueco entre ellas.
  function ajustarCola() {
    for (const ol of document.querySelectorAll('[data-np="card"] .np-queue')) {
      ol.classList.remove('np-ajustada');
      const items = [...ol.children];
      items.forEach((li) => { li.hidden = false; });
      const fondo = ol.getBoundingClientRect().bottom + 0.5;
      const fuera = items.map((li) => li.getBoundingClientRect().bottom > fondo);
      items.forEach((li, k) => { li.hidden = fuera[k]; });
      ol.classList.add('np-ajustada');
    }
  }
  // El alto de la cola depende de la pantalla y de cómo parte el título: se recalcula cuando cambia.
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => ajustarCola());
    document.querySelectorAll('[data-np="card"] .np-queue').forEach((ol) => ro.observe(ol));
  }
  document.fonts.ready.then(ajustarCola);
  const fills = () => all('.np-fill');
  function tick(now) {
    pos += (now - last) * rate; last = now;
    if (pos >= list[i].ms) { pos = 0; i = (i + 1) % list.length; shown = -1; render(true); }
    const t = list[i], f = Math.min(1, pos / t.ms);
    fills().forEach((el) => { el.style.transform = `scaleX(${f})`; });
    const sec = Math.floor(pos / 1000);
    if (sec !== shown) {
      shown = sec;
      all('.np-time').forEach((el) => { el.textContent = `${clock(pos)} / ${clock(t.ms)}`; });
      all('.np-el').forEach((el) => { el.textContent = clock(pos); });
      all('.np-track').forEach((el) => el.setAttribute('aria-valuenow', String(sec)));
    }
    requestAnimationFrame(tick);
  }
  render(false);
  requestAnimationFrame(tick);
})();
