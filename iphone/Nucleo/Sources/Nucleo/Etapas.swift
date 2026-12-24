import Foundation

/// Una época de tu historial: del mes `desde` al `hasta` (año × 12 + mes), con el artista que mandó.
public struct Etapa: Sendable, Hashable, Identifiable {
  public let artista: Int, desde: Int
  public internal(set) var hasta: Int, ms = 0, totalMs = 0
  /// Su canción más puesta en esa época y cuántas veces.
  public internal(set) var cancion: Int?, veces = 0
  public var id: Int { desde }
}

/// Lo que ha sonado un artista contigo.
public struct Ficha: Sendable {
  public let artista: Int, ms: Int, veces: Int, puesto: Int
  public let primera: (cancion: Int, cuando: Date), ultima: (cancion: Int, cuando: Date)
  /// ms por mes (año × 12 + mes), de tu primer mes a tu último.
  public let meses: [MesContigo]
  public let canciones: [Puesto]
}

/// Lo que más pusiste tal día como hoy, en el año más reciente que lo tenga.
public struct TalDia: Sendable, Hashable { public let hace: Int, cancion: Int, veces: Int, ms: Int }

extension Historial {
  private static let mesesMinimos = 6
  /// Lo que «cuesta» cambiar de etapa: ganar un mes suelto no basta.
  private static let cambio = 0.8

  /// Parte tu historial en épocas con programación dinámica (igual que `etapas` en src/etapas.ts).
  public func etapas() -> [Etapa] {
    var porMes: [Int: [Int: Int]] = [:], msMes: [Int: Int] = [:]
    // Van en orden: se suma en una lista y, al acabar el mes, se pasa al diccionario, que es bastante más lento.
    var suyos = [Int](repeating: 0, count: artistas.count), vistos: [Int] = [], mes = 0, total = 0
    func cerrar() {
      guard total > 0 || !vistos.isEmpty else { return }
      msMes[mes, default: 0] += total
      for a in vistos {
        porMes[mes, default: [:]][a, default: 0] += suyos[a]
        suyos[a] = 0
      }
      vistos.removeAll(keepingCapacity: true)
      total = 0
    }
    func sumar(_ a: Int, _ ms: Int) {
      if suyos[a] == 0 { vistos.append(a) }
      suyos[a] += ms
    }
    for e in escuchas {
      if e.cuando.claveMes != mes {
        cerrar()
        mes = e.cuando.claveMes
      }
      total += e.ms
      sumar(canciones[e.cancion].artista, e.ms)
      for a in canciones[e.cancion].colaboran { sumar(a, e.ms) }
    }
    cerrar()
    guard porMes.count >= Self.mesesMinimos, let lo = porMes.keys.min(), let hi = porMes.keys.max() else { return [] }
    let n = hi - lo + 1, medio = Double(max(1, msMes.values.sorted()[msMes.count / 2]))
    // Solo pueden mandar los que han estado entre los tres primeros algún mes.
    let candidatos = Set(porMes.values.flatMap { de in
      de.sorted { ($1.value, $0.key) < ($0.value, $1.key) }.prefix(3).map(\.key)
    }).sorted()

    func primerMaximo(_ xs: [Double]) -> Int { xs.indices.reduce(0) { xs[$1] > xs[$0] ? $1 : $0 } }
    var suma = [Double](repeating: 0, count: candidatos.count), viene: [[Int]] = []
    for m in 0..<n {
      let de = porMes[lo + m] ?? [:], maximo = Double(de.values.max() ?? 0)
      let peso = min(1, Double(msMes[lo + m] ?? 0) / (medio / 2)), mejor = primerMaximo(suma)
      var nueva = suma, antes = Array(candidatos.indices)
      for j in candidatos.indices {
        if m > 0, suma[mejor] - Self.cambio > suma[j] { (antes[j], nueva[j]) = (mejor, suma[mejor] - Self.cambio) }
        if maximo > 0 { nueva[j] += peso * Double(de[candidatos[j]] ?? 0) / maximo }
      }
      suma = nueva
      viene.append(antes)
    }
    var quien = [Int](repeating: 0, count: n), j = primerMaximo(suma)
    for m in stride(from: n - 1, through: 0, by: -1) { quien[m] = candidatos[j]; j = viene[m][j] }

    var xs: [Etapa] = [], deMes: [Int] = []
    for m in 0..<n {
      if m == 0 || quien[m] != quien[m - 1] { xs.append(Etapa(artista: quien[m], desde: lo + m, hasta: lo + m)) }
      let k = xs.count - 1
      xs[k].hasta = lo + m
      xs[k].ms += porMes[lo + m]?[quien[m]] ?? 0
      xs[k].totalMs += msMes[lo + m] ?? 0
      deMes.append(k)
    }
    var puestas = [[Int: Int]](repeating: [:], count: xs.count)
    for e in escuchas where e.ms >= umbral {
      let k = deMes[e.cuando.claveMes - lo]
      let c = canciones[e.cancion], suyo = xs[k].artista
      if c.artista == suyo || c.colaboran.contains(suyo) { puestas[k][e.cancion, default: 0] += 1 }
    }
    for k in xs.indices {
      if let (c, v) = puestas[k].max(by: { ($0.value, $1.key) < ($1.value, $0.key) }) { (xs[k].cancion, xs[k].veces) = (c, v) }
    }
    return xs
  }

