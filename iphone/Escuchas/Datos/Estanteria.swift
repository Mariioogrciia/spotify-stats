import Foundation
import Nucleo

/// Lo que guardas en Spotify además de tus playlists: me gusta, álbumes y artistas que sigues. Solo se lee.
@MainActor @Observable
final class Estanteria {
  static let comun = Estanteria()

  enum Cosa: Hashable { case gustadas, discos, seguidos }

  /// Todas tus playlists, también las de otros que has guardado.
  private(set) var listas: [Lista] = []
  private(set) var gustadas: Anadidas?
  private(set) var discos: [Disco]?
  private(set) var hayMasDiscos = false
  private(set) var seguidos: [ArtistaTop]?
  private(set) var avisos: [Cosa: String] = [:]
  private(set) var falta = !Sesion.comun.leeBiblioteca && !Demo.activa

  @ObservationIgnored private var leyendo: Set<Cosa> = []
  /// Las playlists abiertas en esta sesión.
  @ObservationIgnored private var abiertas: [String: [Tema]] = [:]

  /// Los me gusta ya leídos: si no hay ninguno nuevo, no se vuelven a pedir.
  private struct Leidas: Codable { let total: Int, primera: String?, xs: [Anadida] }
  private static let fichero = URL.cachesDirectory.appending(path: "megusta.json")

  func anotar(_ xs: [Lista]) { listas = xs }

  func cargarGustadas(_ c: Cuentas, forzar: Bool = false) async {
    await leer(.gustadas, hay: gustadas != nil, forzar: forzar) {
      let antes = try? JSONDecoder().decode(Leidas.self, from: Data(contentsOf: Self.fichero))
      let una = try await Spotify.gustadas(desde: 0), total = una.total ?? una.items.count
      let primera = una.items.first?.valor?.tema?.id
      let xs: [Anadida]
      if let antes, antes.total == total, antes.primera == primera { xs = antes.xs } else {
        xs = try await Biblioteca.todo(cuantas: total, tope: 5000) { try await Spotify.gustadas(desde: $0) }.compactMap { $0.anadida(en: "gustadas", nombre: "Me gusta") }
        try? JSONEncoder().encode(Leidas(total: total, primera: primera, xs: xs)).write(to: Self.fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      }
      self.gustadas = Anadidas(xs, playlists: 1, hoy: c.hoy)
    }
  }

  func cargarDiscos(forzar: Bool = false) async {
    await leer(.discos, hay: discos != nil, forzar: forzar) {
      let p = try await Spotify.discos(desde: 0)
      (self.discos, self.hayMasDiscos) = (p.items.compactMap(\.valor?.album), p.next != nil)
    }
  }

  /// La página siguiente, al llegar abajo.
  func masDiscos() async {
    guard hayMasDiscos, let hay = discos else { return }
    await leer(.discos, hay: false, forzar: true) {
      let p = try await Spotify.discos(desde: hay.count), sabidos = Set(hay.map(\.id))
      let nuevos = p.items.compactMap(\.valor?.album).filter { !sabidos.contains($0.id) }
      (self.discos, self.hayMasDiscos) = (hay + nuevos, p.next != nil && !nuevos.isEmpty)
    }
  }

  func cargarSeguidos(forzar: Bool = false) async {
    await leer(.seguidos, hay: seguidos != nil, forzar: forzar) {
      let xs = try await Spotify.seguidos()
      Fotos.comun.anotar(xs)
      self.seguidos = xs
    }
  }

  private func leer(_ cosa: Cosa, hay: Bool, forzar: Bool, _ como: @MainActor () async throws -> Void) async {
    guard !falta, !Demo.activa, !hay || forzar, leyendo.insert(cosa).inserted else { return }
    defer { leyendo.remove(cosa) }
    do {
      try await como()
      avisos[cosa] = nil
    } catch is CancellationError {
    } catch let e as URLError where e.code == .cancelled {
    } catch {
      avisos[cosa] = error.localizedDescription
    }
  }

  /// Las canciones de una playlist. De las de otros, Spotify no suele dejar verlas.
  func canciones(de l: Lista) async throws -> [Tema] {
    if let ya = abiertas[l.id] { return ya }
    let id = l.id
    let xs = try await Biblioteca.todo(cuantas: l.cuantas, tope: 1000) { try await Spotify.dentro(id, desde: $0) }.compactMap(\.tema)
    abiertas[id] = xs
    return xs
  }

  /// Al entrar, al dar el permiso o al salir.
  func reiniciar() {
    (listas, gustadas, discos, seguidos, avisos, abiertas) = ([], nil, nil, nil, [:], [:])
    (hayMasDiscos, falta) = (false, !Sesion.comun.leeBiblioteca && !Demo.activa)
    if !Sesion.comun.abierta { try? FileManager.default.removeItem(at: Self.fichero) }
  }
}
