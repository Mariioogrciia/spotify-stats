import Nucleo
import SwiftUI

/// Lo que tienes guardado en Spotify, y qué haces con ello.
struct BibliotecaPantalla: View {
  @Environment(Modelo.self) private var modelo
  @Namespace private var espacio
  @State private var parte = Parte.playlists
  @State private var sitio = ScrollPosition(edge: .top)

  enum Parte: Escuchas.Parte {
    case playlists, gustadas, discos, artistas
    var id: Self { self }
    var nombre: LocalizedStringKey {
      switch self {
      case .playlists: "Playlists"
      case .gustadas: "Me gusta"
      case .discos: "Álbumes"
      case .artistas: "Artistas"
      }
    }
  }

  var body: some View {
    NavigationStack {
      ScrollView {
        Group {
          if let c = modelo.cuentas {
            switch parte {
            case .playlists: PartePlaylists(cuentas: c)
            case .gustadas: ParteGustadas(cuentas: c)
            case .discos: ParteDiscos()
            case .artistas: ParteSeguidos(cuentas: c)
            }
          } else {
            SinDatos()
          }
        }
        .padding(.horizontal, 18).padding(.vertical, 12)
      }
      .scrollPosition($sitio)
      .fondoEscuchas()
      .safeAreaBar(edge: .top) { BarraPartes(parte: $parte) }
      .onChange(of: parte) { sitio.scrollTo(edge: .top) }
      .navigationTitle("Biblioteca").navigationBarTitleDisplayMode(.inline)
      .rutas(espacio)
      .refreshable { await cargar(forzar: true) }
      .task(id: "\(parte) \(modelo.cuentas == nil) \(modelo.faltaPermiso) \(Estanteria.comun.falta)") { await cargar(forzar: false) }
    }
  }

  private func cargar(forzar: Bool) async {
    guard let c = modelo.cuentas else { return }
    switch parte {
    case .playlists: await modelo.cargarPlaylists(forzar: forzar)
    case .gustadas: await Estanteria.comun.cargarGustadas(c, forzar: forzar)
    case .discos: await Estanteria.comun.cargarDiscos(forzar: forzar)
    case .artistas: await Estanteria.comun.cargarSeguidos(forzar: forzar)
    }
  }
}

/// Lo que se ve mientras no hay nada que enseñar: falta el permiso, ha fallado o aún llega.
private struct Esperando: View {
  let falta: Bool, permiso: LocalizedStringKey, aviso: String?, avance: LocalizedStringKey, reintentar: @MainActor () async -> Void

  var body: some View {
    if falta {
      ContentUnavailableView {
        Label("Falta un permiso", systemImage: "lock.open")
      } description: {
        Text(permiso)
      } actions: {
        BotonEntrar(titulo: "Dar permiso en Spotify", letra: .sobreAcento).tint(.acento).padding(.horizontal, 40)
      }
    } else if let aviso {
      ContentUnavailableView {
        Label("No se ha podido leer", systemImage: "wifi.exclamationmark")
      } description: {
        Text(aviso)
      } actions: {
        Button { Task { await reintentar() } } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
      }
    } else {
      ProgressView(avance).controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 160)
    }
  }
}

/// Cuántas hay, en grande.
private struct Cabecera: View {
  let numero: Int, texto: String

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(numero, format: .number).letrero(92).lineLimit(1).minimumScaleFactor(0.4)
      Text(texto).font(.headline)
    }
    .foregroundStyle(Color.tinta).accessibilityElement(children: .combine)
  }
}

/// Un título, sus primeras filas y, si hay más, «Ver todo».
private struct Seccion<Filas: View>: View {
  let titulo: LocalizedStringKey
  var ruta: Ruta?
  @ViewBuilder let filas: Filas

  var body: some View {
    VStack(spacing: 8) {
      Titulo(texto: titulo) { if let ruta { NavigationLink("Ver todo", value: ruta) } }
      filas
    }
  }
}

private struct Aviso: View {
  let texto: String?
  var body: some View { if let texto { Label(texto, systemImage: "exclamationmark.triangle").font(.footnote.weight(.semibold)) } }
}

private extension Int {
  var enCanciones: String { "\(formatted()) \(self == 1 ? "canción" : "canciones")" }
}

// MARK: Filas

