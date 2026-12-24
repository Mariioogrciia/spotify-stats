import Nucleo
import SwiftUI

/// Las páginas de un Wrapped. `rawValue`: para abrirlo en una al hacer capturas.
enum Pagina: String, CaseIterable {
  // El carácter y la carrera van después del artista: nombran al número uno, que antes hay que adivinar.
  case portada, minutos, contraste, dias, reloj, adivina, artista, artistas, carrera, caracter, canciones, edad, generos, nuevos, capsula, final

  /// Si lleva una escena. En las demás todo es texto, y el fondo se apaga para que se lea.
  var en3D: Bool { [.portada, .minutos, .dias, .artista, .final].contains(self) }

  /// Los segundos que se queda si no se toca nada.
  var dura: Double {
    switch self {
    case .portada: 6
    case .artistas, .canciones, .carrera: 11
    case .adivina, .final: 14
    case .edad, .capsula: 12
    default: 8
    }
  }
}

/// Un Wrapped abierto: páginas a pantalla completa que pasan solas. Se toca para pasar y se mantiene para parar.
struct HistoriaWrapped: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  @Environment(\.scenePhase) private var fase
  @Environment(\.accessibilityVoiceOverEnabled) private var voz
  let repaso: Repaso

  @State private var pagina = Demo.pagina.flatMap(Pagina.init) ?? .portada
  @State private var datos: DatosRepaso?
  @State private var generos: [Generos.Peso]?
  @State private var sinGeneros = false
  @State private var edad: Fechas.Edad?
  @State private var poster: Poster?
  /// Cuánto se ha arrastrado el cartel del final.
  @State private var ladeo = CGSize.zero
  @State private var foto: UIImage?
  @State private var fotoLista = false
  @State private var motor = Motor()
  @State private var compartiendo: Compartible?
  @State private var ficha: Ruta?
  @State private var encapsulando = false
  @State private var grabando = false

  // El tiempo de la página: lo gastado antes de la última pausa y desde cuándo corre.
  @State private var gastado = 0.0
  @State private var desde: Date?
  @State private var pulsando = false
  @State private var toque: (cuando: Date, x: CGFloat)?
  /// Cambia cuando se acorta la página en curso.
  @State private var salto = 0

  private struct Marcha: Hashable { let pagina: Pagina, parado: Bool, salto: Int }

  private var parado: Bool { datos == nil || pulsando || compartiendo != nil || ficha != nil || encapsulando || grabando || fase != .active || voz }
  private var mundo: Mundo { .de(repaso) }
  private var fondo: Mundo.Fondo { mundo.fondo(numero(pagina)) }
  private func numero(_ p: Pagina) -> Int { Pagina.allCases.firstIndex(of: p) ?? 0 }

  /// Las que tienen algo que contar en este periodo.
  private var paginas: [Pagina] {
    guard let d = datos else { return Pagina.allCases }
    return Pagina.allCases.filter {
      switch $0 {
      case .contraste: d.antes != nil || d.haceUnAnio != nil
      case .caracter: d.caracter != nil
      case .adivina: d.resumen.todosLosArtistas.count > 2
      case .edad: edad != nil
      case .capsula: d.capsula != nil
      case .artistas: d.resumen.todosLosArtistas.count > 1
      case .carrera: d.carrera.artistas.count > 2
      case .generos: !sinGeneros || pagina == .generos
      default: true
      }
    }
  }

  var body: some View {
    GeometryReader { g in
      ZStack(alignment: .top) {
        FondoVivo(mundo: mundo, pagina: numero(pagina), suave: !pagina.en3D).id(pagina).transition(.opacity)
        if let d = datos {
          Escena(motor: motor, cuadro: d.cuadro(pagina, mundo, repaso))
            .frame(height: g.size.height * 0.56).padding(.top, 64)
          PaginaWrapped(pagina: pagina, datos: d, repaso: repaso, mundo: mundo, fondo: fondo, generos: generos, sinGeneros: sinGeneros, edad: edad, poster: poster, ladeo: ladeo, seguir: acortar) { ficha = $0 }
            .padding(.horizontal, 26).padding(.top, 92).padding(.bottom, pagina == .final ? 154 : 36)
            .frame(width: g.size.width, height: g.size.height, alignment: .leading)
            .id(pagina)
            .transition(.opacity)
        } else {
          ProgressView().controlSize(.large).frame(maxHeight: .infinity)
        }
      }
      .frame(width: g.size.width, height: g.size.height)
      .contentShape(.rect)
      .gesture(dedo(g.size.width))
    }
    .accessibilityAction(named: "Siguiente") { mover(1) }
    .accessibilityAction(named: "Anterior") { mover(-1) }
    .overlay(alignment: .top) { mandos }
    .overlay(alignment: .bottom) {
      if pagina == .final {
        VStack(spacing: 10) {
          Button { compartiendo = .repaso(repaso) } label: {
            Label("Compartir", systemImage: "square.and.arrow.up").font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 8)
          }
          .buttonStyle(.glassProminent).tint(fondo.clara ? .noche : .azul)
          HStack(spacing: 10) {
            Button { grabando = true } label: { Label("Vídeo", systemImage: "film").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6) }
            // Solo si aún falta para que se abra.
            if let c = modelo.cuentas, !c.repasos.contains(repaso.dentroDeUnAnio) {
              Button { encapsulando = true } label: {
                Label("Cápsula", systemImage: Capsulas.comun.de(repaso) == nil ? "hourglass" : "lock.fill").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
              }
            }
          }
          .buttonStyle(.glass)
        }
        .padding(.horizontal, 26).padding(.bottom, 8)
      }
    }
    // Las páginas no se desplazan: con la letra más grande del iPhone, el texto se salía.
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
    .foregroundStyle(fondo.letra)
    .environment(\.colorScheme, fondo.clara ? .light : .dark)
    .sensoryFeedback(.impact(weight: .light), trigger: pagina)
    .statusBarHidden()
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
    .sheet(isPresented: $encapsulando) { if let d = datos { CapsulaHoja(repaso: repaso, datos: d) } }
    .sheet(isPresented: $grabando) { if let d = datos { VideoHoja(repaso: repaso, datos: d) } }
    .sheet(item: $ficha) { FichaHoja(ruta: $0).tint(.acento).preferredColorScheme(Colores.comun.paleta.esquema) }
    .task(id: modelo.cuentas == nil) { await preparar() }
    .onChange(of: parado, initial: true) {
      if parado {
        gastado += desde.map { Date.now.timeIntervalSince($0) } ?? 0
        desde = nil
      } else { desde = .now }
    }
    .task(id: Marcha(pagina: pagina, parado: parado, salto: salto)) { await correr() }
  }

  // MARK: Tiempo

  private func correr() async {
    guard !parado else { return }
    // Con la entrada ya hecha, se monta la siguiente escena para que al pasar no haya tirón.
    try? await Task.sleep(for: .seconds(1.6))
    guard !Task.isCancelled else { return }
    if let d = datos, let k = paginas.firstIndex(of: pagina), k + 1 < paginas.count { motor.preparar(d.cuadro(paginas[k + 1], mundo, repaso)) }
    guard Demo.pagina == nil else { return }
    let queda = pagina.dura - gastado - (desde.map { Date.now.timeIntervalSince($0) } ?? 0)
    try? await Task.sleep(for: .seconds(max(0, queda)))
    if !Task.isCancelled { mover(1) }
  }

  private func mover(_ n: Int) {
    let xs = paginas
    guard datos != nil, let k = xs.firstIndex(of: pagina), xs.indices.contains(k + n) else { return }
    (gastado, desde) = (0, parado ? nil : .now)
    withAnimation(.smooth(duration: 0.35)) { pagina = xs[k + n] }
  }

  /// Tras adivinar, la página se va en tres segundos.
  private func acortar() {
    (gastado, desde, salto) = (pagina.dura - 3, parado ? nil : .now, salto + 1)
  }

  /// Un toque corto pasa de página, mantener para el tiempo y arrastrar mueve lo que hay en 3D.
  private func dedo(_ ancho: CGFloat) -> some Gesture {
    DragGesture(minimumDistance: 0)
      .onChanged { g in
        if pagina == .final { withAnimation(.interactiveSpring) { ladeo = g.translation } }
        if let t = toque { motor.empujar(Float(g.location.x - t.x)) }
        toque = (toque?.cuando ?? .now, g.location.x)
        if !pulsando { pulsando = true }
      }
      .onEnded { g in
        let corto = Date.now.timeIntervalSince(toque?.cuando ?? .distantPast) < 0.3 && hypot(g.translation.width, g.translation.height) < 12
        (toque, pulsando) = (nil, false)
        withAnimation(.spring(duration: 0.8, bounce: 0.45)) { ladeo = .zero }
        if corto { mover(g.startLocation.x < ancho * 0.3 ? -1 : 1) }
      }
  }

  private var mandos: some View {
    let xs = paginas, k = xs.firstIndex(of: pagina) ?? 0
    return VStack(spacing: 14) {
      HStack(spacing: 4) {
        ForEach(Array(xs.enumerated()), id: \.element) { n, p in
          Capsule().opacity(0.3).frame(height: 4)
            .overlay(alignment: .leading) {
              if n < k { Capsule() } else if n == k { Avance(gastado: gastado, desde: desde, dura: p.dura) }
            }
        }
      }
      .accessibilityElement(children: .ignore).accessibilityLabel("Página \(k + 1) de \(xs.count)")
      HStack {
        Text(repaso.nombre).font(.headline)
        if pulsando { Image(systemName: "pause.fill").font(.footnote).transition(.opacity).accessibilityLabel("En pausa") }
        Spacer()
        Button("Cerrar", systemImage: "xmark") { cerrar() }.labelStyle(.iconOnly).buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.large)
      }
    }
    .padding(.horizontal, 18).padding(.vertical, 10)
  }

  // MARK: Datos

  private func preparar() async {
    guard datos == nil, let c = modelo.cuentas else { return }
    let guardadas: Int? = modelo.anadidas.map { a in
      switch repaso {
      case .mes(let k): a.anadidas(k...k)
      case .anio(let y): a.anadidas((y * 12)...(y * 12 + 11))
      }
    }
    var d = await DatosRepaso.hacer(c, repaso, guardadas: guardadas)
    // Los géneros tardan unos segundos la primera vez: se piden ya y su página los espera.
    Task {
      let g = await Generos.comun.pesos(c, d.resumen)
      withAnimation(.smooth) { (generos, sinGeneros) = (g, g?.isEmpty ?? true) }
      let p = await Poster.hacer(d, repaso, generos: g)
      withAnimation(.smooth) { poster = p }
    }
    Task {
      let e = await Fechas.comun.edad(c, d.resumen, anio: repaso.anio)
      withAnimation(.smooth) { edad = e }
    }
    // La foto se espera cuatro segundos como mucho: sin ella, las láminas llevan la inicial.
    if let a = d.resumen.todosLosArtistas.first {
      Task { (foto, fotoLista) = (await Fotos.comun.retrato(c, a.indice), true) }
      for _ in 0..<40 where !fotoLista { try? await Task.sleep(for: .milliseconds(100)) }
      d.foto = foto
    }
    d.capsula = Capsulas.comun.de(repaso.haceUnAnio)
    withAnimation(.smooth) { datos = d }
    if Demo.compartir {
      try? await Task.sleep(for: .seconds(2))
      compartiendo = .repaso(repaso)
    }
  }
}

