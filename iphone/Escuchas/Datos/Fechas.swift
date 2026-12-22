import Foundation
import Nucleo

/// De qué año es cada canción, según el disco en Spotify. No cambia, así que se pregunta una vez.
@MainActor
final class Fechas {
  static let comun = Fechas()

  struct Edad: Hashable {
    /// Una canción del historial y su año.
    struct Punta: Hashable { let cancion: Int, anio: Int }
    let musical: EdadMusical, vieja: Punta, nueva: Punta
  }

  private var anios: [String: Int]
  private let turnos = Turnos(3)
  private static let fichero = URL.cachesDirectory.appending(path: "fechas.json")

  private init() { anios = (try? JSONDecoder().decode([String: Int].self, from: Data(contentsOf: Self.fichero))) ?? [:] }

  /// Con las canciones que más suenan. `nil` si no se sabe el año de cinco por lo menos.
  func edad(_ c: Cuentas, _ r: Resumen, anio: Int, cuantas: Int = 25) async -> Edad? {
    let xs = Array(r.todasLasCanciones.lazy.filter { !c.historial.canciones[$0.indice].id.isEmpty || Demo.activa }.prefix(cuantas))
    let sabidos = anios.count
    var suyos: [Int: Int] = [:]
    await withTaskGroup(of: (Int, Int?).self) { grupo in
      for p in xs {
        let id = c.historial.canciones[p.indice].id
        grupo.addTask {
          let a = await self.anio(id, p.indice)
          return (p.indice, a)
        }
      }
      for await (k, a) in grupo { suyos[k] = a }
    }
    if anios.count != sabidos { try? JSONEncoder().encode(anios).write(to: Self.fichero, options: .atomic) }
    let con = xs.compactMap { p in suyos[p.indice].map { (p, $0) } }
    guard let e = EdadMusical(con.map { (anio: $1, veces: $0.veces) }, hoy: anio),
      let v = con.min(by: { $0.1 < $1.1 }), let n = con.max(by: { $0.1 < $1.1 })
    else { return nil }
    return Edad(musical: e, vieja: .init(cancion: v.0.indice, anio: v.1), nueva: .init(cancion: n.0.indice, anio: n.1))
  }

  private func anio(_ id: String, _ k: Int) async -> Int? {
    if Demo.activa { return 2025 - (k * 7) % 31 }
    if let ya = anios[id] { return ya }
    await turnos.entrar()
    defer { turnos.salir() }
    guard let fecha = try? await Spotify.cancion(id).album?.release_date, let a = Int(fecha.prefix(4)) else { return nil }
    anios[id] = a
    return a
  }

  func borrar() {
    anios = [:]
    try? FileManager.default.removeItem(at: Self.fichero)
  }
}
