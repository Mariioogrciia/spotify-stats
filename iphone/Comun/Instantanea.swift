import Foundation
import Nucleo

/// Lo justo para los widgets: la app lo deja en la carpeta compartida cada vez que recalcula.
struct Instantanea: Codable, Sendable {
  /// El día (desde 1970) al que se refieren `hoy` y `racha`.
  var dia: Int
  var hoy: Int, semana: Int, esteAnio: Int
  /// Minutos de los últimos siete días; el último es `dia`.
  var ultimos: [Int]
  var racha: RachaActual
  var artista: String?

  static let ejemplo = Instantanea(
    dia: Reloj.hoy().dia, hoy: 84, semana: 512, esteAnio: 31_868, ultimos: [62, 110, 35, 90, 131, 47, 84],
    racha: RachaActual(dias: 12, hoy: true, mejor: 41), artista: "ROSALÍA")

  private static var fichero: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.mariioogrciia.escuchas")?
      .appending(path: "instantanea.json")
  }

  func guardar() throws {
    guard let fichero = Self.fichero else { return }
    try JSONEncoder().encode(self).write(to: fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }

  static func borrar() { if let fichero { try? FileManager.default.removeItem(at: fichero) } }

  /// La última guardada, puesta al día: si ya es otro día, los minutos de hoy vuelven a cero.
  static func leer(hoy: Momento = Reloj.hoy()) -> Instantanea? {
    guard let fichero, let datos = try? Data(contentsOf: fichero),
      var x = try? JSONDecoder().decode(Instantanea.self, from: datos)
    else { return nil }
    let pasan = hoy.dia - x.dia
    guard pasan > 0 else { return x }
    x.ultimos = Array((x.ultimos + Array(repeating: 0, count: min(pasan, 7))).suffix(7))
    x.hoy = 0
    if pasan > hoy.semana { x.semana = 0 }
    let sigue = pasan == 1 && x.racha.hoy
    x.racha = RachaActual(dias: sigue ? x.racha.dias : 0, hoy: false, mejor: x.racha.mejor)
    x.dia = hoy.dia
    return x
  }
}
