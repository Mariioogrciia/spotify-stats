import Nucleo
import SwiftUI

/// Lo que lleva el cartel del Wrapped, con las fotos ya descargadas.
struct Poster {
  struct Fila { let nombre: String, foto: UIImage? }
  struct Dato { let valor: String, nombre: String }

  let repaso: Repaso, minutos: Int
  /// Minutos de cada día o, en el año, de cada semana.
  let torres: [Int], porSemanas: Bool, pico: String
  let artistas: [Fila], canciones: [Fila], datos: [Dato]

  @MainActor static func hacer(_ d: DatosRepaso, _ repaso: Repaso, generos: [Generos.Peso]?) async -> Poster {
    let c = d.cuentas, r = d.resumen
    let suyos = Array(r.todosLosArtistas.prefix(5)), temas = Array(r.todasLasCanciones.prefix(5))
    async let caras = fotos(suyos.map(\.indice)) { await Fotos.comun.retrato(c, $0) }
    async let portadas = fotos(temas.map(\.indice)) {
      let id = c.historial.canciones[$0].id
      return id.isEmpty ? nil : await Fotos.comun.imagen(await Fotos.comun.portada(id))
    }
    let (deArtistas, deCanciones) = await (caras, portadas)

    var xs: [Dato] = []
    if let g = generos?.first { xs.append(.init(valor: g.nombre.prefix(1).uppercased() + g.nombre.dropFirst(), nombre: "mi género")) }
    if let x = d.caracter { xs.append(.init(valor: x.rasgo.nombre, nombre: "mi carácter")) }
    if let antes = d.antes, antes.ms > 0 {
      let p = Int((Double(r.ms - antes.ms) / Double(antes.ms) * 100).rounded())
      let cuando = switch repaso.anterior {
      case .mes(let k): soloMes(k)
      case .anio(let a): String(a)
      }
      xs.append(.init(valor: p == 0 ? "Igual" : "\(p > 0 ? "+" : "−")\(abs(p).formatted()) %", nombre: "que en \(cuando)"))
    }
    if !d.novedades.isEmpty { xs.append(.init(valor: d.novedades.count.formatted(), nombre: d.novedades.count == 1 ? "descubrimiento" : "descubrimientos")) }
    if let h = r.horaPunta { xs.append(.init(valor: "\(h):00", nombre: "mi hora punta")) }
    if let s = r.racha { xs.append(.init(valor: s.dias.formatted(), nombre: s.dias == 1 ? "día seguido" : "días seguidos")) }
    xs.append(.init(valor: r.artistas.formatted(), nombre: r.artistas == 1 ? "artista" : "artistas"))
    xs.append(.init(valor: r.canciones.formatted(), nombre: r.canciones == 1 ? "canción" : "canciones"))

    return Poster(
      repaso: repaso, minutos: r.minutos, torres: d.torres, porSemanas: d.porSemanas,
      pico: r.diaRecord.map { "\(nombreDia($0.dia)): \($0.ms.minutos.enHoras)" } ?? "",
      artistas: suyos.map { Fila(nombre: c.artista($0), foto: deArtistas[$0.indice]) },
      canciones: temas.map { Fila(nombre: c.titulo($0.indice), foto: deCanciones[$0.indice]) }, datos: Array(xs.prefix(6)))
  }

  @MainActor private static func fotos(_ xs: [Int], _ una: @escaping @MainActor @Sendable (Int) async -> UIImage?) async -> [Int: UIImage] {
    var salen: [Int: UIImage] = [:]
    await withTaskGroup(of: (Int, UIImage?).self) { grupo in
      for x in xs {
        grupo.addTask {
          let f = await una(x)
          return (x, f)
        }
      }
      for await (x, f) in grupo { salen[x] = f }
    }
    return salen
  }

  /// Para quien no lo ve.
  var enPalabras: String {
    let uno = artistas.first.map { " Mi número uno: \($0.nombre)." } ?? "", tema = canciones.first.map { " Mi canción: \($0.nombre)." } ?? ""
    return "Cartel de \(repaso.nombre): \(minutos.formatted()) minutos de música.\(uno)\(tema)"
  }

  @MainActor func pintado(_ formato: Formato, _ fondo: Mundo.Fondo) -> UIImage? {
    let pintor = ImageRenderer(content: PosterVista(poster: self, formato: formato, fondo: fondo))
    pintor.scale = 3
    return pintor.uiImage
  }
}

/// El cartel del Wrapped: el número uno, dentro de la figura del mes; los cinco primeros; cada día, y lo que te define.
struct PosterVista: View {
  let poster: Poster, formato: Formato, fondo: Mundo.Fondo

  private var alto: Bool { formato == .historia }
  private var forma: Forma { Mundo.de(poster.repaso).forma }
  private var sobreAcento: Color { fondo.clara ? .white : .noche }

