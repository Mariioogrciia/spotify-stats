import Foundation
import Nucleo

struct Imagen: Codable, Sendable, Hashable { let url: URL }

struct Usuario: Codable, Sendable { let id: String, display_name: String?, images: [Imagen]? }

struct ArtistaTop: Codable, Sendable, Identifiable, Hashable { let id: String, name: String, images: [Imagen]? }

struct Tema: Codable, Sendable, Hashable {
  struct Autor: Codable, Sendable, Hashable { let id: String?, name: String }
  struct Album: Codable, Sendable, Hashable { let name: String, images: [Imagen]?, release_date: String? }

  let id: String?, name: String, duration_ms: Int, artists: [Autor]?, album: Album?
  let external_urls: [String: URL]?

  var autores: String { (artists ?? []).map(\.name).joined(separator: ", ") }
  var portada: URL? { album?.images?.first?.url }
  var enlace: URL? { external_urls?["spotify"] }
}

/// Un álbum guardado.
struct Disco: Codable, Sendable, Hashable, Identifiable {
  let id: String, name: String, artists: [Tema.Autor]?, images: [Imagen]?, release_date: String?, external_urls: [String: URL]?
}
struct DiscoGuardado: Decodable, Sendable { let album: Disco }

struct Sonando: Codable, Sendable { let is_playing: Bool, progress_ms: Int?, item: Tema? }

enum Plazo: String, Codable, CaseIterable, Identifiable, Sendable {
  case corto = "short_term", medio = "medium_term", largo = "long_term"
  var id: Self { self }
  var nombre: LocalizedStringResource {
    switch self {
    case .corto: "4 semanas"
    case .medio: "6 meses"
    case .largo: "1 año"
    }
  }
}

/// La Web API de Spotify, con lo justo que usa la app.
@MainActor
enum Spotify {
  enum Fallo: LocalizedError {
    case frenado(hasta: Date), codigo(Int)

    var errorDescription: String? {
      switch self {
      case .frenado(let hasta): "Spotify pide esperar hasta las \(hasta.formatted(date: .omitted, time: .shortened))."
      case .codigo(403): "Esta cuenta no tiene permiso para usar Escuchas."
      case .codigo(let n): "Spotify no responde bien (\(n))."
      }
    }
  }

  private struct Lista<T: Decodable>: Decodable { let items: [T] }
  private struct Reciente: Decodable { let track: Tema, played_at: String }

  /// Con un 429 se deja de preguntar por esa ruta hasta la hora que diga Spotify: insistir alarga el castigo.
  private static var freno: [String: Date] = [:]

  static func yo() async throws -> Usuario { try await pedir("me") }

  static func artistas(_ p: Plazo) async throws -> [ArtistaTop] {
    let l: Lista<ArtistaTop> = try await pedir("me/top/artists", ["time_range": p.rawValue, "limit": "50"])
    return l.items
  }

  static func canciones(_ p: Plazo) async throws -> [Tema] {
    let l: Lista<Tema> = try await pedir("me/top/tracks", ["time_range": p.rawValue, "limit": "50"])
    return l.items
  }

  static func sonando() async throws -> Sonando? {
    try await datos("me/player/currently-playing", ["additional_types": "episode"]).map { try JSONDecoder().decode(Sonando.self, from: $0) }
  }

  /// Las 50 últimas, como apuntes del diario.
  static func recientes() async throws -> [Apunte] {
    let l: Lista<Reciente> = try await pedir("me/player/recently-played", ["limit": "50"])
    let conMilesimas = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
    return l.items.compactMap { x in
      guard let fin = (try? conMilesimas.parse(x.played_at)) ?? (try? Date.ISO8601FormatStyle().parse(x.played_at)),
        let autores = x.track.artists?.map(\.name), let primero = autores.first
      else { return nil }
      return Apunte(
        f: (fin.timeIntervalSince1970 * 1000).rounded(), d: Double(x.track.duration_ms), n: x.track.name, a: primero, id: x.track.id ?? "",
        o: autores.count > 1 ? Array(autores.dropFirst()) : nil)
    }
  }

  static func cancion(_ id: String) async throws -> Tema { try await pedir("tracks/\(id)") }
  static func artista(_ id: String) async throws -> ArtistaTop { try await pedir("artists/\(id)") }

