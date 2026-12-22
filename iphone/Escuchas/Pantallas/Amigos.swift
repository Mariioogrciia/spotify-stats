import Charts
import Nucleo
import SwiftUI

struct AmigosPantalla: View {
  @Environment(Modelo.self) private var modelo
  @Namespace private var espacio

  private struct Puesto: Identifiable {
    let id: String, nombre: String, foto: URL?, semana: Semana?
  }

  var body: some View {
    NavigationStack {
      ScrollView {
        if let a = modelo.amigos {
          VStack(alignment: .leading, spacing: 26) {
            ForEach(a.pendientes) { peticion($0) }
            podio(a)
            if a.amigos.isEmpty {
              ContentUnavailableView(
                "Aún no tienes amigos en Escuchas", systemImage: "person.2",
                description: Text("Comparte tu enlace. Cuando lo abran y les aceptes, veréis quién escucha más cada semana."))
            }
            if let aviso = modelo.avisoAmigos { Label(aviso, systemImage: "exclamationmark.triangle").font(.footnote) }
          }
          .padding(.horizontal, 18).padding(.bottom, 24)
        } else if let aviso = modelo.avisoAmigos {
          ContentUnavailableView {
            Label("No se han podido cargar", systemImage: "wifi.exclamationmark")
          } description: { Text(aviso) } actions: {
            Button { Task { await modelo.cargarAmigos() } } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          }
        } else {
          ProgressView().controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 160)
        }
      }
      .fondoEscuchas()
      .navigationTitle("Amigos")
      .rutas(espacio)
      .toolbar {
        if let codigo = modelo.amigos?.codigo, let url = URL(string: "https://escuchas-seven.vercel.app/#amigo/\(codigo)") {
          ShareLink(item: url, message: Text("Añádeme en Escuchas")) { Label("Añadir amigo", systemImage: "person.badge.plus") }
        }
      }
      .refreshable { await modelo.cargarAmigos() }
      .task {
        await modelo.cargarAmigos()
        await modelo.subirTarjeta()
      }
    }
  }

  private func peticion(_ p: Peticion) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 12) {
        Foto(url: URL(string: p.foto), simbolo: "person.fill").frame(width: 48, height: 48).clipShape(.circle)
        Text("\(p.nombre) quiere ser tu amigo en Escuchas").font(.headline)
      }
      GlassEffectContainer {
        HStack {
          Button { Task { await modelo.responder(p, aceptar: true) } } label: { Text("Aceptar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          Button("Rechazar") { Task { await modelo.responder(p, aceptar: false) } }.buttonStyle(.glass)
        }
      }
    }
    .enTarjeta()
  }

  private func podio(_ a: MisAmigos) -> some View {
    let yo = Puesto(id: "yo", nombre: "Tú", foto: modelo.usuario?.images?.first?.url, semana: a.semana)
    let todos = ([yo] + a.amigos.map { Puesto(id: $0.id, nombre: $0.nombre, foto: URL(string: $0.foto), semana: $0.semana) })
      .sorted { ($0.semana?.min ?? -1) > ($1.semana?.min ?? -1) }
    let maximo = max(1, todos.first?.semana?.min ?? 1)
    return VStack(alignment: .leading, spacing: 18) {
      Titulo("Esta semana")
      ForEach(Array(todos.enumerated()), id: \.element.id) { n, p in
        if p.id == "yo" { fila(p, n, maximo) } else { NavigationLink(value: Ruta.amigo(p.id)) { fila(p, n, maximo) }.buttonStyle(.plain) }
      }
      if !a.amigos.isEmpty { Text("Toca a alguien para veros cara a cara.").font(.footnote).foregroundStyle(Color.apagado) }
    }
    .enTarjeta()
  }

  private func fila(_ p: Puesto, _ n: Int, _ maximo: Double) -> some View {
    HStack(spacing: 14) {
      Text(n + 1, format: .number).cartel(.title).foregroundStyle(Color.acento).frame(width: 26)
      Foto(url: p.foto, simbolo: "person.fill").frame(width: 52, height: 52).clipShape(.circle)
      VStack(alignment: .leading, spacing: 6) {
        HStack {
          Text(p.nombre).font(.headline)
          Spacer()
          Text(p.semana?.minutos.enHoras ?? "No lo comparte").font(.subheadline.weight(.semibold)).foregroundStyle(p.semana == nil ? Color.apagado : .tinta)
          if p.id != "yo" { Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary) }
        }
        if let s = p.semana {
          ProgressView(value: s.min, total: maximo).tint(p.id == "yo" ? .acento : .tinta)
          Text([s.uno.map { "Sobre todo \($0.nombre)" }, s.racha > 1 ? "\(s.racha) días de racha" : nil].compactMap(\.self).joined(separator: " · "))
            .font(.caption).foregroundStyle(Color.apagado)
        }
      }
    }
    .contentShape(.rect).accessibilityElement(children: .combine)
  }
}

