import Foundation

/// Un rato seguido de música. Se corta tras más de media hora sin nada, o a medianoche.
public struct Tanda: Sendable, Hashable, Identifiable {
  /// Las escuchas que la forman, por su posición en el historial.
  public let escuchas: Range<Int>
  /// De cuándo a cuándo (segundos desde 1970) y cuánta música.
  public let ini: Int, fin: Int, ms: Int
  public var id: Int { escuchas.lowerBound }
  public var empieza: Date { Date(timeIntervalSince1970: Double(ini)) }
  public var acaba: Date { Date(timeIntervalSince1970: Double(fin)) }
}

/// Una canción puesta una vez o varias seguidas.
public struct Puesta: Sendable, Hashable, Identifiable {
  public let cancion: Int, veces: Int
  /// Cuándo acabó la última vez.
  public let acaba: Date
  /// La posición en el historial de la más reciente.
  public let id: Int
}

/// Un día en el calendario: cuánta música y la canción que más rato sonó.
public struct DiaDeMusica: Sendable, Hashable, Identifiable {
  public let dia: Int, ms: Int, cancion: Int
  public var id: Int { dia }
}

/// Un artista o una canción que ponías mucho y ya no.
public struct Olvidado: Sendable, Hashable, Identifiable {
  public let indice: Int, ms: Int, veces: Int, ultima: Date
  /// Días que han pasado desde la última vez.
  public let hace: Int
  public var id: Int { indice }
}

/// Lo que se ha movido un puesto respecto a antes.
public enum Cambio: Sendable, Hashable {
  case sube(Int), baja(Int), igual, entra

  /// `antes`: el puesto que tenía, contando desde cero; `nil` si no estaba.
  public init(antes: Int?, ahora: Int) {
    guard let antes else { self = .entra; return }
    self = antes == ahora ? .igual : antes > ahora ? .sube(antes - ahora) : .baja(ahora - antes)
  }
}

/// Los puestos del periodo de antes, para saber qué sube y qué baja.
public struct Cambios: Sendable {
  private let artistas: [Int: Int], canciones: [Int: Int]

  init(_ antes: Resumen) {
    artistas = Dictionary(uniqueKeysWithValues: antes.todosLosArtistas.enumerated().map { ($1.indice, $0) })
    canciones = Dictionary(uniqueKeysWithValues: antes.todasLasCanciones.enumerated().map { ($1.indice, $0) })
  }

  public func artista(_ indice: Int, en puesto: Int) -> Cambio { Cambio(antes: artistas[indice], ahora: puesto) }
  public func cancion(_ indice: Int, en puesto: Int) -> Cambio { Cambio(antes: canciones[indice], ahora: puesto) }
}

extension Periodo {
  /// El periodo de justo antes, hasta el mismo punto: con el mes a medias, el mes pasado hasta el mismo día.
  public func anterior(hoy: Momento) -> ClosedRange<Int>? {
    let (_, _, d) = fechaCivil(hoy.dia)
    func mes(_ k: Int) -> ClosedRange<Int> { diaCivil(k / 12, k % 12 + 1, 1)...(diaCivil((k + 1) / 12, (k + 1) % 12 + 1, 1) - 1) }
    switch self {
    case .hoy: return (hoy.dia - 1)...(hoy.dia - 1)
    case .semana: return (hoy.dia - hoy.semana - 7)...(hoy.dia - 7)
    case .mes:
      let m = mes(hoy.claveMes - 1)
      return m.lowerBound...min(m.upperBound, m.lowerBound + d - 1)
    case .esteAnio:
      let m = mes(hoy.claveMes - 12)
      return diaCivil(hoy.anio - 1, 1, 1)...min(m.upperBound, m.lowerBound + d - 1)
    case .unMes(let k): return k == hoy.claveMes ? Periodo.mes.anterior(hoy: hoy) : mes(k - 1)
    case .anio(let a): return a == hoy.anio ? Periodo.esteAnio.anterior(hoy: hoy) : diaCivil(a - 1, 1, 1)...diaCivil(a - 1, 12, 31)
    case .todo: return nil
    }
  }
}

extension Historial {
  /// Los días con música, del más reciente al más antiguo.
  public var diasConMusica: [Int] {
    var xs: [Int] = []
    for e in escuchas.reversed() where xs.last != e.cuando.dia { xs.append(e.cuando.dia) }
    return xs
  }

  private func tramo(_ dias: ClosedRange<Int>) -> Range<Int> {
    escuchas.primero { $0.cuando.dia >= dias.lowerBound }..<escuchas.primero { $0.cuando.dia > dias.upperBound }
  }