  var body: some View {
    VStack(alignment: .leading, spacing: alto ? 11 : 8) {
      cabeza.frame(height: alto ? 208 : 156)
      HStack(alignment: .top, spacing: 12) {
        lista("Mis artistas", poster.artistas, redondas: true)
        lista("Mis canciones", poster.canciones, redondas: false)
      }
      dias
      cifras
      Spacer(minLength: 0)
      HStack(spacing: 5) {
        Text("Datos de").font(.system(size: 10, weight: .medium))
        Image("Spotify").resizable().scaledToFit().frame(height: 14)
        Spacer()
        Text("ESCUCHAS.").font(.system(size: 17, weight: .black)).fontWidth(.compressed)
      }
    }
    .foregroundStyle(fondo.letra)
    .padding(.horizontal, 20).padding(.vertical, alto ? 22 : 16)
    .frame(width: formato.tamano.width, height: formato.tamano.height, alignment: .topLeading)
    .background { papel }
    .clipped()
    .environment(\.colorScheme, fondo.clara ? .light : .dark)
    .dynamicTypeSize(.large)
  }

  // MARK: Arriba

  private var cabeza: some View {
    let lado: CGFloat = alto ? 262 : 200
    return ZStack(alignment: .topLeading) {
      figura(lado).frame(maxWidth: .infinity, alignment: .trailing).offset(x: 34, y: alto ? -26 : -20)
      VStack(alignment: .leading, spacing: alto ? -6 : -4) {
        switch poster.repaso {
        case .mes(let k):
          HStack(alignment: .firstTextBaseline, spacing: 6) {
            titular("MI", alto ? 34 : 26)
            Text(String(k / 12)).font(.system(size: alto ? 17 : 14, weight: .heavy))
          }
          titular(soloMes(k).uppercased(), alto ? 58 : 44)
        case .anio(let a):
          titular("MI AÑO", alto ? 34 : 26)
          titular(String(a), alto ? 84 : 64)
        }
      }
      // Lo que tapa la foto no se escribe.
      .frame(width: alto ? 138 : 158, alignment: .leading)
      VStack(alignment: .leading, spacing: -3) {
        Text(poster.minutos.formatted()).font(.system(size: alto ? 66 : 48, weight: .black)).fontWidth(.compressed)
          .foregroundStyle(sobreAcento).padding(.horizontal, 10).background(fondo.acento)
        Text("minutos de música").font(.system(size: alto ? 15 : 13, weight: .heavy))
          .foregroundStyle(fondo.a).padding(.horizontal, 9).padding(.vertical, 3).background(fondo.letra)
      }
      .fixedSize().rotationEffect(.degrees(-4), anchor: .bottomLeading)
      .frame(maxHeight: .infinity, alignment: .bottomLeading)
    }
  }

  private func titular(_ t: String, _ cuerpo: CGFloat) -> some View {
    Text(t).font(.system(size: cuerpo, weight: .black)).fontWidth(.compressed).lineLimit(1).minimumScaleFactor(0.4)
  }

  /// La figura del mes con su eco y, en medio, un vinilo con la foto.
  private func figura(_ lado: CGFloat) -> some View {
    ZStack {
      Canvas { c, t in
        for (escala, opaca) in [(1.0, 0.3), (0.84, 1.0)] {
          var d = c
          d.opacity = opaca
          d.translateBy(x: t.width / 2, y: t.height / 2)
          d.rotate(by: .radians(0.2))
          d.scaleBy(x: t.width / 2 * escala, y: t.height / 2 * escala)
          d.fill(forma.trazo, with: .color(fondo.acento))
        }
      }
      CaraDisco(color: fondo.acento, foto: nil).frame(width: lado * 0.58).shadow(color: .black.opacity(0.3), radius: 8, y: 4)
      Retrato(foto: poster.artistas.first?.foto, inicial: poster.artistas.first?.nombre ?? "").frame(width: lado * 0.47, height: lado * 0.47).clipShape(.circle)
    }
    .frame(width: lado, height: lado)
  }

  /// El color del mes con sus figuras, muy suaves, por detrás de todo.
  private var papel: some View {
    LinearGradient(colors: [fondo.a, fondo.b], startPoint: .topLeading, endPoint: .bottomTrailing).overlay {
      Canvas { c, t in
        for i in 0..<16 {
          var d = c
          d.opacity = 0.1
          d.translateBy(x: Double(i * 137 % 100) / 100 * t.width, y: t.height * (0.34 + 0.66 * Double(i * 61 % 100) / 100))
          d.rotate(by: .radians(Double(i)))
          let r = Double(14 + i * 13 % 30)
          d.scaleBy(x: r, y: r)
          d.fill(forma.trazo, with: .color(fondo.letra))
        }
      }
    }
  }

  // MARK: Abajo

