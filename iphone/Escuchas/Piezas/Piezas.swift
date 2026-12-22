import Nucleo
import SwiftUI

/// A dónde llevan las listas, dentro de una pestaña.
enum Ruta: Hashable, Identifiable {
  case artista(Int), cancion(Int), ranking(Periodo, deArtistas: Bool), etapas, logros, edad, batalla
  var id: Self { self }
}

extension View {
  /// El fondo de todas las pantallas: el amarillo de la marca, que se cuela por el cristal de las barras.
  func fondoEscuchas() -> some View {
    background {
      LinearGradient(colors: [.resplandor, .fondo, .fondo], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
    }
  }

  func enTarjeta() -> some View {
    padding(18).frame(maxWidth: .infinity, alignment: .leading)
      .background(Color.tarjeta, in: .rect(cornerRadius: 26, style: .continuous))
  }

  func rutas(_ espacio: Namespace.ID) -> some View {
    navigationDestination(for: Ruta.self) { ruta in
      switch ruta {
      case .artista(let a): ArtistaPantalla(indice: a).navigationTransition(.zoom(sourceID: ruta, in: espacio))
      case .cancion(let c): CancionPantalla(indice: c)
      case .ranking(let p, let deArtistas): Ranking(periodo: p, deArtistas: deArtistas)
      case .etapas: EtapasPantalla()
      case .logros: LogrosPantalla()
      case .edad: EdadPantalla()
      case .batalla: BatallaPantalla()
      }
    }
  }
}

struct Titulo<Extra: View>: View {
  let texto: LocalizedStringKey
  @ViewBuilder var extra: Extra

  var body: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(texto).cartel(.title).accessibilityAddTraits(.isHeader)
      Spacer()
      extra.font(.subheadline.weight(.semibold))
    }
    .foregroundStyle(Color.tinta)
  }
}

extension Titulo where Extra == EmptyView {
  init(_ texto: LocalizedStringKey) { self.init(texto: texto) { EmptyView() } }
}

struct Foto: View {
  let url: URL?
  var simbolo = "music.note"
  /// Con ella, el hueco sin foto lleva la inicial, como un cartel.
  var inicial: String?
  /// Los píxeles que hacen falta: en una lista, pocos.
  var lado: CGFloat = 240
  @State private var bajada: (url: URL, imagen: UIImage)?

  var body: some View {
    let imagen = Imagenes.lista(url, lado: lado) ?? (bajada?.url == url ? bajada?.imagen : nil)
    // El hueco manda en el tamaño; la foto lo rellena sin deformarse.
    Color.marca.overlay {
      if let imagen {
        Image(uiImage: imagen).resizable().scaledToFill().transition(.opacity)
      } else if let inicial {
        GeometryReader { g in
          Text(inicial).font(.system(size: g.size.height * 0.8, weight: .black)).fontWidth(.compressed)
            .foregroundStyle(Color.sobreMarca).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      } else {
        Image(systemName: simbolo).font(.title2).foregroundStyle(Color.sobreMarca.opacity(0.6))
      }
    }
    .clipped()
    .accessibilityHidden(true)
    .task(id: url) {
      guard let url, Imagenes.lista(url, lado: lado) == nil, let x = await Imagenes.traer(url, lado: lado) else { return }
      withAnimation(.smooth(duration: 0.25)) { bajada = (url, x) }
    }
  }
}

/// La foto de Spotify de un artista del historial. Mientras llega, o si no tiene, su inicial.
struct FotoArtista: View {
  let cuentas: Cuentas, indice: Int
  var lado: CGFloat = 240
  @State private var hallada: URL?

  var body: some View {
    let nombre = cuentas.historial.artistas[indice]
    Foto(url: Fotos.comun.artista(nombre) ?? hallada, inicial: nombre.first.map { String($0).uppercased() }, lado: lado)
      .task(id: nombre) {
        // Al pasar deprisa por una lista larga no se pregunta por cada uno.
        if Fotos.comun.artista(nombre) == nil { try? await Task.sleep(for: .milliseconds(300)) }
        if !Task.isCancelled { hallada = await Fotos.comun.ficha(cuentas, indice)?.foto }
      }
  }
}

struct FotoCancion: View {
  let id: String
  var lado: CGFloat = 240
  @State private var url: URL?

