import SwiftUI

/// El fondo de cada página del Wrapped: las figuras del mes pasan por delante. Son capas de Core Animation, que mueve
/// el sistema por su cuenta: no gastan nada del hilo de la app, así que ni las escenas 3D ni los toques se atascan.
struct FondoVivo: View {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let mundo: Mundo, pagina: Int
  var suave = false

  var body: some View {
    let f = mundo.fondo(pagina)
    LinearGradient(colors: [f.a, f.b], startPoint: .topLeading, endPoint: .bottomTrailing)
      .overlay { Particulas(mundo: mundo, fondo: f, quieto: quieto).opacity(suave ? 0.4 : 0.8) }
      .ignoresSafeArea()
      .allowsHitTesting(false).accessibilityHidden(true)
  }
}

private struct Particulas: UIViewRepresentable {
  let mundo: Mundo, fondo: Mundo.Fondo, quieto: Bool

  func makeUIView(context: Context) -> Lienzo { Lienzo(mundo, fondo, quieto) }
  func updateUIView(_: Lienzo, context: Context) {}

  final class Lienzo: UIView {
    private let mundo: Mundo, fondo: Mundo.Fondo, quieto: Bool

    init(_ mundo: Mundo, _ fondo: Mundo.Fondo, _ quieto: Bool) {
      (self.mundo, self.fondo, self.quieto) = (mundo, fondo, quieto)
      super.init(frame: .zero)
      clipsToBounds = true
      isUserInteractionEnabled = false
    }
    required init?(coder: NSCoder) { nil }

    override func layoutSubviews() {
      super.layoutSubviews()
      guard layer.sublayers == nil, bounds.width > 0, bounds.height > 0 else { return }
      let acento = silueta(fondo.acento), letra = silueta(fondo.letra)
      for i in 0..<18 { layer.addSublayer(figura(i, i % 3 == 0 ? letra : acento)) }
    }

    private func silueta(_ color: Color) -> CGImage? {
      let lado: CGFloat = 120
      return UIGraphicsImageRenderer(size: .init(width: lado, height: lado)).image { c in
        c.cgContext.translateBy(x: lado / 2, y: lado / 2)
        c.cgContext.scaleBy(x: lado * 0.48, y: lado * 0.48)
        c.cgContext.addPath(mundo.forma.trazo.cgPath)
        c.cgContext.setFillColor(UIColor(color).cgColor)
        c.cgContext.fillPath()
      }.cgImage
    }

    /// Un azar que siempre da lo mismo para la misma figura.
    private func azar(_ i: Int, _ k: Int) -> Double {
      let v = sin(Double(i * 127 + k * 311) + 1.7) * 43_758.5453
      return v - v.rounded(.down)
    }

    private func figura(_ i: Int, _ imagen: CGImage?) -> CALayer {
      // Las de lejos son pequeñas y lentas; las de cerca, grandes, rápidas y más transparentes.
      let cerca = azar(i, 0), radio = 9 + 44 * cerca * cerca, margen = radio * 1.5
      let ancho = bounds.width, alto = bounds.height, fuerza = Float(0.48 - 0.28 * cerca)
      let x = azar(i, 2) * ancho, y = azar(i, 3) * alto, dura = 15 - 8 * cerca, vaiven = 24 + 40 * azar(i, 4)
      let capa = CALayer()
      capa.contents = imagen
      capa.bounds = CGRect(x: 0, y: 0, width: radio * 2, height: radio * 2)
      capa.position = CGPoint(x: x, y: y)
      capa.opacity = fuerza
      capa.transform = CATransform3DMakeRotation(azar(i, 5) * 2 * .pi, 0, 0, 1)
      guard !quieto else { return capa }

      var desde = CGPoint.zero, hasta = CGPoint.zero
      switch mundo.aire {
      case .cae: (desde, hasta) = (.init(x: x - vaiven / 2, y: -margen), .init(x: x + vaiven / 2, y: alto + margen))
      case .sube: (desde, hasta) = (.init(x: x + vaiven / 2, y: alto + margen), .init(x: x - vaiven / 2, y: -margen))
      case .viento: (desde, hasta) = (.init(x: -margen, y: y - vaiven), .init(x: ancho + margen, y: y + vaiven))
      case .flota: (desde, hasta) = (.init(x: x - vaiven, y: y + vaiven), .init(x: x + vaiven, y: y - vaiven))
      case .estalla:
        let a = azar(i, 4) * 2 * .pi
        (desde, hasta) = (.init(x: ancho / 2, y: alto * 0.4), .init(x: ancho / 2 + cos(a) * alto * 0.65, y: alto * 0.4 + sin(a) * alto * 0.65))
      }
      func poner(_ a: CAPropertyAnimation, _ segundos: Double, _ k: Int) {
        a.duration = segundos
        a.repeatCount = .infinity
        // Cada una va por un punto distinto de su recorrido.
        a.timeOffset = azar(i, k) * segundos
        a.isRemovedOnCompletion = false
        capa.add(a, forKey: a.keyPath)
      }
      let viaje = CABasicAnimation(keyPath: "position")
      (viaje.fromValue, viaje.toValue) = (desde, hasta)
      if case .flota = mundo.aire {
        viaje.autoreverses = true
        viaje.timingFunction = .init(name: .easeInEaseOut)
      } else {
        let asoma = CAKeyframeAnimation(keyPath: "opacity")
        (asoma.values, asoma.keyTimes) = ([0, fuerza, fuerza, 0], [0, 0.12, 0.85, 1])
        poner(asoma, dura, 1)
      }
      poner(viaje, dura, 1)
      let gira = CABasicAnimation(keyPath: "transform.rotation.z")
      (gira.fromValue, gira.toValue) = (0, azar(i, 5) > 0.5 ? 2 * Double.pi : -2 * Double.pi)
      poner(gira, 9 + 12 * azar(i, 6), 7)
      let voltea = CABasicAnimation(keyPath: "transform.rotation.y")
      (voltea.fromValue, voltea.toValue) = (0, 2 * Double.pi)
      poner(voltea, 5 + 7 * azar(i, 8), 9)
      return capa
    }
  }
}