// MARK: Cara a cara

/// Una pregunta de la semana: quién de los dos gana.
struct Duelo: Identifiable {
  let que: String, simbolo: String, mio: String, suyo: String
  /// `true` si ganas tú; `nil` si hay empate.
  let gano: Bool?
  var id: String { que }

  /// Solo salen los que se pueden comparar. `racha`: la tuya, contada en este iPhone.
  static func todos(_ yo: Semana, _ otro: Semana, racha: Int) -> [Duelo] {
    func quien<T: Comparable>(_ a: T, _ b: T) -> Bool? { a == b ? nil : a > b }
    let mia = max(yo.racha, racha)
    var xs = [Duelo(que: "Más música", simbolo: "headphones", mio: yo.minutos.enHoras, suyo: otro.minutos.enHoras, gano: quien(yo.minutos, otro.minutos))]
    if let a = yo.artistas, let b = otro.artistas {
      xs.append(.init(que: "Más artistas distintos", simbolo: "music.microphone", mio: a.formatted(), suyo: b.formatted(), gano: quien(a, b)))
    }
    // Con poca música, cualquiera es fiel.
    if yo.minutos >= 60, otro.minutos >= 60, let a = yo.uno?.parte, let b = otro.uno?.parte {
      let pa = Int((a * 100).rounded()), pb = Int((b * 100).rounded())
      xs.append(.init(que: "Más fiel a su número uno", simbolo: "heart.fill", mio: "\(pa) %", suyo: "\(pb) %", gano: quien(pa, pb)))
    }
    xs.append(.init(que: "Más días seguidos", simbolo: "flame.fill", mio: "\(mia)", suyo: "\(otro.racha)", gano: quien(mia, otro.racha)))
    if let a = yo.madruga, let b = otro.madruga {
      xs.append(.init(que: "Quién madruga más", simbolo: "sunrise.fill", mio: hora(a), suyo: hora(b), gano: quien(desde5(b), desde5(a))))
    }
    if let a = yo.trasnocha, let b = otro.trasnocha {
      xs.append(.init(que: "Quién trasnocha más", simbolo: "moon.stars.fill", mio: hora(a), suyo: hora(b), gano: quien(desde5(a), desde5(b))))
    }
    return xs
  }

  /// El día empieza a las cinco: lo de las tres es trasnochar.
  private static func desde5(_ m: Int) -> Int { (m - 300 + 1440) % 1440 }
  private static func hora(_ m: Int) -> String { String(format: "%d:%02d", m / 60, m % 60) }
}

struct AmigoPantalla: View {
  @Environment(Modelo.self) private var modelo
  let id: String
  @State private var afinidad: Afinidad?
  @State private var comparado = false

  var body: some View {
    ScrollView {
      if let a = modelo.amigos?.amigos.first(where: { $0.id == id }) {
        VStack(alignment: .leading, spacing: 30) {
          cabecera(a)
          if let yo = modelo.amigos?.semana, let otro = a.semana {
            duelos(a, yo, otro)
            dias(a, yo, otro)
          } else if a.semana == nil {
            Label("\(a.nombre) no comparte sus minutos, así que esta semana no hay duelo.", systemImage: "eye.slash").font(.subheadline).foregroundStyle(Color.apagado).enTarjeta()
          }
          if let x = afinidad { gustos(a, x) } else if comparado {
            Label("Para comparar gustos, \(a.nombre) tiene que abrir Amigos en Escuchas al menos una vez.", systemImage: "person.2.wave.2").font(.subheadline).foregroundStyle(Color.apagado).enTarjeta()
          } else {
            ProgressView("Comparando vuestros gustos…").frame(maxWidth: .infinity).padding(.vertical, 30)
          }
          Creditos()
        }
        .padding(.horizontal, 18).padding(.vertical, 12)
        .task { await comparar(a) }
      }
    }
    .fondo(deFoto: modelo.amigos?.amigos.first { $0.id == id }.flatMap { URL(string: $0.foto) })
    .navigationTitle("Cara a cara").navigationBarTitleDisplayMode(.inline)
  }

