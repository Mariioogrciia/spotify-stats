import Charts
import Nucleo
import SwiftUI

/// En Inicio: lo más escuchado de las últimas semanas, meses o el último año, con lo que sube y lo que baja.
struct ParteTops: View {
  @Environment(Modelo.self) private var modelo
  /// Se queda en el último elegido.
  @AppStorage("plazoTops") private var plazo = Plazo.corto
  let cuentas: Cuentas

  var body: some View {
    let artistas = modelo.artistas[plazo] ?? [], canciones = modelo.canciones[plazo] ?? []
    VStack(alignment: .leading, spacing: 22) {
      Picker("Periodo", selection: $plazo.animation(.smooth)) {
        ForEach(Plazo.allCases) { Text($0.nombre).tag($0) }
      }
      .pickerStyle(.segmented)
      if artistas.isEmpty && canciones.isEmpty { EsperaTops(plazo: plazo) } else if modelo.avisoTops != nil {
        Label("Ahora no se pueden poner al día: son los últimos que dio Spotify.", systemImage: "wifi.exclamationmark").font(.footnote.weight(.semibold))
      }
      if !artistas.isEmpty {
        VStack(spacing: 6) {
          Titulo(texto: "Tus artistas") { NavigationLink("Ver todo", value: Ruta.tops(plazo, .artistas)) }
          ForEach(Array(artistas.prefix(10).enumerated()), id: \.offset) { n, a in FilaTopArtista(cuentas: cuentas, artista: a, numero: n + 1, plazo: plazo) }
        }
      }
      if !canciones.isEmpty {
        VStack(spacing: 6) {
          Titulo(texto: "Tus canciones") { NavigationLink("Ver todo", value: Ruta.tops(plazo, .canciones)) }
          ForEach(Array(canciones.prefix(10).enumerated()), id: \.offset) { n, t in FilaTopCancion(cuentas: cuentas, tema: t, numero: n + 1, plazo: plazo) }
        }
      }
      if let que = plazo.contraQue { Text(que).font(.footnote).foregroundStyle(Color.apagado) }
    }
    .sensoryFeedback(.selection, trigger: plazo)
    .task(id: plazo) {
      await modelo.cargarTops(plazo)
      if let antes = plazo.anterior { await modelo.cargarTops(antes) }
    }
  }
}

/// En Inicio: lo que entra, lo que dejaste atrás y con qué jugar.
struct ParteDescubre: View {
  let cuentas: Cuentas
  @State private var nuevos: [Puesto] = []
  @State private var olvidados: [Olvidado] = []

  var body: some View {
    let c = cuentas
    VStack(alignment: .leading, spacing: 30) {
      if !nuevos.isEmpty {
        VStack(alignment: .leading, spacing: 10) {
          Titulo(texto: "Nuevos este mes") { NavigationLink("Ver todo", value: Ruta.nuevos) }
          ScrollView(.horizontal) {
            LazyHStack(spacing: 14) { ForEach(nuevos.prefix(12)) { retrato(c, $0.indice) } }
          }
          .scrollIndicators(.hidden).scrollClipDisabled()
        }
      }
      if !olvidados.isEmpty {
        VStack(spacing: 6) {
          Titulo(texto: "Olvidados") { NavigationLink("Ver todo", value: Ruta.olvidados) }
          ForEach(olvidados.prefix(3)) { FilaOlvidado(cuentas: c, olvidado: $0, esArtista: true) }
        }
      }
      VStack(spacing: 12) {
        Enlace(titulo: "Tus géneros", detalle: "Qué escuchas y cómo cambia", simbolo: "guitars.fill", ruta: .generos)
        Enlace(titulo: "Calendario", detalle: "Cada día, con lo que más sonó", simbolo: "calendar", ruta: .calendario)
      }
      if let t = c.talDia { talDia(c, t) }
      siguienteLogro(c)
      Juegos()
    }
    .task(id: c.todo.ms) {
      nuevos = await c.nuevos()
      olvidados = await c.olvidados(deArtistas: true)
    }
  }

  private func retrato(_ c: Cuentas, _ a: Int) -> some View {
    NavigationLink(value: Ruta.artista(a)) {
      VStack(spacing: 8) {
        FotoArtista(cuentas: c, indice: a, lado: 300).frame(width: 96, height: 96).clipShape(.circle)
        Text(c.historial.artistas[a]).font(.subheadline.weight(.semibold)).foregroundStyle(Color.tinta).lineLimit(1).frame(width: 96)
      }
    }
    .buttonStyle(.plain)
  }