  /// `entre`: el puesto de cada uno en todo el historial, si ya está contado.
  public func ficha(de a: Int, entre: [Puesto]? = nil) -> Ficha? {
    let todos = entre ?? resumen().todosLosArtistas
    guard let k = todos.firstIndex(where: { $0.indice == a }) else { return nil }
    let yo = todos[k], minimo = yo.veces > 0 ? umbral : 0
    var suyas: [Int: (veces: Int, ms: Int)] = [:], porMes: [Int: Int] = [:], vecesMes: [Int: Int] = [:]
    var primera: (cancion: Int, cuando: Date)?, ultima: (cancion: Int, cuando: Date)?
    for e in escuchas where canciones[e.cancion].todos.contains(a) {
      suyas[e.cancion, default: (0, 0)].ms += e.ms
      if e.ms >= umbral {
        suyas[e.cancion, default: (0, 0)].veces += 1
        vecesMes[e.cuando.claveMes, default: 0] += 1
      }
      porMes[e.cuando.claveMes, default: 0] += e.ms
      if e.ms >= minimo {
        ultima = (e.cancion, e.empieza)
        if primera == nil { primera = ultima }
      }
    }
    guard let primera, let ultima, let lo = escuchas.first?.cuando.claveMes, let hi = escuchas.last?.cuando.claveMes else { return nil }
    return Ficha(
      artista: a, ms: yo.ms, veces: yo.veces, puesto: todos.count(where: { $0.ms > yo.ms }) + 1, primera: primera, ultima: ultima,
      meses: (lo...max(lo, hi)).map { .init(clave: $0, ms: porMes[$0] ?? 0, veces: vecesMes[$0] ?? 0) },
      canciones: suyas.filter { $0.value.veces > 0 }.map { Puesto(indice: $0.key, ms: $0.value.ms, veces: $0.value.veces) }
        .sorted { ($1.veces, $1.ms, $0.indice) < ($0.veces, $0.ms, $1.indice) })
  }

  public func talDiaComoHoy(_ hoy: Momento = Reloj.hoy()) -> TalDia? {
    let (_, mes, dia) = fechaCivil(hoy.dia)
    for y in anios where y < hoy.anio {
      let d = diaCivil(y, mes, dia)
      guard fechaCivil(d).dia == dia else { continue }  // un 29 de febrero que ese año no existe
      let r = resumen(dias: d...d)
      if let c = r.todasLasCanciones.first { return TalDia(hace: hoy.anio - y, cancion: c.indice, veces: c.veces, ms: r.ms - r.sinNombreMs) }
    }
    return nil
  }
}
