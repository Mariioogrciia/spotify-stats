import Nucleo
import SwiftUI

/// Las figuras de cada mes. La misma silueta sirve para el fondo en 2D y para las piezas en 3D.
enum Forma: CaseIterable {
  case copo, corazon, trebol, gota, flor, sol, estrellaDeMar, confeti, hexagono, calabaza, hoja, estrella, destello

  /// La silueta, en sentido contrario a las agujas y con el centro dentro (y hacia arriba).
  var puntos: [SIMD2<Float>] {
    let n = 120
    var xs = (0..<n).map { i -> SIMD2<Float> in
      let t = 2 * Float.pi * Float(i) / Float(n)
      func polar(_ r: Float) -> SIMD2<Float> { [r * cos(t), r * sin(t)] }
      switch self {
      case .copo: return polar(0.24 + 0.76 * pow(abs(cos(3 * t)), 9) + 0.16 * pow(abs(sin(3 * t)), 9))
      case .corazon:
        let seno: Float = sin(t), x: Float = 16 * seno * seno * seno
        let alto: Float = 13 * cos(t) - 5 * cos(2 * t), bajo: Float = 2 * cos(3 * t) + cos(4 * t)
        return SIMD2<Float>(x, alto - bajo) / 17
      case .trebol: return polar(0.3 + 0.7 * pow(abs(cos(2 * t)), 0.6))
      case .gota: return [0.62 * sin(t) * pow(abs(sin(t / 2)), 1.6), cos(t)]
      case .flor: return polar(0.62 + 0.38 * cos(5 * t))
      case .sol: return polar(0.6 + 0.4 * pow(abs(cos(6 * t)), 4))
      case .estrellaDeMar: return polar(0.4 + 0.6 * pow((cos(5 * t - .pi / 2) + 1) / 2, 1.4))
      case .confeti: return [cos(t) * 0.45 / max(abs(cos(t)), abs(sin(t))), sin(t) / max(abs(cos(t)), abs(sin(t)))]
      case .hexagono: return polar(0.87 / cos((t.truncatingRemainder(dividingBy: .pi / 3)) - .pi / 6))
      case .calabaza: return [(0.84 + 0.12 * abs(cos(3 * t))) * cos(t), (0.72 + 0.1 * abs(cos(3 * t))) * sin(t)]
      case .hoja: return [0.52 * sin(t) * abs(sin(t)), cos(t)]
      case .estrella:
        let punta = abs((5 * t / (2 * .pi) - 0.25 * 5).truncatingRemainder(dividingBy: 1))
        return polar(0.42 + 0.58 * abs(2 * punta - 1))
      case .destello: return polar(pow(pow(abs(cos(t)), 0.7) + pow(abs(sin(t)), 0.7), -1.43))
      }
    }
    let area = xs.indices.reduce(Float(0)) { s, i in
      let a = xs[i], b = xs[(i + 1) % n]
      return s + a.x * b.y - b.x * a.y
    }
    if area < 0 { xs.reverse() }
    return xs
  }

  /// Un trazo de radio 1 centrado en el origen, con la y hacia abajo.
  var trazo: Path {
    Path { p in
      p.addLines(puntos.map { CGPoint(x: Double($0.x), y: -Double($0.y)) })
      p.closeSubpath()
    }
  }
}

/// El diseño de un Wrapped: cada mes tiene colores, figura, movimiento y composición propios.
struct Mundo {
  enum Aire { case cae, sube, flota, viento, estalla }
  struct Fondo {
    let a: Color, b: Color, clara: Bool, acento: Color
    var letra: Color { clara ? .noche : .white }
  }

  let forma: Forma, aire: Aire, lema: String
  private let fondos: [Fondo]
  /// Qué composición de las tres usa cada página.
  let portada: Int, cifras: Int, dias: Int, artista: Int, canciones: Int

  func fondo(_ pagina: Int) -> Fondo { fondos[pagina % fondos.count] }

  private init(
    _ forma: Forma, _ aire: Aire, _ lema: String, _ orden: (Int, Int, Int, Int, Int), claro: UInt32, oscuro: UInt32, _ xs: [(UInt32, UInt32)]
  ) {
    (self.forma, self.aire, self.lema) = (forma, aire, lema)
    (portada, cifras, dias, artista, canciones) = orden
    // Se alternan claros y oscuros. `claro` y `oscuro`: el color que destaca sobre cada uno.
    fondos = xs.enumerated().map { i, x in
      Fondo(a: .fijo(x.0), b: .fijo(x.1), clara: i % 2 == 0, acento: .fijo(i % 2 == 0 ? claro : oscuro))
    }
  }

