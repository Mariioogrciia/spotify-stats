import SwiftUI

/// Los colores de Escuchas: «Cartel» en claro y «Noche» en oscuro.
extension Color {
  static let fondo = Color(claro: 0xFFF0C2, oscuro: 0x0E0C22)
  static let tarjeta = Color(claro: 0xFFFFFF, oscuro: 0x1A1738)
  static let marca = Color(claro: 0xFFC72C, oscuro: 0xFFC72C)
  /// Lo alto de cada pantalla: amarillo en claro y violeta en oscuro (el amarillo, oscurecido, sale verdoso).
  static let resplandor = Color(claro: 0xFFDB7A, oscuro: 0x3D2F86)
  static let sobreMarca = Color(claro: 0x17154A, oscuro: 0x17154A)
  static let noche = Color(claro: 0x17154A, oscuro: 0x17154A)
  static let rosa = Color(claro: 0xFF7AB6, oscuro: 0xFF7AB6)
  static let azul = Color(claro: 0x2443FF, oscuro: 0x2443FF)
  static let rojo = Color(claro: 0xD42A24, oscuro: 0xD42A24)
  static let tinta = Color(claro: 0x17154A, oscuro: 0xF6F4FF)
  static let acento = Color(claro: 0xC4213F, oscuro: 0xFF6BAE)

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

extension Int {
  /// «1 h 24 min» o «48 min».
  var enHoras: String {
    self < 60 ? "\(self) min" : self % 60 == 0 ? "\((self / 60).formatted()) h" : "\((self / 60).formatted()) h \(self % 60) min"
  }
}
