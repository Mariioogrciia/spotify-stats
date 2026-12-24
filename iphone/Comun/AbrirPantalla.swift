import AppIntents
import Foundation
import Nucleo
import Observation

/// A dónde se puede ir desde Siri, un widget o el Centro de control.
enum Pantalla: String, AppEnum {
  case inicio, historial, playlists, amigos, buscar, wrapped

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Pantalla"
  static let caseDisplayRepresentations: [Pantalla: DisplayRepresentation] = [
    .inicio: "Inicio", .historial: "Historial", .playlists: "Biblioteca", .amigos: "Amigos", .buscar: "Buscar", .wrapped: "Wrapped",
  ]
}

@MainActor @Observable
final class Navegador {
  static let comun = Navegador()

  var pestana = Pantalla.inicio
  var wrapped = false
  /// El código del enlace de un amigo, hasta que Amigos lo enseña.
  var invitacion: String?

  func ir(a pantalla: Pantalla) {
    wrapped = pantalla == .wrapped
    if pantalla != .wrapped { pestana = pantalla }
  }

  /// `com.mariioogrciia.escuchas://ir/historial`, desde los widgets, o `…://amigo/<código>`, desde la web.
  func abrir(_ url: URL) {
    if url.host() == "amigo", let codigo = codigoDeAmigo(url.absoluteString) {
      invitacion = codigo
      ir(a: .amigos)
    }
    if url.host() == "ir", let p = Pantalla(rawValue: url.lastPathComponent) { ir(a: p) }
  }
}

struct AbrirPantalla: AppIntent {
  static let title: LocalizedStringResource = "Abrir una pantalla"
  static let supportedModes: IntentModes = .foreground

  @Parameter(title: "Pantalla") var pantalla: Pantalla

  init() {}
  init(_ pantalla: Pantalla) { self.pantalla = pantalla }

  @MainActor func perform() async throws -> some IntentResult {
    Navegador.comun.ir(a: pantalla)
    return .result()
  }
}
