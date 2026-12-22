import Foundation
import Nucleo

/// Lee tus playlists (las tuyas y las colaborativas) y se queda con lo que añadiste tú, como src/anadidas.ts.
@MainActor
enum Biblioteca {
  /// Lo leído de cada playlist, con su `snapshot_id`: si no ha cambiado, no se vuelve a pedir.
  private struct Leida: Codable { let version: String, xs: [Anadida] }
  private static let fichero = URL.cachesDirectory.appending(path: "playlists.json")
  private static let pagina = 50, maximo = 10_000

  static func anadidas(yo: String, hoy: Momento, alAvanzar: (Int, Int) -> Void) async throws -> Anadidas {
    let mias = try await Spotify.playlists().filter { $0.owner?.id == yo || $0.collaborative == true }
    let antes = (try? JSONDecoder().decode([String: Leida].self, from: Data(contentsOf: fichero))) ?? [:]
    var leidas: [String: Leida] = [:], todas: [String: [Anadida]] = [:], fallidas = 0
    for (n, p) in mias.enumerated() {
      alAvanzar(n, mias.count)
      if let v = p.snapshot_id, let ya = antes[p.id], ya.version == v {
        (leidas[p.id], todas[p.id]) = (ya, ya.xs)
        continue
      }
      do {
        let xs = try await entera(p, yo: yo)
        todas[p.id] = xs
        if let v = p.snapshot_id { leidas[p.id] = Leida(version: v, xs: xs) }
      } catch let e as Spotify.Fallo {
        // Con la cuota agotada, seguir preguntando solo alarga el castigo: se guarda lo leído y se deja.
        if case .frenado = e {
          guardar(leidas.merging(antes) { a, _ in a })
          throw e
        }
        fallidas += 1
      }
    }
    guardar(leidas)
    return Anadidas(mias.flatMap { todas[$0.id] ?? [] }, playlists: mias.count, fallidas: fallidas, hoy: hoy)
  }

  private static func entera(_ p: Lista, yo: String) async throws -> [Anadida] {
    guard p.cuantas != 0 else { return [] }
    let primera = try await Spotify.dentro(p.id, desde: 0)
    let total = min(maximo, max(primera.total ?? 0, p.cuantas ?? 0)), saltos = Array(stride(from: pagina, to: total, by: pagina))
    var paginas = [0: primera.items]
    // De cuatro en cuatro páginas.
    for k in stride(from: 0, to: saltos.count, by: 4) {
      let tanda = saltos[k..<min(k + 4, saltos.count)]
      try await withThrowingTaskGroup(of: (Int, [Quiza<Metida>]).self) { grupo in
        for s in tanda {
          grupo.addTask {
            let xs = try await Spotify.dentro(p.id, desde: s).items
            return (s, xs)
          }
         }
        for try await (s, xs) in grupo { paginas[s] = xs }
      }
    }
    let fechas = Date.ISO8601FormatStyle(), mia = p.owner?.id == yo
    return paginas.sorted { $0.key < $1.key }.flatMap(\.value).compactMap { q in
      guard let x = q.valor, let t = x.item?.valor ?? x.track?.valor, let autores = t.artists?.map(\.name), !autores.isEmpty else { return nil }
      if let quien = x.added_by?.id, !quien.isEmpty { guard quien == yo else { return nil } } else if !mia { return nil }
      // Las playlists muy viejas dicen «1970»: es que no se sabe.
      let cuando = x.added_at.flatMap { try? fechas.parse($0) }.flatMap { $0.timeIntervalSince1970 > 1_136_073_600 ? $0 : nil }
      return Anadida(id: t.id, titulo: t.name, artistas: autores, portada: t.album?.images?.last?.url, cuando: cuando, playlist: p.id, nombre: p.name)
    }
  }

  private static func guardar(_ x: [String: Leida]) {
    try? JSONEncoder().encode(x).write(to: fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }

  static func borrar() { try? FileManager.default.removeItem(at: fichero) }
}

/// Una playlist por fuera. Desde febrero de 2026 `tracks` se llama `items`: se aceptan los dos.
struct Lista: Decodable, Sendable {
  struct Quien: Decodable, Sendable { let id: String? }
  struct Cuantas: Decodable, Sendable { let total: Int? }
  let id: String, name: String, collaborative: Bool?, owner: Quien?, snapshot_id: String?
  let items: Cuantas?, tracks: Cuantas?
  var cuantas: Int? { (items ?? tracks)?.total }
}

/// Una canción dentro de una playlist: quién la metió y cuándo.
struct Metida: Decodable, Sendable {
  let added_at: String?, added_by: Lista.Quien?, item: Quiza<Tema>?, track: Quiza<Tema>?
}

/// Lo que venga raro (un hueco, un archivo local) no tira toda la lista.
struct Quiza<T: Decodable & Sendable>: Decodable, Sendable {
  let valor: T?
  init(from d: any Decoder) throws { valor = try? T(from: d) }
}