  var body: some View {
    Foto(url: Fotos.comun.portadaSabida(id) ?? url, lado: lado).task(id: id) { url = await Fotos.comun.portada(id) }
  }
}

struct FilaArtista: View {
  let cuentas: Cuentas, puesto: Puesto
  var numero: Int?

  var body: some View {
    NavigationLink(value: Ruta.artista(puesto.indice)) {
      Fila(numero: numero, titulo: cuentas.artista(puesto), detalle: puesto.minutos.enHoras) {
        FotoArtista(cuentas: cuentas, indice: puesto.indice).clipShape(.circle)
      }
    }
  }
}

extension Cancion {
  var enlace: URL? { id.count == 22 ? URL(string: "https://open.spotify.com/track/\(id)") : nil }
}

struct FilaCancion: View {
  let cuentas: Cuentas, puesto: Puesto
  var numero: Int?
  @State private var compartiendo: Compartible?

  var body: some View {
    let c = cuentas.historial.canciones[puesto.indice]
    NavigationLink(value: Ruta.cancion(puesto.indice)) {
      Fila(numero: numero, titulo: c.titulo, detalle: "\(cuentas.autor(puesto.indice)) · \(puesto.veces.formatted()) \(puesto.veces == 1 ? "vez" : "veces")") {
        FotoCancion(id: c.id).clipShape(.rect(cornerRadius: 8))
      }
    }
    .buttonStyle(.plain)
    .contextMenu {
      if let url = c.enlace { Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app") } }
      Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .cancion(puesto.indice) }
    }
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
  }
}

struct Fila<Imagen: View>: View {
  var numero: Int?
  let titulo: String, detalle: String
  @ViewBuilder let imagen: Imagen

  var body: some View {
    HStack(spacing: 14) {
      if let numero {
        Text(numero, format: .number).cartel(.title2).monospacedDigit().foregroundStyle(Color.acento).frame(minWidth: 26)
      }
      imagen.frame(width: 48, height: 48)
      VStack(alignment: .leading, spacing: 2) {
        Text(titulo).font(.body.weight(.semibold)).foregroundStyle(Color.tinta)
        Text(detalle).font(.subheadline).foregroundStyle(Color.apagado)
      }
      .lineLimit(2)
      Spacer(minLength: 0)
    }
    .frame(minHeight: 56)
    .contentShape(.rect)
    .accessibilityElement(children: .combine)
  }
}

/// Lo que se ve mientras no hay historial: cargando, un aviso o una cuenta recién llegada.
struct SinDatos: View {
  @Environment(Modelo.self) private var modelo

  var body: some View {
    if let c = modelo.cuentas, c.historial.estaVacio {
      ContentUnavailableView(
        "Aún no hay escuchas", systemImage: "waveform",
        description: Text("Pon música en Spotify y vuelve en un rato. Para ver años atrás, sube tu historial en la web de Escuchas."))
    } else if let aviso = modelo.aviso {
      ContentUnavailableView {
        Label("No se ha podido cargar", systemImage: "wifi.exclamationmark")
      } description: {
        Text(aviso)
      } actions: {
        Button { Task { await modelo.refrescar(forzar: true) } } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
      }
    } else {
      ProgressView("Leyendo tu historial…").controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 160)
    }
  }
}

func nombreMes(_ clave: Int, corto: Bool = false) -> String {
  let fecha = DateComponents(calendar: .init(identifier: .gregorian), year: clave / 12, month: clave % 12 + 1, day: 1).date ?? .now
  return corto ? fecha.formatted(.dateTime.month(.abbreviated).year(.twoDigits)) : fecha.formatted(.dateTime.month(.wide).year())
}

/// Solo el mes: «noviembre».
func soloMes(_ clave: Int) -> String {
  let fecha = DateComponents(calendar: .init(identifier: .gregorian), year: 2001, month: clave % 12 + 1, day: 1).date ?? .now
  return fecha.formatted(Date.FormatStyle().month(.wide))
}

func nombreDia(_ dia: Int) -> String {
  var estilo = Date.FormatStyle().day().month(.wide).year()
  estilo.timeZone = .gmt
  return Date(timeIntervalSince1970: Double(dia) * 86_400).formatted(estilo)
}
