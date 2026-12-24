import Foundation
import Nucleo

struct Semana: Decodable, Sendable {
  struct Uno: Decodable, Sendable { let nombre: String, parte: Double? }
  struct Cancion: Decodable, Sendable { let nombre: String, artista: String, veces: Int }
  /// Minutos de lunes a domingo.
  let dias: [Double], min: Double, racha: Int, uno: Uno?
  let escuchas: Int?, artistas: Int?, cancion: Cancion?
  /// A qué minuto del día puso la primera canción más temprana y la última más tardía. El día empieza a las 5:00.
  let madruga: Int?, trasnocha: Int?
  var minutos: Int { Int(min.rounded()) }
}

struct Amigo: Decodable, Sendable, Identifiable { let id: String, nombre: String, foto: String, minutos: Bool, semana: Semana?, tarjeta: String? }

struct Peticion: Decodable, Sendable, Identifiable { let id: String, nombre: String, foto: String }

/// De quién es un enlace de amigo.
struct Invitacion: Decodable, Sendable { let nombre: String, foto: String, yo: Bool, amigos: Bool }

/// Si la nube apunta lo que suena con la app cerrada.
struct Fondo: Decodable, Sendable {
  let disponible: Bool, activo: Bool, caducada: Bool?
  /// La última vez que miró, en ms desde 1970.
  let visto: Double?
}

struct MisAmigos: Decodable, Sendable { let codigo: String, semana: Semana?, amigos: [Amigo], pendientes: [Peticion]
  /// Si tus amigos ven tus minutos.
  var minutos: Bool?
}

/// La nube de Escuchas (la misma de la web). El historial de la nube solo se sube o se borra si se le pide
/// (ver `Modelo.subirCopia` y `Modelo.borrarDatos`).
@MainActor
enum Nube {
  struct Fallo: LocalizedError {
    let codigo: Int
    var errorDescription: String? {
      codigo >= 500 ? "La nube de Escuchas está parada ahora mismo (\(codigo))." : "La nube de Escuchas no responde bien (\(codigo))."
    }
  }

  private static let raiz = URL(string: "https://escuchas-nube.vercel.app/api")!

  enum Bajada: Sendable {
    /// Es la misma que ya hay en este iPhone.
    case igual
    /// El fichero tal cual, con su versión, o `nil` si esta cuenta aún no tiene nada guardado.
    case nuevo(Data?, version: String?)
  }

  /// `siNoEs`: la versión que ya hay aquí. Si en la nube sigue siendo esa, no se baja nada.
  static func historial(siNoEs version: String? = nil) async throws -> Bajada {
    let (d, r) = try await contestar("sync", version: version)
    return switch r.statusCode {
    case 304: .igual
    case 204: .nuevo(nil, version: nil)
    default: .nuevo(d, version: r.value(forHTTPHeaderField: "ETag"))
    }
  }

  static func subir(historial: Data) async throws { _ = try await pedir("sync", metodo: "PUT", cuerpo: historial, tipo: "application/octet-stream") }

  static func amigos() async throws -> MisAmigos {
    // La nube espera el huso como lo da JavaScript: minutos que hay que sumar para llegar a UTC.
    let tz = -TimeZone.current.secondsFromGMT() / 60
    let (d, _) = try await pedir("amigos", ["tz": "\(tz)"])
    return try JSONDecoder().decode(MisAmigos.self, from: d)
  }

  static func responder(_ p: Peticion, aceptar: Bool) async throws {
    _ = try await pedir("amigos", ["accion": aceptar ? "aceptar" : "rechazar"], metodo: "PUT", cuerpo: JSONEncoder().encode(["id": p.id]))
  }

  /// `nil` si el enlace ya no vale.
  static func deQuien(codigo: String) async throws -> Invitacion? {
    do {
      return try JSONDecoder().decode(Invitacion.self, from: try await pedir("amigos", ["codigo": codigo]).0)
    } catch let e as Fallo where e.codigo == 404 { return nil }
  }

