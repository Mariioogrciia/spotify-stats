import Foundation

/// Una meta que sale de todo tu historial. `hecho`: lo que llevas, de 0 a 1.
public struct Logro: Sendable, Hashable, Identifiable {
  public let simbolo: String, titulo: String, meta: String, hecho: Double, llevas: String
  public var id: String { titulo }
  public var conseguido: Bool { hecho >= 1 }
}

/// Días seguidos con música hasta hoy (o hasta ayer, si hoy aún no has puesto nada: sigue viva).
public struct RachaActual: Sendable, Hashable, Codable {
  public let dias: Int, hoy: Bool, mejor: Int

  public init(dias: Int, hoy: Bool, mejor: Int) { (self.dias, self.hoy, self.mejor) = (dias, hoy, mejor) }
}

extension Resumen {
  public func rachaActual(hoy: Int) -> RachaActual {
    func suena(_ d: Int) -> Bool { (porDia[d] ?? 0) > 0 }
    var d = suena(hoy) ? hoy : hoy - 1, dias = 0
    while suena(d) { dias += 1; d -= 1 }
    return RachaActual(dias: dias, hoy: suena(hoy), mejor: max(dias, mejorRacha))
  }

  private var mejorRacha: Int { racha?.dias ?? 0 }

  /// Solo tiene sentido con el resumen de todo el historial (igual que src/logros.ts).
  public var logros: [Logro] {
    func parte(_ v: Double, _ de: Double) -> Double { max(0, min(1, v / de)) }
    func n(_ x: Double) -> String { Int(x.rounded()).formatted(.number.locale(Locale(identifier: "es_ES"))) }
    func pct(_ x: Double) -> String { "\(Int((x * 100).rounded())) %" }
    func franja(_ horas: Range<Int>) -> Double {
      let total = calor.joined().reduce(0, +)
      return total == 0 ? 0 : Double(calor.reduce(0) { $0 + $1[horas].reduce(0, +) }) / Double(total)
    }
    let horas = Double(ms) / 3_600_000, noche = franja(0..<5), manana = franja(6..<9)
    let racha = Double(mejorRacha), himno = Double(todasLasCanciones.first?.veces ?? 0)
    let maratonH = Double(maraton?.ms ?? 0) / 3_600_000, bucles = Double(bucle?.veces ?? 0)
    let saltas = entradas == 0 ? 1 : Double(saltadas) / Double(entradas)
    let anios = abarca / (365.25 * 86_400)
    let a = Double(artistas), c = Double(canciones)
    return [
      Logro(simbolo: "clock.fill", titulo: "Mil horas", meta: "1000 horas de música.", hecho: parte(horas, 1000), llevas: "\(n(horas)) de 1000 horas"),
      Logro(simbolo: "flame.fill", titulo: "Un mes sin fallar", meta: "Música 30 días seguidos.", hecho: parte(racha, 30), llevas: "Tu mejor racha: \(n(racha)) de 30 días"),
      Logro(simbolo: "flame.circle.fill", titulo: "Cien días seguidos", meta: "Música 100 días seguidos.", hecho: parte(racha, 100), llevas: "Tu mejor racha: \(n(racha)) de 100 días"),
      Logro(simbolo: "safari.fill", titulo: "Explorador", meta: "500 artistas distintos.", hecho: parte(a, 500), llevas: "\(n(a)) de 500 artistas"),
      Logro(simbolo: "music.note.list", titulo: "Mil canciones", meta: "1000 canciones distintas.", hecho: parte(c, 1000), llevas: "\(n(c)) de 1000 canciones"),
      Logro(simbolo: "heart.fill", titulo: "Tu himno", meta: "Una canción puesta 500 veces.", hecho: parte(himno, 500), llevas: "La que más: \(n(himno)) \(himno == 1 ? "vez" : "veces")"),
      Logro(simbolo: "figure.run", titulo: "Maratón", meta: "Cuatro horas seguidas de música.", hecho: parte(maratonH, 4), llevas: "La más larga: \(n(maratonH * 60)) min"),
      Logro(simbolo: "repeat", titulo: "En bucle", meta: "La misma canción 10 veces seguidas.", hecho: parte(bucles, 10), llevas: "Tu récord: \(n(bucles)) \(bucles == 1 ? "vez" : "veces")"),
      Logro(simbolo: "moon.stars.fill", titulo: "Búho", meta: "El 10 % de tu música, de 0:00 a 5:00.", hecho: parte(noche, 0.1), llevas: "Llevas el \(pct(noche))"),
      Logro(simbolo: "sunrise.fill", titulo: "Madrugador", meta: "El 10 % de tu música, de 6:00 a 9:00.", hecho: parte(manana, 0.1), llevas: "Llevas el \(pct(manana))"),
      Logro(simbolo: "checkmark.seal.fill", titulo: "Sin prisa", meta: "Saltar menos del 10 % de lo que suena.", hecho: saltas < 0.1 ? 1 : parte(0.1, saltas), llevas: "Saltas el \(pct(saltas))"),
      Logro(simbolo: "crown.fill", titulo: "Veterano", meta: "Cinco años de historial.", hecho: parte(anios, 5), llevas: anios >= 1 ? "\(Int(anios)) \(Int(anios) == 1 ? "año" : "años") de 5" : "Menos de un año de 5"),
    ]
  }
}
