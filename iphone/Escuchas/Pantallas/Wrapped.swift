import Nucleo
import SwiftUI

/// Tu Wrapped, cuando quieras: historias a pantalla completa y un cartel para compartir.
struct WrappedPantalla: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  @State private var periodo = Periodo.esteAnio
  @State private var pagina = Demo.pagina

  private let paginas = 6

  var body: some View {
    ZStack {
      if let c = modelo.cuentas {
        let r = c.resumen(periodo)
        ZStack {
          fondo.ignoresSafeArea()
          historia(c, r).padding(26).padding(.vertical, 70).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .id("\(pagina)-\(periodo)")
            .transition(.blurReplace)
        }
        .contentShape(.rect)
        .gesture(SpatialTapGesture().onEnded { mover($0.location.x < 120 ? -1 : 1) })
        .accessibilityAction(named: "Siguiente") { mover(1) }
        .accessibilityAction(named: "Anterior") { mover(-1) }
        mandos(c, r)
      } else {
        SinDatos()
        VStack { HStack { Spacer(); botonCerrar }; Spacer() }.padding()
      }
    }
    .foregroundStyle(color)
    .environment(\.colorScheme, clara ? .light : .dark)
    .sensoryFeedback(.impact(weight: .light), trigger: pagina)
    .statusBarHidden()
  }

  private func mover(_ n: Int) {
    let nueva = pagina + n
    if (0..<paginas).contains(nueva) { withAnimation(.smooth(duration: 0.45)) { pagina = nueva } }
  }

  private var fondo: Color {
    [Color.marca, Color(claro: 0x17154A, oscuro: 0x17154A), Color(claro: 0xFF7AB6, oscuro: 0xFF7AB6), Color(claro: 0x2443FF, oscuro: 0x2443FF), Color(claro: 0xD42A24, oscuro: 0xB01F1A), Color.marca][pagina]
  }

  /// Las páginas claras llevan letra y cristal claros aunque el iPhone esté en oscuro, y al revés.
  private var clara: Bool { [0, 2, 5].contains(pagina) }
  private var color: Color { clara ? .sobreMarca : .white }

  private var botonCerrar: some View {
    Button("Cerrar", systemImage: "xmark") { cerrar() }.labelStyle(.iconOnly).buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.large)
  }

  private func mandos(_ c: Cuentas, _ r: Resumen) -> some View {
    VStack(spacing: 14) {
      HStack(spacing: 5) {
        ForEach(0..<paginas, id: \.self) { Capsule().opacity($0 <= pagina ? 1 : 0.3).frame(height: 4) }
      }
      .accessibilityElement(children: .ignore).accessibilityLabel("\(pagina + 1) de \(paginas)")
      HStack {
        Menu {
          Picker("Periodo", selection: $periodo) {
            Text("Este año").tag(Periodo.esteAnio)
            ForEach(c.historial.anios.filter { $0 != c.hoy.anio }, id: \.self) { Text(String($0)).tag(Periodo.anio($0)) }
            Text("Toda tu vida").tag(Periodo.todo)
          }
        } label: { Label(nombre(c), systemImage: "calendar").font(.headline) }
          .buttonStyle(.glass).controlSize(.large)
        Spacer()
        botonCerrar
      }
      Spacer()
      if pagina == paginas - 1, r.ms > 0 { Compartir(cartel: Cartel(titulo: nombre(c), cuentas: c, resumen: r)).id(periodo) }
    }
    .padding(.horizontal, 18).padding(.vertical, 10)
  }

  private func nombre(_ c: Cuentas) -> String {
    switch periodo {
    case .todo: "Toda tu vida"
    case .anio(let a): String(a)
    default: String(c.hoy.anio)
    }
  }

  @ViewBuilder private func historia(_ c: Cuentas, _ r: Resumen) -> some View {
    if r.ms == 0 {
      texto("Aún no hay música en este periodo.", "", "Elige otro arriba.")
    } else {
      switch pagina {
      case 0: texto("Tu música de", nombre(c), "Toca para seguir.")
      case 1: texto("Has escuchado", r.minutos.formatted(), "minutos. Son \((Double(r.minutos) / 1440).formatted(.number.precision(.fractionLength(1)))) días enteros sin parar.")
      case 2:
        if let a = r.todosLosArtistas.first {
          VStack(alignment: .leading, spacing: 22) {
            FotoArtista(cuentas: c, indice: a.indice).aspectRatio(1, contentMode: .fit).clipShape(.rect(cornerRadius: 34, style: .continuous))
            texto("Tu cabeza de cartel", c.artista(a), "\(a.minutos.enHoras) y \(a.veces.formatted()) reproducciones.")
          }
        }
      case 3:
        VStack(alignment: .leading, spacing: 14) {
          Text("Las que más has puesto").font(.title3.weight(.semibold))
          ForEach(Array(r.todasLasCanciones.prefix(5).enumerated()), id: \.element) { n, p in
            HStack(alignment: .firstTextBaseline, spacing: 14) {
              Text(n + 1, format: .number).font(.system(size: 50, weight: .black)).fontWidth(.compressed).frame(width: 34)
              VStack(alignment: .leading) {
                Text(c.titulo(p.indice)).font(.title3.weight(.bold)).lineLimit(2)
                Text("\(c.autor(p.indice)) · \(p.veces.formatted()) \(p.veces == 1 ? "vez" : "veces")").opacity(0.8)
              }
            }
          }
        }
      case 4: texto("Tu hora punta", "\(r.horaPunta ?? 0):00", r.racha.map { "Y tu racha más larga: \($0.dias) \($0.dias == 1 ? "día" : "días")." } ?? "")
      default: Cartel(titulo: nombre(c), cuentas: c, resumen: r).clipShape(.rect(cornerRadius: 20)).shadow(radius: 24, y: 12).padding(.bottom, 40)
      }
    }
  }

  private func texto(_ arriba: String, _ grande: String, _ abajo: String) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(arriba).font(.title2.weight(.semibold))
      Text(grande).font(.system(size: 120, weight: .black)).fontWidth(.compressed).lineLimit(2).minimumScaleFactor(0.35)
      Text(abajo).font(.title3.weight(.medium))
    }
    .accessibilityElement(children: .combine)
  }
}

