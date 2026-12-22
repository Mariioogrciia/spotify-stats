import Foundation

/// Lo de la nube junto con la copia de este iPhone, cuando en la nube falta algo que aquí sí está.
public struct Union: Sendable {
  /// El paquete entero, en el mismo JSON que sube la web.
  public let json: Data
  /// Las escuchas del diario que faltan en la nube.
  public let escuchas: Int
  /// Si en la nube falta el historial que se subió desde la web.
  public let historial: Bool

  /// `nil` si la nube ya tiene todo lo de la copia. `apuntes`, lo último de Spotify, se añade pero no cuenta como que
  /// falte: la nube lo recoge por su cuenta cada hora.
  /// Se junta el JSON tal cual, sin pasar por `Paquete`, para no perder los campos que la app no conoce.
  public init?(copia: Data, nube: Data?, apuntes: [Apunte] = []) throws {
    let suya = try Self.abrir(copia), otra = try nube.map(Self.abrir) ?? ["v": 1]
    let diario = Self.diario(otra), vistos = Set(diario.compactMap(Self.hora))
    let faltan = Self.diario(suya).filter { x in Self.hora(x).map { !vistos.contains($0) } ?? false }
    let mio = suya["historial"] as? [String: Any], alli = otra["historial"] as? [String: Any]
    let gana = mio.map { m in alli.map { Self.masNuevo(m, que: $0) } ?? true } ?? false
    guard gana || !faltan.isEmpty else { return nil }

    var junto = otra
    var todas = diario + faltan
    let ya = try JSONDecoder().decode([Apunte].self, from: JSONSerialization.data(withJSONObject: todas)), horas = Set(ya.map(\.f))
    let nuevas = ya.juntando(apuntes).filter { !horas.contains($0.f) }
    todas += try JSONSerialization.jsonObject(with: JSONEncoder().encode(nuevas)) as? [[String: Any]] ?? []
    junto["diario"] = todas.sorted { (Self.hora($0) ?? 0) < (Self.hora($1) ?? 0) }
    junto["historial"] = (gana ? mio : alli) ?? NSNull()
    (json, escuchas, historial) = (try JSONSerialization.data(withJSONObject: junto, options: .withoutEscapingSlashes), faltan.count, gana)
  }

  private static func abrir(_ d: Data) throws -> [String: Any] {
    guard let x = try JSONSerialization.jsonObject(with: d) as? [String: Any], (x["v"] as? NSNumber)?.intValue == 1 else { throw Paquete.Fallo.version }
    return x
  }
  private static func diario(_ x: [String: Any]) -> [[String: Any]] { x["diario"] as? [[String: Any]] ?? [] }
  private static func hora(_ x: [String: Any]) -> Double? { (x["f"] as? NSNumber)?.doubleValue }

  /// El mismo criterio que la web (src/nube.ts): el subido más tarde y, a igualdad, el que más escuchas tiene.
  private static func masNuevo(_ a: [String: Any], que b: [String: Any]) -> Bool {
    func subido(_ x: [String: Any]) -> Double { (x["subido"] as? NSNumber)?.doubleValue ?? 0 }
    func largo(_ x: [String: Any]) -> Int { ((x["t"] as? [String: Any])?["b"] as? String)?.utf8.count ?? 0 }
    return subido(a) == subido(b) ? largo(a) > largo(b) : subido(a) > subido(b)
  }
}

extension Data {
  /// La suma de comprobación que lleva un gzip al final (CRC-32).
  public var crc32: UInt32 {
    let tabla = (0..<256 as Range<UInt32>).map { n in (0..<8).reduce(n) { c, _ in c & 1 == 1 ? 0xEDB8_8320 ^ (c >> 1) : c >> 1 } }
    return ~reduce(~0 as UInt32) { tabla[Int(($0 ^ UInt32($1)) & 0xFF)] ^ ($0 >> 8) }
  }
}