  static func buscarArtista(_ nombre: String) async throws -> [ArtistaTop] {
    struct Hallados: Decodable { let artists: Lista<Quiza<ArtistaTop>>? }
    let h: Hallados = try await pedir("search", ["q": nombre, "type": "artist", "limit": "5"])
    return h.artists?.items.compactMap(\.valor) ?? []
  }

  struct Pagina<T: Decodable & Sendable>: Decodable, Sendable { let items: [Quiza<T>], total: Int?, next: String? }

  static func playlists() async throws -> [Escuchas.Lista] {
    var xs: [Escuchas.Lista] = []
    for desde in stride(from: 0, to: 500, by: 50) {
      let p: Pagina<Escuchas.Lista> = try await pedir("me/playlists", ["limit": "50", "offset": "\(desde)"])
      xs += p.items.compactMap(\.valor)
      if p.next == nil { break }
    }
    return xs
  }

  static func dentro(_ id: String, desde: Int) async throws -> Pagina<Metida> {
    try await pedir("playlists/\(id)/items", ["limit": "50", "offset": "\(desde)"])
  }

  static func gustadas(desde: Int) async throws -> Pagina<Metida> { try await pedir("me/tracks", ["limit": "50", "offset": "\(desde)"]) }
  static func discos(desde: Int) async throws -> Pagina<DiscoGuardado> { try await pedir("me/albums", ["limit": "50", "offset": "\(desde)"]) }

  /// A quién sigues. Van con un cursor, no por número.
  static func seguidos() async throws -> [ArtistaTop] {
    struct Cursor: Decodable { let after: String? }
    struct Tanda: Decodable { let items: [Quiza<ArtistaTop>], next: String?, cursors: Cursor? }
    struct Respuesta: Decodable { let artists: Tanda }
    var xs: [ArtistaTop] = [], despues: String?
    repeat {
      var q = ["type": "artist", "limit": "50"]
      q["after"] = despues
      let r: Respuesta = try await pedir("me/following", q)
      xs += r.artists.items.compactMap(\.valor)
      despues = r.artists.next == nil ? nil : r.artists.cursors?.after
    } while despues != nil && xs.count < 1000
    return xs
  }

  /// Los límites de Spotify van por grupos de peticiones: me/top/artists, me/playlists, tracks, artists…
  private static func familia(_ ruta: String) -> String {
    let p = ruta.split(separator: "/")
    return p.first == "me" ? p.prefix(3).joined(separator: "/") : String(p.first ?? "")
  }

  private static func pedir<T: Decodable>(_ ruta: String, _ q: [String: String] = [:]) async throws -> T {
    guard let d = try await datos(ruta, q) else { throw Fallo.codigo(204) }
    return try JSONDecoder().decode(T.self, from: d)
  }

  private static func datos(_ ruta: String, _ q: [String: String]) async throws -> Data? {
    let grupo = familia(ruta)
    if let hasta = freno[grupo], hasta > .now { throw Fallo.frenado(hasta: hasta) }
    let url = URL(string: "https://api.spotify.com/v1/\(ruta)")!.appending(queryItems: q.map { .init(name: $0, value: $1) })
    // Lo que suena cambia a cada momento: nunca vale una respuesta guardada.
    var p = URLRequest(url: url, cachePolicy: grupo.hasPrefix("me/player") ? .reloadIgnoringLocalCacheData : .useProtocolCachePolicy)
    let token = try await Sesion.comun.token()
    p.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    var (d, r) = try await URLSession.shared.data(for: p)
    if (r as? HTTPURLResponse)?.statusCode == 401 {
      p.setValue("Bearer \(try await Sesion.comun.token(enVezDe: token))", forHTTPHeaderField: "Authorization")
      (d, r) = try await URLSession.shared.data(for: p)
    }
    let http = r as? HTTPURLResponse
    switch http?.statusCode ?? 0 {
    case 200: return d
    case 204: return nil
    case 429:
      let espera = http?.value(forHTTPHeaderField: "Retry-After").flatMap(Double.init) ?? 60
      let hasta = Date.now + espera
      freno[grupo] = hasta
      throw Fallo.frenado(hasta: hasta)
    case let n: throw Fallo.codigo(n)
    }
  }
}
