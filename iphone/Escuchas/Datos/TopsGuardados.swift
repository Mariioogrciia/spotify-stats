import Foundation

/// Los últimos tops de Spotify, para verlos al abrir y sin conexión.
struct TopsGuardados: Codable {
  let artistas: [Plazo: [ArtistaTop]], canciones: [Plazo: [Tema]], de: [Plazo: Date]

  private static let fichero = URL.cachesDirectory.appending(path: "tops.json")

  static func leer() -> TopsGuardados? { try? JSONDecoder().decode(Self.self, from: Data(contentsOf: fichero)) }
  func guardar() { try? JSONEncoder().encode(self).write(to: Self.fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
  static func borrar() { try? FileManager.default.removeItem(at: fichero) }
}