/// El trozo de la página en curso que ya ha pasado.
private struct Avance: View {
  let gastado: Double, desde: Date?, dura: Double

  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 30, paused: desde == nil)) { t in
      let va = gastado + (desde.map { max(0, t.date.timeIntervalSince($0)) } ?? 0)
      Capsule().mask(alignment: .leading) { Rectangle().scaleEffect(x: min(1, va / dura), anchor: .leading) }
    }
  }
}

/// Las cuentas de un Wrapped, hechas una vez al abrirlo.
struct DatosRepaso: Sendable {
  let cuentas: Cuentas, resumen: Resumen, novedades: [Puesto]
  /// Minutos de cada día o, en el año, de cada semana.
  let torres: [Int], porSemanas: Bool
  /// El periodo de antes y el mismo de hace un año, si están enteros.
  let antes: Resumen?, haceUnAnio: Resumen?
  let caracter: Caracter?, carrera: Carrera
  /// En qué lugar queda entre todos los meses (o años) por minutos.
  let lugar: Int, entre: Int
  /// Canciones que añadiste a tus playlists, si ya se han leído.
  let guardadas: Int?
  var foto: UIImage?
  /// La que te escribiste hace un año, si la hay.
  var capsula: Capsula?

  @concurrent static func hacer(_ c: Cuentas, _ repaso: Repaso, guardadas: Int?) async -> DatosRepaso {
    let r = c.resumen(repaso.periodo), h = c.historial
    let suyos = repaso.periodo.dias(hoy: c.hoy) ?? c.hoy.dia...c.hoy.dia, dias = suyos.lowerBound...max(suyos.lowerBound, min(suyos.upperBound, c.hoy.dia))
    let entero = suyos.upperBound < c.hoy.dia
    func otro(_ x: Repaso) -> Resumen? { entero && c.repasos.contains(x) ? c.resumen(x.periodo) : nil }
    var lejos: Resumen?
    var iguales: [Int: Int] = [:]
    let meses = Dictionary(c.todo.porDia.map { d, ms in let f = fechaCivil(d); return (f.anio * 12 + f.mes - 1, ms) }, uniquingKeysWith: +)
    switch repaso {
    case .mes(let k):
      lejos = otro(.mes(k - 12))
      iguales = meses
    case .anio: iguales = Dictionary(meses.map { ($0.key / 12, $0.value) }, uniquingKeysWith: +)
    }
    let porDia = dias.map { r.porDia[$0] ?? 0 }, semanas = porDia.count > 62
    let torres = semanas ? stride(from: 0, to: porDia.count, by: 7).map { porDia[$0..<min($0 + 7, porDia.count)].reduce(0, +).minutos } : porDia.map(\.minutos)
    return DatosRepaso(
      cuentas: c, resumen: r, novedades: h.novedades(repaso, hoy: c.hoy), torres: torres, porSemanas: semanas,
      antes: otro(repaso.anterior), haceUnAnio: lejos, caracter: h.caracter(repaso, hoy: c.hoy), carrera: h.carrera(dias),
      lugar: iguales.values.count(where: { $0 > r.ms }) + 1, entre: iguales.count, guardadas: guardadas)
  }

