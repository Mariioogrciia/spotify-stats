import Observation
import SwiftUI

/// Las paletas de la web (src/css/panel.css), con los mismos colores.
enum Paleta: String, CaseIterable, Identifiable, Sendable {
  case sistema, cartel, riso, cobalto, noche

  var id: Self { self }

  var nombre: LocalizedStringResource {
    switch self {
    case .sistema: "Como el iPhone"
    case .cartel: "Cartel"
    case .riso: "Riso"
    case .cobalto: "Cobalto"
    case .noche: "Noche"
    }
  }

  var esquema: ColorScheme? {
    switch self {
    case .sistema: nil
    case .noche: .dark
    case .cartel, .riso, .cobalto: .light
    }
  }

  var fondo: Color { uno(0xFFF0C2, 0xFFDCEB, 0xD9E1FF, 0x0E0C22) }
  var tarjeta: Color { uno(0xFFFFFF, 0xFFFCF7, 0xFFFFFF, 0x1A1738) }
  /// Lo alto de cada pantalla: la marca, suavizada. En «Noche», violeta: el amarillo, oscurecido, sale verdoso.
  var resplandor: Color { uno(0xFFDB7A, 0xFFB3D3, 0xA9BBFF, 0x3D2F86) }
  var marca: Color { uno(0xFFC72C, 0xFF7AB6, 0x2443FF, 0xFFC72C) }
  var sobreMarca: Color { uno(0x17154A, 0x172C7E, 0xFFFFFF, 0x17154A) }
  var tinta: Color { uno(0x17154A, 0x172C7E, 0x0D1A63, 0xF6F4FF) }
  var acento: Color { uno(0xC4213F, 0xC8125F, 0x2443FF, 0xFF6BAE) }

  /// El texto secundario. El gris del sistema se queda en 3,4 de contraste sobre estos fondos; hace falta 4,5.
  var apagado: Color { uno(0x5D5D6A, 0x675C52, 0x4F5570, 0xABA7D3) }
  /// La letra de los botones del color de acento: sobre el rosa de «Noche», el blanco no se lee.
  var sobreAcento: Color { uno(0xFFFFFF, 0xFFFFFF, 0xFFFFFF, 0x17154A) }

  private func uno(_ cartel: UInt32, _ riso: UInt32, _ cobalto: UInt32, _ noche: UInt32) -> Color {
    switch self {
    case .sistema: Color(claro: cartel, oscuro: noche)
    case .cartel: Color(claro: cartel, oscuro: cartel)
    case .riso: Color(claro: riso, oscuro: riso)
    case .cobalto: Color(claro: cobalto, oscuro: cobalto)
    case .noche: Color(claro: noche, oscuro: noche)
    }
  }

  // En la carpeta compartida, para que los widgets la sigan.
  private static let clave = "paleta"
  private static var cajon: UserDefaults { UserDefaults(suiteName: "group.com.mariioogrciia.escuchas") ?? .standard }

  static var guardada: Paleta {
    #if DEBUG
      if let p = ProcessInfo.processInfo.environment["DEMO_PALETA"].flatMap(Paleta.init) { return p }
    #endif
    return cajon.string(forKey: clave).flatMap(Paleta.init) ?? .sistema
  }

  func guardar() { Self.cajon.set(rawValue, forKey: Self.clave) }
}

/// La paleta elegida. Los colores de abajo la leen, así que al cambiarla se repinta todo solo.
@MainActor @Observable
final class Colores {
  static let comun = Colores()
  var paleta = Paleta.guardada { didSet { paleta.guardar() } }
}

extension Color {
  @MainActor static var fondo: Color { Colores.comun.paleta.fondo }
  @MainActor static var tarjeta: Color { Colores.comun.paleta.tarjeta }
  @MainActor static var resplandor: Color { Colores.comun.paleta.resplandor }
  @MainActor static var marca: Color { Colores.comun.paleta.marca }
  @MainActor static var sobreMarca: Color { Colores.comun.paleta.sobreMarca }
  @MainActor static var tinta: Color { Colores.comun.paleta.tinta }
  @MainActor static var acento: Color { Colores.comun.paleta.acento }
  @MainActor static var apagado: Color { Colores.comun.paleta.apagado }
  @MainActor static var sobreAcento: Color { Colores.comun.paleta.sobreAcento }

  /// Los de la marca, que no cambian: entrada, Wrapped y carteles.
  static let amarillo = Color(claro: 0xFFC72C, oscuro: 0xFFC72C)
  static let noche = Color(claro: 0x17154A, oscuro: 0x17154A)
  static let rosa = Color(claro: 0xFF7AB6, oscuro: 0xFF7AB6)
  static let azul = Color(claro: 0x2443FF, oscuro: 0x2443FF)
  static let rojo = Color(claro: 0xD42A24, oscuro: 0xD42A24)

  init(claro: UInt32, oscuro: UInt32) {
    self.init(uiColor: UIColor { UIColor(hex: $0.userInterfaceStyle == .dark ? oscuro : claro) })
  }
}

extension UIColor {
  fileprivate convenience init(hex: UInt32) {
    self.init(
      red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
  }
}

extension View {
  /// La letra de cartel: la del sistema, muy negra y comprimida.
  func cartel(_ estilo: Font.TextStyle = .largeTitle) -> some View {
    font(.system(estilo, weight: .black)).fontWidth(.compressed)
  }
}

/// Un titular de tamaño propio que crece si se agranda la letra del iPhone, sin comerse la pantalla.
private struct Letrero: ViewModifier {
  @ScaledMetric private var cuerpo: CGFloat
  private let tope: CGFloat

  init(_ n: CGFloat) {
    _cuerpo = ScaledMetric(wrappedValue: n, relativeTo: .largeTitle)
    tope = n * 1.4
  }

  func body(content: Content) -> some View { content.font(.system(size: min(cuerpo, tope), weight: .black)).fontWidth(.compressed) }
}

extension View {
  func letrero(_ cuerpo: CGFloat) -> some View { modifier(Letrero(cuerpo)) }
}

extension Int {
  /// «1 h 24 min» o «48 min».
  var enHoras: String {
    self < 60 ? "\(self) min" : self % 60 == 0 ? "\((self / 60).formatted()) h" : "\((self / 60).formatted()) h \(self % 60) min"
  }
}