  /// Los ratos de música de un día, del último al primero.
  public func tandas(_ dia: Int) -> [Tanda] {
    var xs: [Tanda] = [], desde = 0, ini = 0, fin = 0, ms = 0
    let suyas = tramo(dia...dia)
    func cerrar(_ hasta: Int) { if hasta > desde { xs.append(Tanda(escuchas: desde..<hasta, ini: ini, fin: fin, ms: ms)) } }
    desde = suyas.lowerBound
    for i in suyas {
      let e = escuchas[i], empieza = e.fin - e.ms / 1000
      if i == desde { (ini, fin, ms) = (empieza, e.fin, 0) } else if empieza - fin > 30 * 60 {
        cerrar(i)
        (desde, ini, fin, ms) = (i, empieza, e.fin, 0)
      }
      fin = max(fin, e.fin)
      ms += e.ms
    }
    cerrar(suyas.upperBound)
    return xs.reversed()
  }

  /// Lo que sonó en ese tramo, de lo último a lo primero, sin las saltadas. Las repetidas seguidas van juntas.
  public func puestas(_ tramo: Range<Int>, maximo: Int = .max) -> [Puesta] {
    var xs: [Puesta] = []
    for i in tramo.reversed() where escuchas[i].ms >= umbral {
      let e = escuchas[i]
      if let u = xs.last, u.cancion == e.cancion {
        xs[xs.count - 1] = Puesta(cancion: u.cancion, veces: u.veces + 1, acaba: u.acaba, id: u.id)
      } else {
        if xs.count == maximo { break }
        xs.append(Puesta(cancion: e.cancion, veces: 1, acaba: Date(timeIntervalSince1970: Double(e.fin)), id: i))
      }
    }
    return xs
  }

  /// Las últimas de todo el historial.
  public func ultimas(_ n: Int) -> [Puesta] { puestas(escuchas.indices, maximo: n) }

  /// Quién sonó un día, por minutos.
  public func artistas(delDia dia: Int) -> [Puesto] {
    var ms: [Int: Int] = [:], veces: [Int: Int] = [:]
    for e in escuchas[tramo(dia...dia)] {
      for a in canciones[e.cancion].todos {
        ms[a, default: 0] += e.ms
        if e.ms >= umbral { veces[a, default: 0] += 1 }
      }
    }
    return ms.filter { veces[$0.key] != nil }.map { Puesto(indice: $0.key, ms: $0.value, veces: veces[$0.key] ?? 0) }
      .sorted { ($1.ms, $0.indice) < ($0.ms, $1.indice) }
  }

  /// Cada día con música de un mes (año × 12 + mes).
  public func calendario(_ mes: Int) -> [Int: DiaDeMusica] {
    guard let dias = Periodo.unMes(mes).dias(hoy: Momento(anio: 0, mes: 0, hora: 0, semana: 0, dia: 0)) else { return [:] }
    var porDia: [Int: [Int: Int]] = [:]
    for e in escuchas[tramo(dias)] { porDia[e.cuando.dia, default: [:]][e.cancion, default: 0] += e.ms }
    return Dictionary(uniqueKeysWithValues: porDia.compactMap { dia, suyas in
      suyas.max { ($0.value, $1.key) < ($1.value, $0.key) }
        .map { (dia, DiaDeMusica(dia: dia, ms: suyas.values.reduce(0, +), cancion: $0.key)) }
    })
  }

  /// Los que ponías mucho y llevan tres meses sin sonar, habiendo puesto otra música. Los de más minutos, primero.
  public func olvidados(deArtistas: Bool, hoy: Momento) -> [Olvidado] {
    let n = deArtistas ? artistas.count : canciones.count
    var ms = [Int](repeating: 0, count: n), veces = ms, ultima = [Int](repeating: -1, count: n), otros = ms
    var diasDespues = 0, dia: Int?
    for i in escuchas.indices.reversed() {
      let e = escuchas[i]
      if let dia, dia != e.cuando.dia { diasDespues += 1 }
      dia = e.cuando.dia
      let suyos = deArtistas ? canciones[e.cancion].todos : [e.cancion]
      for k in suyos {
        ms[k] += e.ms
        guard e.ms >= umbral else { continue }
        veces[k] += 1
        if ultima[k] < 0 { (ultima[k], otros[k]) = (i, diasDespues) }
      }
    }
    return (0..<n).compactMap { k in
      guard ultima[k] >= 0, veces[k] >= (deArtistas ? 15 : 10), ms[k] >= (deArtistas ? 60 : 25) * 60_000 else { return nil }
      let e = escuchas[ultima[k]], hace = hoy.dia - e.cuando.dia
      guard hace >= 90, otros[k] >= 20 else { return nil }
      return Olvidado(indice: k, ms: ms[k], veces: veces[k], ultima: e.empieza, hace: hace)
    }
    .sorted { ($1.ms, $0.indice) < ($0.ms, $1.indice) }
  }

  /// `nil` si tu historial no llega al principio del periodo de antes: compararlos sería injusto.
  public func cambios(_ periodo: Periodo, hoy: Momento) -> Cambios? {
    guard let dias = periodo.anterior(hoy: hoy), let primera = escuchas.first, primera.cuando.dia <= dias.lowerBound + 1 else { return nil }
    let r = resumen(dias: dias)
    return r.ms > 0 ? Cambios(r) : nil
  }
}
