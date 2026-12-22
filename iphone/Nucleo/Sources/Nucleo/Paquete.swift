import Foundation

/// Una escucha del diario: cuándo acabó (ms), cuánto dura la canción, título, artista e id. `m`: lo que sonó, si se sabe.
/// `o`: los demás artistas de la canción.
public struct Apunte: Codable, Sendable, Equatable {
  public var f: Double, d: Double, n: String, a: String, id: String, m: Double?, o: [String]?

  public init(f: Double, d: Double, n: String, a: String, id: String, m: Double? = nil, o: [String]? = nil) {
    (self.f, self.d, self.n, self.a, self.id, self.m, self.o) = (f, d, n, a, id, m, o)
  }
}

/// Una columna de números tal como la guarda la web: `{ "$t": "Uint32Array", "b": <base64> }`.
struct Columna: Decodable, Sendable {
  let valores: [Int]

  private enum Clave: String, CodingKey { case tipo = "$t", datos = "b" }

  init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: Clave.self)
    let tipo = try c.decode(String.self, forKey: .tipo)
    guard let bytes = Data(base64Encoded: try c.decode(String.self, forKey: .datos)).map({ [UInt8]($0) }) else {
      throw DecodingError.dataCorruptedError(forKey: .datos, in: c, debugDescription: "Base64 no válido")
    }
    let ancho: Int
    switch tipo {
    case "Uint8Array": ancho = 1
    case "Uint16Array": ancho = 2
    case "Uint32Array": ancho = 4
    default: throw DecodingError.dataCorruptedError(forKey: .tipo, in: c, debugDescription: "Tipo desconocido: \(tipo)")
    }
    // Los navegadores guardan estos números con el byte menos significativo delante.
    valores = (0..<bytes.count / ancho).map { i in
      (0..<ancho).reduce(0) { $0 | Int(bytes[i * ancho + $1]) << (8 * $1) }
    }
  }
}

/// El historial subido desde la web, en columnas (ver `Guardado` en src/history.ts).
struct Guardado: Decodable, Sendable {
  let canciones: [String], artistaDe: Columna, ids: [String], artistas: [String]
  /// La web deja huecos (`null`) en las canciones sin colaboradores.
  let colab: [[Int]?]?
  let t: Columna, ms: Columna, c: Columna
  /// Cómo sonó cada una, en bits. No está en lo subido hace tiempo.
  let x: Columna?
  let pt: Columna, pms: Columna
  let nt: Columna?, nms: Columna?

  /// Si las columnas cuadran entre sí: un fichero a medias no debe tumbar la app.
  var cuadra: Bool {
    t.valores.count == ms.valores.count && t.valores.count == c.valores.count && x.map { $0.valores.count == t.valores.count } ?? true
      && canciones.count == artistaDe.valores.count && canciones.count == ids.count
      && pt.valores.count == pms.valores.count && nt?.valores.count == nms?.valores.count
      && c.valores.allSatisfy { $0 < canciones.count }
      && artistaDe.valores.allSatisfy { $0 < artistas.count }
      && (colab ?? []).allSatisfy { ($0 ?? []).allSatisfy(artistas.indices.contains) }
  }
}

/// Lo que hay en la nube de Escuchas para una cuenta.
public struct Paquete: Decodable, Sendable {
  let v: Int
  public let diario: [Apunte]
  let historial: Guardado?

  public enum Fallo: Error { case version, incoherente }

  /// Lee el JSON (ya descomprimido) de la nube.
  public init(json: Data) throws {
    self = try JSONDecoder().decode(Paquete.self, from: json)
    guard v == 1 else { throw Fallo.version }
    guard historial?.cuadra ?? true else { throw Fallo.incoherente }
  }
}

extension [Apunte] {
  /// Añade lo último que da Spotify sin repetir lo que ya está (igual que `apuntar` en src/diario.ts).
  public func juntando(_ nuevos: [Apunte]) -> [Apunte] {
    var vistos = Set(map(\.f))
    let saltadas = filter { $0.m != nil }
    let faltan = nuevos.filter { x in
      !vistos.contains(x.f) && !saltadas.contains { $0.id == x.id && abs($0.f - x.f) < 60_000 } && vistos.insert(x.f).inserted
    }
    return (self + faltan).sorted { $0.f < $1.f }
  }
}
