import Foundation

/// Tus gustos de los últimos seis meses, para compararlos con los de un amigo (igual que en src/compat.ts).
public struct Tarjeta: Codable, Sendable, Hashable {
  public struct Artista: Codable, Sendable, Hashable {
    public var id: String, nombre: String
    /// Sus géneros, por su posición en `g`.
    public var generos: [Int]

    public init(id: String, nombre: String, generos: [Int]) { (self.id, self.nombre, self.generos) = (id, nombre, generos) }

    public init(from d: any Decoder) throws {
      var c = try d.unkeyedContainer()
      (id, nombre, generos) = (try c.decode(String.self), try c.decode(String.self), try c.decode([Int].self))
    }

    public func encode(to e: any Encoder) throws {
      var c = e.unkeyedContainer()
      try c.encode(id)
      try c.encode(nombre)
      try c.encode(generos)
    }
  }

  public struct Tema: Codable, Sendable, Hashable {
    public var id: String, nombre: String, artista: String

    public init(id: String, nombre: String, artista: String) { (self.id, self.nombre, self.artista) = (id, nombre, artista) }

    public init(from d: any Decoder) throws {
      var c = try d.unkeyedContainer()
      (id, nombre, artista) = (try c.decode(String.self), try c.decode(String.self), try c.decode(String.self))
    }

    public func encode(to e: any Encoder) throws {
      var c = e.unkeyedContainer()
      try c.encode(id)
      try c.encode(nombre)
      try c.encode(artista)
    }

    var clave: String { claveNombre("\(nombre)|\(artista)") }
  }

  public var v = 1
  public var n: String, a: [Artista], t: [Tema], g: [String]

  /// Como mucho 50 artistas, con cuatro géneros cada uno, y 30 canciones.
  public init(nombre: String, artistas: [(id: String, nombre: String, generos: [String])], canciones: [Tema]) {
    var g: [String] = [], sitio: [String: Int] = [:]
    a = artistas.prefix(50).map { x in
      Artista(id: x.id, nombre: x.nombre, generos: x.generos.prefix(4).map { gen in
        if let k = sitio[gen] { return k }
        g.append(gen)
        sitio[gen] = g.count - 1
        return g.count - 1
      })
    }
    (n, t, self.g) = (nombre, Array(canciones.prefix(30)), g)
  }
}

/// Tú frente a un amigo.
public struct Afinidad: Sendable {
  public struct EnComun: Sendable, Hashable, Identifiable {
    public let nombre: String, tuPuesto: Int, suPuesto: Int
    public var id: String { nombre }
    var suma: Int { tuPuesto + suPuesto }
  }
  /// La canción que tenéis los dos o, si no hay, la que más pone de un artista que compartís.
  public struct Puente: Sendable, Hashable { public let cancion: Tarjeta.Tema, deLosDos: Bool }

  /// De 0 a 100.
  public let tanto: Int
  public let artistas: [EnComun], generos: [String], puente: Puente?
  /// Suyos que no has escuchado, y tuyos que no están en su top.
  public let paraTi: [Tarjeta.Artista], paraEl: [Tarjeta.Artista]

  /// `oidos`: si ya has escuchado a ese artista, para no descubrírtelo.
  public init(yo: Tarjeta, otro: Tarjeta, oidos: (String) -> Bool = { _ in false }) {
    tanto = Self.compatibilidad(yo, otro)
    let mios = yo.a.map { claveNombre($0.nombre) }, suyos = otro.a.map { claveNombre($0.nombre) }
    let suPuesto = Dictionary(suyos.enumerated().map { ($1, $0) }) { _, b in b }
    artistas = yo.a.enumerated().compactMap { i, x in suPuesto[mios[i]].map { EnComun(nombre: x.nombre, tuPuesto: i + 1, suPuesto: $0 + 1) } }
      .sorted { ($0.suma, $0.tuPuesto) < ($1.suma, $1.tuPuesto) }

    let gy = Self.generos(yo), go = Dictionary(uniqueKeysWithValues: Self.generos(otro).map { ($0.nombre, $0.peso) })
    generos = gy.enumerated().compactMap { i, x in go[x.nombre].map { (nombre: x.nombre, peso: x.peso * $0, i: i) } }
      .sorted { ($1.peso, $0.i) < ($0.peso, $1.i) }.prefix(6).map(\.nombre)

    let suTema = Dictionary(otro.t.enumerated().map { ($1.clave, $0) }) { _, b in b }, conjunto = Set(mios), delOtro = Set(suyos)
    if let k = yo.t.enumerated().compactMap({ i, x in suTema[x.clave].map { (i, $0 + i) } }).min(by: { ($0.1, $0.0) < ($1.1, $1.0) })?.0 {
      puente = Puente(cancion: yo.t[k], deLosDos: true)
    } else {
      puente = otro.t.first { conjunto.contains(claveNombre($0.artista)) }.map { Puente(cancion: $0, deLosDos: false) }
    }
    paraTi = Array(otro.a.filter { !conjunto.contains(claveNombre($0.nombre)) && !oidos($0.nombre) }.prefix(5))
    paraEl = Array(yo.a.filter { !delOtro.contains(claveNombre($0.nombre)) }.prefix(5))
  }

