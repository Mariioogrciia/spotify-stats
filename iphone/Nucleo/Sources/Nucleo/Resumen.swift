import Foundation

/// Un trozo del historial, contado hasta hoy.
public enum Periodo: Sendable, Hashable {
  case hoy, semana, mes, esteAnio, unMes(Int), anio(Int), todo

  /// Los días que abarca (desde 1970), o `nil` si es todo.
  public func dias(hoy: Momento) -> ClosedRange<Int>? {
    switch self {
    case .hoy: hoy.dia...hoy.dia
    case .semana: (hoy.dia - hoy.semana)...hoy.dia
    case .mes: diaCivil(hoy.anio, hoy.mes + 1, 1)...hoy.dia
    case .esteAnio: Periodo.anio(hoy.anio).dias(hoy: hoy)
    case .unMes(let k): diaCivil(k / 12, k % 12 + 1, 1)...(diaCivil((k + 1) / 12, (k + 1) % 12 + 1, 1) - 1)
    case .anio(let a): diaCivil(a, 1, 1)...diaCivil(a, 12, 31)
    case .todo: nil
    }
  }
}

/// Un artista o una canción (su posición en el historial) con lo que ha sonado.
public struct Puesto: Sendable, Hashable, Identifiable {
  public let indice: Int, ms: Int, veces: Int
  public var id: Int { indice }
  public var minutos: Int { ms.minutos }
}

public struct Racha: Sendable, Hashable { public let dias: Int, desde: Int, hasta: Int }

/// Las cifras de un periodo (igual que `resumir` en src/history.ts).
public struct Resumen: Sendable {
  public enum Unidad: Sendable { case anio, mes }
  public struct Tramo: Sendable, Identifiable {
    /// El año, o año × 12 + mes.
    public let clave: Int, ms: Int
    public var id: Int { clave }
  }

  public var ms = 0, sinNombreMs = 0
  public var entradas = 0, reproducciones = 0, saltadas = 0
  public var unidad = Unidad.mes, tramos: [Tramo] = []
  /// Todos los que han sonado: artistas por minutos, canciones por veces.
  public var todosLosArtistas: [Puesto] = [], todasLasCanciones: [Puesto] = []
  /// Artistas con al menos una reproducción.
  public var artistas = 0
  /// ms por [día de la semana, lunes = 0][hora].
  public var calor = [[Int]](repeating: [Int](repeating: 0, count: 24), count: 7)
  /// ms de cada día con música.
  public var porDia: [Int: Int] = [:]
  public var racha: Racha?
  public var diaRecord: (dia: Int, ms: Int)?
  public var maraton: (ms: Int, dia: Int, canciones: Int)?
  public var bucle: (cancion: Int, veces: Int, dia: Int)?
  public var primera: (cancion: Int, cuando: Date)?
  /// Segundos entre el principio de la primera escucha y el final de la última.
  public var abarca = 0.0

  public var canciones: Int { todasLasCanciones.count }
  public var minutos: Int { ms.minutos }
  /// La hora del día en la que más música pones.
  public var horaPunta: Int? {
    ms == 0 ? nil : (0..<24).max { a, b in calor.reduce(0) { $0 + $1[a] } < calor.reduce(0) { $0 + $1[b] } }
  }
}

extension Int {
  /// De milisegundos a minutos, redondeando.
  public var minutos: Int { Int((Double(self) / 60_000).rounded()) }
}

extension Historial {
  public func resumen(_ periodo: Periodo = .todo, hoy: Momento = Reloj.hoy()) -> Resumen {
    resumen(dias: periodo.dias(hoy: hoy))
  }

