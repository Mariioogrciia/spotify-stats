import Foundation

extension Repaso {
  /// El mismo, un año antes y un año después.
  public var haceUnAnio: Repaso { mover(-1) }
  public var dentroDeUnAnio: Repaso { mover(1) }

  private func mover(_ anios: Int) -> Repaso {
    switch self {
    case .mes(let k): .mes(k + 12 * anios)
    case .anio(let a): .anio(a + anios)
    }
  }

  public var esMes: Bool { if case .mes = self { true } else { false } }
}

/// Un asalto entre dos meses o dos años.
public struct Ronda: Sendable, Hashable, Identifiable {
  public enum Que: CaseIterable, Sendable { case minutos, reproducciones, artistas, canciones, nuevos, diaAlto, racha }
  public enum Gana: Sendable { case primero, segundo, nadie }

  public let que: Que, a: Int, b: Int
  public var id: Que { que }
  public var gana: Gana { a == b ? .nadie : a > b ? .primero : .segundo }
}

extension Historial {
  public func batalla(_ x: Repaso, _ y: Repaso, hoy: Momento) -> [Ronda] {
    func valores(_ z: Repaso) -> (Ronda.Que) -> Int {
      let r = resumen(z.periodo, hoy: hoy), nuevos = novedades(z, hoy: hoy).count
      return { que in
        switch que {
        case .minutos: r.minutos
        case .reproducciones: r.reproducciones
        case .artistas: r.artistas
        case .canciones: r.canciones
        case .nuevos: nuevos
        case .diaAlto: (r.diaRecord?.ms ?? 0).minutos
        case .racha: r.racha?.dias ?? 0
        }
      }
    }
    let a = valores(x), b = valores(y)
    return Ronda.Que.allCases.map { Ronda(que: $0, a: a($0), b: b($0)) }
  }
}

/// De cuándo es tu música: la edad que tendrías si estas canciones hubieran salido cuando tenías 18.
public struct EdadMusical: Sendable, Hashable {
  public struct Decada: Sendable, Hashable, Identifiable {
    public let desde: Int, parte: Double
    public var id: Int { desde }
  }

  /// El año del medio: la mitad de lo que pones es de antes y la otra mitad, de después.
  public let anio: Int, edad: Int
  /// De la más nueva a la más antigua, sin las vacías.
  public let decadas: [Decada]

  public init?(_ xs: [(anio: Int, veces: Int)], hoy: Int) {
    let buenas = xs.filter { $0.anio > 1900 && $0.anio <= hoy && $0.veces > 0 }.sorted { $0.anio < $1.anio }
    let total = buenas.reduce(0) { $0 + $1.veces }
    // Con menos de cinco canciones, una sola movería el resultado.
    guard buenas.count >= 5 else { return nil }
    var van = 0, medio = hoy
    for x in buenas {
      van += x.veces
      if van * 2 >= total { medio = x.anio; break }
    }
    (anio, edad) = (medio, hoy - medio + 18)
    var suma: [Int: Int] = [:]
    for x in buenas { suma[x.anio / 10 * 10, default: 0] += x.veces }
    decadas = suma.map { Decada(desde: $0.key, parte: Double($0.value) / Double(total)) }.sorted { $0.desde > $1.desde }
  }
}
