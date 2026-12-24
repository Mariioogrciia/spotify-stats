import Nucleo
import SwiftUI

/// Descarga imágenes y las guarda ya reducidas y descodificadas: al volver a una lista no parpadean ni frenan el scroll.
@MainActor
enum Imagenes {
  private static let memoria: NSCache<NSString, UIImage> = {
    let c = NSCache<NSString, UIImage>()
    c.totalCostLimit = 90 << 20
    return c
  }()
  private static let red: URLSession = {
    let c = URLSessionConfiguration.default
    c.urlCache = URLCache(memoryCapacity: 4 << 20, diskCapacity: 200 << 20, directory: .cachesDirectory.appending(path: "imagenes"))
    c.requestCachePolicy = .returnCacheDataElseLoad
    return URLSession(configuration: c)
  }()
  private static var enCamino: [String: Task<UIImage?, Never>] = [:]

  private static func clave(_ url: URL, _ lado: CGFloat) -> String { "\(Int(lado))|\(url.absoluteString)" }

  static func lista(_ url: URL?, lado: CGFloat) -> UIImage? {
    url.flatMap { memoria.object(forKey: clave($0, lado) as NSString) }
  }

  /// `lado`: los píxeles que hacen falta en el lado corto.
  static func traer(_ url: URL?, lado: CGFloat) async -> UIImage? {
    guard let url else { return nil }
    if let ya = lista(url, lado: lado) { return ya }
    let k = clave(url, lado)
    if let t = enCamino[k] { return await t.value }
    let t = Task { await bajar(url, lado: lado) }
    enCamino[k] = t
    let imagen = await t.value
    enCamino[k] = nil
    if let imagen { memoria.setObject(imagen, forKey: k as NSString, cost: Int(imagen.size.width * imagen.size.height * 4)) }
    return imagen
  }

  private static func bajar(_ url: URL, lado: CGFloat) async -> UIImage? {
    guard let (d, r) = try? await red.data(from: url), (r as? HTTPURLResponse)?.statusCode ?? 200 == 200, let entera = UIImage(data: d) else { return nil }
    let escala = min(1, lado / max(1, min(entera.size.width, entera.size.height)))
    return await entera.byPreparingThumbnail(ofSize: .init(width: entera.size.width * escala, height: entera.size.height * escala)) ?? entera
  }

  static func borrar() {
    memoria.removeAllObjects()
    red.configuration.urlCache?.removeAllCachedResponses()
  }
}

/// Las fotos de los artistas (siempre las suyas de Spotify) y las portadas de las canciones, recordadas 30 días.
@MainActor
final class Fotos {
  static let comun = Fotos()

  struct Ficha: Codable, Sendable {
    /// Su id de Spotify, que también hace falta para saber sus géneros.
    var id: String?
    var foto: URL?
    var cuando = Date.now
    /// Lo que no aparece se vuelve a mirar en una semana.
    var vale: Bool { cuando > .now - (foto == nil ? 7 : 30) * 86_400 }
  }
  private struct Guardado: Codable {
    var artistas: [String: Ficha] = [:], portadas: [String: URL] = [:]
    /// Las canciones que no tienen portada, y cuándo se miró. Opcional: los ficheros de antes no lo llevan.
    var sinPortada: [String: Date]?
  }

  private var datos: Guardado
  private var buscando: [String: Task<Ficha?, Never>] = [:]
  private var guardando: Task<Void, Never>?
  private var pidiendo: [String: Task<URL?, Never>] = [:]
  /// Hasta cuándo no se piden portadas, si Spotify ha dicho que son demasiadas.
  private var frenadas = Date.distantPast
  private let turnos = Turnos(3), turnosPortadas = Turnos(4)
  private static let fichero = URL.cachesDirectory.appending(path: "fotos.json")

  private init() { datos = (try? JSONDecoder().decode(Guardado.self, from: Data(contentsOf: Self.fichero))) ?? Guardado() }

  func anotar(_ xs: [ArtistaTop]) {
    for x in xs { datos.artistas[claveNombre(x.name)] = Ficha(id: x.id, foto: x.images?.first?.url) }
    guardar()
  }

  /// La que ya se sabe, sin esperar.
  func artista(_ nombre: String) -> URL? { datos.artistas[claveNombre(nombre)]?.foto }

  func ficha(_ c: Cuentas, _ indice: Int) async -> Ficha? {
    let nombre = c.historial.artistas[indice], k = claveNombre(nombre)
    if let ya = datos.artistas[k], ya.vale { return ya }
    guard !Demo.activa else { return nil }
    if let t = buscando[k] { return await t.value }
    let t = Task { await buscar(nombre, k, cancion: c.cancion(de: indice)) }
    buscando[k] = t
    let f = await t.value
    buscando[k] = nil
    return f ?? datos.artistas[k]
  }

