// Cómo se reconoce que dos nombres (de artista o de canción) son el mismo aunque no vengan escritos igual: Spotify a
// veces los da con un espacio de más, uno «duro» (NBSP), un carácter invisible o las tildes compuestas de otra forma
// (la descarga y la API no siempre coinciden). Sin esto, el mismo artista salía dos veces en el ranking.

/** Clave de un nombre: mismas letras, sin invisibles, espacios simples, sin mayúsculas. */
export const claveNombre = (s: string) =>
  s.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('es');
