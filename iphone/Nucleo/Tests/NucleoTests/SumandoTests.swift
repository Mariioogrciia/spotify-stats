import Foundation
import Testing

@testable import Nucleo

/// Sumar lo último tiene que dar lo mismo que contarlo todo desde el principio.
struct SumandoTests {
  private let paquete: Paquete, madrid: TimeZone

  init() throws {
    madrid = try #require(TimeZone(identifier: "Europe/Madrid"))
    let fichero = try #require(Bundle.module.url(forResource: "paquete", withExtension: "json", subdirectory: "Datos"))
    paquete = try Paquete(json: Data(contentsOf: fichero))
  }

  private func apunte(_ i: Int, desde: Double, titulo: String? = nil) -> Apunte {
    Apunte(
      f: desde + Double(i) * 200_000, d: 210_000, n: titulo ?? "Canción \(i % 1_500)", a: "Artista \(i % 300)", id: "", o: i % 7 == 0 ? ["Artista \(i % 11)"] : nil)
  }

  /// Compara lo que enseña la app, no los tipos por dentro.
  private func igual(_ a: Historial, _ b: Historial) {
    #expect(a.artistas == b.artistas)
    #expect(a.canciones == b.canciones)
    #expect(a.escuchas.map(\.fin) == b.escuchas.map(\.fin))
    #expect(a.escuchas.map(\.ms) == b.escuchas.map(\.ms))
    #expect(a.escuchas.map(\.cancion) == b.escuchas.map(\.cancion))
    #expect(a.escuchas.map(\.cuando) == b.escuchas.map(\.cuando))
    let x = a.resumen(), y = b.resumen()
    #expect(x.ms == y.ms)
    #expect(x.porDia == y.porDia)
    #expect(x.todosLosArtistas == y.todosLosArtistas)
    #expect(x.todasLasCanciones == y.todasLasCanciones)
    #expect(a.etapas() == b.etapas())
  }

  @Test func `sumar las últimas da lo mismo que hacerlo entero`() throws {
    let ultima = try #require(paquete.diario.last).f
    // Una de siempre, otra de un artista nuevo y otra que empieza antes de que acabe la anterior.
    let nuevas = [
      Apunte(f: ultima + 400_000, d: 200_000, n: paquete.diario[0].n.uppercased(), a: paquete.diario[0].a, id: ""),
      Apunte(f: ultima + 600_000, d: 200_000, n: "Estreno", a: "Alguien nuevo", id: "x", o: ["Otra más"]),
      Apunte(f: ultima + 700_000, d: 200_000, n: "Cortada", a: "Alguien nuevo", id: "y"),
    ]
    let base = Historial(paquete, zona: madrid)
    let entero = Historial(diario: paquete.diario.juntando(nuevas), paquete: paquete, zona: madrid)
    // De una vez, y de una en una repitiendo las de antes, que es como llegan de Spotify.
    igual(try #require(base.sumando(nuevas, zona: madrid)), entero)
    var h = base
    for n in 1...nuevas.count { h = try #require(h.sumando(Array(nuevas.prefix(n)), zona: madrid)) }
    igual(h, entero)
    #expect(h.escuchas.last?.ms == 100_000)
    #expect(h.indice(cancion: "estreno", de: "ALGUIEN NUEVO").map { h.canciones[$0].titulo } == "Estreno")
    #expect(base.indice(artista: "Alguien nuevo") == nil)
  }

  @Test func `sin nada nuevo se queda igual, y si algo va antes hay que hacerlo entero`() throws {
    let base = Historial(paquete, zona: madrid), ultima = try #require(paquete.diario.last)
    #expect(base.sumando([ultima], zona: madrid)?.escuchas.count == base.escuchas.count)
    let antes = Apunte(f: ultima.f - 1, d: 200_000, n: "Se coló", a: "Alguien", id: "")
    #expect(base.sumando([antes], zona: madrid) == nil)
    #expect(base.sumando([ultima], zona: .gmt) == nil)
  }

  @Test func `buscar encuentra también lo recién sumado`() throws {
    let base = Historial(paquete, zona: madrid), ultima = try #require(paquete.diario.last).f
    base.prepararBusqueda()
    let h = try #require(base.sumando([Apunte(f: ultima + 400_000, d: 200_000, n: "Últimísima", a: "Ñandú Eléctrico", id: "")], zona: madrid))
    #expect(h.buscarArtistas("nandu").map { h.artistas[$0.indice] } == ["Ñandú Eléctrico"])
    #expect(h.buscarArtistas("elec").count == 1)
    #expect(h.buscarCanciones("ULTIMISI").map { h.canciones[$0.indice].titulo } == ["Últimísima"])
    #expect(base.buscarArtistas("nandu").isEmpty)
    #expect(h.buscarCanciones("esto no está").isEmpty)
    #expect(h.buscarArtistas("   ").isEmpty)
  }

  /// Un historial de los grandes: 100.000 escuchas. Los tiempos salen en el resumen de GitHub.
  @Test func `con un historial grande, sumar una es mucho más rápido que contarlo todo`() throws {
    let desde = 1_500_000_000_000.0, muchas = (0..<100_000).map { apunte($0, desde: desde) }
    let otra = apunte(100_000, desde: desde, titulo: "La última")
    let reloj = ContinuousClock()
    let base = Historial(diario: muchas, paquete: nil, zona: madrid)
    var sumado: Historial?, entero: Historial?
    let deSumar = (0..<3).map { _ in reloj.measure { sumado = base.sumando([otra], zona: madrid) } }.min() ?? .zero
    let deEntero = (0..<3).map { _ in reloj.measure { entero = Historial(diario: muchas + [otra], paquete: nil, zona: madrid) } }.min() ?? .zero
    igual(try #require(sumado), try #require(entero))

    base.prepararBusqueda()
    let todas = base.resumen().todasLasCanciones
    let deBuscar = reloj.measure { _ = base.buscarCanciones("cancion 149", entre: todas) }
    print("::notice title=Tiempos::Sumar una: \(deSumar). Todo entero: \(deEntero). Una letra en Buscar: \(deBuscar).")
    #expect(deSumar * 3 < deEntero)
  }
}
