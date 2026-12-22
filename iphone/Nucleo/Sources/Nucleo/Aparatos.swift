import Foundation

/// En qué tipo de aparato sonó. Los números son los que guarda la web (`APARATOS` en src/history.ts).
public enum Aparato: Int, Sendable, Hashable, Identifiable {
  case iphone = 1, ipad, android, tabletaAndroid, windows, mac, linux, navegador, altavoz, tele, consola, coche, reloj, otro
  public var id: Int { rawValue }
}

/// Lo que ha sonado en cada aparato durante un periodo.
public struct Aparatos: Sendable {
  public struct Uso: Sendable, Identifiable {
    public let aparato: Aparato, ms: Int, veces: Int
    /// Lo que más suena en él.
    public let artista: Int, cancion: Int
    /// La hora del día en la que más se usa.
    public let hora: Int
    /// El primer y el último día (desde 1970).
    public let primero: Int, ultimo: Int
    /// ms de cada año.
    public let porAnio: [Int: Int]
    public var id: Aparato { aparato }
  }

  /// De más a menos minutos.
  public let usos: [Uso]
  /// Los ms de los que se sabe el aparato.
  public let ms: Int
  /// Los años del primero al último, sin huecos.
  public let anios: [Int]

  public func parte(_ u: Uso) -> Double { Double(u.ms) / Double(max(1, ms)) }

  /// La parte de `u` en un año, o `nil` si de ese año no se sabe nada.
  public func parte(_ u: Uso, en anio: Int) -> Double? {
    let total = usos.reduce(0) { $0 + ($1.porAnio[anio] ?? 0) }
    return total == 0 ? nil : Double(u.porAnio[anio] ?? 0) / Double(total)
  }
}

extension Historial {
  /// `nil` si de ese periodo no se sabe el aparato: solo lo dice el zip de Spotify, no lo que se apunta después.
  public func aparatos(_ periodo: Periodo = .todo, hoy: Momento = Reloj.hoy()) -> Aparatos? {
    struct Cuenta {
      var ms = 0, veces = 0, horas = [Int](repeating: 0, count: 24), porAnio: [Int: Int] = [:]
      var artistas: [Int: Int] = [:], canciones: [Int: Int] = [:]
      var primero = 0, ultimo = 0
    }
    let dias = periodo.dias(hoy: hoy)
    var de: [Aparato: Cuenta] = [:]
    for e in escuchas {
      guard let a = e.aparato, dias?.contains(e.cuando.dia) ?? true else { continue }
      var x = de.removeValue(forKey: a) ?? Cuenta(primero: e.cuando.dia)
      x.ms += e.ms
      x.horas[e.cuando.hora] += e.ms
      x.porAnio[e.cuando.anio, default: 0] += e.ms
      x.artistas[canciones[e.cancion].artista, default: 0] += e.ms
      x.canciones[e.cancion, default: 0] += e.ms
      if e.ms >= umbral { x.veces += 1 }
      x.ultimo = e.cuando.dia
      de[a] = x
    }
    /// El que más tiene; si empatan, el primero.
    func mayor(_ xs: [Int: Int]) -> Int { xs.max { ($0.value, $1.key) < ($1.value, $0.key) }?.key ?? 0 }
    let usos = de.filter { $0.value.ms > 0 }.map { a, x in
      Aparatos.Uso(
        aparato: a, ms: x.ms, veces: x.veces, artista: mayor(x.artistas), cancion: mayor(x.canciones),
        hora: x.horas.indices.max { x.horas[$0] < x.horas[$1] } ?? 0, primero: x.primero, ultimo: x.ultimo, porAnio: x.porAnio)
    }
    .sorted { ($1.ms, $0.aparato.rawValue) < ($0.ms, $1.aparato.rawValue) }
    guard !usos.isEmpty else { return nil }
    let anios = usos.flatMap(\.porAnio.keys)
    return Aparatos(usos: usos, ms: usos.reduce(0) { $0 + $1.ms }, anios: Array((anios.min() ?? 0)...(anios.max() ?? 0)))
  }
}
