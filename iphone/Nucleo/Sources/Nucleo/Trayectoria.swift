import Foundation

/// Un mes (año × 12 + mes) de un artista o una canción.
public struct MesContigo: Sendable, Hashable, Identifiable {
  public let clave: Int, ms: Int, veces: Int
  public var id: Int { clave }
}

/// Lo que ha sonado una canción contigo.
public struct FichaCancion: Sendable {
  public let cancion: Int, ms: Int, veces: Int, puesto: Int
  public let primera: Date, ultima: Date
  /// El día que más la pusiste.
  public let mejorDia: (dia: Int, veces: Int)
  /// Del mes en que la descubriste al último de tu historial.
  public let meses: [MesContigo]
}

/// Cómo se fueron adelantando los artistas de un periodo, paso a paso.
public struct Carrera: Sendable {
  /// Los que acaban arriba, por orden de llegada.
  public let artistas: [Int]
  /// ms que lleva cada uno (mismo orden que `artistas`) al acabar cada paso.
  public let pasos: [[Int]]
  /// El último día de cada paso.
  public let dias: [Int]

  /// En cuántos pasos fue primero cada uno.
  public var pasosDelante: [Int] {
    var n = [Int](repeating: 0, count: artistas.count)
    for p in pasos {
      if let maximo = p.max(), maximo > 0, let k = p.firstIndex(of: maximo) { n[k] += 1 }
    }
    return n
  }
}

/// Las costumbres que pueden definir un mes o un año. Todas van de 0 a 1.
public enum Rasgo: CaseIterable, Sendable, Hashable { case buho, madrugador, finde, fiel, bucle, explorador, impaciente }

/// La costumbre en la que un periodo se sale más de lo normal en ti.
public struct Caracter: Sendable, Hashable { public let rasgo: Rasgo, valor: Double, normal: Double }

extension Resumen {
  public func valor(_ r: Rasgo) -> Double {
    func parte(_ a: Int, _ b: Int) -> Double { b == 0 ? 0 : Double(a) / Double(b) }
    func horas(_ hs: [Int]) -> Double { parte(calor.reduce(0) { s, dia in s + hs.reduce(0) { $0 + dia[$1] } }, ms) }
    switch r {
    case .buho: return horas([22, 23, 0, 1, 2, 3, 4])
    case .madrugador: return horas([5, 6, 7, 8])
    case .finde: return parte(calor[5].reduce(0, +) + calor[6].reduce(0, +), ms)
    case .fiel: return parte(todosLosArtistas.first?.ms ?? 0, ms)
    case .bucle: return parte(todasLasCanciones.prefix(5).reduce(0) { $0 + $1.veces }, reproducciones)
    case .explorador: return min(1, parte(artistas, reproducciones))
    case .impaciente: return parte(saltadas, entradas)
    }
  }
}

extension Historial {
  /// `entre`: el puesto de cada una en todo el historial, si ya está contado.
  public func ficha(deCancion c: Int, entre: [Puesto]? = nil) -> FichaCancion? {
    let todas = entre ?? resumen().todasLasCanciones
    guard let yo = todas.first(where: { $0.indice == c }), let hi = escuchas.last?.cuando.claveMes else { return nil }
    var ms: [Int: Int] = [:], veces: [Int: Int] = [:], porDia: [Int: Int] = [:]
    var primera: Date?, ultima: Date?, lo = hi
    for e in escuchas where e.cancion == c {
      ms[e.cuando.claveMes, default: 0] += e.ms
      guard e.ms >= umbral else { continue }
      veces[e.cuando.claveMes, default: 0] += 1
      porDia[e.cuando.dia, default: 0] += 1
      if primera == nil { (primera, lo) = (e.empieza, e.cuando.claveMes) }
      ultima = e.empieza
    }
    guard let primera, let ultima, let mejor = porDia.max(by: { ($0.value, $1.key) < ($1.value, $0.key) }) else { return nil }
    return FichaCancion(
      cancion: c, ms: yo.ms, veces: yo.veces, puesto: todas.count(where: { $0.veces > yo.veces }) + 1, primera: primera, ultima: ultima,
      mejorDia: (mejor.key, mejor.value), meses: (lo...hi).map { .init(clave: $0, ms: ms[$0] ?? 0, veces: veces[$0] ?? 0) })
  }

  /// La carrera de los `cuantos` primeros: un paso por día o, si el periodo es largo, por semana.
  public func carrera(_ dias: ClosedRange<Int>, cuantos: Int = 5) -> Carrera {
    let artistas = resumen(dias: dias).todosLosArtistas.prefix(cuantos).map(\.indice)
    let salto = dias.count > 62 ? 7 : 1, sitio = Dictionary(uniqueKeysWithValues: artistas.enumerated().map { ($1, $0) })
    var lleva = [Int](repeating: 0, count: artistas.count), pasos: [[Int]] = [], finales: [Int] = []
    var i = escuchas.primero { $0.cuando.dia >= dias.lowerBound }, hasta = dias.lowerBound + salto - 1
    while true {
      let fin = min(hasta, dias.upperBound)
      while i < escuchas.count, escuchas[i].cuando.dia <= fin {
        let e = escuchas[i]
        for a in canciones[e.cancion].todos { if let k = sitio[a] { lleva[k] += e.ms } }
        i += 1
      }
      pasos.append(lleva)
      finales.append(fin)
      if fin == dias.upperBound { break }
      hasta += salto
    }
    return Carrera(artistas: artistas, pasos: pasos, dias: finales)
  }

  /// En qué se pasó ese periodo de lo normal en ti, si se nota: se compara con hasta doce anteriores (o posteriores) del mismo tipo.
  public func caracter(_ repaso: Repaso, hoy: Momento) -> Caracter? {
    guard let dias = repaso.periodo.dias(hoy: hoy) else { return nil }
    let r = resumen(dias: dias)
    guard r.reproducciones >= 20 else { return nil }
    let iguales = repasos(hoy: hoy).filter { otro in
      switch (otro, repaso) {
      case (.mes, .mes), (.anio, .anio): otro != repaso
      default: false
      }
    }
    let otros = iguales.prefix(12).compactMap { $0.periodo.dias(hoy: hoy).map { resumen(dias: $0) } }.filter { $0.reproducciones >= 20 }
    guard !otros.isEmpty else { return nil }
    return Rasgo.allCases.map { x in
      Caracter(rasgo: x, valor: r.valor(x), normal: otros.reduce(0) { $0 + $1.valor(x) } / Double(otros.count))
    }
    // Una diferencia de un punto o dos no es carácter: es ruido.
    .filter { $0.valor - $0.normal >= 0.04 }
    // Se suma un poco a los dos para que pasar del 1 % al 2 % no gane a todo.
    .max { ($0.valor + 0.06) / ($0.normal + 0.06) < ($1.valor + 0.06) / ($1.normal + 0.06) }
  }
}
