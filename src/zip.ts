// Lector mínimo de zip en el navegador, sin librerías: el índice del final del zip y los ficheros guardados tal
// cual (método 0) o comprimidos con deflate (método 8), que son los que usa Spotify. Lee solo los ficheros que se le
// piden, a trozos, sin cargar el zip entero en memoria. No abre zips cifrados ni ZIP64 (de más de 4 GB).

export interface EntradaZip { nombre: string; metodo: number; comprimido: number; tamano: number; offset: number; cifrado: boolean }

/** `motivo`: «zip» (no es un zip o está roto), «zip64», «cifrado», «metodo» o «navegador» (no sabe descomprimir). */
export class ZipIlegible extends Error {
  constructor(public motivo: 'zip' | 'zip64' | 'cifrado' | 'metodo' | 'navegador') {
    super(`Zip ilegible: ${motivo}`);
    this.name = 'ZipIlegible';
  }
}

const FIN = 0x06054b50, CENTRAL = 0x02014b50, LOCAL = 0x04034b50, MAX32 = 0xffffffff;

async function trozo(f: Blob, desde: number, hasta: number) {
  return new DataView(await f.slice(desde, hasta).arrayBuffer());
}

/** Los ficheros que hay dentro, leyendo solo el índice. */
export async function indiceZip(f: Blob): Promise<EntradaZip[]> {
  // El registro del final mide 22 bytes más un comentario de hasta 64 KB: se busca de atrás hacia delante.
  const cola = await trozo(f, Math.max(0, f.size - 22 - 0xffff), f.size);
  let p = -1;
  for (let i = cola.byteLength - 22; i >= 0; i--) if (cola.getUint32(i, true) === FIN) { p = i; break; }
  if (p < 0) throw new ZipIlegible('zip');
  const total = cola.getUint16(p + 10, true), tam = cola.getUint32(p + 12, true), ini = cola.getUint32(p + 16, true);
  if (total === 0xffff || tam === MAX32 || ini === MAX32) throw new ZipIlegible('zip64');
  if (ini + tam > f.size) throw new ZipIlegible('zip');

  const cd = await trozo(f, ini, ini + tam), texto = new TextDecoder();
  const entradas: EntradaZip[] = [];
  for (let k = 0, o = 0; k < total; k++) {
    if (o + 46 > cd.byteLength || cd.getUint32(o, true) !== CENTRAL) throw new ZipIlegible('zip');
    const n = cd.getUint16(o + 28, true), extra = cd.getUint16(o + 30, true), coment = cd.getUint16(o + 32, true);
    const e: EntradaZip = {
      nombre: texto.decode(new Uint8Array(cd.buffer, cd.byteOffset + o + 46, Math.min(n, cd.byteLength - o - 46))),
      cifrado: (cd.getUint16(o + 8, true) & 1) === 1,
      metodo: cd.getUint16(o + 10, true),
      comprimido: cd.getUint32(o + 20, true),
      tamano: cd.getUint32(o + 24, true),
      offset: cd.getUint32(o + 42, true),
    };
    if (e.comprimido === MAX32 || e.tamano === MAX32 || e.offset === MAX32) throw new ZipIlegible('zip64');
    entradas.push(e);
    o += 46 + n + extra + coment;
  }
  return entradas;
}

/** El texto (UTF-8) de un fichero del zip. */
export async function leerTexto(f: Blob, e: EntradaZip): Promise<string> {
  if (e.cifrado) throw new ZipIlegible('cifrado');
  if (e.metodo !== 0 && e.metodo !== 8) throw new ZipIlegible('metodo');
  // La cabecera local puede llevar otro «extra» que la del índice: se mide antes de saltarla.
  const cab = await trozo(f, e.offset, e.offset + 30);
  if (cab.byteLength < 30 || cab.getUint32(0, true) !== LOCAL) throw new ZipIlegible('zip');
  const ini = e.offset + 30 + cab.getUint16(26, true) + cab.getUint16(28, true);
  const datos = f.slice(ini, ini + e.comprimido);
  if (e.metodo === 0) return datos.text();
  if (typeof DecompressionStream === 'undefined') throw new ZipIlegible('navegador');
  try {
    return await new Response(datos.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  } catch {
    throw new ZipIlegible('zip');
  }
}