/// Una canción guardada. Si está en tu historial, lleva a tu historia con ella.
private struct FilaAnadida: View {
  let cuentas: Cuentas, anadida: Anadida, detalle: String

  var body: some View {
    let fila = Fila(titulo: anadida.titulo, detalle: detalle) { Foto(url: anadida.portada).clipShape(.rect(cornerRadius: 8)) }
    if let k = cuentas.indice(cancion: anadida.titulo, de: anadida.artistas.first ?? "") {
      NavigationLink(value: Ruta.cancion(k)) { fila }.buttonStyle(.plain)
    } else { fila }
  }
}

private struct FilaCuenta: View {
  let cuentas: Cuentas, cuenta: Anadidas.Cuenta

  var body: some View {
    if let k = cuentas.indice(artista: cuenta.nombre) {
      NavigationLink(value: Ruta.artista(k)) {
        Fila(titulo: cuenta.nombre, detalle: cuenta.n.enCanciones) { FotoArtista(cuentas: cuentas, indice: k).clipShape(.circle) }
      }
      .buttonStyle(.plain)
    } else {
      Fila(titulo: cuenta.nombre, detalle: cuenta.n.enCanciones) {
        Foto(url: Fotos.comun.artista(cuenta.nombre), inicial: String(cuenta.nombre.prefix(1)).uppercased()).clipShape(.circle)
      }
    }
  }
}

/// Una playlist con su barra: cuánto has añadido en ella.
private struct FilaBarra: View {
  let cuenta: Anadidas.Cuenta, maximo: Int

  var body: some View {
    NavigationLink(value: Ruta.playlist(cuenta.id)) {
      VStack(alignment: .leading, spacing: 5) {
        HStack {
          Text(cuenta.nombre).font(.body.weight(.semibold)).lineLimit(1)
          Spacer()
          Text(cuenta.n, format: .number).monospacedDigit().foregroundStyle(Color.apagado)
          Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
        }
        .foregroundStyle(Color.tinta)
        Capsule().fill(Color.tinta.opacity(0.12)).frame(height: 8)
          .overlay(alignment: .leading) { GeometryReader { g in Capsule().fill(Color.acento).frame(width: max(8, g.size.width * Double(cuenta.n) / Double(max(1, maximo)))) } }
      }
      .padding(.vertical, 4).contentShape(.rect)
    }
    .buttonStyle(.plain).accessibilityElement(children: .combine)
  }
}

private struct FilaLista: View {
  let lista: Lista, yo: String?