  private func comparar(_ a: Amigo) async {
    guard afinidad == nil else { return }
    defer { comparado = true }
    guard let suya = a.tarjeta.flatMap(Tarjeta.init(codigo:)), let mia = await modelo.miTarjeta() else { return }
    let c = modelo.cuentas
    withAnimation(.smooth) { afinidad = Afinidad(yo: mia, otro: suya) { c?.indice(artista: $0) != nil } }
  }

  private func cabecera(_ a: Amigo) -> some View {
    HStack {
      cara(modelo.usuario?.images?.first?.url, "Tú")
      VStack(spacing: 0) {
        if let x = afinidad {
          Text("\(x.tanto) %").letrero(58).foregroundStyle(Color.acento).lineLimit(1).minimumScaleFactor(0.5).contentTransition(.numericText())
          Text(x.frase).font(.subheadline.weight(.semibold)).multilineTextAlignment(.center)
        } else {
          Text("VS").letrero(58).foregroundStyle(Color.acento)
        }
      }
      .frame(maxWidth: .infinity)
      cara(URL(string: a.foto), a.nombre)
    }
    .foregroundStyle(Color.tinta).accessibilityElement(children: .combine)
  }

  private func cara(_ url: URL?, _ nombre: String) -> some View {
    VStack(spacing: 8) {
      Foto(url: url, simbolo: "person.fill").frame(width: 92, height: 92).clipShape(.circle)
      Text(nombre).font(.headline).lineLimit(1)
    }
    .frame(width: 104)
  }

