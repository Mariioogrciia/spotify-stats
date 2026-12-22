import Foundation
import Testing

@testable import Nucleo

/// Lo que da la web con los mismos datos (Datos-origen/generar.mjs).
private struct Esperado: Decodable {
  struct Cifras: Decodable {
    struct Tema: Decodable { let n: String, v: Int, ms: Int }
    struct Meta: Decodable { let titulo: String, hecho: Double, llevas: String }
    struct Par: Decodable {
      let nombre: String, ms: Int
      init(from d: any Decoder) throws {
        var c = try d.unkeyedContainer()
        nombre = try c.decode(String.self)
        ms = try c.decode(Int.self)
      }
    }
    let anio: Int?, ms: Int, sinNombreMs: Int, entradas: Int, reproducciones: Int, saltadas: Int, artistas: Int, canciones: Int
    let tramos: [[Int]], calor: [[Int]], topArtistas: [Par], topCanciones: [Tema]
    let aparatos: [Int], racha: Int, diaRecord: [Int], maraton: [Int], bucle: Int, logros: [Meta]
  }
  struct Epoca: Decodable { let artista: String, desde: Int, hasta: Int, ms: Int, totalMs: Int, veces: Int }
  struct DeArtista: Decodable { let ms: Int, veces: Int, puesto: Int, canciones: [Int] }
  let ahora: Double, resumenes: [Cifras], racha: RachaActual, etapas: [Epoca], ficha: DeArtista
}

struct IgualQueLaWebTests {
  private let h: Historial, esperado: Esperado, hoy: Momento

