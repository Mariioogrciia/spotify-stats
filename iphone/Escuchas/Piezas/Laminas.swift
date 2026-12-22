import Nucleo
import SwiftUI

extension Repaso {
  /// Para recordar cuál se ha visto.
  var clave: String {
    switch self {
    case .mes(let k): "m\(k)"
    case .anio(let a): "a\(a)"
    }
  }

  /// «noviembre de 2026» o «2026».
  var nombre: String {
    switch self {
    case .mes(let k): nombreMes(k)
    case .anio(let a): String(a)
    }
  }
}

/// La portada de un Wrapped, como la funda de un disco: cada mes, con su figura, sus colores y una de tres composiciones.
struct Funda: View {
  let repaso: Repaso
  var detras = false

  var body: some View {
    let m = Mundo.de(repaso), f = m.fondo(m.portada == 1 ? 1 : 0)
    GeometryReader { g in
      let l = g.size.width
      ZStack(alignment: .topLeading) {
        LinearGradient(colors: [f.a, f.b], startPoint: .topLeading, endPoint: .bottomTrailing)
        Canvas { c, _ in dibujo(m, f, l, c) }
        VStack(alignment: .leading, spacing: -l * 0.03) {
          Text("ESCUCHAS.").font(.system(size: l * 0.07, weight: .black)).fontWidth(.compressed)
          if m.portada != 1 { Spacer(minLength: 0) }
          switch repaso {
          case _ where detras: grande("MI MÚSICA", l * 0.2)
          case .mes(let k):
            grande(soloMes(k).uppercased(), l * (m.portada == 2 ? 0.28 : 0.36))
            grande(String(k / 12), l * 0.17)
          case .anio(let a):
            grande("MI AÑO", l * 0.17)
            grande(String(a), l * 0.5)
          }
          if m.portada == 1 { Spacer(minLength: 0) }
        }
        .foregroundStyle(f.letra)
        .padding(l * 0.07)
      }
    }
    .aspectRatio(1, contentMode: .fit)
    .clipped()
    .dynamicTypeSize(.large)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Wrapped de \(repaso.nombre)")
  }

  private func dibujo(_ m: Mundo, _ f: Mundo.Fondo, _ l: Double, _ c: GraphicsContext) {
    func figura(_ x: Double, _ y: Double, _ r: Double, _ giro: Double, _ color: Color, _ opaca: Double = 1) {
      var d = c
      d.opacity = opaca
      d.translateBy(x: x * l, y: y * l)
      d.rotate(by: .radians(giro))
      d.scaleBy(x: r * l, y: r * l)
      d.fill(m.forma.trazo, with: .color(color))
    }
    switch m.portada {
    case 0:
      // Una enorme, que se sale por la esquina, con su eco.
      figura(0.74, 0.3, 0.52, 0.2, f.acento, 0.28)
      figura(0.74, 0.3, 0.36, 0.2, f.acento)
    case 1:
      // Una lluvia ordenada en la mitad de abajo.
      for fila in 0..<4 {
        for col in 0..<6 {
          let r = 0.035 + 0.012 * Double(fila)
          figura(0.08 + 0.17 * Double(col) + (fila % 2 == 0 ? 0.08 : 0), 0.62 + 0.11 * Double(fila), r, Double(col + fila) * 0.5, (col + fila) % 3 == 0 ? f.letra : f.acento)
        }
      }
    default:
      // Un anillo alrededor de una grande, arriba.
      figura(0.5, 0.36, 0.17, 0, f.acento)
      for i in 0..<12 {
        let a = Double(i) / 12 * 2 * .pi
        figura(0.5 + 0.3 * cos(a), 0.36 + 0.3 * sin(a), 0.045, a, i % 2 == 0 ? f.letra : f.acento, 0.9)
      }
    }
  }

  private func grande(_ texto: String, _ cuerpo: CGFloat) -> some View {
    Text(texto).font(.system(size: cuerpo, weight: .black)).fontWidth(.compressed).lineLimit(1).minimumScaleFactor(0.3)
  }
}

/// La cara de un vinilo, con la foto en la galleta.
struct CaraDisco: View {
  let color: Color, foto: UIImage?
  /// Lo que ocupa la etiqueta del centro.
  var galleta = 0.36

  var body: some View {
    GeometryReader { g in
      let l = g.size.width
      ZStack {
        Color(claro: 0x0D0D10, oscuro: 0x0D0D10)
        ForEach(0..<14, id: \.self) { i in
          Circle().stroke(.white.opacity(i % 4 == 0 ? 0.16 : 0.07), lineWidth: 1).padding(l * (0.03 + 0.021 * Double(i)))
        }
        // El brillo de los surcos, que delata que gira.
        AngularGradient(colors: [.clear, .white.opacity(0.28), .clear, .clear, .white.opacity(0.2), .clear, .clear], center: .center)
        Group {
          if let foto { Image(uiImage: foto).resizable().scaledToFill() } else { color }
        }
        .frame(width: l * galleta, height: l * galleta).clipShape(.circle)
        Circle().fill(Color(claro: 0x0D0D10, oscuro: 0x0D0D10)).frame(width: l * 0.035)
      }
      .frame(width: l, height: l)
      .clipShape(.circle)
    }
    .aspectRatio(1, contentMode: .fit)
  }
}

struct CaraCromo: View {
  let nombre: String, detalle: String, foto: UIImage?, color: Color

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Retrato(foto: foto, inicial: nombre).frame(width: 236, height: 236).clipShape(.rect(cornerRadius: 12))
      Text(nombre).font(.system(size: 54, weight: .black)).fontWidth(.compressed).lineLimit(1).minimumScaleFactor(0.4)
      Text(detalle).font(.system(size: 15, weight: .semibold))
      Spacer(minLength: 0)
    }
    .foregroundStyle(.white)
    .padding(12)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(LinearGradient(colors: [color, .noche], startPoint: .topLeading, endPoint: .bottomTrailing))
    .overlay { RoundedRectangle(cornerRadius: 15).strokeBorder(Color.amarillo, lineWidth: 5) }
    .dynamicTypeSize(.large)
  }
}

struct DorsoCromo: View {
  var body: some View {
    ZStack {
      Color.noche
      ForEach([1.2, 0.9, 0.6, 0.3], id: \.self) { Circle().stroke(Color.amarillo, lineWidth: 16).scaleEffect($0) }
      Text("ESCUCHAS.").font(.system(size: 58, weight: .black)).fontWidth(.compressed).foregroundStyle(.white).padding(8).background(Color.rojo)
    }
    .clipped()
    .dynamicTypeSize(.large)
  }
}

/// Una foto ya descargada o, si no la hay, la inicial.
struct Retrato: View {
  let foto: UIImage?, inicial: String

  var body: some View {
    Color.amarillo.overlay {
      if let foto {
        Image(uiImage: foto).resizable().scaledToFill()
      } else {
        GeometryReader { g in
          Text(inicial.prefix(1).uppercased()).font(.system(size: g.size.height * 0.85, weight: .black)).fontWidth(.compressed)
            .foregroundStyle(Color.noche).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
    }
    .clipped()
  }
}