  private func talDia(_ c: Cuentas, _ t: TalDia) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Label("Tal día como hoy, hace \(t.hace) \(t.hace == 1 ? "año" : "años")", systemImage: "calendar").font(.subheadline.weight(.semibold))
      Text(c.titulo(t.cancion)).cartel(.title2)
      Text("De \(c.autor(t.cancion)). Sonó \(t.veces) \(t.veces == 1 ? "vez" : "veces"), y ese día pusiste \(t.ms.minutos.enHoras).").foregroundStyle(Color.apagado)
    }
    .enTarjeta()
  }

  @ViewBuilder private func siguienteLogro(_ c: Cuentas) -> some View {
    if let l = c.logros.filter({ !$0.conseguido }).max(by: { $0.hecho < $1.hecho }) {
      NavigationLink(value: Ruta.logros) {
        HStack(spacing: 16) {
          Gauge(value: l.hecho) { Image(systemName: l.simbolo) }.gaugeStyle(.accessoryCircularCapacity).tint(.acento)
          VStack(alignment: .leading, spacing: 2) {
            Text("Tu próximo logro: \(l.titulo)").font(.headline)
            Text(l.llevas).font(.subheadline).foregroundStyle(Color.apagado)
          }
          Spacer(minLength: 0)
          Image(systemName: "chevron.right").foregroundStyle(.tertiary)
        }
        .enTarjeta()
      }
      .buttonStyle(.plain)
    }
  }
}

// MARK: Tops de Spotify

extension Plazo {
  /// Con el que se compara: el de más tiempo dice cómo estaba antes.
  var anterior: Plazo? {
    switch self {
    case .corto: .medio
    case .medio: .largo
    case .largo: nil
    }
  }

  var contraQue: LocalizedStringKey? {
    switch self {
    case .corto: "Las flechas comparan con tus últimos seis meses."
    case .medio: "Las flechas comparan con tu último año."
    case .largo: nil
    }
  }
}

/// Mientras llegan los tops, o por qué no llegan.
private struct EsperaTops: View {
  @Environment(Modelo.self) private var modelo
  let plazo: Plazo

  var body: some View {
    if let aviso = modelo.avisoTops {
      VStack(spacing: 10) {
        Label(aviso, systemImage: "wifi.exclamationmark").font(.subheadline.weight(.semibold)).multilineTextAlignment(.center)
        Button("Reintentar") { Task { await modelo.cargarTops(plazo) } }.buttonStyle(.glass)
      }
      .foregroundStyle(Color.tinta).frame(maxWidth: .infinity, minHeight: 150)
    } else if !Demo.activa {
      ProgressView().frame(maxWidth: .infinity, minHeight: 150)
    }
  }
}

private struct FilaTopArtista: View {
  @Environment(Modelo.self) private var modelo
  let cuentas: Cuentas, artista: ArtistaTop, numero: Int, plazo: Plazo

  var body: some View {
    let k = cuentas.indice(artista: artista.name)
    let fila = Fila(numero: numero, titulo: artista.name, detalle: detalle(k), cambio: cambio) {
      Foto(url: artista.images?.first?.url, simbolo: "music.microphone").clipShape(.circle)
    }
    if let k { NavigationLink(value: Ruta.artista(k)) { fila }.buttonStyle(.plain) } else { fila }
  }

  private func detalle(_ k: Int?) -> String {
    guard let k, let p = cuentas.todo.todosLosArtistas.first(where: { $0.indice == k }) else { return "Aún no está en tu historial" }
    return "\(p.minutos.enHoras) en total"
  }

  private var cambio: Cambio? {
    guard let antes = plazo.anterior.flatMap({ modelo.artistas[$0] }) else { return nil }
    return Cambio(antes: antes.firstIndex(where: { $0.id == artista.id }), ahora: numero - 1)
  }
}

private struct FilaTopCancion: View {
  @Environment(Modelo.self) private var modelo
  let cuentas: Cuentas, tema: Tema, numero: Int, plazo: Plazo
  @State private var compartiendo: Compartible?

  var body: some View {
    let fila = Fila(numero: numero, titulo: tema.name, detalle: tema.autores, cambio: cambio) { Foto(url: tema.portada).clipShape(.rect(cornerRadius: 8)) }
    Group {
      if let k = cuentas.indice(de: tema) { NavigationLink(value: Ruta.cancion(k)) { fila }.buttonStyle(.plain) } else { fila }
    }
    .contextMenu {
      if let url = tema.enlace { Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app") } }
      Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .tema(tema) }
    }
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
  }