  /// Por una canción suya, que no falla, o por su nombre exacto. Nunca se pone la foto de otro.
  private func buscar(_ nombre: String, _ k: String, cancion: String?) async -> Ficha? {
    await turnos.entrar()
    defer { turnos.salir() }
    do {
      var hallado: ArtistaTop?
      if let cancion, let t = try? await Spotify.cancion(cancion), let id = t.artists?.first(where: { claveNombre($0.name) == k })?.id {
        hallado = try await Spotify.artista(id)
      }
      if hallado == nil { hallado = try await Spotify.buscarArtista(nombre).first { claveNombre($0.name) == k } }
      let f = Ficha(id: hallado?.id, foto: hallado?.images?.first?.url)
      datos.artistas[k] = f
      guardar()
      return f
    } catch {
      // Sin conexión o con la cuota agotada: no se apunta nada y se prueba la próxima vez.
      return nil
    }
  }

  func imagen(_ url: URL?) async -> UIImage? { await Imagenes.traer(url, lado: 640) }

  /// La foto de un artista ya descargada, para pintarla en un cartel o en una escena 3D.
  func retrato(_ c: Cuentas, _ indice: Int) async -> UIImage? { await imagen(await ficha(c, indice)?.foto) }

  func portadaSabida(_ id: String) -> URL? { datos.portadas[id] }

  /// Si hay que preguntar por ella: ni se sabe ya, ni se miró hace menos de una semana y no tenía.
  func faltaPortada(_ id: String) -> Bool {
    datos.portadas[id] == nil && id.count == 22 && !Demo.activa && (datos.sinPortada?[id] ?? .distantPast) < .now - 7 * 86_400
  }

  /// oEmbed no pide sesión ni gasta la cuota de la Web API. Aun así, de cuatro en cuatro y cada una una sola vez.
  func portada(_ id: String) async -> URL? {
    if let ya = datos.portadas[id] { return ya }
    guard faltaPortada(id) else { return nil }
    if let t = pidiendo[id] { return await t.value }
    let t = Task { await pedirPortada(id) }
    pidiendo[id] = t
    let foto = await t.value
    pidiendo[id] = nil
    return foto
  }

  private func pedirPortada(_ id: String) async -> URL? {
    await turnosPortadas.entrar()
    defer { turnosPortadas.salir() }
    guard frenadas < .now, let url = URL(string: "https://open.spotify.com/oembed?url=spotify:track:\(id)"),
      let (d, r) = try? await URLSession.shared.data(from: url), let r = r as? HTTPURLResponse
    else { return nil }
    struct Respuesta: Decodable { let thumbnail_url: URL? }
    switch r.statusCode {
    case 200:
      // Lo que no se entiende (la página de entrada de una wifi, por ejemplo) no quiere decir que no tenga portada.
      guard let x = try? JSONDecoder().decode(Respuesta.self, from: d) else { return nil }
      apuntar(id, x.thumbnail_url)
      return x.thumbnail_url
    case 400, 404: apuntar(id, nil)
    case 429: frenadas = .now + (r.value(forHTTPHeaderField: "Retry-After").flatMap(Double.init) ?? 60)
    default: break
    }
    return nil
  }

  private func apuntar(_ id: String, _ portada: URL?) {
    datos.portadas[id] = portada
    var sin = datos.sinPortada ?? [:]
    sin[id] = portada == nil ? Date.now : nil
    datos.sinPortada = sin
    guardar()
  }

  private func guardar() {
    guardando?.cancel()
    guardando = Task {
      try? await Task.sleep(for: .seconds(1))
      if !Task.isCancelled { try? JSONEncoder().encode(datos).write(to: Self.fichero, options: .atomic) }
    }
  }

  func borrar() {
    guardando?.cancel()
    datos = Guardado()
    try? FileManager.default.removeItem(at: Self.fichero)
    Imagenes.borrar()
  }
}

/// Deja pasar a unos cuantos a la vez; los demás esperan en fila.
@MainActor
final class Turnos {
  private var libres: Int
  private var fila: [CheckedContinuation<Void, Never>] = []

  init(_ n: Int) { libres = n }

  func entrar() async {
    if libres > 0 { libres -= 1; return }
    await withCheckedContinuation { fila.append($0) }
  }

  func salir() { if fila.isEmpty { libres += 1 } else { fila.removeFirst().resume() } }
}
