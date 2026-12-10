// Tus logros: metas que salen de todo tu historial. Cada una dice si ya la tienes y, si no, cuánto te falta.
import type { Resumen } from './history';

export interface Logro {
  icono: string;
  titulo: string;
  /** Qué hay que hacer para tenerlo. */
  meta: string;
  /** Lo que llevas (0 a 1) y cómo se dice. */
  hecho: number;
  llevas: string;
}

const n$ = (n: number) => Math.round(n).toLocaleString('es-ES');
const parte = (v: number, de: number) => Math.max(0, Math.min(1, de ? v / de : 0));

/** `r`: el resumen de todo el historial. */
export function logros(r: Resumen): Logro[] {
  const horas = r.ms / 3600_000;
  const min = r.calor.flat().reduce((s, v) => s + v, 0) || 1;
  const franja = (de: number, a: number) => r.calor.reduce((s, fila) => s + fila.slice(de, a).reduce((x, v) => x + v, 0), 0) / min;
  const noche = franja(0, 5), manana = franja(6, 9);
  const racha = r.racha?.dias ?? (r.reproducciones ? 1 : 0);
  const anios = r.desde && r.hasta ? (r.hasta - r.desde) / (365.25 * 864e5) : 0;
  const himno = r.topCanciones[0]?.veces ?? 0;
  const maraton = (r.maraton?.ms ?? 0) / 3600_000;
  const bucle = r.bucle?.veces ?? 0;
  const saltas = r.entradas ? r.saltadas / r.entradas : 1;
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  return [
    { icono: 'clock', titulo: 'Mil horas', meta: '1000 horas de música.', hecho: parte(horas, 1000), llevas: `${n$(horas)} de 1000 horas` },
    { icono: 'fuego', titulo: 'Un mes sin fallar', meta: 'Música 30 días seguidos.', hecho: parte(racha, 30), llevas: `Tu racha: ${n$(racha)} ${racha === 1 ? 'día' : 'días'}` },
    { icono: 'fuego', titulo: 'Cien días seguidos', meta: 'Música 100 días seguidos.', hecho: parte(racha, 100), llevas: `Tu racha: ${n$(racha)} ${racha === 1 ? 'día' : 'días'}` },
    { icono: 'mic', titulo: 'Explorador', meta: '500 artistas distintos.', hecho: parte(r.artistas, 500), llevas: `${n$(r.artistas)} de 500 artistas` },
    { icono: 'note', titulo: 'Mil canciones', meta: '1000 canciones distintas.', hecho: parte(r.canciones, 1000), llevas: `${n$(r.canciones)} de 1000 canciones` },
    { icono: 'corazon', titulo: 'Tu himno', meta: 'Una canción puesta 500 veces.', hecho: parte(himno, 500), llevas: `La que más: ${n$(himno)} ${himno === 1 ? 'vez' : 'veces'}` },
    { icono: 'clock', titulo: 'Maratón', meta: 'Cuatro horas seguidas de música.', hecho: parte(maraton, 4), llevas: `La más larga: ${n$(maraton * 60)} min` },
    { icono: 'atras', titulo: 'En bucle', meta: 'La misma canción 10 veces seguidas.', hecho: parte(bucle, 10), llevas: `Tu récord: ${n$(bucle)} ${bucle === 1 ? 'vez' : 'veces'}` },
    { icono: 'chart', titulo: 'Búho', meta: 'El 10 % de tu música, de 0:00 a 5:00.', hecho: parte(noche, 0.1), llevas: `Llevas el ${pct(noche)}` },
    { icono: 'chart', titulo: 'Madrugador', meta: 'El 10 % de tu música, de 6:00 a 9:00.', hecho: parte(manana, 0.1), llevas: `Llevas el ${pct(manana)}` },
    { icono: 'check', titulo: 'Sin prisa', meta: 'Saltar menos del 10 % de lo que suena.', hecho: saltas < 0.1 ? 1 : parte(0.1, saltas), llevas: `Saltas el ${pct(saltas)}` },
    { icono: 'lib', titulo: 'Veterano', meta: 'Cinco años de historial.', hecho: parte(anios, 5), llevas: `${anios >= 1 ? `${n$(Math.floor(anios))} ${Math.floor(anios) === 1 ? 'año' : 'años'}` : 'Menos de un año'} de 5` },
  ];
}