  static func de(_ r: Repaso) -> Mundo {
    switch r {
    case .mes(let k): meses[k % 12]
    case .anio: anio
    }
  }

  private static let anio = Mundo(
    .destello, .estalla, "Doce meses en un disco.", (0, 2, 0, 0, 2), claro: 0xD42A24, oscuro: 0xFFC72C,
    [(0xFFC72C, 0xFFDB7A), (0x17154A, 0x2D2570), (0xFF7AB6, 0xFFA3CB), (0x2138D9, 0x17154A)])

  private static let meses: [Mundo] = [
    .init(.copo, .cae, "Frío fuera, música dentro.", (2, 0, 1, 1, 0), claro: 0x2443FF, oscuro: 0xBFE3FF,
      [(0xBFE3FF, 0x8CC8FF), (0x0B2A5B, 0x17508F), (0xE8F5FF, 0xB9DCF7), (0x123C7A, 0x0A1F4A)]),
    .init(.corazon, .sube, "Corto, pero intenso.", (1, 1, 2, 0, 1), claro: 0xD6174F, oscuro: 0xFFB0CD,
      [(0xFF9EC4, 0xFF7AB6), (0x8E0F3C, 0xB51B40), (0xFFD3E2, 0xFFB0CD), (0x5A0A33, 0x9A1250)]),
    .init(.trebol, .viento, "Aires nuevos.", (0, 2, 1, 2, 2), claro: 0x0B7A53, oscuro: 0xCBEE8A,
      [(0xB8F2C8, 0x7FE0A0), (0x0B4A3A, 0x0F6B4F), (0xE9FBC9, 0xCBEE8A), (0x073B4C, 0x0E5E6F)]),
    .init(.gota, .cae, "Canciones mil.", (2, 1, 0, 1, 1), claro: 0x5B3DF5, oscuro: 0xBDE8FF,
      [(0xC9C2FF, 0xA99BFF), (0x2B1B6B, 0x4A2FA8), (0xBDE8FF, 0x93CDF5), (0x16324F, 0x27527D)]),
    .init(.flor, .flota, "En plena flor.", (1, 0, 2, 2, 0), claro: 0xC2246B, oscuro: 0xFFE08A,
      [(0xFFC4DD, 0xFFE08A), (0x0F5132, 0x1B7A48), (0xFFF0A8, 0xFFD24D), (0x7A1248, 0xB0226C)]),
    .init(.sol, .flota, "Ya huele a verano.", (2, 2, 0, 0, 2), claro: 0xC43E05, oscuro: 0xFFD24D,
      [(0xFFD24D, 0xFFB238), (0xA8370B, 0x8E2A08), (0xFFE9A3, 0xFFC861), (0x0B3C5D, 0x14608F)]),
    .init(.estrellaDeMar, .sube, "Con sabor a sal.", (0, 0, 2, 1, 1), claro: 0xC93A1C, oscuro: 0xFFE3A8,
      [(0x8DEBE3, 0x5CD0DC), (0x064663, 0x0A6E8A), (0xFFE3A8, 0xFFC98A), (0x043A54, 0x0B5C7A)]),
    .init(.confeti, .estalla, "De fiesta en fiesta.", (1, 2, 1, 2, 0), claro: 0x7B1FE0, oscuro: 0x3DF5C4,
      [(0xFF8FD0, 0xFFB35C), (0x3B0A63, 0x6A1B9A), (0xFFF06B, 0xFFD13B), (0x14063A, 0x3A1078)]),
    .init(.hexagono, .flota, "Vuelta a la rutina.", (0, 1, 1, 0, 2), claro: 0xB51F1A, oscuro: 0xFFC72C,
      [(0xFFC72C, 0xFFB400), (0x1C2FB8, 0x2443FF), (0xFFE9C2, 0xFFD08F), (0xA31A16, 0xC4271F)]),
    .init(.calabaza, .sube, "De miedo.", (2, 0, 2, 2, 1), claro: 0x5B1A8C, oscuro: 0xFF8A1F,
      [(0xFF9A3D, 0xFFB35C), (0x1A0B2E, 0x3A1655), (0xC9F25E, 0xA4DB3A), (0x2A0E0A, 0x5E1E0B)]),
    .init(.hoja, .viento, "Para poner en bucle bajo la manta.", (1, 1, 0, 1, 0), claro: 0x8E2F12, oscuro: 0xF0B46A,
      [(0xF0B46A, 0xE0985A), (0x4A1D12, 0x73311B), (0xF7DFB5, 0xEBC27E), (0x23321F, 0x3E5434)]),
    .init(.estrella, .cae, "Y que no pare la fiesta.", (0, 2, 2, 0, 2), claro: 0xB3141F, oscuro: 0xFFD24D,
      [(0xFFB3AE, 0xFF938C), (0x0B3D2E, 0x13603F), (0xF3E6C8, 0xE8CF95), (0x7C0F1B, 0xA81D2A)]),
  ]
}

