import Foundation

/// Un Wrapped: el de un mes (año × 12 + mes) o el de un año.
public enum Repaso: Sendable, Hashable, Codable, Identifiable {
  case mes(Int), anio(Int)

  public var id: Self { self }

  public var periodo: Periodo {
    switch self {
    case .mes(let k): .unMes(k)
    case .anio(let a): .anio(a)
    }
  }

  public var anterior: Repaso {
    switch self {
    case .mes(let k): .mes(k - 1)
    case .anio(let a): .anio(a - 1)
    }
  }

  /// Para ordenarlos: el año va detrás de su diciembre.
  private var orden: Int {
    switch self {
    case .mes(let k): k * 2
    case .anio(let a): (a * 12 + 11) * 2 + 1
    }
  }

  /// Del más reciente al más antiguo.
  static func reciente(_ a: Repaso, _ b: Repaso) -> Bool { a.orden > b.orden }

  public static let mesDelAnual = 11
}

extension Historial {
  /// Los que ya se pueden abrir. El de un mes sale el día 1 del siguiente; el del año, el 1 de diciembre.
  public func repasos(hoy: Momento) -> [Repaso] {
    let conMusica = Set(escuchas.lazy.filter { $0.ms >= umbral }.map(\.cuando.claveMes))
    let meses = conMusica.filter { $0 < hoy.claveMes }.map(Repaso.mes)
    let anios = Set(conMusica.map { $0 / 12 })
      .filter { $0 < hoy.anio || ($0 == hoy.anio && hoy.mes >= Repaso.mesDelAnual) }.map(Repaso.anio)
    return (meses + anios).sorted(by: Repaso.reciente)
  }

  /// Los artistas que sonaron por primera vez en ese periodo, por minutos. Vacío si es con lo que empieza el historial.
  public func novedades(_ repaso: Repaso, hoy: Momento) -> [Puesto] {
    guard let dias = repaso.periodo.dias(hoy: hoy), let primera = escuchas.first, primera.cuando.dia < dias.lowerBound else { return [] }
    let corte = escuchas.primero { $0.cuando.dia >= dias.lowerBound }
    var conocidos = [Bool](repeating: false, count: artistas.count)
    for e in escuchas[..<corte] where e.ms >= umbral {
      for a in canciones[e.cancion].todos { conocidos[a] = true }
    }
    return resumen(dias: dias).todosLosArtistas.filter { $0.veces > 0 && !conocidos[$0.indice] }
  }
}
