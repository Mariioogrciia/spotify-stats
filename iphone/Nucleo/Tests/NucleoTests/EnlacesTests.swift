import Foundation
import Testing

@testable import Nucleo

@Suite struct EnlacesTests {
  @Test(arguments: [
    "https://escuchas-seven.vercel.app/#amigo/abcd2345", "com.mariioogrciia.escuchas://amigo/abcd2345", "  ABCD2345\n", "abcd2345",
    "Añádeme en Escuchas https://escuchas-seven.vercel.app/#amigo/abcd2345 ya",
  ])
  func sacaElCodigo(_ texto: String) { #expect(codigoDeAmigo(texto) == "abcd2345") }

  @Test(arguments: ["", "hola", "abcd234", "abcd23456", "https://escuchas-seven.vercel.app/#amigo/abc", "abcd-345", "https://escuchas-seven.vercel.app/#amigos"])
  func loDemasNoVale(_ texto: String) { #expect(codigoDeAmigo(texto) == nil) }

  /// A partir de las diez de la noche se saltaba al día de después.
  @Test(arguments: [0, 12, 21, 22, 23])
  func laMedianocheEsLaDeHoy(_ hora: Int) throws {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = try #require(TimeZone(identifier: "Europe/Madrid"))
    let ahora = try #require(cal.date(from: DateComponents(year: 2026, month: 12, day: 24, hour: hora, minute: 30)))
    #expect(Reloj.medianoche(tras: ahora, calendario: cal) == cal.date(from: DateComponents(year: 2026, month: 12, day: 25)))
  }

  /// La noche del cambio de hora dura 25 horas.
  @Test func laDelCambioDeHora() throws {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = try #require(TimeZone(identifier: "Europe/Madrid"))
    let ahora = try #require(cal.date(from: DateComponents(year: 2026, month: 10, day: 25, hour: 0, minute: 30)))
    #expect(Reloj.medianoche(tras: ahora, calendario: cal) == cal.date(from: DateComponents(year: 2026, month: 10, day: 26)))
  }
}