  private var cambio: Cambio? {
    guard let antes = plazo.anterior.flatMap({ modelo.canciones[$0] }) else { return nil }
    // La misma canción puede venir con otro id si sale en otro disco.
    let clave = claveNombre("\(tema.name)|\(tema.autores)")
    return Cambio(antes: antes.firstIndex(where: { $0.id == tema.id || claveNombre("\($0.name)|\($0.autores)") == clave }), ahora: numero - 1)
  }
}

/// Los 50 de Spotify, con lo que sube y lo que baja.
struct TopsPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var plazo: Plazo
  @State private var que: Que

  enum Que: Parte {
    case artistas, canciones
    var id: Self { self }
    var nombre: LocalizedStringKey { self == .canciones ? "Canciones" : "Artistas" }
  }

  init(plazo: Plazo, que: Que) { (_plazo, _que) = (State(initialValue: plazo), State(initialValue: que)) }

  var body: some View {
    List {
      if let c = modelo.cuentas {
        if modelo.artistas[plazo] == nil { EsperaTops(plazo: plazo).listRowBackground(Color.clear) }
        if let contra = plazo.contraQue { Text(contra).font(.footnote).foregroundStyle(Color.apagado).listRowBackground(Color.clear).listRowSeparator(.hidden) }
        switch que {
        case .artistas:
          ForEach(Array((modelo.artistas[plazo] ?? []).enumerated()), id: \.offset) { n, a in
            FilaTopArtista(cuentas: c, artista: a, numero: n + 1, plazo: plazo).listRowBackground(Color.clear)
          }
        case .canciones:
          ForEach(Array((modelo.canciones[plazo] ?? []).enumerated()), id: \.offset) { n, t in
            FilaTopCancion(cuentas: c, tema: t, numero: n + 1, plazo: plazo).listRowBackground(Color.clear)
          }
        }
      }
    }
    .listStyle(.plain).scrollContentBackground(.hidden).fondoEscuchas()
    .safeAreaBar(edge: .top) { BarraPartes(parte: $que) }
    .navigationTitle("Lo más escuchado").navigationBarTitleDisplayMode(.inline)
    .refreshable { await modelo.renovarTops(forzar: true) }
    .toolbar {
      Menu {
        Picker("Periodo", selection: $plazo.animation(.smooth)) { ForEach(Plazo.allCases) { Text($0.nombre).tag($0) } }
      } label: {
        HStack(spacing: 6) {
          Text(plazo.nombre)
          Image(systemName: "chevron.down").font(.caption.weight(.bold))
        }
      }
    }
    .task(id: plazo) {
      await modelo.cargarTops(plazo)
      if let antes = plazo.anterior { await modelo.cargarTops(antes) }
    }
  }
}

/// Los artistas que han sonado este mes por primera vez.
struct NuevosPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var xs: [Puesto]?

  var body: some View {
    List {
      if let c = modelo.cuentas, let xs {
        ForEach(Array(xs.enumerated()), id: \.element.id) { n, p in
          FilaArtista(cuentas: c, puesto: p, numero: n + 1, lista: xs).listRowBackground(Color.clear)
        }
      }
    }
    .listStyle(.plain).scrollContentBackground(.hidden).fondoEscuchas()
    .overlay { if let xs, xs.isEmpty { ContentUnavailableView("Nadie nuevo este mes", systemImage: "sparkle.magnifyingglass") } }
    .navigationTitle("Nuevos este mes").navigationBarTitleDisplayMode(.inline)
    .task(id: modelo.cuentas?.todo.ms) { xs = await modelo.cuentas?.nuevos() }
  }
}

// MARK: Olvidados

struct OlvidadosPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var que = TopsPantalla.Que.artistas
  @State private var xs: (deArtistas: Bool, lista: [Olvidado])?

  var body: some View {
    let deArtistas = que == .artistas, lista = xs?.deArtistas == deArtistas ? xs?.lista : nil
    List {
      if let c = modelo.cuentas, let lista, !lista.isEmpty {
        Text("Los ponías mucho y llevan más de tres meses sin sonar.").font(.footnote).foregroundStyle(Color.apagado)
          .listRowBackground(Color.clear).listRowSeparator(.hidden)
        ForEach(lista.prefix(100)) { FilaOlvidado(cuentas: c, olvidado: $0, esArtista: deArtistas).listRowBackground(Color.clear) }
      }
    }
    .listStyle(.plain).scrollContentBackground(.hidden).fondoEscuchas()
    .overlay {
      if let lista, lista.isEmpty {
        ContentUnavailableView("Nada olvidado", systemImage: "heart", description: Text("Todo lo que ponías mucho sigue sonando, o aún hay poco historial para saberlo."))
      }
    }
    .safeAreaBar(edge: .top) { BarraPartes(parte: $que) }
    .navigationTitle("Olvidados").navigationBarTitleDisplayMode(.inline)
    .task(id: "\(que) \(modelo.cuentas?.todo.ms ?? 0)") {
      guard let hallados = await modelo.cuentas?.olvidados(deArtistas: deArtistas), !Task.isCancelled else { return }
      xs = (deArtistas, hallados)
    }
  }
}

