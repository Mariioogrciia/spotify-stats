import AppIntents
import Nucleo
import SwiftUI

enum PeriodoSiri: String, AppEnum {
  case hoy, semana, mes, anio, todo

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Periodo"
  static let caseDisplayRepresentations: [PeriodoSiri: DisplayRepresentation] = [
    .hoy: "hoy", .semana: "esta semana", .mes: "este mes", .anio: "este año", .todo: "en total",
  ]

  var periodo: Periodo {
    switch self {
    case .hoy: .hoy
    case .semana: .semana
    case .mes: .mes
    case .anio: .esteAnio
    case .todo: .todo
    }
  }

  var texto: String {
    switch self {
    case .hoy: "hoy"
    case .semana: "esta semana"
    case .mes: "este mes"
    case .anio: "este año"
    case .todo: "en total"
    }
  }
}

enum FalloSiri: Error, CustomLocalizedStringResourceConvertible {
  case sinSesion, sinDatos, sinArtista(String)

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .sinSesion: "Abre Escuchas y entra con Spotify primero."
    case .sinDatos: "Ahora no puedo leer tu historial. Prueba en un rato."
    case .sinArtista(let nombre): "\(nombre) no está en tu historial."
    }
  }
}

extension Modelo {
  /// Las cuentas al día, también si Siri abre la app por detrás.
  func paraSiri() async throws -> Cuentas {
    guard dentro else { throw FalloSiri.sinSesion }
    await refrescar()
    guard let cuentas else { throw FalloSiri.sinDatos }
    return cuentas
  }
}

struct MinutosIntent: AppIntent {
  static let title: LocalizedStringResource = "Cuánto he escuchado"
  static let description = IntentDescription("Tus minutos de música de hoy, la semana, el mes o el año.")

  @Parameter(title: "Periodo", default: .hoy) var periodo: PeriodoSiri

  static var parameterSummary: some ParameterSummary { Summary("Cuánto he escuchado \(\.$periodo)") }

  @MainActor func perform() async throws -> some IntentResult & ReturnsValue<Int> & ProvidesDialog & ShowsSnippetView {
    let c = try await Modelo.comun.paraSiri(), r = c.resumen(periodo.periodo)
    let artista = r.todosLosArtistas.first.map(c.artista)
    let frase = r.minutos == 0
      ? "No has escuchado música \(periodo.texto)."
      : "Llevas \(r.minutos.enHoras) de música \(periodo.texto)." + (artista.map { " Sobre todo, \($0)." } ?? "")
    return .result(value: r.minutos, dialog: "\(frase)", view: Ficha(grande: r.minutos.enHoras, pequeno: artista.map { "\(periodo.texto), sobre todo \($0)" } ?? periodo.texto, simbolo: "waveform"))
  }
}

struct RachaIntent: AppIntent {
  static let title: LocalizedStringResource = "Mi racha"
  static let description = IntentDescription("Cuántos días seguidos llevas con música.")

  @MainActor func perform() async throws -> some IntentResult & ReturnsValue<Int> & ProvidesDialog & ShowsSnippetView {
    let r = try await Modelo.comun.paraSiri().racha
    let dias = "\(r.dias) \(r.dias == 1 ? "día" : "días")"
    let frase = r.dias == 0 ? "Ahora no tienes racha. Pon una canción y empieza otra."
      : r.hoy ? "Llevas \(dias) con música. Tu récord es de \(r.mejor)." : "Llevas \(dias), pero hoy aún no has puesto nada."
    return .result(value: r.dias, dialog: "\(frase)", view: Ficha(grande: dias, pequeno: "Tu récord: \(r.mejor)", simbolo: "flame.fill"))
  }
}

struct MasEscuchadoIntent: AppIntent {
  static let title: LocalizedStringResource = "A quién escucho más"
  static let description = IntentDescription("Tu artista y tu canción de un periodo.")

  @Parameter(title: "Periodo", default: .semana) var periodo: PeriodoSiri

  static var parameterSummary: some ParameterSummary { Summary("A quién escucho más \(\.$periodo)") }

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
    let c = try await Modelo.comun.paraSiri(), r = c.resumen(periodo.periodo)
    guard let a = r.todosLosArtistas.first else {
      return .result(dialog: "No has escuchado música \(periodo.texto).", view: Ficha(grande: "Nada", pequeno: periodo.texto, simbolo: "moon.zzz"))
    }
    let cancion = r.todasLasCanciones.first.map { " Tu canción: \(c.titulo($0.indice))." } ?? ""
    return .result(
      dialog: "\(c.artista(a)), con \(a.minutos.enHoras) \(periodo.texto).\(cancion)",
      view: Ficha(grande: c.artista(a), pequeno: "\(a.minutos.enHoras) \(periodo.texto)", simbolo: "music.microphone"))
  }
}