  init() throws {
    let madrid = try #require(TimeZone(identifier: "Europe/Madrid"))
    func datos(_ nombre: String) throws -> Data {
      try Data(contentsOf: #require(Bundle.module.url(forResource: nombre, withExtension: "json", subdirectory: "Datos")))
    }
    h = Historial(try Paquete(json: datos("paquete")), zona: madrid)
    esperado = try JSONDecoder().decode(Esperado.self, from: datos("esperado"))
    hoy = Reloj.hoy(Date(timeIntervalSince1970: esperado.ahora / 1000), zona: madrid)
  }

  private func nombre(_ a: Int) -> String {
    h.artistas[a].trimmingCharacters(in: .whitespaces).precomposedStringWithCanonicalMapping
  }

  @Test func `el resumen de todo y de cada año da lo mismo que en la web`() {
    for e in esperado.resumenes {
      let r = h.resumen(e.anio.map(Periodo.anio) ?? .todo, hoy: hoy)
      #expect(r.ms == e.ms)
      #expect(r.sinNombreMs == e.sinNombreMs)
      #expect(r.entradas == e.entradas)
      #expect(r.reproducciones == e.reproducciones)
      #expect(r.saltadas == e.saltadas)
      #expect(r.artistas == e.artistas)
      #expect(r.canciones == e.canciones)
      let tramos: [[Int]] = r.tramos.map { [$0.clave, $0.ms] }
      #expect(tramos == e.tramos)
      #expect(r.calor == e.calor)
      #expect(r.todosLosArtistas.prefix(5).map { nombre($0.indice) } == e.topArtistas.map(\.nombre))
      #expect(r.todosLosArtistas.prefix(5).map(\.ms) == e.topArtistas.map(\.ms))
      #expect(r.todasLasCanciones.prefix(5).map(\.veces) == e.topCanciones.map(\.v))
      #expect(r.todasLasCanciones.prefix(5).map(\.ms) == e.topCanciones.map(\.ms))
      #expect(r.racha?.dias == e.racha)
      let diaRecord: [Int] = r.diaRecord.map { [$0.dia, $0.ms] } ?? []
      #expect(diaRecord == e.diaRecord)
      let maraton: [Int] = r.maraton.map { [$0.ms, $0.canciones] } ?? []
      #expect(maraton == e.maraton)
      #expect(r.bucle?.veces ?? 0 == e.bucle)
    }
  }

  @Test func `los minutos de cada aparato dan lo mismo que en la web`() throws {
    for e in esperado.resumenes {
      let r = try #require(h.aparatos(e.anio.map(Periodo.anio) ?? .todo, hoy: hoy))
      let mios = Dictionary(uniqueKeysWithValues: r.usos.map { ($0.aparato.rawValue, $0.ms) })
      let suyos = Dictionary(uniqueKeysWithValues: e.aparatos.enumerated().dropFirst().filter { $1 > 0 }.map { ($0, $1) })
      #expect(mios == suyos)
      #expect(r.usos.map(\.ms) == r.usos.map(\.ms).sorted(by: >))
      #expect(abs(r.usos.reduce(0) { $0 + r.parte($1) } - 1) < 1e-9)
    }
    let todo = try #require(h.aparatos(hoy: hoy)), windows = try #require(todo.usos.first { $0.aparato == .windows })
    #expect((9..<14).contains(windows.hora))
    #expect(windows.primero <= windows.ultimo)
    #expect(windows.porAnio.values.reduce(0, +) == windows.ms)
    // El iPhone de los datos llega en junio de 2024.
    let iphone = try #require(todo.usos.first { $0.aparato == .iphone })
    #expect(todo.parte(iphone, en: 2023) == 0)
    #expect(todo.parte(iphone, en: 1999) == nil)
  }

  @Test func `lo que solo está en el diario no dice en qué aparato`() {
    let h = Historial(diario: [Apunte(f: 1_000_000_000, d: 60_000, n: "A", a: "B", id: "")], paquete: nil, zona: .gmt)
    #expect(h.aparatos() == nil)
  }

  @Test func `los logros y la racha dan lo mismo que en la web`() {
    let r = h.resumen(.todo, hoy: hoy)
    #expect(r.rachaActual(hoy: hoy.dia) == esperado.racha)
    for (mio, suyo) in zip(r.logros, esperado.resumenes[0].logros) {
      #expect(mio.titulo == suyo.titulo)
      #expect(abs(mio.hecho - suyo.hecho) < 1e-9)
      #expect(mio.llevas == suyo.llevas)
    }
  }

  @Test func `las etapas y la ficha de un artista dan lo mismo que en la web`() throws {
    let xs = h.etapas()
    #expect(xs.map { nombre($0.artista) } == esperado.etapas.map(\.artista))
    let mias: [[Int]] = xs.map { [$0.desde, $0.hasta, $0.ms, $0.totalMs, $0.veces] }
    let suyas: [[Int]] = esperado.etapas.map { [$0.desde, $0.hasta, $0.ms, $0.totalMs, $0.veces] }
    #expect(mias == suyas)
    let quevedo = try #require(h.buscarArtistas("quevedo").first)
    let f = try #require(h.ficha(de: quevedo.indice))
    #expect(f.ms == esperado.ficha.ms)
    #expect(f.veces == esperado.ficha.veces)
    #expect(f.puesto == esperado.ficha.puesto)
    #expect(f.canciones.prefix(5).map(\.veces) == esperado.ficha.canciones)
  }

  @Test func `la carrera acaba como el resumen y nadie retrocede`() throws {
    for repaso in [Repaso.mes(2025 * 12 + 9), .anio(2025)] {
      let dias = try #require(repaso.periodo.dias(hoy: hoy)), r = h.resumen(repaso.periodo, hoy: hoy), c = h.carrera(dias)
      #expect(c.artistas == r.todosLosArtistas.prefix(5).map(\.indice))
      let meta: [Int] = r.todosLosArtistas.prefix(5).map(\.ms)
      #expect(c.pasos.last == meta)
      #expect(c.dias.last == dias.upperBound)
      #expect(c.pasosDelante.reduce(0, +) <= c.pasos.count)
      let sube = zip(c.pasos, c.pasos.dropFirst()).allSatisfy { a, b in zip(a, b).allSatisfy { $0 <= $1 } }
      #expect(sube)
    }
  }

  @Test func `la trayectoria de una canción suma lo mismo que su puesto`() throws {
    let todas = h.resumen().todasLasCanciones
    for p in todas.prefix(5) {
      let f = try #require(h.ficha(deCancion: p.indice, entre: todas))
      #expect(f.veces == p.veces)
      #expect(f.meses.map(\.veces).reduce(0, +) == p.veces)
      #expect(f.primera <= f.ultima)
      #expect(f.mejorDia.veces >= 1)
    }
  }

  @Test func `una batalla al revés da el resultado contrario`() {
    let a = Repaso.mes(2025 * 12 + 9), b = a.haceUnAnio
    let ida = h.batalla(a, b, hoy: hoy), vuelta = h.batalla(b, a, hoy: hoy)
    #expect(ida.count == Ronda.Que.allCases.count)
    #expect(ida.first?.a == h.resumen(a.periodo, hoy: hoy).minutos)
    let iguales = zip(ida, vuelta).allSatisfy { $0.a == $1.b && $0.b == $1.a }
    #expect(iguales)
    #expect(h.batalla(a, a, hoy: hoy).allSatisfy { $0.gana == .nadie })
  }

  @Test func `el carácter de un mes siempre se sale de lo normal`() {
    let xs = h.repasos(hoy: hoy).compactMap { h.caracter($0, hoy: hoy) }
    #expect(!xs.isEmpty)
    for c in xs {
      #expect((0...1).contains(c.valor))
      #expect(c.valor - c.normal >= 0.04)
    }
  }

  @Test func `se encuentra a un artista sin poner tildes`() {
    #expect(h.buscarArtistas("rosalia").map { nombre($0.indice) } == ["ROSALÍA"])
    #expect(h.buscarArtistas("bjork").count == 1)
  }

  @Test func `el Wrapped de un mes sale al acabar y el del año en diciembre`() {
    let noviembre = Reloj.hoy(Date(timeIntervalSince1970: 1_795_000_000), zona: .gmt)
    let xs = h.repasos(hoy: noviembre)
    #expect(xs.first == .mes(2026 * 12 + 9))
    #expect(!xs.contains(.anio(2026)))
    #expect(xs.contains(.anio(2025)))
    #expect(h.repasos(hoy: Reloj.hoy(Date(timeIntervalSince1970: 1_796_700_000), zona: .gmt)).first == .anio(2026))
  }

  @Test func `los doce meses de un año suman lo mismo que el año`() {
    let meses = (0..<12).map { h.resumen(.unMes(2025 * 12 + $0), hoy: hoy).ms }
    #expect(meses.reduce(0, +) == h.resumen(.anio(2025), hoy: hoy).ms)
  }

  @Test func `cada artista es novedad en un solo año, y en el primero no hay novedades`() {
    let anios = h.anios.sorted()
    #expect(h.novedades(.anio(anios[0]), hoy: hoy).isEmpty)
    let nuevos = anios.flatMap { h.novedades(.anio($0), hoy: hoy).map(\.indice) }
    #expect(Set(nuevos).count == nuevos.count)
  }
}

struct JuegosTests {
  @Test func `la edad musical sale del año del medio`() throws {
    let xs = [(anio: 2024, veces: 5), (anio: 2015, veces: 30), (anio: 2020, veces: 5), (anio: 1985, veces: 5), (anio: 2016, veces: 5)]
    let e = try #require(EdadMusical(xs, hoy: 2026))
    #expect(e.anio == 2015)
    #expect(e.edad == 29)
    #expect(e.decadas.map(\.desde) == [2020, 2010, 1980])
    #expect(abs(e.decadas.reduce(0) { $0 + $1.parte } - 1) < 1e-9)
    #expect(EdadMusical(Array(xs.prefix(4)), hoy: 2026) == nil)
  }