/// Con su botón para volver a escucharlo.
private struct FilaOlvidado: View {
  @Environment(\.openURL) private var abrir
  let cuentas: Cuentas, olvidado: Olvidado, esArtista: Bool

  var body: some View {
    let k = olvidado.indice
    HStack(spacing: 8) {
      NavigationLink(value: esArtista ? Ruta.artista(k) : .cancion(k)) {
        if esArtista {
          Fila(titulo: cuentas.historial.artistas[k], detalle: "\(olvidado.ms.minutos.enHoras) contigo · \(hace)") { FotoArtista(cuentas: cuentas, indice: k).clipShape(.circle) }
        } else {
          Fila(titulo: cuentas.titulo(k), detalle: "\(cuentas.autor(k)) · \(olvidado.veces.enVeces) · \(hace)") {
            FotoCancion(id: cuentas.historial.canciones[k].id).clipShape(.rect(cornerRadius: 8))
          }
        }
      }
      .buttonStyle(.plain)
      Button("Escuchar en Spotify", systemImage: "play.fill") { Task { await escuchar() } }
        .labelStyle(.iconOnly).buttonStyle(.glass).foregroundStyle(Color.acento)
    }
  }

  private var hace: String { "hace \(tiempo(olvidado.hace))" }

  private func tiempo(_ dias: Int) -> String {
    let meses = dias / 30, anios = dias / 365
    return anios >= 1 ? "\(anios) \(anios == 1 ? "año" : "años")" : "\(meses) meses"
  }

  private func escuchar() async {
    let k = olvidado.indice
    if esArtista {
      if let id = await Fotos.comun.ficha(cuentas, k)?.id, let url = URL(string: "https://open.spotify.com/artist/\(id)") { abrir(url); return }
      buscar(cuentas.historial.artistas[k])
    } else if let url = cuentas.historial.canciones[k].enlace { abrir(url) } else { buscar("\(cuentas.titulo(k)) \(cuentas.autor(k))") }
  }

  private func buscar(_ texto: String) { abrir(URL(string: "https://open.spotify.com/search")!.appending(path: texto)) }
}

// MARK: Géneros