/// El cartel que se comparte. Todo son valores fijos: sale igual en cualquier iPhone.
struct Cartel: View {
  let titulo: String, cuentas: Cuentas, resumen: Resumen

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("ESCUCHAS.").font(.system(size: 22, weight: .black)).fontWidth(.compressed)
      Text(resumen.minutos, format: .number).font(.system(size: 92, weight: .black)).fontWidth(.compressed).lineLimit(1).minimumScaleFactor(0.4).foregroundStyle(Color.marca)
      Text("minutos de música · \(titulo)").font(.system(size: 15, weight: .semibold))
      Divider().overlay(.white.opacity(0.5))
      HStack(alignment: .top, spacing: 16) {
        columna("Artistas", resumen.todosLosArtistas.prefix(5).map(cuentas.artista))
        columna("Canciones", resumen.todasLasCanciones.prefix(5).map { cuentas.titulo($0.indice) })
      }
      Spacer(minLength: 0)
      HStack(spacing: 6) {
        Text("Datos de").font(.system(size: 11))
        Image("Spotify").resizable().scaledToFit().frame(height: 16).environment(\.colorScheme, .dark)
      }
    }
    .foregroundStyle(.white)
    .padding(24)
    .frame(width: 320, height: 440, alignment: .topLeading)
    .background(Color(claro: 0x0D0D10, oscuro: 0x0D0D10))
    .dynamicTypeSize(.large)
  }

  private func columna(_ titulo: String, _ xs: [String]) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      Text(titulo).font(.system(size: 12, weight: .bold)).foregroundStyle(Color.marca)
      ForEach(Array(xs.enumerated()), id: \.offset) { n, x in Text("\(n + 1). \(x)").font(.system(size: 13, weight: .semibold)).lineLimit(2) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// La hoja de compartir de iOS: desde ahí se guarda en Fotos o se manda a Instagram, WhatsApp…
private struct Compartir: View {
  let cartel: Cartel
  @State private var imagen: Image?

  var body: some View {
    Group {
      if let imagen {
        ShareLink(item: imagen, preview: SharePreview("Mi Wrapped de Escuchas", image: imagen)) {
          Label("Compartir o guardar", systemImage: "square.and.arrow.up").font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 8)
        }
      } else {
        ProgressView()
      }
    }
    .buttonStyle(.glassProminent).tint(.sobreMarca)
    .task {
      let pintor = ImageRenderer(content: cartel)
      pintor.scale = 3
      imagen = pintor.uiImage.map(Image.init(uiImage:))
    }
  }
}
