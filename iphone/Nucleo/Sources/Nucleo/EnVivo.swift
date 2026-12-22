import Foundation

/// Lo que está sonando y Spotify aún no ha apuntado en tu historial, para sumarlo al momento.
public struct EnVivo: Sendable {
  private var id: String?, progreso = 0, duracion = 0
  /// Desde cuándo vale `progreso`; `nil` si está en pausa.
  private var desde: Date?
  /// Cuándo empezó la canción, y si el historial ya la trae entera aunque siga puesta (en pausa, por ejemplo).
  private var empezo = Date.distantPast, yaApuntada = false
  /// Canciones ya acabadas que aún no han llegado al historial.
  private var acabadas = 0, caduca = Date.distantPast

  /// Cuántos ms avanza sola sin noticias de Spotify. Si no contesta, no se sabe si sigue sonando: se para y espera.
  static let margen = 20_000

  public init() {}

  /// Los segundos hasta volver a mirar: cada cinco, y justo al acabar la canción. Con la música parada un rato, menos,
  /// que Spotify corta a quien pregunta demasiado.
  public static func espera(suena: Bool, queda: Int?, callado: Double) -> Double {
    guard suena else { return callado < 120 ? 5 : 15 }
    guard let queda else { return 5 }
    return queda > 0 ? min(5, max(1, Double(queda) / 1000 + 0.75)) : 2
  }

  /// Con cada mirada a Spotify. Devuelve si ha acabado una canción que cuenta.
  public mutating func mira(id nuevo: String?, suena: Bool, progreso p: Int, duracion d: Int, ahora: Date) -> Bool {
    let llevaba = lleva(ahora)
    // La misma otra vez desde el principio, tras llegar al final: está en bucle.
    let repite = nuevo == id && llevaba > duracion - 35_000 && p + 10_000 < llevaba
    var acaba = false
    if id != nil, nuevo != id || repite {
      acaba = llevaba >= umbral
      if acaba, !yaApuntada {
        acabadas = pendiente(ahora) + llevaba
        // Si Spotify no la apunta en cinco minutos, no se cuenta: mejor quedarse corto que inventar.
        caduca = ahora + 300
      }
      id = nil
    }
    // Lo que ya estaba en pausa al abrir la app puede ser de ayer: no cuenta hasta que suene.
    if let nuevo, suena || nuevo == id {
      if id == nil { (empezo, yaApuntada) = (ahora - Double(p) / 1000, false) }
      (id, progreso, duracion, desde) = (nuevo, p, d, suena ? ahora : nil)
    }
    return acaba
  }

  /// El historial ya trae lo último: deja de contarse aparte.
  public mutating func apuntadas() { acabadas = 0 }

  /// Si entre lo último de Spotify ya está la canción de ahora, tampoco se cuenta aquí. En bucle, la vez anterior acaba
  /// justo cuando empieza esta: por eso los 20 segundos.
  public mutating func revisar(_ ultimas: [Apunte]) {
    let desde = (empezo.timeIntervalSince1970 + 20) * 1000
    if let id, ultimas.contains(where: { $0.id == id && $0.f > desde }) { yaApuntada = true }
  }

  public func pendiente(_ ahora: Date) -> Int { ahora < caduca ? acabadas : 0 }

  /// Los ms que hay que sumar a lo del historial.
  public func ms(_ ahora: Date) -> Int { pendiente(ahora) + actual(ahora) }

  private func actual(_ ahora: Date) -> Int { yaApuntada ? 0 : lleva(ahora, tope: Self.margen) }

  /// Por dónde va la canción de ahora.
  private func lleva(_ ahora: Date, tope: Int = .max) -> Int {
    guard id != nil else { return 0 }
    return min(duracion, progreso + (desde.map { min(tope, max(0, Int(ahora.timeIntervalSince($0) * 1000))) } ?? 0))
  }
}
