// Plataforma «Panel de festival»: cabecera, pestañas, paleta, crédito y piezas comunes.
// Va después de data.js, data-plataforma.js y common.js; nowbar.js va al final de cada página.
const PAGES = [['inicio', 'home', 'Inicio'], ['artistas', 'mic', 'Artistas'], ['canciones', 'note', 'Canciones'], ['recientes', 'clock', 'Recientes'], ['historial', 'chart', 'Historial']];
const PALETAS = [['cartel', 'Cartel'], ['riso', 'Riso'], ['cobalto', 'Cobalto'], ['noche', 'Noche']];
// Logo del crédito: el verde de Spotify solo va sobre blanco o negro; sobre otros fondos, monocromo.
const LOGO = { cartel: 'Black', riso: 'Black', cobalto: 'Black', noche: 'White' };
let PALETA = document.documentElement.dataset.paleta in LOGO ? document.documentElement.dataset.paleta : 'cartel';
// Cada uno elige su paleta y se guarda en su dispositivo. Un ?paleta= en la dirección manda (para enseñarla),
// y se mantiene al cambiar de pestaña hasta que se elige otra en el menú.
let PAL_URL = new URLSearchParams(location.search).has('paleta');
const conPaleta = (href) => (PAL_URL ? `${href}${href.includes('?') ? '&' : '?'}paleta=${PALETA}` : href);
const X = window.EXTRA;
const A = Object.fromEntries(D.artists.map((a) => [a.name, a]));
const T = Object.fromEntries(D.tracks.map((t) => [t.name, t]));
const firstArtist = (t) => t.artists.split(',')[0].trim();
Object.assign(ICONS, {
  fire: '<path d="M12 3c.8 3.2 5 5.2 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.6.2 2 1.2 3.1 2.3 3.1 0-3.3-1.3-5.6.5-8.5z"/>',
  more: '<path d="m6 9 6 6 6-6"/>',
  less: '<path d="m6 15 6-6 6 6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
});

function shell(page) {
  const nav = (bottom) => PAGES.map(([k, ic, l]) => `<a data-to="${k}.html"${k === page ? ' aria-current="page"' : ''}>${bottom ? icon(ic) + `<span>${l}</span>` : l}</a>`).join('');
  document.getElementById('tabs').innerHTML = nav(false);
  document.getElementById('btabs').innerHTML = nav(true);
  document.querySelector('.brand').dataset.to = 'inicio.html';
  enlaces();
  if (!document.querySelector('.cuenta-wrap')) { menuCuenta(); medirCabecera(); }
}
// La tarjeta fija va justo bajo la cabecera: medimos su alto real.
function medirCabecera() {
  const top = document.querySelector('header.top');
  if (!top || !('ResizeObserver' in window)) return;
  new ResizeObserver(() => document.documentElement.style.setProperty('--head-h', `${top.getBoundingClientRect().height}px`)).observe(top);
}
// Enlaces entre pestañas y logo del crédito según la paleta.
function enlaces() {
  for (const a of document.querySelectorAll('[data-to]')) a.href = conPaleta(a.dataset.to);
  for (const im of document.querySelectorAll('.credit img')) im.src = `logo/Full_Logo_${LOGO[PALETA]}_RGB.svg`;
}
function setPaleta(p) {
  if (!(p in LOGO) || p === PALETA) return;
  const html = document.documentElement;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    html.classList.add('paleta-cambia');
    setTimeout(() => html.classList.remove('paleta-cambia'), 450);
  }
  html.dataset.paleta = PALETA = p;
  try { localStorage.setItem('escuchas-paleta', p); } catch (e) { /* sin guardado: vale para esta visita */ }
  if (PAL_URL) { PAL_URL = false; const u = new URL(location.href); u.searchParams.delete('paleta'); history.replaceState(null, '', u); }
  enlaces();
}
// Menú de la cuenta: quién eres, la paleta y cerrar sesión.
function menuCuenta() {
  const old = document.querySelector('header .avatar');
  if (!old) return;
  const wrap = document.createElement('div');
  wrap.className = 'cuenta-wrap';
  wrap.innerHTML = `<button class="avatar" type="button" aria-label="Tu cuenta y la paleta" aria-haspopup="dialog" aria-expanded="false" aria-controls="cuenta">M</button>
    <div class="cuenta" id="cuenta" role="dialog" aria-label="Tu cuenta" hidden>
      <div class="cuenta-quien"><span class="avatar" aria-hidden="true">M</span><div><b>Mario</b><span>Con tu cuenta de Spotify</span></div></div>
      <fieldset class="paletas"><legend>Paleta</legend>
        <div class="pal-grid">${PALETAS.map(([k, l]) => `<label class="pal"><input type="radio" name="paleta" value="${k}"${k === PALETA ? ' checked' : ''}><span class="pal-mini" data-paleta="${k}" aria-hidden="true"><i></i><i></i><i></i></span><span class="pal-nm">${l}${icon('check')}</span></label>`).join('')}</div>
        <p class="pal-nota">Cada uno elige la suya. Se guarda en este dispositivo.</p>
      </fieldset>
      <button class="cuenta-salir" type="button">Cerrar sesión</button>
    </div>`;
  old.replaceWith(wrap);
  const btn = wrap.querySelector('button.avatar'), menu = wrap.querySelector('.cuenta');
  const abrir = (on) => {
    menu.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) menu.querySelector('input:checked').focus();
  };
  btn.addEventListener('click', () => abrir(menu.hidden));
  document.addEventListener('click', (e) => { if (!menu.hidden && !wrap.contains(e.target)) abrir(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { abrir(false); btn.focus(); } });
  menu.addEventListener('change', (e) => { if (e.target.name === 'paleta') setPaleta(e.target.value); });
}