  func resumen(dias: ClosedRange<Int>?) -> Resumen {
    var r = Resumen()
    // Las escuchas van en orden, así que las de unos días concretos están juntas.
    let tramo: Range<Int> =
      if let dias {
        escuchas.primero { $0.cuando.dia >= dias.lowerBound }..<escuchas.primero { $0.cuando.dia > dias.upperBound }
      } else { escuchas.indices }

    var msA = [Int](repeating: 0, count: artistas.count), vecesA = msA
    var msC = [Int](repeating: 0, count: canciones.count), vecesC = msC
    var porMes: [Int: Int] = [:]
    var conMusica: [Int] = []
    // Van en orden: lo de cada día y lo de cada mes se apunta de una vez, al cambiar.
    var dia = 0, msDia = 0, mes = 0, msMes = 0
    if let e = tramo.first.map({ escuchas[$0].cuando }) { (dia, mes) = (e.dia, e.claveMes) }

    for i in tramo {
      let e = escuchas[i], c = canciones[e.cancion]
      r.ms += e.ms
      msC[e.cancion] += e.ms
      r.calor[e.cuando.semana][e.cuando.hora] += e.ms
      if e.cuando.dia != dia {
        r.porDia[dia, default: 0] += msDia
        (dia, msDia) = (e.cuando.dia, 0)
        if e.cuando.claveMes != mes {
          porMes[mes, default: 0] += msMes
          (mes, msMes) = (e.cuando.claveMes, 0)
        }
      }
      msDia += e.ms
      msMes += e.ms
      // Los que colaboran suman lo mismo que el principal.
      msA[c.artista] += e.ms
      for b in c.colaboran { msA[b] += e.ms }
      if e.ms >= umbral {
        r.reproducciones += 1
        vecesC[e.cancion] += 1
        vecesA[c.artista] += 1
        for b in c.colaboran { vecesA[b] += 1 }
        if r.primera == nil { r.primera = (e.cancion, e.empieza) }
        if conMusica.last != e.cuando.dia { conMusica.append(e.cuando.dia) }
      } else {
        r.saltadas += 1
      }
    }
    if !tramo.isEmpty {
      r.porDia[dia, default: 0] += msDia
      porMes[mes, default: 0] += msMes
    }
    r.entradas = tramo.count
    if let a = tramo.first, let b = tramo.last {
      r.abarca = Double(escuchas[b].fin - escuchas[a].fin) + Double(escuchas[a].ms) / 1000
    }

    for x in sinNombre where dias?.contains(x.cuando.dia) ?? true {
      r.sinNombreMs += x.ms
      r.calor[x.cuando.semana][x.cuando.hora] += x.ms
      r.porDia[x.cuando.dia, default: 0] += x.ms
      porMes[x.cuando.claveMes, default: 0] += x.ms
    }
    r.ms += r.sinNombreMs

    // Por año si hay al menos tres; si no, por mes. Sin huecos entre medias.
    let porAnio = Dictionary(porMes.map { ($0.key / 12, $0.value) }, uniquingKeysWith: +)
    r.unidad = dias == nil && porAnio.count >= 3 ? .anio : .mes
    let deUnidad = r.unidad == .anio ? porAnio : porMes
    if let lo = deUnidad.keys.min(), let hi = deUnidad.keys.max() {
      r.tramos = (lo...hi).map { .init(clave: $0, ms: deUnidad[$0] ?? 0) }
    }

    r.todosLosArtistas = msA.indices.filter { msA[$0] > 0 }
      .map { Puesto(indice: $0, ms: msA[$0], veces: vecesA[$0]) }
      .sorted { ($1.ms, $0.indice) < ($0.ms, $1.indice) }
    r.todasLasCanciones = msC.indices.filter { vecesC[$0] > 0 }
      .map { Puesto(indice: $0, ms: msC[$0], veces: vecesC[$0]) }
      .sorted { ($1.veces, $1.ms, $0.indice) < ($0.veces, $0.ms, $1.indice) }
    r.artistas = vecesA.count(where: { $0 > 0 })

    var inicio = 0
    for k in conMusica.indices {
      if k > 0, conMusica[k] != conMusica[k - 1] + 1 { inicio = k }
      if k - inicio + 1 > (r.racha?.dias ?? 0) {
        r.racha = Racha(dias: k - inicio + 1, desde: conMusica[inicio], hasta: conMusica[k])
      }
    }
    r.diaRecord = r.porDia.max { ($0.value, $1.key) < ($1.value, $0.key) }.map { ($0.key, $0.value) }
    sesiones(tramo, en: &r)
    return r
  }

  /// La sesión más larga (se corta tras más de 30 min sin música) y la canción puesta más veces seguidas.
  private func sesiones(_ tramo: Range<Int>, en r: inout Resumen) {
    var ini = 0, n = 0, finAntes: Int?, seguidas = 0
    for i in tramo {
      let e = escuchas[i], fin = e.fin * 1000, empieza = fin - e.ms
      if finAntes.map({ empieza - $0 > 30 * 60_000 }) ?? true { (ini, n) = (empieza, 0) }
      n += 1
      let hasta = max(finAntes ?? fin, fin)
      finAntes = hasta
      if hasta - ini > (r.maraton?.ms ?? -1) { r.maraton = (hasta - ini, e.cuando.dia, n) }
      guard e.ms >= umbral else { seguidas = 0; continue }
      let sigue = i > tramo.lowerBound && escuchas[i - 1].cancion == e.cancion && escuchas[i - 1].ms >= umbral
      seguidas = sigue ? seguidas + 1 : 1
      if seguidas >= 2, seguidas > (r.bucle?.veces ?? 0) { r.bucle = (e.cancion, seguidas, e.cuando.dia) }
    }
  }
}

extension [Escucha] {
  /// La primera posición que cumple `p`, sabiendo que a partir de ella la cumplen todas.
  func primero(_ p: (Escucha) -> Bool) -> Int {
    var lo = 0, hi = count
    while lo < hi {
      let m = (lo + hi) / 2
      if p(self[m]) { hi = m } else { lo = m + 1 }
    }
    return lo
  }
}
