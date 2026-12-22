import Foundation
import Nucleo

/// Lo que enseñan los widgets de últimas escuchas y del calendario. La app lo deja en la carpeta compartida con las portadas ya
/// reducidas: un widget no puede ponerse a descargarlas.
struct Escaparate: Codable, Sendable, Hashable {
  struct Escucha: Codable, Sendable, Hashable {
    let titulo: String, artista: String, cuando: Date
    /// El nombre del fichero de su portada, si se tiene.
    var portada: String?
  }
  struct Dia: Codable, Sendable, Hashable {
    /// Día desde 1970.
    let dia: Int
    var portada: String?
  }

  /// El mes del calendario: año × 12 + mes.
  let mes: Int
  var ultimas: [Escucha], dias: [Dia]

  private static let carpeta: URL? = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.mariioogrciia.escuchas")?
    .appending(path: "escaparate")
  private static let fichero = carpeta?.appending(path: "datos.json")

  static func leer() -> Escaparate? {
    fichero.flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode(Escaparate.self, from: $0) }
  }

  static func imagen(_ nombre: String?) -> Data? { nombre.flatMap { carpeta?.appending(path: $0) }.flatMap { try? Data(contentsOf: $0) } }
  static func hay(_ nombre: String) -> Bool { carpeta.map { FileManager.default.fileExists(atPath: $0.appending(path: nombre).path) } ?? false }

  static func poner(_ foto: Data, _ nombre: String) {
    guard let carpeta else { return }
    try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
    try? foto.write(to: carpeta.appending(path: nombre), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }

  /// Guarda los datos y tira las portadas que ya no usa nadie.
  func guardar() {
    guard let carpeta = Self.carpeta, let fichero = Self.fichero, let d = try? JSONEncoder().encode(self) else { return }
    try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
    try? d.write(to: fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    let valen = Set(ultimas.compactMap(\.portada) + dias.compactMap(\.portada) + [fichero.lastPathComponent])
    for x in (try? FileManager.default.contentsOfDirectory(at: carpeta, includingPropertiesForKeys: nil)) ?? [] where !valen.contains(x.lastPathComponent) {
      try? FileManager.default.removeItem(at: x)
    }
  }

  static func borrar() { if let carpeta { try? FileManager.default.removeItem(at: carpeta) } }
}
