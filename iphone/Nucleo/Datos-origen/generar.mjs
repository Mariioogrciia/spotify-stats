// Genera los datos de prueba del núcleo con las cuentas de la web: así la app y la web tienen que dar lo mismo.
// Uso, desde la raíz del repositorio (con `npm ci` hecho): node iphone/Nucleo/Datos-origen/generar.mjs
import { writeFileSync } from 'node:fs';
import { rolldown } from 'rolldown';

process.env.TZ = 'Europe/Madrid';
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = globalThis;
globalThis.location = { origin: 'http://localhost', hash: '', href: 'http://localhost/' };
globalThis.document = { documentElement: { classList: { add() {} }, dataset: {} }, addEventListener() {} };

const entrada = `
export * from './src/history.ts';
export { conDiario } from './src/diario.ts';
export { rachaDe } from './src/racha.ts';
export { logros } from './src/logros.ts';
export { etapas, fichaDe } from './src/etapas.ts';`;
const b = await rolldown({
  input: 'entrada', platform: 'node', transform: { define: { 'import.meta.env': '{}' } },
  plugins: [{ name: 'entrada', resolveId: (id) => (id === 'entrada' ? process.cwd() + '/entrada.ts' : null), load: (id) => (id.endsWith('entrada.ts') ? entrada : null) }],
});
const { output } = await b.generate({ format: 'esm', codeSplitting: false });
const W = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

// Siempre los mismos números «al azar».
let s = 7;
const azar = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const entero = (n) => Math.floor(azar() * n);

const ARTISTAS = ['ROSALÍA', 'Bad Bunny', 'Arctic Monkeys', 'C. Tangana', 'Quevedo', 'Aitana', 'Björk', 'Myke Towers'];
const musica = [], anon = [], pods = [];
let t = Date.UTC(2022, 0, 3, 8) / 1000;
const fin = Date.UTC(2026, 10, 20) / 1000;
while (t < fin) {
  // Por épocas manda uno u otro, para que salgan etapas.
  const epoca = Math.floor((t - Date.UTC(2022, 0, 1) / 1000) / (200 * 86400)) % 5;
  const n = 1 + entero(9), repetida = entero(5) === 0;
  let k = entero(14);
  for (let i = 0; i < n; i++) {
    if (!repetida) k = entero(14);
    const artista = azar() < 0.55 ? ARTISTAS[epoca] : ARTISTAS[entero(ARTISTAS.length)];
    const ms = azar() < 0.2 ? 2000 + entero(27000) : 120000 + entero(120000);
    t += Math.ceil(ms / 1000) + 1;
    // De vez en cuando, el mismo nombre escrito de otra forma.
    const escrito = entero(40) === 0 ? `${artista.normalize('NFD')} ` : artista;
    musica.push({ t, ms, cancion: `Canción ${k}`, artista: escrito, id: k % 3 ? `${artista.length}${k}`.padEnd(22, 'x') : '', fuente: 1, x: 1 });
  }
  if (entero(30) === 0) anon.push({ t: t + 5, ms: 60000 + entero(90000) });
  if (entero(40) === 0) pods.push({ t: t + 400, ms: 1500000, show: 'Un pódcast', fuente: 1 });
  t += 3600 * (2 + entero(30));
}
// En qué aparato sonó cada una, sin gastar números «al azar»: un móvil Android que da paso al iPhone, y el resto por horas.
for (const [i, e] of musica.entries()) {
  const hora = new Date(e.t * 1000).getHours(), movil = e.t < Date.UTC(2024, 5, 1) / 1000 ? 'Android OS 12 API 31 (samsung, SM-G991B)' : 'ios';
  const cual = i % 50 === 0 ? '' : hora >= 9 && hora < 14 ? 'windows' : hora >= 21 ? 'Partner google cast_tv;Chromecast;;tpapi' : i % 7 === 0 ? 'web_player osx 14.1;chrome 120.0.0.0;desktop' : movil;
  e.x |= W.aparatoDe(cual) << 7;
}
const base = W.juntar(null, { musica, pods, anon }, 1764000000000);
const diario = [];
for (let f = Date.UTC(2026, 10, 18, 9), i = 0; i < 400; i++) {
  const d = 150000 + entero(90000);
  f += entero(12) === 0 ? 5 * 3600e3 : azar() < 0.1 ? 90000 : d + 1000;
  const a = ARTISTAS[entero(ARTISTAS.length)], otro = ARTISTAS[entero(ARTISTAS.length)];
  diario.push({ f, d, n: `Canción ${entero(14)}`, a, id: `d${i}`, ...(entero(15) === 0 ? { m: 9000 } : {}), ...(entero(4) === 0 && otro !== a ? { o: [otro, 'Alguien más'] } : {}) });
}
const b64 = (_, v) => (ArrayBuffer.isView(v) ? { $t: v.constructor.name, b: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') } : v);
const { g } = W.conDiario(base, diario), h = W.preparar(g), ahora = diario.at(-1).f;

const nombreC = (c) => `${g.artistas[g.artistaDe[c]].trim().normalize('NFC')} · ${g.canciones[c]}`;
const nombreA = (a) => g.artistas[a].trim().normalize('NFC');
const cifras = (anio) => {
  const r = W.resumir(h, anio);
  return {
    anio, ms: r.ms, sinNombreMs: r.sinNombreMs, entradas: r.entradas, reproducciones: r.reproducciones, saltadas: r.saltadas,
    artistas: r.artistas, canciones: r.canciones, tramos: r.periodos.map((p) => [p.clave, p.ms]), calor: r.calor,
    topArtistas: r.topArtistas.slice(0, 5).map((x) => [nombreA(x.a), x.ms]), topCanciones: r.topCanciones.slice(0, 5).map((x) => [nombreC(x.c), x.veces, x.ms]).map(([n, v, ms]) => ({ n, v, ms })),
    aparatos: r.como.aparatos, racha: r.racha?.dias ?? 1, diaRecord: [r.diaRecord.dia, r.diaRecord.ms], maraton: [r.maraton.ms, r.maraton.n], bucle: r.bucle?.veces ?? 0,
    logros: r.anio === null ? W.logros(r).map((x) => ({ titulo: x.titulo, hecho: x.hecho, llevas: x.llevas })) : [],
  };
};
const todo = W.resumir(h, null), racha = W.rachaDe(todo, ahora);
const f = W.fichaDe(h, g.artistas.findIndex((x) => x.startsWith('Quevedo')));
const esperado = {
  ahora, resumenes: [null, 2023, 2026].map(cifras), racha: { dias: racha.actual, hoy: racha.hoy, mejor: racha.mejor },
  etapas: W.etapas(h).map((e) => ({ artista: nombreA(e.a), desde: e.desde, hasta: e.hasta, ms: e.ms, totalMs: e.totalMs, veces: e.veces })),
  ficha: { ms: f.ms, veces: f.veces, puesto: f.puesto, canciones: f.canciones.map((x) => x.veces) },
};
const salida = new URL('../Tests/NucleoTests/Datos/', import.meta.url);
writeFileSync(new URL('paquete.json', salida), JSON.stringify({ v: 1, diario, historial: base }, b64));
writeFileSync(new URL('esperado.json', salida), JSON.stringify(esperado));
console.log(`${g.t.length} escuchas, ${esperado.etapas.length} etapas, ${Math.round(todo.ms / 60000)} minutos, racha ${racha.actual}`);
