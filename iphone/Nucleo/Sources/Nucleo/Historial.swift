import Foundation

/// Como en Spotify, una escucha cuenta como reproducción a partir de 30 s; las más cortas son saltadas.
public let umbral = 30_000

public struct Cancion: Sendable, Hashable {
  public let titulo: String
  public let artista: Int
  /// Id de Spotify («» si no se sabe).
  public internal(set) var id: String
  public internal(set) var colaboran: [Int] = []

  var todos: [Int] { [artista] + colaboran }
}

/// La fecha local de una escucha. `dia`: días desde 1970; `semana`: lunes = 0; `mes`: enero = 0.
public struct Momento: Sendable, Hashable {
  public let anio: Int, mes: Int, hora: Int, semana: Int, dia: Int

  /// Año × 12 + mes.
  public var claveMes: Int { anio * 12 + mes }
}

public struct Escucha: Sendable {
  /// Cuándo acabó (segundos desde 1970) y cuánto sonó (ms).
  public let fin: Int, ms: Int, cancion: Int
  public let cuando: Momento
  /// Solo lo sabe lo que viene del zip de Spotify.
  public var aparato: Aparato?

  public var empieza: Date { Date(timeIntervalSince1970: Double(fin) - Double(ms) / 1000) }
}

/// Todo lo que has escuchado, en orden: lo subido desde la web más el diario posterior.
public struct Historial: Sendable {
  public private(set) var artistas: [String] = []
  public private(set) var canciones: [Cancion] = []
  public private(set) var escuchas: [Escucha] = []
  /// Lo que Spotify apuntó sin decir qué sonó: cuenta en tus minutos, pero en ningún top.
  public private(set) var sinNombre: [(cuando: Momento, ms: Int)] = []
  public private(set) var podcastMs = 0

  /// Años con música, del más reciente al más antiguo.
  public var anios: [Int] { Set(escuchas.map(\.cuando.anio)).sorted(by: >) }
  public var estaVacio: Bool { escuchas.isEmpty }

  public init(_ paquete: Paquete, zona: TimeZone = .current) {
    self.init(guardado: paquete.historial, diario: paquete.diario, zona: zona)
  }

  public init(diario: [Apunte], paquete: Paquete?, zona: TimeZone = .current) {
    self.init(guardado: paquete?.historial, diario: diario, zona: zona)
  }

  private init(guardado: Guardado?, diario: [Apunte], zona: TimeZone) {
    var alta = Alta()
    var reloj = Reloj(zona: zona)
    var ultimo = -1

    if let g = guardado {
      // El mismo artista o canción puede venir escrito de dos formas: se juntan.
      let artistaNuevo = g.artistas.map { alta.artista($0) }
      let cancionNueva = g.canciones.indices.map { k in
        alta.cancion(
          g.canciones[k], de: artistaNuevo[g.artistaDe.valores[k]], id: g.ids[k],
          colaboran: (g.colab.flatMap { k < $0.count ? $0[k] : nil } ?? []).map { artistaNuevo[$0] })
      }
      escuchas = g.t.valores.indices.map { i in
        let t = g.t.valores[i]
        return Escucha(
          fin: t, ms: g.ms.valores[i], cancion: cancionNueva[g.c.valores[i]], cuando: reloj.momento(t),
          aparato: (g.x?.valores[i]).flatMap { Aparato(rawValue: ($0 >> 7) & 15) })
      }
      if let nt = g.nt, let nms = g.nms {
        sinNombre = zip(nt.valores, nms.valores).map { (reloj.momento($0), $1) }
      }
      podcastMs = g.pms.valores.reduce(0, +)
      if let t = g.t.valores.last { ultimo = max(t, g.pt.valores.last ?? 0) }
    }

    // Del diario, solo lo posterior a lo subido. Cada una cuenta lo que dura o, si la siguiente empezó antes, hasta ahí.
    for (i, x) in diario.enumerated() {
      let fin = Int((x.f / 1000).rounded())
      guard fin > ultimo else { continue }
      let hueco = i > 0 ? x.f - diario[i - 1].f : .infinity
      let ms = Int((x.m ?? max(0, min(x.d, hueco))).rounded())
      let artista = alta.artista(x.a)
      let otros = (x.o ?? []).map { alta.artista($0) }
      let cancion = alta.cancion(x.n, de: artista, id: x.id, colaboran: otros)
      escuchas.append(Escucha(fin: fin, ms: ms, cancion: cancion, cuando: reloj.momento(fin)))
    }
    artistas = alta.artistas
    canciones = alta.canciones
  }

