import Foundation

/// Una canción que metiste tú en una playlist (como en src/anadidas.ts).
public struct Anadida: Codable, Sendable, Hashable {
  public let id: String?, titulo: String, artistas: [String], portada: URL?
  /// Cuándo la añadiste; `nil` si Spotify no lo sabe.
  public let cuando: Date?
  public let playlist: String, nombre: String

  public init(id: String?, titulo: String, artistas: [String], portada: URL?, cuando: Date?, playlist: String, nombre: String) {
    (self.id, self.titulo, self.artistas, self.portada) = (id, titulo, artistas, portada)
    (self.cuando, self.playlist, self.nombre) = (cuando, playlist, nombre)
  }

  var clave: String { id ?? "\(titulo)|\(artistas.joined(separator: ","))" }
}

/// Lo que cuentan tus playlists.
public struct Anadidas: Sendable {
  public struct Cuenta: Sendable, Hashable, Identifiable {
    public let id: String, nombre: String, n: Int
    public init(id: String, nombre: String, n: Int) { (self.id, self.nombre, self.n) = (id, nombre, n) }
  }
  public struct Repetida: Sendable, Hashable, Identifiable {
    public let cancion: Anadida, playlists: [String]
    public var id: String { cancion.clave }
  }

  public let todas: [Anadida]
  /// En cuántas playlists se ha mirado y cuántas no se pudieron leer.
  public let playlists: Int, fallidas: Int

  public let distintas: Int, artistas: Int
  /// Canciones añadidas por mes (año × 12 + mes), sin huecos.
  public let meses: [MesContigo]
  public let aQuien: [Cuenta], donde: [Cuenta], repetidas: [Repetida], ultimas: [Anadida]

  public init(_ xs: [Anadida], playlists: Int, fallidas: Int = 0, hoy: Momento, zona: TimeZone = .current) {
    (todas, self.playlists, self.fallidas) = (xs, playlists, fallidas)
    var reloj = Reloj(zona: zona), porMes: [Int: Int] = [:]
    var primera: [String: Anadida] = [:], orden: [String] = [], en: [String: [String]] = [:], porLista: [String: (nombre: String, n: Int)] = [:]
    for x in xs {
      if primera[x.clave] == nil {
        primera[x.clave] = x
        orden.append(x.clave)
      }
      if !(en[x.clave] ?? []).contains(x.playlist) { en[x.clave, default: []].append(x.playlist) }
      porLista[x.playlist, default: (x.nombre, 0)].n += 1
      if let c = x.cuando { porMes[reloj.momento(Int(c.timeIntervalSince1970)).claveMes, default: 0] += 1 }
    }
    distintas = orden.count
    if let lo = porMes.keys.min() {
      meses = (lo...max(lo, hoy.claveMes)).map { .init(clave: $0, ms: 0, veces: porMes[$0] ?? 0) }
    } else { meses = [] }

    // Cada canción cuenta una vez, y para todos sus artistas.
    var deArtista: [String: (nombre: String, n: Int)] = [:]
    for k in orden {
      var vistos = Set<String>()
      for a in primera[k]!.artistas where vistos.insert(claveNombre(a)).inserted { deArtista[claveNombre(a), default: (a, 0)].n += 1 }
    }
    artistas = deArtista.count
    func ordenadas(_ d: [String: (nombre: String, n: Int)]) -> [Cuenta] {
      d.map { Cuenta(id: $0.key, nombre: $0.value.nombre, n: $0.value.n) }.sorted { ($1.n, $0.nombre) < ($0.n, $1.nombre) }
    }
    aQuien = ordenadas(deArtista)
    donde = ordenadas(porLista)
    let nombres = porLista.mapValues(\.nombre)
    repetidas = orden.filter { en[$0]!.count > 1 }
      .map { Repetida(cancion: primera[$0]!, playlists: en[$0]!.compactMap { nombres[$0] }) }
      .enumerated().sorted { ($1.element.playlists.count, $0.offset) < ($0.element.playlists.count, $1.offset) }.map(\.element)
    ultimas = xs.filter { $0.cuando != nil }.sorted { $0.cuando! > $1.cuando! }
  }