  @Test func `el mismo mes un año después y un año antes`() {
    #expect(Repaso.mes(2025 * 12 + 9).dentroDeUnAnio == .mes(2026 * 12 + 9))
    #expect(Repaso.anio(2025).haceUnAnio == .anio(2024))
  }
}

struct AnadidasTests {
  private let dia = 86_400.0

  private func apunte(_ dia: Double, _ titulo: String, _ artista: String) -> Apunte {
    Apunte(f: (dia * 86_400 + 40_000) * 1000, d: 180_000, n: titulo, a: artista, id: "")
  }
  private func anadida(_ titulo: String, _ artistas: [String], _ dia: Double?, en lista: String) -> Anadida {
    Anadida(id: nil, titulo: titulo, artistas: artistas, portada: nil, cuando: dia.map { Date(timeIntervalSince1970: $0 * 86_400) }, playlist: lista, nombre: "Lista \(lista)")
  }

  @Test func `lo que añades se cuenta una vez por canción y con todos sus artistas`() {
    let xs = [
      anadida("Uno", ["A", "B"], 20_000, en: "1"), anadida("Uno", ["A", "B"], 20_040, en: "2"),
      anadida("Dos", ["A"], 20_001, en: "1"), anadida("Tres", ["C"], nil, en: "1"),
    ]
    let hoy = Reloj.hoy(Date(timeIntervalSince1970: 20_041 * dia), zona: .gmt)
    let r = Anadidas(xs, playlists: 2, hoy: hoy, zona: .gmt)
    #expect(r.distintas == 3)
    #expect(r.artistas == 3)
    #expect(r.aQuien.first?.nombre == "A")
    #expect(r.aQuien.first?.n == 2)
    #expect(r.donde.map(\.n) == [3, 1])
    #expect(r.repetidas.map(\.playlists) == [["Lista 1", "Lista 2"]])
    #expect(r.ultimas.count == 3)
    #expect(r.meses.map(\.veces).reduce(0, +) == 3)
    #expect(r.meses.last?.clave == hoy.claveMes)
  }

