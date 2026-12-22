import Nucleo
import SwiftUI

/// Todo lo que se puede compartir como imagen.
enum Compartible: Hashable, Identifiable {
  case repaso(Repaso), artista(Int), cancion(Int), tema(Tema), logro(Logro)
  var id: Self { self }
}

/// Lo que lleva un cartel, ya descargado.
struct Contenido {
  var arriba = "", grande = "", debajo = ""
  var foto: UIImage?, inicial = ""
  /// En vez de foto, un símbolo: los logros.
  var simbolo: String?
  var cifras: [Cifra] = [], listas: [Lista] = []
  var enlace: URL?

  struct Cifra { let valor: String, nombre: String }
  struct Lista { let titulo: String, cosas: [String] }
}

enum Formato: String, CaseIterable, Identifiable {
  case historia = "Historia", publicacion = "Publicación"
  var id: Self { self }
  /// A escala 3 salen a 1080 × 1920 y 1080 × 1350.
  var tamano: CGSize { self == .historia ? .init(width: 360, height: 640) : .init(width: 360, height: 450) }
}

enum Tinte: String, CaseIterable, Identifiable {
  case cartel = "Amarillo", noche = "Noche", rosa = "Rosa", azul = "Azul"
  var id: Self { self }
  var fondo: Mundo.Fondo {
    let c: Color = switch self {
    case .cartel: .amarillo
    case .noche: .noche
    case .rosa: .rosa
    case .azul: .azul
    }
    let claro = self == .cartel || self == .rosa
    return .init(a: c, b: c, clara: claro, acento: claro ? .rojo : .amarillo)
  }
}

/// El cartel: todo son valores fijos, así que sale igual en cualquier iPhone.
struct Cartel: View {
  let contenido: Contenido, formato: Formato, fondo: Mundo.Fondo