  /// Devuelve si ya sois amigos (porque te lo había pedido antes) o hay que esperar a que acepte.
  static func pedirAmistad(codigo: String) async throws -> Bool {
    struct Respuesta: Decodable { let estado: String }
    let (d, _) = try await pedir("amigos", ["accion": "pedir"], metodo: "PUT", cuerpo: JSONEncoder().encode(["codigo": codigo]))
    return try JSONDecoder().decode(Respuesta.self, from: d).estado == "amigos"
  }

  static func quitar(amigo id: String) async throws {
    _ = try await pedir("amigos", ["accion": "quitar"], metodo: "PUT", cuerpo: JSONEncoder().encode(["id": id]))
  }

  static func enseniar(minutos: Bool) async throws {
    _ = try await pedir("amigos", ["accion": "minutos"], metodo: "PUT", cuerpo: JSONEncoder().encode(["minutos": minutos]))
  }

  static func fondo() async throws -> Fondo { try JSONDecoder().decode(Fondo.self, from: try await pedir("fondo").0) }

  /// `llave`: la de `Sesion.llaveAparte`.
  static func activarFondo(_ llave: [String: String]) async throws -> Fondo {
    try JSONDecoder().decode(Fondo.self, from: try await pedir("fondo", metodo: "PUT", cuerpo: JSONEncoder().encode(llave)).0)
  }

  static func apagarFondo() async throws { _ = try await pedir("fondo", metodo: "DELETE") }

  /// Borra de la nube el historial, lo de Amigos y el permiso para contar con la app cerrada. No se puede deshacer.
  static func borrarTodo() async throws { _ = try await pedir("sync", metodo: "DELETE") }

  /// Tu tarjeta de gustos, para que tus amigos se comparen contigo: la misma que sube la web.
  static func subir(tarjeta: Tarjeta) async throws {
    _ = try await pedir("amigos", ["accion": "ficha"], metodo: "PUT", cuerpo: JSONEncoder().encode(["tarjeta": tarjeta.codigo()]))
  }

  private static func pedir(_ ruta: String, _ q: [String: String] = [:], metodo: String = "GET", cuerpo: Data? = nil, tipo: String = "application/json") async throws -> (Data, Int) {
    let (d, r) = try await contestar(ruta, q, metodo: metodo, cuerpo: cuerpo, tipo: tipo)
    return (d, r.statusCode)
  }

  private static func contestar(
    _ ruta: String, _ q: [String: String] = [:], metodo: String = "GET", cuerpo: Data? = nil, tipo: String = "application/json", version: String? = nil
  ) async throws -> (Data, HTTPURLResponse) {
    var url = raiz.appending(path: ruta)
    if !q.isEmpty { url.append(queryItems: q.map { .init(name: $0, value: $1) }) }
    var p = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
    p.httpMethod = metodo
    let token = try await Sesion.comun.token()
    p.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    if let version { p.setValue(version, forHTTPHeaderField: "If-None-Match") }
    if let cuerpo {
      p.setValue(tipo, forHTTPHeaderField: "Content-Type")
      p.httpBody = cuerpo
    }
    var (d, r) = try await URLSession.shared.data(for: p)
    if (r as? HTTPURLResponse)?.statusCode == 401 {
      p.setValue("Bearer \(try await Sesion.comun.token(enVezDe: token))", forHTTPHeaderField: "Authorization")
      (d, r) = try await URLSession.shared.data(for: p)
    }
    guard let r = r as? HTTPURLResponse else { throw Fallo(codigo: 0) }
    guard 200..<300 ~= r.statusCode || version != nil && r.statusCode == 304 else { throw Fallo(codigo: r.statusCode) }
    return (d, r)
  }
}

extension Tarjeta {
  /// Como en la web: «z» y el JSON comprimido, o «j» y el JSON tal cual, en base64 para enlaces.
  func codigo() throws -> String {
    "z" + (try (JSONEncoder().encode(self) as NSData).compressed(using: .zlib) as Data).base64URL
  }

  init?(codigo: String) {
    guard let modo = codigo.first, var d = Data(base64URL: String(codigo.dropFirst())) else { return nil }
    if modo == "z" {
      guard let entera = try? (d as NSData).decompressed(using: .zlib) as Data else { return nil }
      d = entera
    } else if modo != "j" { return nil }
    guard let t = try? JSONDecoder().decode(Tarjeta.self, from: d), t.v == 1 else { return nil }
    self = t
  }
}