  @Test func `el cruce cuenta solo lo que suena después de añadirlo`() throws {
    let diario = [
      apunte(20_000, "Uno", "A"), apunte(20_010, "Uno", "A"), apunte(20_020, "Uno", "A"),
      apunte(20_030, "Suelta", "B"), apunte(20_031, "Suelta", "B"), apunte(20_100, "Suelta", "B"),
    ]
    let h = Historial(diario: diario, paquete: nil, zona: .gmt)
    let c = try #require(h.cruzar([anadida("UNO", ["a"], 20_005, en: "1"), anadida("Nunca", ["A"], 20_006, en: "1"), anadida("Nueva", ["A"], 20_099, en: "1")]))
    #expect(c.consideradas == 2)
    #expect(c.puestas == 1)
    #expect(c.masPuestas.map(\.veces) == [2])
    #expect(c.teFaltan.map(\.veces) == [3])
  }
}

struct EnVivoTests {
  private let cero = Date(timeIntervalSince1970: 1_000_000)

  @Test func `los minutos avanzan solos y no bajan al cambiar de canción`() {
    var v = EnVivo()
    let primera = v.mira(id: "a", suena: true, progreso: 60_000, duracion: 180_000, ahora: cero)
    #expect(!primera)
    #expect(v.ms(cero + 15) == 75_000)
    let acaba = v.mira(id: "b", suena: true, progreso: 1000, duracion: 200_000, ahora: cero + 121)
    #expect(acaba)
    #expect(v.ms(cero + 121) == 181_000)
    v.apuntadas()
    #expect(v.ms(cero + 121) == 1000)
  }

  @Test func `en pausa no avanza y lo que ya estaba parado no cuenta`() {
    var v = EnVivo()
    _ = v.mira(id: "a", suena: false, progreso: 60_000, duracion: 180_000, ahora: cero)
    #expect(v.ms(cero + 60) == 0)
    _ = v.mira(id: "a", suena: true, progreso: 60_000, duracion: 180_000, ahora: cero)
    _ = v.mira(id: "a", suena: false, progreso: 70_000, duracion: 180_000, ahora: cero + 10)
    #expect(v.ms(cero + 60) == 70_000)
  }