  var body: some View {
    let x = contenido, alto = formato == .historia, lado: CGFloat = x.listas.isEmpty ? (alto ? 290 : 190) : (alto ? 210 : 118)
    VStack(alignment: .leading, spacing: alto ? 10 : 5) {
      HStack {
        Text("ESCUCHAS.").font(.system(size: 24, weight: .black)).fontWidth(.compressed)
        Spacer()
        Text(x.arriba).font(.system(size: 13, weight: .bold))
      }
      // La foto como funda y el disco asomando detrás.
      ZStack(alignment: .leading) {
        CaraDisco(color: fondo.acento, foto: x.foto).frame(width: lado * 0.94).offset(x: min(lado * 0.42, 308 - lado * 0.94))
        Group {
          if let s = x.simbolo {
            ZStack { fondo.acento; Image(systemName: s).font(.system(size: lado * 0.5, weight: .black)).foregroundStyle(fondo.clara ? Color.white : .noche) }
          } else {
            Retrato(foto: x.foto, inicial: x.inicial)
          }
        }
        .frame(width: lado, height: lado).clipShape(.rect(cornerRadius: 6)).shadow(color: .black.opacity(0.35), radius: 10, x: 4, y: 4)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      VStack(alignment: .leading, spacing: 0) {
        Text(x.grande).font(.system(size: alto ? 92 : 66, weight: .black)).fontWidth(.compressed).lineLimit(x.listas.isEmpty && alto ? 2 : 1).minimumScaleFactor(0.35)
        Text(x.debajo).font(.system(size: 15, weight: .semibold)).lineLimit(2)
      }
      if !x.cifras.isEmpty {
        HStack(alignment: .top, spacing: 14) {
          ForEach(x.cifras, id: \.nombre) { c in
            VStack(alignment: .leading, spacing: 0) {
              Text(c.valor).font(.system(size: 30, weight: .black)).fontWidth(.compressed).foregroundStyle(fondo.acento).lineLimit(1).minimumScaleFactor(0.5)
              Text(c.nombre).font(.system(size: 11, weight: .semibold))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
          }
        }
      }
      if !x.listas.isEmpty {
        HStack(alignment: .top, spacing: 14) {
          ForEach(x.listas, id: \.titulo) { l in
            VStack(alignment: .leading, spacing: alto ? 4 : 1) {
              Text(l.titulo).font(.system(size: 12, weight: .bold)).foregroundStyle(fondo.acento)
              ForEach(Array(l.cosas.enumerated()), id: \.offset) { n, c in Text("\(n + 1). \(c)").font(.system(size: 13, weight: .semibold)).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
          }
        }
      }
      Spacer(minLength: 0)
      HStack(spacing: 6) {
        Text("Datos de").font(.system(size: 11))
        Image("Spotify").resizable().scaledToFit().frame(height: 17)
      }
    }
    .foregroundStyle(fondo.letra)
    .padding(alto ? 26 : 20)
    .frame(width: formato.tamano.width, height: formato.tamano.height, alignment: .topLeading)
    .background(LinearGradient(colors: [fondo.a, fondo.b], startPoint: .topLeading, endPoint: .bottomTrailing))
    .environment(\.colorScheme, fondo.clara ? .light : .dark)
    .dynamicTypeSize(.large)
  }
}

/// Se elige formato y color, y lo que se ve es justo la imagen que se manda.
struct CompartirHoja: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  let que: Compartible

  @AppStorage("cartelFormato") private var formato = Formato.historia
  @AppStorage("cartelTinte") private var tinte = Tinte.cartel
  /// Un Wrapped sale con los colores de su mes, si no se elige otro.
  @State private var delMes = true
  @State private var contenido: Contenido?
  @State private var imagen: Image?

  private struct Clave: Hashable { let formato: Formato, tinte: Tinte?, listo: Bool }

  private var suyo: Mundo.Fondo? { if case .repaso(let r) = que { Mundo.de(r).fondo(0) } else { nil } }
  /// El color elegido; `nil`, el del mes.
  private var elegido: Tinte? { delMes && suyo != nil ? nil : tinte }

  private func bola(_ f: Mundo.Fondo, _ nombre: String, puesta: Bool, alTocar: @escaping () -> Void) -> some View {
    Button(action: alTocar) {
      Circle().fill(LinearGradient(colors: [f.a, f.b], startPoint: .topLeading, endPoint: .bottomTrailing)).frame(width: 38, height: 38)
        .overlay { Circle().strokeBorder(.white.opacity(0.7), lineWidth: 2) }
        .padding(4).overlay { if puesta { Circle().strokeBorder(Color.tinta, lineWidth: 3) } }
    }
    .buttonStyle(.plain).accessibilityLabel(nombre).accessibilityAddTraits(puesta ? .isSelected : [])
  }

  var body: some View {
    NavigationStack {
      VStack(spacing: 20) {
        ZStack {
          if let imagen {
            imagen.resizable().scaledToFit().clipShape(.rect(cornerRadius: 18, style: .continuous)).shadow(color: .black.opacity(0.25), radius: 18, y: 10)
              .transition(.blurReplace)
              .accessibilityLabel(contenido.map { "Cartel: \($0.grande), \($0.debajo)" } ?? "Cartel")
          } else {
            ProgressView("Preparando tu cartel…").controlSize(.large)
          }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        Picker("Formato", selection: $formato) { ForEach(Formato.allCases) { Text($0.rawValue).tag($0) } }.pickerStyle(.segmented)
        HStack(spacing: 18) {
          if let suyo { bola(suyo, "Sus colores", puesta: elegido == nil) { delMes = true } }
          ForEach(Tinte.allCases) { t in bola(t.fondo, t.rawValue, puesta: elegido == t) { (tinte, delMes) = (t, false) } }
        }
        if let imagen {
          ShareLink(item: imagen, preview: SharePreview(contenido?.grande ?? "Escuchas", image: imagen)) {
            Label("Compartir imagen", systemImage: "square.and.arrow.up").font(.headline).foregroundStyle(Color.sobreAcento).frame(maxWidth: .infinity).padding(.vertical, 8)
          }
          .buttonStyle(.glassProminent)
        }
      }
      .padding(.horizontal, 24).padding(.bottom, 16)
      .fondoEscuchas()
      .navigationTitle("Tu cartel").navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cerrar", systemImage: "xmark") { cerrar() } }
        if let url = contenido?.enlace {
          ToolbarItem(placement: .topBarTrailing) { ShareLink(item: url) { Label("Mandar solo el enlace", systemImage: "link") } }
        }
      }
      .sensoryFeedback(.selection, trigger: elegido)
    }
    .task { if let c = modelo.cuentas { contenido = await que.contenido(c) } }
    .task(id: Clave(formato: formato, tinte: elegido, listo: contenido != nil)) {
      guard let contenido else { return }
      let pintor = ImageRenderer(content: Cartel(contenido: contenido, formato: formato, fondo: elegido?.fondo ?? suyo ?? tinte.fondo))
      pintor.scale = 3
      withAnimation(.smooth) { imagen = pintor.uiImage.map(Image.init(uiImage:)) }
    }
  }
}

extension Compartible {
  @MainActor func contenido(_ c: Cuentas) async -> Contenido {
    var x = Contenido()
    switch self {
    case .repaso(let repaso):
      let r = c.resumen(repaso.periodo)
      x.arriba = "Mi Wrapped"
      x.grande = r.minutos.formatted()
      x.debajo = "minutos de música en \(repaso.nombre)"
      x.listas = [
        .init(titulo: "Artistas", cosas: r.todosLosArtistas.prefix(5).map(c.artista)),
        .init(titulo: "Canciones", cosas: r.todasLasCanciones.prefix(5).map { c.titulo($0.indice) }),
      ]
      if let a = r.todosLosArtistas.first {
        x.inicial = c.artista(a)
        x.foto = await Fotos.comun.retrato(c, a.indice)
      }
    case .artista(let a):
      let nombre = c.historial.artistas[a]
      (x.arriba, x.grande, x.inicial) = ("Mi cartel", nombre, nombre)
      if let f = c.historial.ficha(de: a) {
        x.debajo = "Lo que más le pongo: \(f.canciones.first.map { c.titulo($0.indice) } ?? "—")"
        x.cifras = [
          .init(valor: f.ms.minutos.enHoras, nombre: "conmigo"), .init(valor: f.veces.formatted(), nombre: "reproducciones"),
          .init(valor: "nº \(f.puesto)", nombre: "de mi historia"),
        ]
      }
      x.foto = await Fotos.comun.retrato(c, a)
    case .cancion(let k):
      let cancion = c.historial.canciones[k], p = c.todo.todasLasCanciones.first { $0.indice == k }
      (x.arriba, x.grande, x.debajo, x.inicial) = ("Mi canción", cancion.titulo, c.autor(k), cancion.titulo)
      if let p { x.cifras = [.init(valor: p.veces.formatted(), nombre: p.veces == 1 ? "vez" : "veces"), .init(valor: p.minutos.enHoras, nombre: "sonando")] }
      x.enlace = cancion.enlace
      if !cancion.id.isEmpty { x.foto = await Fotos.comun.imagen(await Fotos.comun.portada(cancion.id)) }
    case .logro(let l):
      (x.arriba, x.grande, x.debajo, x.simbolo) = ("Logro conseguido", l.titulo, l.meta, l.simbolo)
    case .tema(let t):
      (x.arriba, x.grande, x.debajo, x.inicial, x.enlace) = ("Mi canción", t.name, t.autores, t.name, t.enlace)
      if let p = c.puesto(de: t) { x.cifras = [.init(valor: p.veces.formatted(), nombre: p.veces == 1 ? "vez" : "veces"), .init(valor: p.minutos.enHoras, nombre: "sonando")] }
      x.foto = await Fotos.comun.imagen(t.portada)
    }
    return x
  }
}
