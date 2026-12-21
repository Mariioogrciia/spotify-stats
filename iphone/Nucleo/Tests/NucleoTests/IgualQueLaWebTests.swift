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
    let racha: Int, diaRecord: [Int], maraton: [Int], bucle: Int, logros: [Meta]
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

struct EnVivoTests {
  private let cero = Date(timeIntervalSince1970: 1_000_000)

  @Test func `los minutos avanzan solos y no bajan al cambiar de canción`() {
    var v = EnVivo()
    #expect(!v.mira(id: "a", suena: true, progreso: 60_000, duracion: 180_000, ahora: cero))
    #expect(v.ms(cero + 30) == 90_000)
    #expect(v.ms(cero + 500) == 180_000)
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