  @Test func `sin noticias de Spotify el contador se para`() {
    var v = EnVivo()
    _ = v.mira(id: "a", suena: true, progreso: 60_000, duracion: 180_000, ahora: cero)
    #expect(v.ms(cero + 20) == 80_000)
    #expect(v.ms(cero + 500) == 80_000)
    // Al volver a saber de ella, se pone donde va.
    _ = v.mira(id: "a", suena: true, progreso: 150_000, duracion: 180_000, ahora: cero + 90)
    #expect(v.ms(cero + 90) == 150_000)
  }

  @Test func `la canción que ya está en el historial no se cuenta dos veces`() {
    func apunte(_ id: String, _ segundos: Double) -> Apunte {
      Apunte(f: (1_000_000 + segundos) * 1000, d: 180_000, n: id, a: "x", id: id)
    }
    var v = EnVivo()
    _ = v.mira(id: "a", suena: true, progreso: 0, duracion: 180_000, ahora: cero)
    // La vez anterior, en bucle: acabó justo cuando empezó esta.
    v.revisar([apunte("a", 1), apunte("b", 60)])
    #expect(v.ms(cero + 10) == 10_000)
    _ = v.mira(id: "a", suena: false, progreso: 70_000, duracion: 180_000, ahora: cero + 70)
    #expect(v.ms(cero + 80) == 70_000)
    v.revisar([apunte("a", 72)])
    #expect(v.ms(cero + 80) == 0)
    _ = v.mira(id: "b", suena: true, progreso: 0, duracion: 180_000, ahora: cero + 90)
    #expect(v.ms(cero + 95) == 5000)
  }

  @Test func `una saltada no cuenta, el bucle sí y lo que no se apunta caduca`() {
    var v = EnVivo()
    _ = v.mira(id: "a", suena: true, progreso: 0, duracion: 180_000, ahora: cero)
    let saltada = v.mira(id: "b", suena: true, progreso: 0, duracion: 100_000, ahora: cero + 10)
    #expect(!saltada)
    let bucle = v.mira(id: "b", suena: true, progreso: 2000, duracion: 100_000, ahora: cero + 112)
    #expect(bucle)
    #expect(v.pendiente(cero + 112) == 100_000)
    #expect(v.pendiente(cero + 500) == 0)
  }
}

struct EsperaTests {
  @Test func `se mira cada cinco segundos y justo al acabar la canción`() {
    #expect(EnVivo.espera(suena: true, queda: 100_000, callado: 0) == 5)
    #expect(EnVivo.espera(suena: true, queda: 2000, callado: 0) == 2.75)
    #expect(EnVivo.espera(suena: true, queda: 100, callado: 0) == 1)
    #expect(EnVivo.espera(suena: true, queda: 0, callado: 0) == 2)
    #expect(EnVivo.espera(suena: false, queda: nil, callado: 10) == 5)
    #expect(EnVivo.espera(suena: false, queda: nil, callado: 600) == 15)
  }
}

struct PiezasTests {
  @Test(arguments: [[-1, 1969, 12, 31], [0, 1970, 1, 1], [11_016, 2000, 2, 29], [20_808, 2026, 12, 21]])
  func `el día desde 1970 y la fecha van y vuelven`(x: [Int]) {
    let f = fechaCivil(x[0])
    let partes: [Int] = [x[0], f.anio, f.mes, f.dia]
    #expect(partes == x)
    #expect(diaCivil(x[1], x[2], x[3]) == x[0])
  }