// Nombre grande que cabe en su columna: baja el cuerpo hasta que entra.
function fit(el) {
  let s = Number(el.dataset.fit) * (innerWidth <= 720 ? 0.62 : 1);
  el.style.fontSize = `${s}px`;
  while (el.scrollWidth > el.clientWidth + 1 && s > 28) { s -= 2; el.style.fontSize = `${s}px`; }
}
// Si una palabra sola no cabe en su foto (SUPERESTRELLA), baja un poco el cuerpo en vez de cortarla.
function shrinkWords() {
  for (const el of document.querySelectorAll('.tiles .nm')) {
    el.style.fontSize = '';
    let s = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 1 && s > 12) { s -= 1; el.style.fontSize = `${s}px`; }
  }
}
const fitAll = () => { document.querySelectorAll('[data-fit]').forEach(fit); shrinkWords(); };
document.fonts.ready.then(fitAll);
addEventListener('resize', fitAll);

const num = (n) => Math.round(n).toLocaleString('es-ES');
const durText = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const rk = (i) => String(i + 1).padStart(2, '0');
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Movimiento frente a los últimos 6 meses.
function mv(m) {
  if (m === undefined) return '';
  if (m === 'nuevo') return '<span class="mv new" aria-label="Nuevo en tu top">NUEVO</span>';
  if (m > 0) return `<span class="mv up" aria-label="Sube ${m}">${icon('up')}${m}</span>`;
  if (m < 0) return `<span class="mv down" aria-label="Baja ${-m}">${icon('dn')}${-m}</span>`;
  return `<span class="mv same" aria-label="Igual">${icon('same')}</span>`;
}
// Una foto del cartel. o: { url, img, img320, name, by, mov }
function tile(o, i, big) {
  return `<li><a href="${o.url}" title="${esc(o.name)}"><img src="${big ? o.img : o.img320 || o.img}" alt=""><span class="cap"><span class="rk">${rk(i)}</span><span><span class="nm">${esc(o.name)}</span>${o.by ? `<span class="by">${esc(o.by.replace(/\u00a0/g, ' '))}</span>` : ''}${mv(o.mov)}</span></span></a></li>`;
}

