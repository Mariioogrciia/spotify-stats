import Foundation
import Nucleo
import Observation

/// Una frase que te escribes al acabar un Wrapped y que se abre con el del año siguiente.
struct Capsula: Codable, Hashable, Identifiable {
  let repaso: Repaso, texto: String, cuando: Date
  /// Lo que sonaba entonces.
  let minutos: Int, artista: String?, cancion: String?
  var id: Repaso { repaso }
}

/// Las cápsulas viven solo en este iPhone (y en su copia de seguridad).
@MainActor @Observable
final class Capsulas {
  static let comun = Capsulas()

  private(set) var todas: [Capsula]
  private static let fichero = URL.applicationSupportDirectory.appending(path: "capsulas.json")

  private init() { todas = (try? JSONDecoder().decode([Capsula].self, from: Data(contentsOf: Self.fichero))) ?? [] }

  func de(_ r: Repaso) -> Capsula? { todas.first { $0.repaso == r } }

  /// Devuelve si ha quedado guardada de verdad.
  func cerrar(_ c: Capsula) -> Bool { cambiar(todas.filter { $0.repaso != c.repaso } + [c]) }
  func romper(_ c: Capsula) { _ = cambiar(todas.filter { $0 != c }) }

  /// Al cerrar la sesión: son de esa cuenta.
  func borrar() {
    todas = []
    try? FileManager.default.removeItem(at: Self.fichero)
  }

  private func cambiar(_ xs: [Capsula]) -> Bool {
    do {
      try FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
      try JSONEncoder().encode(xs).write(to: Self.fichero, options: .atomic)
      todas = xs
      return true
    } catch { return false }
  }
}

/// Las veces que has acertado tu número uno. De cada Wrapped cuenta solo la primera.
enum Aciertos {
  static let clave = "adivinados"
  private static var xs: [String: Bool] { UserDefaults.standard.dictionary(forKey: clave) as? [String: Bool] ?? [:] }

  static func apuntar(_ repaso: Repaso, _ bien: Bool) {
    var y = xs
    guard y[repaso.clave] == nil else { return }
    y[repaso.clave] = bien
    UserDefaults.standard.set(y, forKey: clave)
  }

  static var frase: String {
    let y = xs, bien = y.values.count(where: \.self)
    return y.count < 2 ? "" : " Llevas \(bien) de \(y.count)."
  }
}
