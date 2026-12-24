import Foundation
import Nucleo

/// Géneros de MusicBrainz, como en la web (src/generos.ts): Spotify ya no se los da a las apps nuevas.
@MainActor
final class Generos {
  static let comun = Generos()

  struct Peso: Hashable, Identifiable {
    let nombre: String, parte: Double
    var id: String { nombre }
  }

  private struct Apuntado: Codable { let g: [String], cuando: Date }
  private struct Guardado: Codable { var de: [String: Apuntado] = [:], lista: [String] = [], listaDe = Date.distantPast }
  private var datos: Guardado
  private var ultima = Date.distantPast
  private static let fichero = URL.cachesDirectory.appending(path: "generos.json")

  private init() { datos = (try? JSONDecoder().decode(Guardado.self, from: Data(contentsOf: Self.fichero))) ?? Guardado() }

  /// Lo que pesa cada género en un periodo, según los minutos de sus artistas. Vacío si de esos artistas no hay géneros
  /// apuntados; `nil` si no se ha podido preguntar.
  func pesos(_ c: Cuentas, _ r: Resumen, cuantos: Int = 5) async -> [Peso]? {
    let suyos = Array(r.todosLosArtistas.prefix(12))
    var ids: [Int: String] = [:]
    await withTaskGroup(of: (Int, String?).self) { grupo in
      for p in suyos {
        grupo.addTask {
          let f = await Fotos.comun.ficha(c, p.indice)
          return (p.indice, f?.id)
        }
      }
      for await (a, id) in grupo { ids[a] = id }
    }
    var falla = false
    if !Demo.activa {
      do { try await mirar(Array(ids.values)) } catch { falla = true }
      // Sin saber quiénes son en Spotify no se ha llegado a preguntar por ninguno.
      if ids.isEmpty, !suyos.isEmpty { falla = true }
    }
    var suma: [String: Double] = [:], total = 0.0
    for p in suyos {
      let g = Demo.activa ? Demo.generos(c.artista(p)) : ids[p.indice].flatMap { datos.de[$0]?.g } ?? []
      guard !g.isEmpty else { continue }
      total += Double(p.ms)
      // El primero es el que más le define: pesa más que los otros.
      let reparto = g.indices.map { 1 / Double($0 + 1) }, entero = reparto.reduce(0, +)
      for (nombre, parte) in zip(g, reparto) { suma[nombre, default: 0] += Double(p.ms) * parte / entero }
    }
    guard total > 0 else { return falla ? nil : [] }
    return suma.map { Peso(nombre: $0.key, parte: $0.value / total) }.sorted { ($1.parte, $0.nombre) < ($0.parte, $1.nombre) }.prefix(cuantos).map(\.self)
  }

  /// Los géneros de unos artistas, por su id de Spotify. Los que no se puedan saber, no salen.
  func de(_ ids: [String]) async -> [String: [String]] {
    if !Demo.activa { try? await mirar(ids) }
    return Dictionary(ids.compactMap { id in datos.de[id].map { (id, $0.g) } }) { a, _ in a }
  }

  // MARK: MusicBrainz

  private struct Enlaces: Decodable {
    struct Enlace: Decodable {
      struct Artista: Decodable { let id: String }
      struct Relacion: Decodable { let artist: Artista? }
      let resource: String?, relations: [Relacion]?
    }
    let urls: [Enlace]?
  }
  private struct Fichas: Decodable {
    struct Etiqueta: Decodable { let name: String, count: Int }
    struct Artista: Decodable { let id: String, tags: [Etiqueta]? }
    let artists: [Artista]?
  }

  private func vigente(_ id: String) -> Bool {
    datos.de[id].map { $0.cuando > .now - ($0.g.isEmpty ? 7 : 30) * 86_400 } ?? false
  }

  private func mirar(_ ids: [String]) async throws {
    let faltan = Array(Set(ids).filter { !vigente($0) }.prefix(50))
    guard !faltan.isEmpty else { return }
    let raiz = "https://open.spotify.com/artist/"
    let d = try await pedir("url", faltan.map { .init(name: "resource", value: raiz + $0) } + [.init(name: "inc", value: "artist-rels"), .init(name: "fmt", value: "json")])
    var deSpotify: [String: String] = [:]
    if let d {
      // Con un solo enlace, MusicBrainz lo da suelto en vez de en una lista.
      let xs = try JSONDecoder().decode(Enlaces.self, from: d).urls ?? [JSONDecoder().decode(Enlaces.Enlace.self, from: d)]
      for u in xs {
        if let r = u.resource, r.hasPrefix(raiz), let mb = u.relations?.lazy.compactMap(\.artist).first?.id, deSpotify[mb] == nil { deSpotify[mb] = String(r.dropFirst(raiz.count)) }
      }
    }
    var hallados: [String: [String]] = [:]
    if !deSpotify.isEmpty {
      let validos = Set(try await lista())
      let q = deSpotify.keys.map { "arid:\($0)" }.joined(separator: " OR ")
      if let d = try await pedir("artist", [.init(name: "fmt", value: "json"), .init(name: "limit", value: "100"), .init(name: "query", value: q)]) {
        for a in try JSONDecoder().decode(Fichas.self, from: d).artists ?? [] {
          guard let sp = deSpotify[a.id] else { continue }
          hallados[sp] = (a.tags ?? []).filter { $0.count > 0 && validos.contains($0.name) }.sorted { $0.count > $1.count }.prefix(3).map(\.name)
        }
      }
    }
    for id in faltan { datos.de[id] = Apuntado(g: hallados[id] ?? [], cuando: .now) }
    guardar()
  }

  /// La lista oficial de géneros, para dejar fuera etiquetas como «spanish» o «female vocals».
  private func lista() async throws -> [String] {
    if !datos.lista.isEmpty, datos.listaDe > .now - 30 * 86_400 { return datos.lista }
    guard let d = try await pedir("genre/all", [.init(name: "fmt", value: "txt")]) else { return datos.lista }
    datos.lista = String(decoding: d, as: UTF8.self).split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }
    datos.listaDe = .now
    return datos.lista
  }

  /// Como mucho una petición por segundo, como pide MusicBrainz. Está saturado a menudo (503): se insiste un poco.
  private func pedir(_ ruta: String, _ q: [URLQueryItem]) async throws -> Data? {
    var p = URLRequest(url: URL(string: "https://musicbrainz.org/ws/2/\(ruta)")!.appending(queryItems: q), timeoutInterval: 15)
    p.setValue("Escuchas/2.0 (iOS)", forHTTPHeaderField: "User-Agent")
    for intento in 0..<5 {
      let turno = max(Date.now, ultima + 1.1 + Double(intento))
      ultima = turno
      try await Task.sleep(for: .seconds(max(0, turno.timeIntervalSinceNow)))
      let (d, r) = try await URLSession.shared.data(for: p)
      switch (r as? HTTPURLResponse)?.statusCode ?? 0 {
      case 200: return d
      case 404: return nil
      case 503: continue
      default: throw URLError(.badServerResponse)
      }
    }
    throw URLError(.timedOut)
  }

  private func guardar() { try? JSONEncoder().encode(datos).write(to: Self.fichero, options: .atomic) }

  func borrar() {
    datos = Guardado()
    try? FileManager.default.removeItem(at: Self.fichero)
  }
}