  public var frase: String {
    switch tanto {
    case 80...: "Almas gemelas"
    case 60...: "Muy compatibles"
    case 40...: "Os entendéis"
    case 20...: "Algo en común"
    default: "Polos opuestos"
    }
  }

  // MARK: La cifra

  /// El 1 vale más que el 50, pero el 50 sigue contando.
  private static func peso(_ i: Int, _ n: Int) -> Double { 1 - Double(i) / Double(n + 10) }

  private static func similitud(_ xs: [String], _ ys: [String]) -> Double {
    let wy = Dictionary(ys.enumerated().map { ($1, peso($0, ys.count)) }) { _, b in b }
    var comun = 0.0, total = 0.0
    for (i, k) in xs.enumerated() {
      let w = peso(i, xs.count)
      total += w
      if let otro = wy[k] { comun += min(w, otro) }
    }
    total += wy.values.reduce(0, +)
    return total > 0 ? 2 * comun / total : 0
  }

  /// Cada género con el peso de los artistas que lo tocan, en el orden en que aparecen.
  private static func generos(_ t: Tarjeta) -> [(nombre: String, peso: Double)] {
    var xs: [(nombre: String, peso: Double)] = [], sitio: [String: Int] = [:]
    for (i, x) in t.a.enumerated() {
      for k in x.generos where t.g.indices.contains(k) {
        let g = t.g[k]
        if let s = sitio[g] { xs[s].peso += peso(i, t.a.count) } else {
          sitio[g] = xs.count
          xs.append((g, peso(i, t.a.count)))
        }
      }
    }
    return xs
  }

  private static func coseno(_ a: [(nombre: String, peso: Double)], _ b: [(nombre: String, peso: Double)]) -> Double {
    let de = Dictionary(uniqueKeysWithValues: b.map { ($0.nombre, $0.peso) })
    let p = a.reduce(0) { $0 + $1.peso * (de[$1.nombre] ?? 0) }
    let na = a.reduce(0) { $0 + $1.peso * $1.peso }, nb = b.reduce(0) { $0 + $1.peso * $1.peso }
    return na > 0 && nb > 0 ? p / (na * nb).squareRoot() : 0
  }

  /// Las dos, cortadas a la misma medida: así sale la misma cifra la mire quien la mire.
  private static func igualar(_ x: Tarjeta, _ y: Tarjeta) -> (Tarjeta, Tarjeta) {
    let na = min(x.a.count, y.a.count), nt = min(x.t.count, y.t.count)
    let gx = x.a.map(\.generos.count).max() ?? 0, gy = y.a.map(\.generos.count).max() ?? 0
    let ng = gx > 0 && gy > 0 ? min(gx, gy) : max(gx, gy)
    func corta(_ t: Tarjeta) -> Tarjeta {
      var t = t
      t.a = t.a.prefix(na).map { .init(id: $0.id, nombre: $0.nombre, generos: Array($0.generos.prefix(ng))) }
      t.t = Array(t.t.prefix(nt))
      return t
    }
    return (corta(x), corta(y))
  }

  static func compatibilidad(_ a: Tarjeta, _ b: Tarjeta) -> Int {
    let (x, y) = igualar(a, b)
    // Si a una le faltan los géneros, no cuentan para ninguna.
    func conGenero(_ t: Tarjeta) -> Double { t.a.isEmpty ? 0 : Double(t.a.count(where: { !$0.generos.isEmpty })) / Double(t.a.count) }
    let hay = conGenero(x) >= 0.3 && conGenero(y) >= 0.3
    let w = hay ? (artistas: 0.45, generos: 0.4, canciones: 0.15) : (artistas: 0.75, generos: 0.0, canciones: 0.25)
    let bruto = w.artistas * similitud(x.a.map { claveNombre($0.nombre) }, y.a.map { claveNombre($0.nombre) })
      + (hay ? w.generos * coseno(generos(x), generos(y)) : 0) + w.canciones * similitud(x.t.map(\.clave), y.t.map(\.clave))
    // Casi nadie comparte mucho top: la curva sube rápido al principio.
    return Int((100 * min(1, pow(bruto, 0.6))).rounded())
  }
}