/// Un artista de tu historial, para poder nombrarlo en Siri y en Atajos.
struct ArtistaEntidad: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Artista"
  static let defaultQuery = Consulta()
  /// Cuántos se le proponen a Siri: los que más escuchas.
  static let sugeridos = 50

  /// La clave del nombre: el índice cambia cada vez que se recalcula.
  let id: String
  let nombre: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(nombre)") }

  init(_ nombre: String) { (id, self.nombre) = (claveNombre(nombre), nombre) }

  struct Consulta: EntityStringQuery {
    @MainActor func entities(for ids: [String]) async throws -> [ArtistaEntidad] {
      let h = try await Modelo.comun.paraSiri().historial
      return ids.compactMap { h.indice(artista: $0).map { ArtistaEntidad(h.artistas[$0]) } }
    }

    @MainActor func entities(matching texto: String) async throws -> [ArtistaEntidad] {
      let c = try await Modelo.comun.paraSiri()
      return await c.buscar(texto).artistas.prefix(10).map { ArtistaEntidad(c.artista($0)) }
    }

    @MainActor func suggestedEntities() async throws -> [ArtistaEntidad] {
      guard let c = try? await Modelo.comun.paraSiri() else { return [] }
      return c.todo.todosLosArtistas.prefix(ArtistaEntidad.sugeridos).map { ArtistaEntidad(c.artista($0)) }
    }
  }
}

struct ArtistaIntent: AppIntent {
  static let title: LocalizedStringResource = "Cuánto he escuchado a un artista"
  static let description = IntentDescription("El tiempo que llevas con un artista en todo tu historial.")

  @Parameter(title: "Artista") var artista: ArtistaEntidad

  static var parameterSummary: some ParameterSummary { Summary("Cuánto he escuchado a \(\.$artista)") }

  @MainActor func perform() async throws -> some IntentResult & ReturnsValue<Int> & ProvidesDialog & ShowsSnippetView {
    let c = try await Modelo.comun.paraSiri(), xs = c.todo.todosLosArtistas
    guard let k = c.indice(artista: artista.id), let n = xs.firstIndex(where: { $0.indice == k }) else { throw FalloSiri.sinArtista(artista.nombre) }
    let p = xs[n]
    return .result(
      value: p.minutos, dialog: "Llevas \(p.minutos.enHoras) con \(artista.nombre). Es tu número \(n + 1).",
      view: Ficha(grande: p.minutos.enHoras, pequeno: "\(artista.nombre), tu nº \(n + 1)", simbolo: "music.microphone"))
  }
}

struct Atajos: AppShortcutsProvider {
  static let shortcutTileColor = ShortcutTileColor.yellow

  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: MinutosIntent(),
      phrases: [
        "Cuánto he escuchado hoy en \(.applicationName)", "Cuánto he escuchado \(\.$periodo) en \(.applicationName)",
        "Cuánta música llevo \(\.$periodo) en \(.applicationName)", "Mis minutos de \(.applicationName)",
      ], shortTitle: "Mis minutos", systemImageName: "waveform")
    AppShortcut(
      intent: RachaIntent(), phrases: ["Cómo va mi racha en \(.applicationName)", "Mi racha de \(.applicationName)"],
      shortTitle: "Mi racha", systemImageName: "flame.fill")
    AppShortcut(
      intent: MasEscuchadoIntent(),
      phrases: ["A quién escucho más en \(.applicationName)", "A quién escucho más \(\.$periodo) en \(.applicationName)", "Mi artista favorito en \(.applicationName)"],
      shortTitle: "Quién suena más", systemImageName: "music.microphone")
    AppShortcut(
      intent: ArtistaIntent(), phrases: ["Cuánto he escuchado a \(\.$artista) en \(.applicationName)", "Cuánto llevo con \(\.$artista) en \(.applicationName)"],
      shortTitle: "Un artista", systemImageName: "person.wave.2.fill")
    AppShortcut(
      intent: AbrirPantalla(.wrapped), phrases: ["Abre mi Wrapped en \(.applicationName)", "Mi Wrapped de \(.applicationName)"],
      shortTitle: "Mi Wrapped", systemImageName: "sparkles")
  }
}

/// Lo que enseña Siri junto a la respuesta.
private struct Ficha: View {
  let grande: String, pequeno: String, simbolo: String

  var body: some View {
    HStack(spacing: 16) {
      Image(systemName: simbolo).font(.largeTitle).foregroundStyle(Color.acento)
      VStack(alignment: .leading, spacing: 2) {
        Text(grande).cartel().lineLimit(2).minimumScaleFactor(0.6)
        Text(pequeno).foregroundStyle(.secondary)
      }
      Spacer(minLength: 0)
    }
    .padding()
  }
}