  private func duelos(_ a: Amigo, _ yo: Semana, _ otro: Semana) -> some View {
    let xs = Duelo.todos(yo, otro, racha: modelo.cuentas?.racha.dias ?? 0)
    let mios = xs.count(where: { $0.gano == true }), suyos = xs.count(where: { $0.gano == false })
    return VStack(alignment: .leading, spacing: 16) {
      Titulo(texto: "Esta semana") { Text("\(mios) a \(suyos)").monospacedDigit().foregroundStyle(Color.acento) }
      ForEach(xs) { d in
        VStack(spacing: 4) {
          Label(d.que, systemImage: d.simbolo).font(.footnote.weight(.semibold)).foregroundStyle(Color.apagado)
          HStack {
            tanto(d.mio, gana: d.gano == true).frame(maxWidth: .infinity, alignment: .leading)
            tanto(d.suyo, gana: d.gano == false).frame(maxWidth: .infinity, alignment: .trailing)
          }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("\(d.que): tú \(d.mio), \(a.nombre) \(d.suyo)")
        if d.id != xs.last?.id { Divider() }
      }
      if let c = yo.cancion, let s = otro.cancion {
        Divider()
        Text("Tu canción de la semana es «\(c.nombre)» y la suya, «\(s.nombre)».").font(.subheadline)
      }
    }
    .foregroundStyle(Color.tinta).enTarjeta()
  }

  private func tanto(_ valor: String, gana: Bool) -> some View {
    HStack(spacing: 6) {
      Text(valor).cartel(.title2).monospacedDigit()
      if gana { Image(systemName: "crown.fill").font(.footnote) }
    }
    .foregroundStyle(gana ? Color.acento : Color.tinta.opacity(0.7))
  }

  private struct Barra: Identifiable {
    let dia: String, quien: String, minutos: Double
    var id: String { dia + quien }
  }

  private func dias(_ a: Amigo, _ yo: Semana, _ otro: Semana) -> some View {
    let nombres = ["lu", "ma", "mi", "ju", "vi", "sá", "do"]
    let mias = zip(nombres, yo.dias).map { Barra(dia: $0, quien: "Tú", minutos: $1) }
    let xs = mias + zip(nombres, otro.dias).map { Barra(dia: $0, quien: a.nombre, minutos: $1) }
    return VStack(alignment: .leading, spacing: 12) {
      Titulo("Día a día")
      Chart(xs) { x in
        BarMark(x: .value("Día", x.dia), y: .value("Minutos", x.minutos))
          .foregroundStyle(by: .value("Quién", x.quien)).position(by: .value("Quién", x.quien)).cornerRadius(4)
      }
      .chartForegroundStyleScale(domain: ["Tú", a.nombre], range: [Color.acento, Color.tinta.opacity(0.45)])
      .chartYAxis { AxisMarks(values: .automatic(desiredCount: 3)) { v in AxisGridLine(); AxisValueLabel { if let n = v.as(Double.self) { Text("\(n.formatted()) min") } } } }
      .frame(height: 180)
    }
    .enTarjeta()
  }

  @ViewBuilder private func gustos(_ a: Amigo, _ x: Afinidad) -> some View {
    if let p = x.puente {
      VStack(alignment: .leading, spacing: 4) {
        Label(p.deLosDos ? "La canción que os une" : "La que más pone de alguien que os gusta a los dos", systemImage: "link").font(.subheadline.weight(.semibold))
        Text(p.cancion.nombre).cartel(.title2)
        Text(p.cancion.artista).foregroundStyle(Color.apagado)
      }
      .foregroundStyle(Color.tinta).enTarjeta()
    }
    if !x.artistas.isEmpty {
      VStack(spacing: 6) {
        Titulo(texto: "En común") { Text(x.artistas.count, format: .number).foregroundStyle(Color.apagado) }
        ForEach(x.artistas.prefix(10)) { e in
          artista(e.nombre, "", "Tu nº \(e.tuPuesto) · su nº \(e.suPuesto)")
        }
      }
    }
    if !x.generos.isEmpty {
      VStack(alignment: .leading, spacing: 8) {
        Titulo("Géneros de los dos")
        Text(x.generos.map(\.capitalized).formatted(.list(type: .and))).font(.headline).foregroundStyle(Color.tinta)
      }
    }
    if !x.paraTi.isEmpty {
      VStack(spacing: 6) {
        Titulo("Para que descubras")
        ForEach(x.paraTi, id: \.nombre) { artista($0.nombre, $0.id, "Le gusta a \(a.nombre) y tú no lo has puesto") }
      }
    }
    if !x.paraEl.isEmpty {
      VStack(spacing: 6) {
        Titulo(texto: "Recomiéndale") { EmptyView() }
        ForEach(x.paraEl, id: \.nombre) { artista($0.nombre, $0.id, "Te gusta a ti y no está entre lo que más pone") }
      }
    }
  }

  /// Si lo has escuchado, a su ficha; si no, a Spotify.
  @ViewBuilder private func artista(_ nombre: String, _ id: String, _ detalle: String) -> some View {
    let c = modelo.cuentas
    if let c, let k = c.indice(artista: nombre) {
      NavigationLink(value: Ruta.artista(k)) { Fila(titulo: nombre, detalle: detalle) { FotoArtista(cuentas: c, indice: k).clipShape(.circle) } }.buttonStyle(.plain)
    } else {
      let url = id.isEmpty ? URL(string: "https://open.spotify.com/search")!.appending(path: nombre) : URL(string: "https://open.spotify.com/artist/\(id)")!
      Link(destination: url) {
        HStack {
          Fila(titulo: nombre, detalle: detalle) { FotoDeSpotify(id: id, nombre: nombre).clipShape(.circle) }
          Image(systemName: "arrow.up.forward").font(.footnote.weight(.bold)).foregroundStyle(Color.acento)
        }
      }
      .buttonStyle(.plain)
    }
  }
}

/// La foto de un artista que no está en tu historial.
private struct FotoDeSpotify: View {
  let id: String, nombre: String
  @State private var url: URL?

  var body: some View {
    Foto(url: Fotos.comun.artista(nombre) ?? url, inicial: String(nombre.prefix(1)).uppercased())
      .task(id: id) {
        guard !id.isEmpty, Fotos.comun.artista(nombre) == nil, let x = try? await Spotify.artista(id) else { return }
        Fotos.comun.anotar([x])
        url = x.images?.first?.url
      }
  }
}