  /// Los artistas cuyo nombre lleva `texto`: antes los que empiezan por él y, a igualdad, los de más minutos.
  /// `entre`: los de todo el historial, si ya están contados, para no repetir la cuenta con cada letra.
  public func buscarArtistas(_ texto: String, entre: [Puesto]? = nil, maximo: Int = 30) -> [Puesto] {
    let q = llano(texto)
    guard !q.isEmpty else { return [] }
    return (entre ?? resumen().todosLosArtistas)
      .compactMap { p -> (Puesto, Int)? in
        let n = llano(artistas[p.indice])
        guard let r = n.range(of: q) else { return nil }
        return (p, r.lowerBound == n.startIndex ? 0 : n[n.index(before: r.lowerBound)] == " " ? 1 : 2)
      }
      .sorted { ($0.1, -$0.0.ms) < ($1.1, -$1.0.ms) }
      .prefix(maximo).map(\.0)
  }

  public func buscarCanciones(_ texto: String, entre: [Puesto]? = nil, maximo: Int = 30) -> [Puesto] {
    let q = llano(texto)
    guard !q.isEmpty else { return [] }
    return Array((entre ?? resumen().todasLasCanciones).filter { llano(canciones[$0.indice].titulo).contains(q) }.prefix(maximo))
  }
}

/// Da de alta cada artista y cada canción una sola vez, aunque vengan escritos de otra forma.
private struct Alta {
  var artistas: [String] = []
  var canciones: [Cancion] = []
  private var deArtista: [String: Int] = [:]
  private var deCancion: [String: Int] = [:]

  mutating func artista(_ nombre: String) -> Int {
    let k = claveNombre(nombre)
    if let a = deArtista[k] { return a }
    artistas.append(nombre)
    deArtista[k] = artistas.count - 1
    return artistas.count - 1
  }

  mutating func cancion(_ titulo: String, de artista: Int, id: String, colaboran: [Int]) -> Int {
    let clave = "\(artista)|\(claveNombre(titulo))"
    let k: Int
    if let ya = deCancion[clave] {
      k = ya
      if canciones[k].id.isEmpty { canciones[k].id = id }
    } else {
      canciones.append(Cancion(titulo: titulo, artista: artista, id: id))
      k = canciones.count - 1
      deCancion[clave] = k
    }
    for b in colaboran where b != artista && !canciones[k].colaboran.contains(b) { canciones[k].colaboran.append(b) }
    return k
  }
}

/// Pasa segundos a fecha local. Los husos van de cuarto en cuarto de hora, así que dentro de uno el desfase no cambia.
public struct Reloj {
  let zona: TimeZone
  private var cuarto = Int.min
  private var ultimo = Momento(anio: 0, mes: 0, hora: 0, semana: 0, dia: 0)

  public init(zona: TimeZone = .current) { self.zona = zona }

  public mutating func momento(_ t: Int) -> Momento {
    let q = t.dividido(900)
    if q != cuarto {
      cuarto = q
      let local = t + zona.secondsFromGMT(for: Date(timeIntervalSince1970: Double(t)))
      let dia = local.dividido(86_400)
      let (anio, mes, _) = fechaCivil(dia)
      ultimo = Momento(anio: anio, mes: mes - 1, hora: (local - dia * 86_400) / 3600, semana: (dia + 3).resto(7), dia: dia)
    }
    return ultimo
  }

  public static func hoy(_ ahora: Date = .now, zona: TimeZone = .current) -> Momento {
    var r = Reloj(zona: zona)
    return r.momento(Int(ahora.timeIntervalSince1970.rounded(.down)))
  }
}

extension Int {
  /// División y resto hacia abajo, también con negativos.
  func dividido(_ n: Int) -> Int { self >= 0 ? self / n : -((-self + n - 1) / n) }
  func resto(_ n: Int) -> Int { self - dividido(n) * n }
}

/// Año, mes (1-12) y día de un día contado desde 1970, en el calendario gregoriano.
public func fechaCivil(_ dia: Int) -> (anio: Int, mes: Int, dia: Int) {
  let z = dia + 719_468
  let era = z.dividido(146_097), doe = z - era * 146_097
  let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100), mp = (5 * doy + 2) / 153
  let mes = mp < 10 ? mp + 3 : mp - 9
  return (yoe + era * 400 + (mes <= 2 ? 1 : 0), mes, doy - (153 * mp + 2) / 5 + 1)
}

/// El día (desde 1970) de una fecha del calendario gregoriano. `mes`: 1-12.
public func diaCivil(_ anio: Int, _ mes: Int, _ dia: Int) -> Int {
  let y = mes <= 2 ? anio - 1 : anio, era = y.dividido(400), yoe = y - era * 400
  let doy = (153 * (mes > 2 ? mes - 3 : mes + 9) + 2) / 5 + dia - 1
  return era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}
