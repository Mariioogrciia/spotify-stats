// Dos tarjetas de gustos inventadas y lo que da la web al compararlas (src/compat.ts): la app tiene que dar lo mismo.
// Uso, desde la raíz del repositorio: node iphone/Nucleo/Datos-origen/tarjetas.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const quitar = (f) => stripTypeScriptTypes(readFileSync(f, 'utf8'));
const js = quitar('src/nombre.ts') + quitar('src/compat.ts').replace(/^import .*$/gm, '');
const { hacerTarjeta, comparar, tarjetaCorta } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

let s = 11;
const entero = (n) => Math.floor((((s = (s * 16807) % 2147483647) - 1) / 2147483646) * n);
const GENEROS = ['reggaeton', 'latin trap', 'indie rock', 'art pop', 'flamenco pop', 'techno', 'jazz', 'folk', 'metal'];
const uno = (nombre, desde, conGenero) => {
  const vistos = new Set(), artistas = [];
  while (artistas.length < 40) {
    const k = desde + entero(70);
    if (vistos.has(k)) continue;
    vistos.add(k);
    artistas.push({ id: `id${k}`, name: k % 5 ? `Artista ${k}` : `ARTISTA  ${k}`, genres: conGenero ? [...new Set([GENEROS[k % 9], GENEROS[(k * 5) % 9]])] : [] });
  }
  const temas = Array.from({ length: 25 }, () => { const k = desde + entero(70); return { id: `t${k}`, name: `Tema ${k % 7}`, artists: [{ name: `Artista ${k}` }] }; });
  return hacerTarjeta(nombre, artistas, temas);
};
const a = uno('Ana', 0, true), b = uno('Blas', 30, true), c = uno('Cris', 10, false), lejos = uno('Dani', 500, true);
const casos = [[a, b], [b, a], [a, c], [tarjetaCorta(a), b], [a, lejos], [a, a]].map(([yo, otro]) => {
  const oidos = new Set(['artista 75', 'artista 80']), r = comparar(yo, otro, oidos);
  return {
    yo, otro, tanto: r.pct, artistas: r.artistas.map((x) => [x.tuPuesto, x.suPuesto]), generos: r.generos,
    puente: r.puente ? `${r.puente.nombre}|${r.puente.artista}|${r.puente.deLosDos}` : null, paraTi: r.paraTi.map((x) => x.nombre), paraEl: r.paraEl.map((x) => x.nombre),
  };
});
writeFileSync('iphone/Nucleo/Tests/NucleoTests/Datos/tarjetas.json', JSON.stringify(casos));
for (const x of casos) console.log(x.tanto, x.artistas.length, x.generos.join(','), x.puente, x.paraTi.join(','));