/// Qué géneros escuchas y cómo cambian mes a mes. Los da MusicBrainz, que va despacio: van llegando.
struct GenerosPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var tramo = Tramo.mes
  @State private var pesos: [Tramo: [Generos.Peso]] = [:]
  @State private var meses: [Mes] = []
  @State private var elegido: String?
  @State private var fallo = false
  @State private var intento = 0

  private struct Mes: Identifiable {
    let clave: Int, pesos: [Generos.Peso]
    var id: Int { clave }
    func parte(_ g: String) -> Double { pesos.first { $0.nombre == g }?.parte ?? 0 }
  }

  enum Tramo: Parte {
    case mes, anio, todo
    var id: Self { self }
    var nombre: LocalizedStringKey {
      switch self {
      case .mes: "Este mes"
      case .anio: "Este año"
      case .todo: "Siempre"
      }
    }
    var periodo: Periodo {
      switch self {
      case .mes: .mes
      case .anio: .esteAnio
      case .todo: .todo
      }
    }
  }

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas {
        VStack(alignment: .leading, spacing: 30) {
          if let xs = pesos[tramo] {
            if xs.isEmpty {
              ContentUnavailableView("Aún no se sabe", systemImage: "guitars", description: Text("De tus artistas de este periodo no hay géneros apuntados."))
            } else {
              reparto(xs)
            }
          } else if fallo {
            ContentUnavailableView {
              Label("No se han podido mirar", systemImage: "wifi.exclamationmark")
            } description: {
              Text("MusicBrainz, de donde salen los géneros, no responde ahora.")
            } actions: {
              Button { intento += 1 } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
            }
          } else {
            ProgressView("Mirando los géneros de tus artistas…").controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 120)
          }
          if meses.count > 1, let g = elegido ?? pesos[tramo]?.first?.nombre { mesAMes(g) }
          Text("Los géneros salen de MusicBrainz, según tus artistas más escuchados.").font(.footnote).foregroundStyle(Color.apagado)
        }
        .padding(.horizontal, 18).padding(.vertical, 12)
        .task(id: "\(tramo) \(intento)") { await mirar(c, tramo) }
      } else {
        SinDatos()
      }
    }
    .fondoEscuchas()
    .safeAreaBar(edge: .top) { BarraPartes(parte: $tramo) }
    .navigationTitle("Tus géneros").navigationBarTitleDisplayMode(.inline)
    .sensoryFeedback(.selection, trigger: elegido)
  }

  private func mirar(_ c: Cuentas, _ t: Tramo) async {
    fallo = false
    if pesos[t] == nil {
      let r = c.resumen(t.periodo), xs = r.ms == 0 ? [] : await Generos.comun.pesos(c, r, cuantos: 8)
      guard !Task.isCancelled else { return }
      if let xs { withAnimation(.smooth) { pesos[t] = xs } } else { fallo = true; return }
    }
    // Los meses, de uno en uno y después: cada uno puede pedir artistas nuevos.
    for k in (c.hoy.claveMes - 5)...c.hoy.claveMes where !meses.contains(where: { $0.clave == k }) {
      let r = c.resumen(.unMes(k))
      guard r.ms > 0, let xs = await Generos.comun.pesos(c, r, cuantos: 40), !xs.isEmpty, !Task.isCancelled else { continue }
      withAnimation(.smooth) { meses = (meses + [Mes(clave: k, pesos: xs)]).sorted { $0.clave < $1.clave } }
    }
  }

  private func reparto(_ xs: [Generos.Peso]) -> some View {
    let mayor = xs[0].parte, suyo = elegido ?? xs[0].nombre
    return VStack(alignment: .leading, spacing: 4) {
      Text(xs[0].nombre.capitalized).letrero(64).foregroundStyle(Color.tinta).lineLimit(2).minimumScaleFactor(0.4).padding(.bottom, 12)
      ForEach(xs) { x in
        Button { withAnimation(.smooth) { elegido = x.nombre } } label: {
          VStack(alignment: .leading, spacing: 5) {
            HStack {
              Text(x.nombre.capitalized).font(.body.weight(.semibold))
              Spacer()
              Text(x.parte, format: .percent.precision(.fractionLength(0))).monospacedDigit().foregroundStyle(Color.apagado)
            }
            Capsule().fill(Color.tinta.opacity(0.12)).frame(height: 10)
              .overlay(alignment: .leading) {
                GeometryReader { g in Capsule().fill(x.nombre == suyo ? Color.acento : Color.tinta.opacity(0.5)).frame(width: max(10, g.size.width * x.parte / mayor)) }
              }
          }
          .foregroundStyle(Color.tinta).padding(.vertical, 7).contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityAddTraits(x.nombre == suyo ? .isSelected : [])
      }
      if meses.count > 1 { Text("Toca uno para ver cómo cambia.").font(.footnote).foregroundStyle(Color.apagado) }
    }
  }

  private func mesAMes(_ g: String) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Titulo(texto: "\(g.capitalized), mes a mes") { EmptyView() }
      Chart(meses) { m in
        BarMark(x: .value("Mes", etiqueta(m.clave)), y: .value("Parte", m.parte(g)), width: .ratio(0.65))
          .foregroundStyle(Color.acento).cornerRadius(5)
          .annotation(position: .top) { Text(m.parte(g), format: .percent.precision(.fractionLength(0))).font(.caption2.weight(.bold)).foregroundStyle(Color.tinta) }
      }
      .chartYAxis(.hidden).frame(height: 170)
      Divider()
      ForEach(meses.reversed()) { m in
        if let uno = m.pesos.first {
          HStack {
            Text(nombreMes(m.clave)).foregroundStyle(Color.apagado)
            Spacer()
            Text("\(uno.nombre.capitalized), \(uno.parte.formatted(.percent.precision(.fractionLength(0))))").font(.body.weight(.semibold)).foregroundStyle(Color.tinta)
          }
          .font(.subheadline).accessibilityElement(children: .combine)
        }
      }
    }
    .enTarjeta()
  }

  private func etiqueta(_ clave: Int) -> String { String(soloMes(clave).prefix(3)) }
}