  var body: some View {
    let deOtro = lista.owner?.id != yo && lista.collaborative != true
    NavigationLink(value: Ruta.playlist(lista.id)) {
      HStack {
        Fila(titulo: lista.name, detalle: [lista.cuantas?.enCanciones, deOtro ? "de otra persona" : nil].compactMap(\.self).joined(separator: " · ")) {
          Foto(url: lista.images?.first?.url, simbolo: "music.note.list").clipShape(.rect(cornerRadius: 8))
        }
        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
  }
}

// MARK: Playlists

private struct PartePlaylists: View {
  @Environment(Modelo.self) private var modelo
  let cuentas: Cuentas

  var body: some View {
    if let a = modelo.anadidas {
      if a.todas.isEmpty, Estanteria.comun.listas.isEmpty {
        ContentUnavailableView("Aún no tienes playlists", systemImage: "music.note.list", description: Text("Cuando metas canciones en tus playlists, las verás aquí."))
      } else {
        contenido(cuentas, a)
      }
    } else {
      Esperando(
        falta: modelo.faltaPermiso, permiso: "Spotify tiene que dejar que Escuchas lea tus playlists. Solo las lee: no cambia nada.", aviso: modelo.avisoPlaylists,
        avance: avance) { await modelo.cargarPlaylists(forzar: true) }
    }
  }

  private var avance: LocalizedStringKey {
    guard let l = modelo.leyendo, l.de > 0 else { return "Leyendo tus playlists…" }
    return "Leyendo tus playlists: \(l.hechas) de \(l.de)…"
  }

  private func contenido(_ c: Cuentas, _ a: Anadidas) -> some View {
    VStack(alignment: .leading, spacing: 30) {
      Cabecera(numero: a.distintas, texto: "canciones añadidas por ti en \(a.donde.count) \(a.donde.count == 1 ? "playlist" : "playlists")")
      Cifras(xs: [
        (a.anadidas(c.hoy.claveMes...c.hoy.claveMes).formatted(), "este mes"), (a.anadidas((c.hoy.anio * 12)...c.hoy.claveMes).formatted(), "este año"),
        (a.artistas.formatted(), "artistas"),
      ])
      Aviso(texto: modelo.avisoPlaylists)
      if a.fallidas > 0 { Aviso(texto: "\(a.fallidas) \(a.fallidas == 1 ? "playlist no se ha podido leer" : "playlists no se han podido leer").") }
      if a.meses.count > 1 {
        VStack(alignment: .leading, spacing: 12) {
          Titulo("Cuándo añades")
          Trayectoria(meses: a.meses, unidad: .canciones)
        }
        .enTarjeta()
      }
      let listas = Estanteria.comun.listas
      if !listas.isEmpty {
        Seccion(titulo: "Tus playlists", ruta: mas(listas.count, .listas)) { ForEach(listas.prefix(5), id: \.id) { FilaLista(lista: $0, yo: modelo.usuario?.id) } }
      }
      if let x = modelo.cruce { vuelves(x) }
      demas(a)
      Creditos()
    }
  }

  private func mas(_ n: Int, _ que: Anadido) -> Ruta? { n > 5 ? .anadidas(que) : nil }

  /// Cuánto de lo que añades vuelves a poner.
  @ViewBuilder private func vuelves(_ x: Cruce) -> some View {
    if x.consideradas > 0 {
      let parte = Double(x.puestas) / Double(x.consideradas)
      HStack(spacing: 18) {
        Gauge(value: parte) { EmptyView() } currentValueLabel: { Text(parte, format: .percent.precision(.fractionLength(0))).font(.caption.weight(.bold)) }
          .gaugeStyle(.accessoryCircularCapacity).scaleEffect(1.3).padding(8).tint(.acento)
        VStack(alignment: .leading, spacing: 4) {
          Text(parte >= 0.5 ? "Lo que guardas, lo escuchas" : "Guardas más de lo que escuchas").font(.headline)
          Text("De \(x.consideradas.formatted()) que añadiste hace más de un mes, has vuelto a poner \(x.puestas.formatted()).").font(.subheadline).foregroundStyle(Color.apagado)
        }
      }
      .enTarjeta().accessibilityElement(children: .combine)
    }
  }

  /// Lo demás, cada cosa en su pantalla: todo seguido no se acababa nunca.
  private func demas(_ a: Anadidas) -> some View {
    let x = modelo.cruce
    return VStack(alignment: .leading, spacing: 4) {
      Titulo("Más de tus playlists")
      if let t = a.ultimas.first { enlace("Lo último que has añadido", t.titulo, "clock", .ultimas) }
      if let t = x?.masPuestas.first { enlace("Las que más has puesto tras añadirlas", t.cancion.titulo, "repeat", .masPuestas) }
      if let n = x?.teFaltan.count, n > 0 { enlace("Te faltan en tus playlists", "\(n) que pones mucho sin tenerlas guardadas", "plus.circle", .teFaltan) }
      if let t = a.donde.first { enlace("Dónde más añades", t.nombre, "music.note.list", .donde) }
      if let t = a.aQuien.first { enlace("A quién más añades", t.nombre, "music.microphone", .aQuien) }
      if !a.repetidas.isEmpty { enlace("Las que repites", "\(a.repetidas.count.formatted()) en más de una playlist", "square.on.square", .repetidas) }
    }
    .enTarjeta()
  }

  private func enlace(_ titulo: LocalizedStringKey, _ detalle: String, _ simbolo: String, _ que: Anadido) -> some View {
    NavigationLink(value: Ruta.anadidas(que)) {
      HStack(spacing: 14) {
        Image(systemName: simbolo).font(.title3).foregroundStyle(Color.acento).frame(width: 30)
        VStack(alignment: .leading, spacing: 2) {
          Text(titulo).font(.body.weight(.semibold)).foregroundStyle(Color.tinta).multilineTextAlignment(.leading)
          Text(detalle).font(.subheadline).foregroundStyle(Color.apagado).lineLimit(1)
        }
        Spacer(minLength: 0)
        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
      }
      .padding(.vertical, 9).contentShape(.rect)
    }
    .buttonStyle(.plain).accessibilityElement(children: .combine)
  }
}

// MARK: Me gusta

private struct ParteGustadas: View {
  let cuentas: Cuentas

  var body: some View {
    let e = Estanteria.comun
    if let a = e.gustadas {
      if a.todas.isEmpty {
        ContentUnavailableView("Aún no hay me gusta", systemImage: "heart", description: Text("Las canciones que guardes con el corazón en Spotify saldrán aquí."))
      } else {
        contenido(a, e.avisos[.gustadas])
      }
    } else {
      Esperando(
        falta: e.falta, permiso: "Escuchas lee ahora también tus me gusta, tus álbumes y a quién sigues. Spotify te lo pide una vez, y solo se leen.", aviso: e.avisos[.gustadas],
        avance: "Leyendo tus me gusta…") { await e.cargarGustadas(cuentas, forzar: true) }
    }
  }

  private func contenido(_ a: Anadidas, _ aviso: String?) -> some View {
    let c = cuentas, puestas = a.todas.count(where: { c.indice(cancion: $0.titulo, de: $0.artistas.first ?? "") != nil })
    return VStack(alignment: .leading, spacing: 30) {
      Cabecera(numero: a.distintas, texto: "canciones que te gustan")
      Cifras(xs: [
        (a.anadidas(c.hoy.claveMes...c.hoy.claveMes).formatted(), "este mes"), (a.artistas.formatted(), "artistas"),
        ((Double(puestas) / Double(max(1, a.todas.count))).formatted(.percent.precision(.fractionLength(0))), "las has puesto"),
      ])
      Aviso(texto: aviso)
      if a.meses.count > 1 {
        VStack(alignment: .leading, spacing: 12) {
          Titulo("Cuándo les das")
          Trayectoria(meses: a.meses, unidad: .canciones)
        }
        .enTarjeta()
      }
      Seccion(titulo: "Las últimas", ruta: a.ultimas.count > 5 ? .anadidas(.gustadas) : nil) {
        ForEach(Array(a.ultimas.prefix(5).enumerated()), id: \.offset) { FilaAnadida(cuentas: c, anadida: $1, detalle: AnadidasPantalla.deYCuando($1)) }
      }
      Seccion(titulo: "Quién te gusta más", ruta: a.aQuien.count > 5 ? .anadidas(.gustadasDe) : nil) { ForEach(a.aQuien.prefix(5)) { FilaCuenta(cuentas: c, cuenta: $0) } }
      Creditos()
    }
  }
}

// MARK: Álbumes

private struct ParteDiscos: View {
  @Environment(\.openURL) private var abrir

  var body: some View {
    let e = Estanteria.comun
    if let xs = e.discos {
      if xs.isEmpty {
        ContentUnavailableView("Aún no hay álbumes", systemImage: "square.stack", description: Text("Los álbumes que guardes en Spotify saldrán aquí."))
      } else {
        LazyVGrid(columns: [.init(.flexible(), spacing: 16), .init(.flexible())], spacing: 22) { ForEach(xs) { disco($0) } }
        if let aviso = e.avisos[.discos] { Aviso(texto: aviso).padding(.top, 20) } else if e.hayMasDiscos {
          ProgressView().padding(30).id(xs.count).onAppear { Task { await e.masDiscos() } }
        }
        Creditos().padding(.top, 24)
      }
    } else {
      Esperando(
        falta: e.falta, permiso: "Escuchas lee ahora también tus me gusta, tus álbumes y a quién sigues. Spotify te lo pide una vez, y solo se leen.", aviso: e.avisos[.discos],
        avance: "Leyendo tus álbumes…") { await e.cargarDiscos(forzar: true) }
    }
  }

  private func disco(_ d: Disco) -> some View {
    Button { if let url = d.external_urls?["spotify"] { abrir(url) } } label: {
      VStack(alignment: .leading, spacing: 6) {
        Foto(url: d.images?.first?.url, simbolo: "square.stack", lado: 400).aspectRatio(1, contentMode: .fit).clipShape(.rect(cornerRadius: 14, style: .continuous))
        Text(d.name).font(.subheadline.weight(.semibold)).foregroundStyle(Color.tinta).lineLimit(1)
        Text([d.artists?.first?.name, d.release_date.map { String($0.prefix(4)) }].compactMap(\.self).joined(separator: " · ")).font(.caption).foregroundStyle(Color.apagado).lineLimit(1)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityHint("Se abre en Spotify")
  }
}

// MARK: Artistas

private struct ParteSeguidos: View {
  let cuentas: Cuentas

  var body: some View {
    let e = Estanteria.comun
    if let xs = e.seguidos {
      contenido(xs, e.avisos[.seguidos])
    } else {
      Esperando(
        falta: e.falta, permiso: "Escuchas lee ahora también tus me gusta, tus álbumes y a quién sigues. Spotify te lo pide una vez, y solo se leen.", aviso: e.avisos[.seguidos],
        avance: "Leyendo a quién sigues…") { await e.cargarSeguidos(forzar: true) }
    }
  }

  private func contenido(_ xs: [ArtistaTop], _ aviso: String?) -> some View {
    let c = cuentas, seguidos = Set(xs.map { claveNombre($0.name) }), anio = Set(c.esteAnio.todosLosArtistas.map(\.indice))
    let suenan = Dictionary(c.todo.todosLosArtistas.map { ($0.indice, $0.ms) }) { a, _ in a }
    func ms(_ x: ArtistaTop) -> Int { c.indice(artista: x.name).flatMap { suenan[$0] } ?? 0 }
    let callados = xs.filter { x in !(c.indice(artista: x.name).map(anio.contains) ?? false) }
    let sinSeguir = Array(c.todo.todosLosArtistas.lazy.filter { !seguidos.contains(claveNombre(c.artista($0))) }.prefix(10))
    let orden = xs.sorted { a, b in
      let x = ms(a), y = ms(b)
      return x == y ? a.name < b.name : x > y
    }
    return LazyVStack(alignment: .leading, spacing: 30) {
      Cabecera(numero: xs.count, texto: xs.count == 1 ? "artista al que sigues" : "artistas a los que sigues")
      Aviso(texto: aviso)
      Seccion(titulo: "Los escuchas y no los sigues") { ForEach(sinSeguir) { FilaArtista(cuentas: c, puesto: $0).buttonStyle(.plain) } }
      if !callados.isEmpty {
        Seccion(titulo: "Los sigues y este año no suenan") { ForEach(callados.prefix(10)) { fila($0, ms($0)) } }
      }
      if !xs.isEmpty {
        VStack(spacing: 8) {
          Titulo("Todos")
          LazyVStack(spacing: 8) { ForEach(orden) { fila($0, ms($0)) } }
        }
      }
      Creditos()
    }
  }

  @ViewBuilder private func fila(_ x: ArtistaTop, _ ms: Int) -> some View {
    let f = Fila(titulo: x.name, detalle: ms > 0 ? "\(ms.minutos.enHoras) contigo" : "Aún no lo has puesto") {
      Foto(url: x.images?.first?.url, inicial: String(x.name.prefix(1)).uppercased()).clipShape(.circle)
    }
    if let k = cuentas.indice(artista: x.name) { NavigationLink(value: Ruta.artista(k)) { f }.buttonStyle(.plain) } else {
      Link(destination: URL(string: "https://open.spotify.com/artist/\(x.id)")!) { f }.buttonStyle(.plain)
    }
  }
}

// MARK: Ver todo

enum Anadido: Hashable { case listas, aQuien, ultimas, donde, repetidas, masPuestas, teFaltan, gustadas, gustadasDe }

/// La lista entera de cada parte de Biblioteca.
struct AnadidasPantalla: View {
  @Environment(Modelo.self) private var modelo
  let que: Anadido

  static func cuandoYDonde(_ x: Anadida) -> String { [x.nombre, x.cuando?.formatted(.relative(presentation: .named))].compactMap(\.self).joined(separator: " · ") }
  static func deYCuando(_ x: Anadida) -> String { [x.artistas.first, x.cuando?.formatted(.relative(presentation: .named))].compactMap(\.self).joined(separator: " · ") }
  static func enCuales(_ r: Anadidas.Repetida) -> String { "En \(r.playlists.count): \(r.playlists.formatted(.list(type: .and)))" }
  static func deQuien(_ p: Cruce.Puesta) -> String { "\(p.cancion.artistas.first ?? "") · \(p.veces.enVeces)" }

  var body: some View {
    List {
      if let c = modelo.cuentas { filas(c).listRowBackground(Color.clear) }
    }
    .listStyle(.plain).scrollContentBackground(.hidden).fondoEscuchas()
    .navigationTitle(titulo).navigationBarTitleDisplayMode(.inline)
  }

  private var titulo: LocalizedStringKey {
    switch que {
    case .listas: "Tus playlists"
    case .aQuien: "A quién más añades"
    case .ultimas: "Lo último añadido"
    case .donde: "Dónde más añades"
    case .repetidas: "Las que repites"
    case .masPuestas: "Las más puestas"
    case .teFaltan: "Te faltan"
    case .gustadas: "Me gusta"
    case .gustadasDe: "Quién te gusta más"
    }
  }

  @ViewBuilder private func filas(_ c: Cuentas) -> some View {
    let a = modelo.anadidas, g = Estanteria.comun.gustadas
    switch que {
    case .listas: ForEach(Estanteria.comun.listas, id: \.id) { FilaLista(lista: $0, yo: modelo.usuario?.id) }
    case .aQuien: ForEach(a?.aQuien ?? []) { FilaCuenta(cuentas: c, cuenta: $0) }
    case .gustadasDe: ForEach(g?.aQuien ?? []) { FilaCuenta(cuentas: c, cuenta: $0) }
    case .donde: ForEach(a?.donde ?? []) { FilaBarra(cuenta: $0, maximo: a?.donde.first?.n ?? 1) }
    case .ultimas: ForEach(Array((a?.ultimas ?? []).enumerated()), id: \.offset) { FilaAnadida(cuentas: c, anadida: $1, detalle: Self.cuandoYDonde($1)) }
    case .gustadas: ForEach(Array((g?.ultimas ?? []).enumerated()), id: \.offset) { FilaAnadida(cuentas: c, anadida: $1, detalle: Self.deYCuando($1)) }
    case .repetidas: ForEach(a?.repetidas ?? []) { FilaAnadida(cuentas: c, anadida: $0.cancion, detalle: Self.enCuales($0)) }
    case .masPuestas: ForEach(modelo.cruce?.masPuestas ?? [], id: \.self) { FilaAnadida(cuentas: c, anadida: $0.cancion, detalle: Self.deQuien($0)) }
    case .teFaltan:
      let xs = modelo.cruce?.teFaltan ?? []
      ForEach(Array(xs.enumerated()), id: \.element.id) { FilaCancion(cuentas: c, puesto: $1, numero: $0 + 1, lista: xs) }
    }
  }
}

// MARK: Una playlist

struct PlaylistPantalla: View {
  @Environment(Modelo.self) private var modelo
  let id: String
  @State private var temas: [Tema]?
  @State private var aviso: String?
  @State private var intento = 0

  var body: some View {
    let lista = Estanteria.comun.listas.first { $0.id == id }
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 26) {
        cabecera(lista)
        if let temas, let c = modelo.cuentas { contenido(c, temas) } else if let aviso {
          ContentUnavailableView {
            Label("No se puede ver por dentro", systemImage: "eye.slash")
          } description: {
            Text(aviso)
          } actions: {
            Button { intento += 1 } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          }
        } else {
          ProgressView().controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 60)
        }
      }
      .padding(.horizontal, 18).padding(.vertical, 12)
    }
    .fondo(deFoto: lista?.images?.first?.url)
    .navigationTitle(lista?.name ?? "Playlist").navigationBarTitleDisplayMode(.inline)
    .task(id: intento) { await leer(lista) }
  }

  private func leer(_ lista: Lista?) async {
    guard let lista, temas == nil else { return }
    aviso = nil
    do {
      temas = try await Estanteria.comun.canciones(de: lista)
    } catch is CancellationError {
    } catch let e as URLError where e.code == .cancelled {
    } catch {
      let mia = lista.owner?.id == modelo.usuario?.id || lista.collaborative == true
      aviso = mia ? error.localizedDescription : "Es de otra persona, y Spotify no deja a las apps ver las canciones de esas playlists."
    }
  }

  private func cabecera(_ l: Lista?) -> some View {
    HStack(spacing: 18) {
      Foto(url: l?.images?.first?.url, simbolo: "music.note.list", lado: 500).frame(width: 130, height: 130).clipShape(.rect(cornerRadius: 18, style: .continuous))
      VStack(alignment: .leading, spacing: 8) {
        Text(l?.name ?? "Playlist").cartel().lineLimit(3).minimumScaleFactor(0.6)
        if let n = l?.cuantas { Text(n.enCanciones).foregroundStyle(Color.apagado) }
        if let url = l?.external_urls?["spotify"] { Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app").font(.subheadline.weight(.semibold)) }.buttonStyle(.glass) }
      }
      Spacer(minLength: 0)
    }
    .foregroundStyle(Color.tinta)
  }

  private func quienes(_ xs: [Tema]) -> [Anadidas.Cuenta] {
    var n: [String: Int] = [:]
    for t in xs { if let a = t.artists?.first?.name { n[a, default: 0] += 1 } }
    return n.map { Anadidas.Cuenta(id: $0.key, nombre: $0.key, n: $0.value) }.sorted { ($1.n, $0.nombre) < ($0.n, $1.nombre) }
  }

  /// Cuántas son de cada década.
  private func epocas(_ xs: [Tema]) -> [(desde: Int, n: Int)] {
    var n: [Int: Int] = [:]
    for t in xs { if let anio = t.album?.release_date.flatMap({ Int($0.prefix(4)) }), anio > 1900 { n[anio / 10 * 10, default: 0] += 1 } }
    return n.map { (desde: $0.key, n: $0.value) }.sorted { $0.desde < $1.desde }
  }

  @ViewBuilder private func contenido(_ c: Cuentas, _ xs: [Tema]) -> some View {
    let veces = Dictionary(c.todo.todasLasCanciones.map { ($0.indice, $0.veces) }) { a, _ in a }
    let suyas = xs.map { t in (tema: t, indice: c.indice(de: t)) }
    let puestas = suyas.count(where: { ($0.indice.flatMap { veces[$0] } ?? 0) > 0 })
    let minutos = xs.reduce(0) { $0 + $1.duration_ms }.minutos
    let porArtista = quienes(xs), decadas = epocas(xs)
    if xs.isEmpty {
      ContentUnavailableView("Está vacía", systemImage: "music.note.list")
    } else {
      Cifras(xs: [(minutos.enHoras, "de música"), (porArtista.count.formatted(), "artistas"), ("\(puestas.formatted()) de \(xs.count.formatted())", "las has puesto")])
      Seccion(titulo: "Quién manda aquí") { ForEach(porArtista.prefix(5)) { FilaCuenta(cuentas: c, cuenta: $0) } }
      if decadas.count > 1, let mayor = decadas.map(\.n).max() {
        VStack(alignment: .leading, spacing: 10) {
          Titulo("De qué época es")
          ForEach(decadas, id: \.desde) { d in
            HStack(spacing: 12) {
              Text("\(String(d.desde))s").font(.subheadline.weight(.semibold)).monospacedDigit().frame(width: 58, alignment: .leading)
              GeometryReader { g in Capsule().fill(d.n == mayor ? Color.acento : Color.tinta.opacity(0.5)).frame(width: max(10, g.size.width * Double(d.n) / Double(mayor))) }.frame(height: 10)
              Text(d.n, format: .number).font(.subheadline).monospacedDigit().foregroundStyle(Color.apagado)
            }
            .accessibilityElement(children: .combine)
          }
        }
        .foregroundStyle(Color.tinta).enTarjeta()
      }
      Titulo("Las canciones")
      // Cada una en su hueco del montón perezoso: puede haber mil.
      ForEach(Array(suyas.enumerated()), id: \.offset) { _, x in fila(x.tema, x.indice, x.indice.flatMap { veces[$0] } ?? 0).padding(.vertical, -9) }
      if let l = Estanteria.comun.listas.first(where: { $0.id == id })?.cuantas, l > 1000 { Text("Se ven las mil primeras.").font(.footnote).foregroundStyle(Color.apagado) }
    }
  }

  @ViewBuilder private func fila(_ t: Tema, _ k: Int?, _ veces: Int) -> some View {
    let f = Fila(titulo: t.name, detalle: [t.artists?.first?.name, veces > 0 ? veces.enVeces : "sin poner"].compactMap(\.self).joined(separator: " · ")) {
      Foto(url: t.portada).clipShape(.rect(cornerRadius: 8))
    }
    if let k { NavigationLink(value: Ruta.cancion(k)) { f }.buttonStyle(.plain) } else { f }
  }
}