  /// Cuántas añadiste en esos meses.
  public func anadidas(_ claves: ClosedRange<Int>) -> Int { meses.reduce(0) { $0 + (claves.contains($1.clave) ? $1.veces : 0) } }
}

/// Lo que añades frente a lo que escuchas (igual que `cruzar` en src/cruce.ts).
public struct Cruce: Sendable {
  public struct Puesta: Sendable, Hashable { public let cancion: Anadida, veces: Int, indice: Int }
  /// De las que añadiste hace más de un mes, con el historial ya contando, cuántas has vuelto a poner.
  public let consideradas: Int, puestas: Int
  public let masPuestas: [Puesta]
  /// Las que más pones en tu último año y no están en ninguna playlist tuya.
  public let teFaltan: [Puesto]
}

extension Historial {
  /// `cuantas`: hasta cuántas se listan.
  public func cruzar(_ xs: [Anadida], cuantas: Int = 5) -> Cruce? {
    guard let a = escuchas.first, let z = escuchas.last else { return nil }
    let desde = Double(a.fin) - Double(a.ms) / 1000, hasta = Double(z.fin), dia = 86_400.0
    func clave(_ titulo: String, _ artista: String) -> String { "\(claveNombre(artista))|\(claveNombre(titulo))" }
    var cuando: [Int: [Int]] = [:], porId: [String: Int] = [:], porClave: [String: Int] = [:]
    for e in escuchas where e.ms >= umbral { cuando[e.cancion, default: []].append(e.fin) }
    for (k, c) in canciones.enumerated() {
      if !c.id.isEmpty { porId[c.id] = k }
      porClave[clave(c.titulo, artistas[c.artista])] = k
    }

    // Cada canción una vez: la primera vez que la añadiste.
    var primera: [String: Anadida] = [:], orden: [String] = []
    for x in xs {
      let k = x.id ?? clave(x.titulo, x.artistas.first ?? "")
      if let y = primera[k] {
        if let c = x.cuando, y.cuando.map({ c < $0 }) ?? true { primera[k] = x }
      } else {
        primera[k] = x
        orden.append(k)
      }
    }
    var consideradas = 0, puestas = 0, conVeces: [Cruce.Puesta] = [], guardadas = Set<Int>()
    for k in orden {
      let x = primera[k]!
      let c = x.id.flatMap { porId[$0] } ?? porClave[clave(x.titulo, x.artistas.first ?? "")]
      if let c { guardadas.insert(c) }
      let sonadas = c.flatMap { cuando[$0] } ?? [], t = x.cuando?.timeIntervalSince1970
      let veces = t.map { t in sonadas.count(where: { Double($0) > t }) } ?? sonadas.count
      if let t, t >= desde, t <= hasta - 30 * dia {
        consideradas += 1
        if veces > 0 { puestas += 1 }
      }
      if veces > 0, let c { conVeces.append(.init(cancion: x, veces: veces, indice: c)) }
    }
    var faltan: [Int: (ms: Int, veces: Int)] = [:]
    for e in escuchas.reversed() {
      if Double(e.fin) <= hasta - 365 * dia { break }
      if e.ms >= umbral, !guardadas.contains(e.cancion) {
        faltan[e.cancion, default: (0, 0)].ms += e.ms
        faltan[e.cancion]!.veces += 1
      }
    }
    return Cruce(
      consideradas: consideradas, puestas: puestas,
      masPuestas: Array(conVeces.enumerated().sorted { ($1.element.veces, $0.offset) < ($0.element.veces, $1.offset) }.map(\.element).prefix(cuantas)),
      teFaltan: Array(
        faltan.filter { $0.value.veces >= 3 }.map { Puesto(indice: $0.key, ms: $0.value.ms, veces: $0.value.veces) }
          .sorted { ($1.veces, $0.indice) < ($0.veces, $1.indice) }.prefix(cuantas)))
  }
}