extension Color {
  static func fijo(_ hex: UInt32) -> Color { Color(claro: hex, oscuro: hex) }
}

/// El fondo vivo de cada página: los dos colores se mezclan despacio y las figuras del mes pasan por delante.
struct FondoVivo: View {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let mundo: Mundo, pagina: Int

  var body: some View {
    let f = mundo.fondo(pagina), trazo = mundo.forma.trazo
    TimelineView(.animation(minimumInterval: 1 / 40, paused: quieto)) { reloj in
      let t = quieto ? 20 : reloj.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 10_000)
      ZStack {
        MeshGradient(width: 3, height: 3, points: malla(t), colors: [f.a, f.a, f.b, f.a, f.b, f.a, f.b, f.a, f.b])
        Canvas { lienzo, tamano in
          for i in 0..<26 { pintar(i, t, trazo, f, tamano, &lienzo) }
        }
      }
    }
    .ignoresSafeArea()
    .accessibilityHidden(true)
  }

  private func malla(_ t: Double) -> [SIMD2<Float>] {
    let x = Float(0.5 + 0.28 * sin(t * 0.5)), y = Float(0.5 + 0.28 * cos(t * 0.37)), z = Float(0.5 + 0.2 * sin(t * 0.61 + 1))
    return [[0, 0], [z, 0], [1, 0], [0, y], [x, y], [1, 1 - y], [0, 1], [1 - z, 1], [1, 1]]
  }

  /// Un azar que siempre da lo mismo para la misma figura.
  private func azar(_ i: Int, _ k: Int) -> Double { let v = sin(Double(i * 127 + k * 311) + 1.7) * 43_758.5453; return v - v.rounded(.down) }

  private func pintar(_ i: Int, _ t: Double, _ trazo: Path, _ f: Mundo.Fondo, _ tamano: CGSize, _ lienzo: inout GraphicsContext) {
    // Las de lejos son pequeñas y lentas; las de cerca, grandes, rápidas y más transparentes.
    let cerca = azar(i, 0), radio = 9 + 46 * cerca * cerca, ritmo = 0.035 + 0.07 * cerca
    let vuelta = (azar(i, 1) + t * ritmo).truncatingRemainder(dividingBy: 1)
    let margen = radio * 1.5, alto = tamano.height + 2 * margen, ancho = tamano.width + 2 * margen
    var x = azar(i, 2) * ancho - margen, y = azar(i, 3) * alto - margen, crece = 1.0
    switch mundo.aire {
    case .cae: (x, y) = (x + sin(t * 0.8 + Double(i)) * 24, vuelta * alto - margen)
    case .sube: (x, y) = (x + sin(t * 1.1 + Double(i)) * 18, (1 - vuelta) * alto - margen)
    case .viento: (x, y) = (vuelta * ancho - margen, y + sin(t * 1.3 + Double(i) * 2) * 46)
    case .flota: (x, y) = (x + sin(t * 0.5 + Double(i)) * 34, y + cos(t * 0.43 + Double(i) * 1.7) * 34)
    case .estalla:
      let a = azar(i, 4) * 2 * .pi, r = vuelta * tamano.height * 0.65
      (x, y, crece) = (tamano.width / 2 + cos(a) * r, tamano.height * 0.42 + sin(a) * r, 0.3 + vuelta)
    }
    var c = lienzo
    c.opacity = (0.5 - 0.3 * cerca) * min(1, min(vuelta, 1 - vuelta) * 8)
    c.translateBy(x: x, y: y)
    c.rotate(by: .radians(t * (azar(i, 5) - 0.5) * 1.6 + Double(i)))
    // De canto a de frente: parece que dan vueltas en el aire.
    c.scaleBy(x: radio * crece * (0.35 + 0.65 * abs(cos(t * (0.5 + azar(i, 6)) + Double(i)))), y: radio * crece)
    c.fill(trazo, with: .color(i % 3 == 0 ? f.letra.opacity(0.55) : f.acento))
  }
}