// ---- Tooltip único: el valor primero, la etiqueta después. Con ratón y con teclado. ----
const tipEl = Object.assign(document.createElement('div'), { className: 'tip' });
tipEl.setAttribute('role', 'tooltip');
document.body.append(tipEl);
function tipShow(t, x, y) {
  const [v, l] = t.getAttribute('data-tip').split('|');
  const b = document.createElement('b'); b.textContent = v;
  tipEl.replaceChildren(b, document.createTextNode(l || ''));
  tipEl.classList.add('on'); tipMove(x, y);
}
function tipMove(x, y) {
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.transform = `translate(${Math.min(innerWidth - w - 8, Math.max(8, x - w / 2))}px, ${Math.max(8, y - h - 14)}px)`;
}
const tipHide = () => tipEl.classList.remove('on');
addEventListener('pointerover', (e) => { const t = e.target.closest?.('[data-tip]'); if (t) tipShow(t, e.clientX, e.clientY); });
addEventListener('pointermove', (e) => { if (tipEl.classList.contains('on')) tipMove(e.clientX, e.clientY); });
addEventListener('pointerout', (e) => { if (!e.relatedTarget?.closest?.('[data-tip]')) tipHide(); });
addEventListener('focusin', (e) => { const t = e.target.closest?.('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); tipShow(t, r.left + r.width / 2, r.top); } });
addEventListener('focusout', tipHide);
addEventListener('scroll', tipHide, { passive: true });

// Vista de tabla: el gemelo accesible de cada gráfico.
const tabla = (cap, head, rows) => `<details class="tabla"><summary>Ver como tabla</summary><table><caption class="sr">${esc(cap)}</caption><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></details>`;

// ---- Columnas: un solo tono, como mucho 24 px, punta redondeada de 4 px y base recta. ----
// items: [{ value, tip }]; o: { h, title, label(i), show: Set de índices con cifra, fmt, mark, axis, val, grid, focus }
function colChart(el, items, o) {
  const draw = () => {
    const W = Math.round(el.clientWidth), H = o.h, top = 24, base = H - 24;
    if (!W) return;
    const band = W / items.length, bw = Math.min(24, Math.max(4, band * 0.62));
    const max = Math.max(...items.map((d) => d.value)) || 1;
    let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">`;
    s += `<line x1="0" x2="${W}" y1="${base + 0.5}" y2="${base + 0.5}" stroke="${o.grid}" stroke-width="1"/>`;
    items.forEach((d, i) => {
      const cx = band * i + band / 2, x = cx - bw / 2, hh = ((base - top) * d.value) / max, y = base - hh, r = Math.min(4, hh, bw / 2);
      s += `<g class="col" data-tip="${esc(d.tip)}" tabindex="${o.focus === false ? -1 : 0}" style="color:${o.axis}"><rect class="hit" x="${band * i + 1}" y="0" width="${band - 2}" height="${base}" rx="4" fill="transparent"/>`;
      if (hh > 0.5) s += `<path class="m" fill="${o.mark}" d="M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bw - r}Q${x + bw} ${y} ${x + bw} ${y + r}V${base}Z"/>`;
      s += '</g>';
      if (o.show?.has(i)) s += `<text class="vl" x="${cx}" y="${y - 7}" text-anchor="middle" fill="${o.val}">${esc(o.fmt(d.value))}</text>`;
      const lab = o.label(i);
      if (lab) s += `<text class="xl" x="${cx}" y="${H - 6}" text-anchor="middle" fill="${o.axis}">${esc(lab)}</text>`;
    });
    el.innerHTML = `${s}</svg>`;
  };
  draw();
  new ResizeObserver(draw).observe(el);
}

// ---- Mapa de calor día × hora, rampa secuencial de un tono. En pantallas estrechas se gira. ----
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
function heatmap(el, grid, title) {
  const ini = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const max = Math.max(...grid.flat());
  const cls = (v) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 5)));
  let lastW = 0;
  const draw = () => {
    const W = Math.round(el.clientWidth);
    if (!W || W === lastW) return;
    lastW = W;
    const rot = W < 560, R = rot ? 24 : 7, C = rot ? 7 : 24, lw = rot ? 34 : 22, th = 22;
    const pw = Math.floor((W - lw) / C), ph = rot ? 17 : 30;
    let s = `<svg width="${W}" height="${th + R * ph}" role="img" aria-label="${esc(title)}">`;
    const hours = [0, 6, 12, 18];
    if (!rot) {
      hours.forEach((h) => { s += `<text class="xl" x="${lw + h * pw + 1}" y="13" fill="var(--text-2)">${h} h</text>`; });
      ini.forEach((d, r) => { s += `<text class="yl" x="0" y="${th + r * ph + ph / 2 + 4}" fill="var(--text-2)">${d}</text>`; });
    } else {
      ini.forEach((d, c) => { s += `<text class="xl" x="${lw + c * pw + pw / 2}" y="13" text-anchor="middle" fill="var(--text-2)">${d}</text>`; });
      hours.forEach((h) => { s += `<text class="yl" x="0" y="${th + h * ph + ph / 2 + 4}" fill="var(--text-2)">${h} h</text>`; });
    }
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const v = grid[d][h], x = lw + (rot ? d : h) * pw, y = th + (rot ? h : d) * ph;
        s += `<g class="cell" data-tip="${num(v)} min|${DIAS[d]}, de ${h}:00 a ${(h + 1) % 24}:00"><rect x="${x}" y="${y}" width="${pw}" height="${ph}" fill="transparent"/><rect class="c" x="${x + 1}" y="${y + 1}" width="${pw - 2}" height="${ph - 2}" rx="3" fill="var(--heat-${cls(v)})"/></g>`;
      }
    }
    el.innerHTML = `${s}</svg>`;
  };
  draw();
  new ResizeObserver(draw).observe(el);
}
const scaleLegend = () => `<div class="scale" aria-hidden="true"><span>Menos</span>${[0, 1, 2, 3, 4, 5].map((k) => `<i style="background:var(--heat-${k})"></i>`).join('')}<span>Más</span></div>`;

// ---- Barras horizontales de un tono, con el valor escrito en la punta. rows: [{ name, value, img }] ----
function hbars(rows, unit) {
  const max = Math.max(...rows.map((r) => r.value));
  return `<ol class="hb">${rows.map((r) => `<li tabindex="0" data-tip="${esc(`${num(r.value)} ${unit}`)}|${esc(r.name)}"><span class="lab">${r.img ? `<img src="${r.img}" alt="">` : ''}<span>${esc(r.name)}</span></span><span class="tr"><span class="bar" style="width:calc((100% - 40px) * ${(r.value / max).toFixed(4)})"></span><span class="val">${num(r.value)}</span></span></li>`).join('')}</ol>`;
}