/// La última copia de la nube en este iPhone, para abrir al momento y sin conexión.
enum Copia {
  /// Fuera de las cachés, que iOS vacía cuando falta sitio: con la nube parada, esta copia es lo único que hay.
  private static let fichero = {
    let nuevo = URL.propia("historial.gz"), viejo = URL.cachesDirectory.appending(path: "historial.gz")
    if !FileManager.default.fileExists(atPath: nuevo.path) { try? FileManager.default.moveItem(at: viejo, to: nuevo) }
    return nuevo
  }()

  private static let claveVersion = "versionCopia"

  /// Qué versión de la nube es la copia, si es una y está entera.
  static var version: String? {
    FileManager.default.fileExists(atPath: fichero.path) ? UserDefaults.standard.string(forKey: claveVersion) : nil
  }

  static func leer() -> Data? { try? Data(contentsOf: fichero) }

  /// La versión se quita antes y se pone después: si algo falla a medias, la próxima vez se baja entero.
  static func guardar(_ d: Data, version: String?) {
    UserDefaults.standard.removeObject(forKey: claveVersion)
    guard (try? d.write(to: fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])) != nil else { return }
    if let version { UserDefaults.standard.set(version, forKey: claveVersion) }
  }

  static func borrar() {
    UserDefaults.standard.removeObject(forKey: claveVersion)
    try? FileManager.default.removeItem(at: fichero)
  }
}

/// Lo que ha ido dando Spotify en este iPhone. Spotify solo recuerda las 50 últimas: si la nube falla unos días, aquí
/// no se pierde nada.
actor Diario {
  static let comun = Diario()
  private static let fichero = URL.propia("diario.json")
  /// Muchos meses de música, sin que el fichero crezca para siempre.
  private static let tope = 20_000

  private lazy var apuntes: [Apunte] = (try? JSONDecoder().decode([Apunte].self, from: Data(contentsOf: Self.fichero))) ?? []

  /// Apunta las que falten y las devuelve todas.
  func sumar(_ nuevas: [Apunte]) -> [Apunte] {
    let todas = apuntes.juntando(nuevas)
    guard todas.count > apuntes.count, !Task.isCancelled else { return apuntes }
    apuntes = Array(todas.suffix(Self.tope))
    try? JSONEncoder().encode(apuntes).write(to: Self.fichero, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    return apuntes
  }

  func borrar() {
    apuntes = []
    try? FileManager.default.removeItem(at: Self.fichero)
  }
}

extension URL {
  /// Un fichero de la app que iOS no borra por su cuenta.
  static func propia(_ nombre: String) -> URL {
    try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
    return .applicationSupportDirectory.appending(path: nombre)
  }
}

extension Data {
  /// Lo mismo, en un gzip.
  func conGzip() throws -> Data {
    var d = Data([0x1F, 0x8B, 8, 0, 0, 0, 0, 0, 0, 0x13])
    d.append(try (self as NSData).compressed(using: .zlib) as Data)
    for x in [crc32, UInt32(truncatingIfNeeded: count)] { Swift.withUnsafeBytes(of: x.littleEndian) { d.append(contentsOf: $0) } }
    return d
  }

  /// Deshace un gzip (RFC 1952). Si no lo es, se devuelve igual: a veces ya lo ha deshecho el sistema.
  func sinGzip() throws -> Data {
    let b = [UInt8](self)
    guard b.count > 18, b[0] == 0x1F, b[1] == 0x8B else { return self }
    let marcas = b[3]
    var i = 10
    if marcas & 4 != 0 { i += 2 + Int(b[10]) + Int(b[11]) << 8 }
    for marca in [8, 16] as [UInt8] where marcas & marca != 0 {
      while i < b.count, b[i] != 0 { i += 1 }
      i += 1
    }
    if marcas & 2 != 0 { i += 2 }
    guard i < b.count - 8 else { throw CocoaError(.fileReadCorruptFile) }
    return try (Data(b[i..<(b.count - 8)]) as NSData).decompressed(using: .zlib) as Data
  }
}