  private func lista(_ titulo: String, _ xs: [Poster.Fila], redondas: Bool) -> some View {
    let lado: CGFloat = alto ? 26 : 19
    return VStack(alignment: .leading, spacing: alto ? 4 : 3) {
      Text(titulo).font(.system(size: alto ? 13 : 11, weight: .heavy)).foregroundStyle(fondo.acento)
      ForEach(Array(xs.enumerated()), id: \.offset) { n, x in
        HStack(spacing: 6) {
          Text("\(n + 1)").font(.system(size: alto ? 21 : 16, weight: .black)).fontWidth(.compressed).foregroundStyle(fondo.acento).frame(width: 10)
          Retrato(foto: x.foto, inicial: x.nombre).frame(width: lado, height: lado).clipShape(.rect(cornerRadius: redondas ? lado / 2 : 4))
          Text(x.nombre).font(.system(size: alto ? 13 : 11, weight: n == 0 ? .heavy : .semibold)).lineLimit(1).minimumScaleFactor(0.75)
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .topLeading)
  }

  private var dias: some View {
    let maximo = max(1, poster.torres.max() ?? 1), sitio: CGFloat = alto ? 38 : 22
    return VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .bottom, spacing: poster.torres.count > 40 ? 1.5 : 2.5) {
        ForEach(Array(poster.torres.enumerated()), id: \.offset) { _, x in
          UnevenRoundedRectangle(topLeadingRadius: 2, topTrailingRadius: 2).fill(x == maximo ? fondo.acento : fondo.letra.opacity(0.45))
            .frame(maxWidth: .infinity).frame(height: max(2, sitio * CGFloat(x) / CGFloat(maximo)))
        }
      }
      .frame(height: sitio, alignment: .bottom)
      if alto {
        HStack {
          Text(poster.porSemanas ? "Semana a semana" : "Día a día")
          Spacer()
          if !poster.pico.isEmpty { Text("Mi récord, el \(poster.pico)") }
        }
        .font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
      }
    }
  }

  private var cifras: some View {
    let xs = Array(poster.datos.prefix(alto ? 6 : 3))
    return Grid(horizontalSpacing: 6, verticalSpacing: 6) {
      ForEach(Array(stride(from: 0, to: xs.count, by: 3)), id: \.self) { i in
        GridRow {
          ForEach(Array(xs[i..<min(i + 3, xs.count)].enumerated()), id: \.offset) { _, x in
            VStack(alignment: .leading, spacing: 0) {
              Text(x.valor).font(.system(size: alto ? 20 : 18, weight: .black)).fontWidth(.compressed).minimumScaleFactor(0.5)
              Text(x.nombre).font(.system(size: 10, weight: .semibold)).minimumScaleFactor(0.7)
            }
            .lineLimit(1).padding(.horizontal, 8).padding(.vertical, 3)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(fondo.letra.opacity(0.1), in: .rect(cornerRadius: 8))
          }
        }
      }
    }
  }
}

/// El cartel en la última página: llega girando, se mece y sigue al dedo, con un brillo que lo recorre.
struct PosterVivo: View {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let poster: Poster?, fondo: Mundo.Fondo, ladeo: CGSize
  @State private var imagen: UIImage?
  @State private var dentro = false

  var body: some View {
    ZStack {
      if let imagen, let poster {
        TimelineView(.animation(minimumInterval: 1 / 60, paused: quieto)) { t in
          let s = quieto ? 0 : t.date.timeIntervalSinceReferenceDate, vaiven = sin(s * 0.9)
          Image(uiImage: imagen).resizable().scaledToFit()
            .overlay {
              LinearGradient(colors: [.clear, .white.opacity(0.22), .clear], startPoint: .topLeading, endPoint: .bottomTrailing)
                .scaleEffect(x: 0.5, y: 1.6).rotationEffect(.degrees(12)).offset(x: vaiven * 190 + ladeo.width * 0.8).allowsHitTesting(false)
            }
            .clipShape(.rect(cornerRadius: 20, style: .continuous))
            .shadow(color: .black.opacity(0.45), radius: 24, x: -vaiven * 10, y: 16)
            .rotation3DEffect(.degrees(vaiven * 5 + ladeo.width / 6), axis: (x: 0, y: 1, z: 0), perspective: 0.5)
            .rotation3DEffect(.degrees(-ladeo.height / 9), axis: (x: 1, y: 0, z: 0), perspective: 0.5)
        }
        .rotation3DEffect(.degrees(dentro || quieto ? 0 : -110), axis: (x: 0.2, y: 1, z: 0), perspective: 0.6)
        .scaleEffect(dentro || quieto ? 1 : 0.5).opacity(dentro ? 1 : 0)
        .onAppear { withAnimation(.spring(duration: 1.1, bounce: 0.3)) { dentro = true } }
        .accessibilityElement(children: .ignore).accessibilityLabel(poster.enPalabras).accessibilityAddTraits(.isImage)
      } else {
        ProgressView("Montando tu cartel…").controlSize(.large)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .task(id: poster == nil) { imagen = poster?.pintado(.historia, fondo) }
  }
}

extension Rasgo {
  var nombre: String {
    switch self {
    case .buho: "Búho"
    case .madrugador: "Madrugón"
    case .finde: "Finde"
    case .fiel: "Fidelidad"
    case .bucle: "Bucle"
    case .explorador: "Exploración"
    case .impaciente: "Impaciencia"
    }
  }
}
