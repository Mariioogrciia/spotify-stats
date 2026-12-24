import CryptoKit
import Foundation
import Security

/// La sesión de Spotify (Authorization Code + PKCE). Se guarda en el llavero del iPhone, nunca en un fichero.
@MainActor
final class Sesion {
  static let comun = Sesion()
  static let esquema = "com.mariioogrciia.escuchas"
  private static let vuelta = "\(esquema)://callback"

  enum Fallo: LocalizedError {
    case sinCliente, sinSesion, rechazada, vueltaInvalida

    var errorDescription: String? {
      switch self {
      case .sinCliente: "A esta versión le falta la clave de Spotify."
      case .sinSesion: "Tienes que entrar con Spotify."
      case .rechazada: "Spotify no ha aceptado la entrada. Inténtalo otra vez."
      case .vueltaInvalida: "La entrada con Spotify no se ha completado."
      }
    }
  }

  /// Una entrada a medias: la dirección que hay que abrir y lo que hace falta para acabarla.
  struct Entrada {
    let url: URL
    fileprivate let verificador: String, estado: String
  }

  private struct Llave: Codable {
    var acceso: String, renovar: String?, caduca: Date
    /// Lo que se aceptó al entrar. Las sesiones de antes no lo llevan.
    var permisos: String?
  }

  private struct Respuesta: Decodable { let access_token: String, refresh_token: String?, expires_in: Double, scope: String? }

  private let cliente = Bundle.main.object(forInfoDictionaryKey: "ClienteSpotify") as? String ?? ""
  private var llave: Llave? = Llavero.leer()
  private var renovando: Task<String, any Error>?

  var abierta: Bool { llave != nil }
  /// Si se entró dejando leer las playlists.
  var leePlaylists: Bool { puede("playlist-read-private") }
  /// Y si se dejó leer los me gusta, los álbumes guardados y a quién sigues.
  var leeBiblioteca: Bool { puede("user-library-read") && puede("user-follow-read") }
  private func puede(_ permiso: String) -> Bool { llave?.permisos?.split(separator: " ").contains(Substring(permiso)) ?? false }

  func empezar() throws -> Entrada {
    guard !cliente.isEmpty else { throw Fallo.sinCliente }
    let verificador = Self.azar(64), estado = Self.azar(16)
    var url = URLComponents(string: "https://accounts.spotify.com/authorize")!
    url.queryItems = [
      .init(name: "client_id", value: cliente), .init(name: "response_type", value: "code"),
      .init(name: "redirect_uri", value: Self.vuelta), .init(name: "code_challenge_method", value: "S256"),
      .init(name: "code_challenge", value: Data(SHA256.hash(data: Data(verificador.utf8))).base64URL),
      .init(name: "scope", value: "user-read-private user-top-read user-read-recently-played user-read-currently-playing user-read-playback-state playlist-read-private playlist-read-collaborative user-library-read user-follow-read"),
      .init(name: "state", value: estado),
    ]
    return Entrada(url: url.url!, verificador: verificador, estado: estado)
  }

  func acabar(_ entrada: Entrada, vuelta: URL) async throws { _ = try await pedir(campos(entrada, vuelta)) }

  /// Otra llave de Spotify, solo para que la nube cuente con la app cerrada. La de este iPhone no se toca: si las dos
  /// fueran la misma, se pisarían al renovarla.
  func llaveAparte(_ entrada: Entrada, vuelta: URL) async throws -> [String: String] {
    guard let rt = try await canjear(campos(entrada, vuelta)).refresh_token else { throw Fallo.rechazada }
    return ["rt": rt, "cid": cliente]
  }

  private func campos(_ entrada: Entrada, _ vuelta: URL) throws -> [String: String] {
    let datos = URLComponents(url: vuelta, resolvingAgainstBaseURL: false)?.queryItems ?? []
    func dato(_ n: String) -> String? { datos.first { $0.name == n }?.value }
    guard dato("state") == entrada.estado, let codigo = dato("code") else { throw Fallo.vueltaInvalida }
    return ["grant_type": "authorization_code", "code": codigo, "redirect_uri": Self.vuelta, "code_verifier": entrada.verificador]
  }

  func cerrar() {
    renovando?.cancel()
    renovando = nil
    llave = nil
    Llavero.borrar()
  }

