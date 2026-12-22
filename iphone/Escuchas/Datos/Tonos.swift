import SwiftUI

/// El color que manda en una foto, para teñir con él su pantalla.
struct Tono: Hashable, Sendable {
  let matiz: Double, viveza: Double

  /// Suavizado para que la letra se lea encima.
  func color(_ esquema: ColorScheme) -> Color {
    esquema == .dark
      ? Color(hue: matiz, saturation: min(0.75, viveza), brightness: 0.32) : Color(hue: matiz, saturation: min(0.38, viveza * 0.6), brightness: 0.97)
  }
}

@MainActor
enum Tonos {
  private static var sabidos: [URL: Tono] = [:]

  static func sabido(_ url: URL?) -> Tono? { url.flatMap { sabidos[$0] } }

  /// `nil` si no hay foto o es en blanco y negro.
  static func de(_ url: URL?) async -> Tono? {
    guard let url else { return nil }
    if let ya = sabidos[url] { return ya }
    guard let foto = await Imagenes.traer(url, lado: 240), let t = await sacar(foto) else { return nil }
    sabidos[url] = t
    return t
  }

  /// Reparte los puntos por matiz y se queda con el grupo que más color pone.
  @concurrent private static func sacar(_ foto: UIImage) async -> Tono? {
    guard let foto = foto.cgImage else { return nil }
    let n = 24
    var puntos = [UInt8](repeating: 0, count: n * n * 4)
    let pintada = puntos.withUnsafeMutableBytes { m -> Bool in
      guard let c = CGContext(
        data: m.baseAddress, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
      else { return false }
      c.draw(foto, in: CGRect(x: 0, y: 0, width: n, height: n))
      return true
    }
    guard pintada else { return nil }
    var grupos = [(peso: Double, matiz: Double, viveza: Double)](repeating: (0, 0, 0), count: 12)
    for i in stride(from: 0, to: puntos.count, by: 4) {
      let r = Double(puntos[i]) / 255, g = Double(puntos[i + 1]) / 255, b = Double(puntos[i + 2]) / 255
      let alto = max(r, g, b), bajo = min(r, g, b), salto = alto - bajo
      guard salto > 0.08 else { continue }
      let sexto: Double = if alto == r { (g - b) / salto } else if alto == g { 2 + (b - r) / salto } else { 4 + (r - g) / salto }
      let matiz: Double = (sexto < 0 ? sexto + 6 : sexto) / 6, viveza: Double = salto / alto, peso: Double = viveza * alto
      let k = min(11, Int(matiz * 12))
      grupos[k].peso += peso
      grupos[k].matiz += matiz * peso
      grupos[k].viveza += viveza * peso
    }
    guard let g = grupos.max(by: { $0.peso < $1.peso }), g.peso > 6 else { return nil }
    return Tono(matiz: g.matiz / g.peso, viveza: g.viveza / g.peso)
  }
}

private struct FondoDeFoto: ViewModifier {
  @Environment(\.colorScheme) private var esquema
  let url: URL?
  @State private var hallado: Tono?

  func body(content: Content) -> some View {
    let tono = Tonos.sabido(url) ?? hallado
    content
      .background {
        LinearGradient(
          stops: [.init(color: tono?.color(esquema) ?? .resplandor, location: 0), .init(color: .fondo, location: 0.65)], startPoint: .top, endPoint: .bottom)
          .ignoresSafeArea().animation(.smooth, value: tono)
      }
      .task(id: url) { hallado = await Tonos.de(url) }
  }
}

extension View {
  /// El fondo con el color de la foto. Sin foto, el de siempre.
  func fondo(deFoto url: URL?) -> some View { modifier(FondoDeFoto(url: url)) }
}
