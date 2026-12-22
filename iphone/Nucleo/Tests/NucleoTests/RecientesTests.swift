import Foundation
import Testing

@testable import Nucleo

/// Escuchas inventadas: día (desde 1970), minuto del día en que acaba, título, artista y minutos.
private func historial(_ xs: [(dia: Int, minuto: Int, titulo: String, artista: String, dura: Double)]) -> Historial {
  Historial(
    diario: xs.map { x in
      Apunte(f: Double(x.dia * 86_400 + x.minuto * 60) * 1000, d: x.dura * 60_000, n: x.titulo, a: x.artista, id: "", m: x.dura * 60_000)
    }, paquete: nil, zona: .gmt)
}

struct RecientesTests {
  @Test func `los ratos de un día se cortan con media hora de silencio`() {
    let h = historial([
      (20_000, 600, "Uno", "A", 3), (20_000, 603, "Dos", "A", 3), (20_000, 640, "Tres", "B", 4),
      (20_000, 675, "Uno", "A", 3), (20_001, 10, "Dos", "A", 3),
    ])
    let t = h.tandas(20_000)
    // Entre «Dos» y «Tres» pasan 33 minutos; entre «Tres» y la siguiente, 32.
    #expect(t.map(\.escuchas) == [3..<4, 2..<3, 0..<2])
    #expect(t.last?.ms == 360_000)
    #expect(t.last.map { $0.fin - $0.ini } == 360)
    #expect(h.tandas(19_000).isEmpty)
    #expect(h.diasConMusica == [20_001, 20_000])
  }

  @Test func `lo último va del revés, sin saltadas y con las repetidas juntas`() {
    let h = historial([
      (20_000, 600, "Uno", "A", 3), (20_000, 610, "Dos", "B", 3), (20_000, 611, "Tres", "C", 0.2), (20_000, 614, "Dos", "B", 3), (20_000, 620, "Uno", "A", 4),
    ])
    let u = h.ultimas(2)
    #expect(u.map { h.canciones[$0.cancion].titulo } == ["Uno", "Dos"])
    #expect(u.map(\.veces) == [1, 2])
    #expect(h.ultimas(9).count == 3)
    let deQuien = h.artistas(delDia: 20_000)
    #expect(deQuien.map { h.artistas[$0.indice] } == ["A", "B"])
    #expect(deQuien.map(\.ms) == [420_000, 360_000])
  }

  @Test func `cada día del calendario lleva lo que más sonó`() {
    let marzo = diaCivil(2025, 3, 1)
    let h = historial([
      (marzo - 1, 600, "Febrero", "A", 3), (marzo, 600, "Corta", "A", 2), (marzo, 610, "Larga", "A", 5), (marzo + 30, 600, "Corta", "A", 2), (marzo + 31, 600, "Abril", "A", 2),
    ])
    let c = h.calendario(2025 * 12 + 2)
    #expect(Set(c.keys) == [marzo, marzo + 30])
    #expect(c[marzo].map { h.canciones[$0.cancion].titulo } == "Larga")
    #expect(c[marzo]?.ms == 420_000)
  }

  @Test func `olvidado es lo que ponías mucho y dejaste, no lo que calla contigo`() {
    var xs: [(dia: Int, minuto: Int, titulo: String, artista: String, dura: Double)] = []
    for d in 0..<20 { xs.append((20_000 + d, 600, "Himno", "Antes", 4)) }
    for d in 0..<30 { xs.append((20_100 + d, 600, "Nueva \(d)", "Ahora", 4)) }
    let h = historial(xs), hoy = Reloj.hoy(Date(timeIntervalSince1970: 20_130 * 86_400), zona: .gmt)
    #expect(h.olvidados(deArtistas: true, hoy: hoy).map { h.artistas[$0.indice] } == ["Antes"])
    #expect(h.olvidados(deArtistas: false, hoy: hoy).map(\.hace) == [111])
    // Sin haber puesto otra cosa después, no se ha olvidado: es que no hay datos.
    let solo = historial(Array(xs.prefix(20)))
    #expect(solo.olvidados(deArtistas: true, hoy: hoy).isEmpty)
  }