  /// Un token que vale ahora. Si hay que renovarlo y ya se está haciendo, espera a esa misma renovación.
  /// `malo`: uno que se acaba de rechazar aunque por la hora aún valiera.
  func token(enVezDe malo: String? = nil) async throws -> String {
    guard let llave else { throw Fallo.sinSesion }
    if llave.caduca > .now, llave.acceso != malo { return llave.acceso }
    if let renovando { return try await renovando.value }
    guard let renovar = llave.renovar else { cerrar(); throw Fallo.sinSesion }
    let tarea = Task { try await pedir(["grant_type": "refresh_token", "refresh_token": renovar]) }
    renovando = tarea
    defer { renovando = nil }
    return try await tarea.value
  }

  /// Pide la llave de esta app y la guarda.
  private func pedir(_ campos: [String: String]) async throws -> String {
    let x = try await canjear(campos)
    // Al renovar, Spotify a veces no devuelve otra llave de renovación: sigue valiendo la de antes.
    let nueva = Llave(acceso: x.access_token, renovar: x.refresh_token ?? llave?.renovar, caduca: .now + x.expires_in - 60,
      permisos: x.scope ?? llave?.permisos)
    llave = nueva
    Llavero.guardar(nueva)
    return nueva.acceso
  }

  private struct Rechazo: Decodable { let error: String? }

  private func canjear(_ campos: [String: String]) async throws -> Respuesta {
    var p = URLRequest(url: URL(string: "https://accounts.spotify.com/api/token")!)
    p.httpMethod = "POST"
    p.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    let libres = CharacterSet.alphanumerics.union(.init(charactersIn: "-._~"))
    p.httpBody = Data(
      campos.merging(["client_id": cliente]) { a, _ in a }
        .map { "\($0)=\($1.addingPercentEncoding(withAllowedCharacters: libres) ?? "")" }.joined(separator: "&").utf8)
    let (datos, r) = try await URLSession.shared.data(for: p)
    try Task.checkCancellation()
    switch (r as? HTTPURLResponse)?.statusCode ?? 0 {
    case 200: return try JSONDecoder().decode(Respuesta.self, from: datos)
    case 400, 401:
      guard campos["grant_type"] == "refresh_token" else { throw Fallo.rechazada }
      // Solo `invalid_grant` dice que el permiso ya no vale (a los seis meses, o si se quita en Spotify). Lo demás es un tropiezo.
      guard (try? JSONDecoder().decode(Rechazo.self, from: datos))?.error == "invalid_grant" else { throw URLError(.badServerResponse) }
      cerrar()
      throw Fallo.sinSesion
    default: throw URLError(.badServerResponse)
    }
  }

  private static func azar(_ n: Int) -> String {
    Data((0..<n).map { _ in UInt8.random(in: .min ... .max) }).base64URL
  }
}

extension Data {
  var base64URL: String {
    base64EncodedString().replacing("+", with: "-").replacing("/", with: "_").replacing("=", with: "")
  }

  init?(base64URL s: String) {
    let t = s.replacing("-", with: "+").replacing("_", with: "/")
    self.init(base64Encoded: t + String(repeating: "=", count: (4 - t.count % 4) % 4))
  }
}

/// Un único dato en el llavero, legible tras el primer desbloqueo (Siri lo necesita) y que no sale de este iPhone.
private enum Llavero {
  private static var base: [CFString: Any] {
    [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.mariioogrciia.escuchas", kSecAttrAccount: "spotify"]
  }

  static func leer<T: Decodable>() -> T? {
    var salida: CFTypeRef?
    let consulta = base.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { a, _ in a }
    guard SecItemCopyMatching(consulta as CFDictionary, &salida) == errSecSuccess, let datos = salida as? Data else { return nil }
    return try? JSONDecoder().decode(T.self, from: datos)
  }

  static func guardar(_ x: some Encodable) {
    guard let datos = try? JSONEncoder().encode(x) else { return }
    borrar()
    let nuevo = base.merging([kSecValueData: datos, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { a, _ in a }
    SecItemAdd(nuevo as CFDictionary, nil)
  }

  static func borrar() { SecItemDelete(base as CFDictionary) }
}
