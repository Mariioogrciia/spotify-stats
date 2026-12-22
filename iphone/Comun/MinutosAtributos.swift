import ActivityKit
import Foundation

/// Lo que enseña la Isla Dinámica mientras suena música.
struct MinutosAtributos: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var titulo: String, artista: String
    /// El reloj va solo entre estas dos fechas: empieza donde estaría el cero de hoy.
    var cero: Date, fin: Date
  }
}