  @Test func `lo último de Spotify no se repite en el diario`() {
    let ya = [Apunte(f: 1000, d: 5, n: "A", a: "B", id: "1"), Apunte(f: 200_000, d: 5, n: "C", a: "B", id: "2", m: 3)]
    let nuevo = [ya[0], Apunte(f: 220_000, d: 5, n: "C", a: "B", id: "2"), Apunte(f: 900_000, d: 5, n: "D", a: "B", id: "3")]
    #expect(ya.juntando(nuevo).map(\.f) == [1000, 200_000, 900_000])
  }

  @Test func `un paquete que no cuadra se rechaza`() {
    let json = #"{"v":1,"diario":[],"historial":{"canciones":["a"],"artistaDe":{"$t":"Uint32Array","b":"BQAAAA=="},"ids":[""],"artistas":["x"],"t":{"$t":"Uint32Array","b":""},"ms":{"$t":"Uint32Array","b":""},"c":{"$t":"Uint32Array","b":""},"pt":{"$t":"Uint32Array","b":""},"pms":{"$t":"Uint32Array","b":""}}}"#
    #expect(throws: Paquete.Fallo.self) { try Paquete(json: Data(json.utf8)) }
  }
}

struct UnionTests {
  private func paquete(_ horas: [Int], subido: Int? = nil) -> Data {
    let diario = horas.map { #"{"f":\#($0),"d":5,"n":"A/B","a":"B","id":"\#($0)","x":1}"# }.joined(separator: ",")
    let historial = subido.map { #"{"subido":\#($0),"otro":[null,1],"t":{"$t":"Uint32Array","b":"AA/A"}}"# } ?? "null"
    return Data(#"{"v":1,"diario":[\#(diario)],"historial":\#(historial)}"#.utf8)
  }
  private func leer(_ d: Data) throws -> (horas: [Int], historial: [String: Any]?) {
    let x = try #require(try JSONSerialization.jsonObject(with: d) as? [String: Any]), diario = try #require(x["diario"] as? [[String: Any]])
    return (diario.compactMap { $0["f"] as? Int }, x["historial"] as? [String: Any])
  }

  @Test func `con la nube vacía se sube la copia entera`() throws {
    let u = try #require(try Union(copia: paquete([1000, 2000], subido: 7), nube: nil))
    let x = try leer(u.json)
    #expect(u.escuchas == 2)
    #expect(u.historial)
    #expect(x.horas == [1000, 2000])
    #expect(x.historial?["subido"] as? Int == 7)
    // Lo que la app no conoce también va, y el texto sale igual que lo escribe la web.
    #expect(x.historial?["otro"] != nil)
    #expect(String(decoding: u.json, as: UTF8.self).contains(#""b":"AA/A""#))
  }

  @Test func `si la nube lo tiene todo no hay nada que subir`() throws {
    #expect(try Union(copia: paquete([1000], subido: 7), nube: paquete([1000, 2000], subido: 7)) == nil)
    #expect(try Union(copia: paquete([1000], subido: 7), nube: paquete([1000], subido: 9), apuntes: [Apunte(f: 9000, d: 5, n: "C", a: "B", id: "9")]) == nil)
  }

  @Test func `junta lo de los dos sitios sin repetir`() throws {
    let nuevas = [Apunte(f: 3000, d: 5, n: "C", a: "B", id: "3"), Apunte(f: 2000, d: 5, n: "A/B", a: "B", id: "2000")]
    let u = try #require(try Union(copia: paquete([1000, 2000]), nube: paquete([2000, 2500], subido: 9), apuntes: nuevas))
    let x = try leer(u.json)
    #expect(u.escuchas == 1)
    #expect(!u.historial)
    #expect(x.horas == [1000, 2000, 2500, 3000])
    #expect(x.historial?["subido"] as? Int == 9)
  }

  @Test func `una nube ilegible no se da por vacía`() {
    #expect(throws: (any Error).self) { try Union(copia: paquete([1000]), nube: Data("{}".utf8)) }
  }

  @Test func `la suma de comprobación es la de siempre`() {
    #expect(Data("123456789".utf8).crc32 == 0xCBF4_3926)
  }
}