  /// Lo que hay en 3D en cada página.
  @MainActor func cuadro(_ p: Pagina, _ m: Mundo, _ repaso: Repaso) -> Cuadro? {
    let f = m.fondo(Pagina.allCases.firstIndex(of: p) ?? 0), foto = foto
    switch p {
    case .portada:
      return Cuadro(id: p.rawValue) { raiz in
        switch m.portada {
        // Sin la foto: destriparía quién es el número uno.
        case 0: [Pieza.discoConFunda(repaso, foto: nil, en: raiz)]
        case 1: [Pieza.letras(repaso.enCorto, color: f.acento, ancho: 1, baile: 1, en: raiz), Pieza.satelites(m.forma, f.letra, cuantos: 9, radio: 0.62, en: raiz)]
        default: [Pieza.figura(m.forma, f.acento, en: raiz), Pieza.satelites(m.forma, f.letra, cuantos: 7, radio: 0.6, en: raiz)]
        }
      }
    case .minutos:
      let cifra = resumen.minutos.formatted()
      return Cuadro(id: p.rawValue) { raiz in
        [
          Pieza.letras(cifra, color: f.acento, ancho: 1.1, baile: m.cifras, en: raiz),
          Pieza.satelites(m.forma, f.letra, cuantos: 9, radio: 0.62, estallan: m.cifras == 2, en: raiz),
        ]
      }
    case .dias:
      return Cuadro(id: p.rawValue, picado: m.dias == 2 ? 0.25 : 0.62, giro: 0.4) { raiz in
        [Pieza.dias(torres, modo: m.dias, color: f.clara ? f.letra : f.letra.mix(with: f.b, by: 0.3), destaca: f.acento, base: f.clara ? .white : .noche, en: raiz)]
      }
    case .artista:
      guard let a = resumen.todosLosArtistas.first else { return nil }
      let nombre = cuentas.artista(a), cifras = "\(a.minutos.enHoras) · \(a.veces.formatted()) reproducciones"
      return Cuadro(id: p.rawValue, ancho: 1.34) { raiz in
        [Pieza.artista(nombre, cifras, foto: foto, modo: m.artista, color: f.acento, en: raiz)]
          + (m.artista == 0 ? [] : [Pieza.satelites(m.forma, f.letra, cuantos: 8, radio: 0.6, en: raiz)])
      }
    default: return nil
    }
  }
}

extension Repaso {
  /// Para las letras en 3D. Los meses largos no caben con cuerpo: van sus tres primeras letras.
  var enCorto: String {
    switch self {
    case .mes(let k):
      let n = soloMes(k).uppercased()
      return n.count > 6 ? String(n.prefix(3)) : n
    case .anio(let a): return String(a)
    }
  }
}