  @Test func `se compara con lo de antes hasta el mismo punto`() {
    func dias(_ p: Periodo, _ a: Int, _ m: Int, _ d: Int) -> [Int]? {
      let hoy = Reloj.hoy(Date(timeIntervalSince1970: Double(diaCivil(a, m, d)) * 86_400), zona: .gmt)
      return p.anterior(hoy: hoy).map { x in [x.lowerBound, x.upperBound].flatMap { k in let f = fechaCivil(k); return [f.anio, f.mes, f.dia] } }
    }
    #expect(dias(.mes, 2025, 3, 31) == [2025, 2, 1, 2025, 2, 28])
    #expect(dias(.mes, 2025, 1, 10) == [2024, 12, 1, 2024, 12, 10])
    #expect(dias(.esteAnio, 2024, 2, 29) == [2023, 1, 1, 2023, 2, 28])
    #expect(dias(.anio(2022), 2025, 5, 5) == [2021, 1, 1, 2021, 12, 31])
    #expect(dias(.unMes(2025 * 12), 2025, 5, 5) == [2024, 12, 1, 2024, 12, 31])
    // El 12 de marzo de 2025 fue miércoles.
    #expect(dias(.semana, 2025, 3, 12) == [2025, 3, 3, 2025, 3, 5])
    #expect(dias(.todo, 2025, 3, 12) == nil)
  }

  @Test func `lo que sube, lo que baja y lo que entra`() throws {
    let m = diaCivil(2025, 3, 1), abril = diaCivil(2025, 4, 1)
    let h = historial([
      (m, 600, "a", "A", 9), (m, 610, "b", "B", 5), (m, 620, "c", "C", 2),
      (abril, 600, "b", "B", 9), (abril, 610, "a", "A", 5), (abril, 620, "d", "D", 3), (abril, 630, "c", "C", 2),
    ])
    let hoy = Reloj.hoy(Date(timeIntervalSince1970: Double(abril + 3) * 86_400), zona: .gmt)
    let cambios = try #require(h.cambios(.mes, hoy: hoy))
    let puestos = h.resumen(.mes, hoy: hoy).todosLosArtistas.enumerated().map { cambios.artista($1.indice, en: $0) }
    #expect(puestos == [.sube(1), .baja(1), .entra, .baja(1)])
    #expect(h.cambios(.anio(2025), hoy: hoy) == nil)
  }
}

struct AfinidadTests {
  private struct Caso: Decodable {
    let yo: Tarjeta, otro: Tarjeta, tanto: Int, artistas: [[Int]], generos: [String], puente: String?, paraTi: [String], paraEl: [String]
  }

  @Test func `la afinidad con un amigo da lo mismo que en la web`() throws {
    let url = try #require(Bundle.module.url(forResource: "tarjetas", withExtension: "json", subdirectory: "Datos"))
    let casos = try JSONDecoder().decode([Caso].self, from: Data(contentsOf: url))
    for c in casos {
      let r = Afinidad(yo: c.yo, otro: c.otro) { ["artista 75", "artista 80"].contains(claveNombre($0)) }
      #expect(r.tanto == c.tanto)
      #expect(r.artistas.map { [$0.tuPuesto, $0.suPuesto] } == c.artistas)
      #expect(r.generos == c.generos)
      #expect(r.puente.map { "\($0.cancion.nombre)|\($0.cancion.artista)|\($0.deLosDos)" } == c.puente)
      #expect(r.paraTi.map(\.nombre) == c.paraTi)
      #expect(r.paraEl.map(\.nombre) == c.paraEl)
    }
  }

  @Test func `la tarjeta va y vuelve con el formato de la web`() throws {
    let t = Tarjeta(nombre: "Ana", artistas: [("1", "A", ["pop", "rock"]), ("2", "B", ["rock"])], canciones: [.init(id: "x", nombre: "Uno", artista: "A")])
    let texto = String(decoding: try JSONEncoder().encode(t), as: UTF8.self)
    #expect(texto.contains(#"["1","A",[0,1]]"#))
    #expect(texto.contains(#"["2","B",[1]]"#))
    #expect(try JSONDecoder().decode(Tarjeta.self, from: Data(texto.utf8)) == t)
  }
}
