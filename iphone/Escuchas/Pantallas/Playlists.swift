import Nucleo
import SwiftUI

/// Lo que añades a tus playlists y qué haces luego con ello.
struct PlaylistsPantalla: View {
  @Environment(Modelo.self) private var modelo
  @Namespace private var espacio

  var body: some View {
    NavigationStack {
      ScrollView {
        if let c = modelo.cuentas, let a = modelo.anadidas {
          if a.todas.isEmpty {
            ContentUnavailableView("Aún no has añadido canciones", systemImage: "music.note.list", description: Text("Cuando metas canciones en tus playlists, las verás aquí."))
          } else {
            contenido(c, a)
          }
        } else if modelo.faltaPermiso {
          ContentUnavailableView {
            Label("Falta un permiso", systemImage: "music.note.list")
          } description: {
            Text("Spotify tiene que dejar que Escuchas lea tus playlists. Solo las lee: no cambia nada.")
          } actions: {
            BotonEntrar(titulo: "Dar permiso en Spotify", letra: .sobreAcento).tint(.acento).padding(.horizontal, 40)
          }
        } else if let aviso = modelo.avisoPlaylists {
          ContentUnavailableView {
            Label("No se han podido leer", systemImage: "wifi.exclamationmark")
          } description: {
            Text(aviso)
          } actions: {
            Button { Task { await modelo.cargarPlaylists(forzar: true) } } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          }
        } else if modelo.cuentas == nil {
          SinDatos()
        } else {
          ProgressView(avance).controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 160)
        }
      }
      .fondoEscuchas()
      .navigationTitle("Playlists")
      .rutas(espacio)
      .refreshable { await modelo.cargarPlaylists(forzar: true) }
      .task(id: modelo.cuentas == nil || modelo.faltaPermiso) { await modelo.cargarPlaylists() }
    }
  }

  private var avance: String {
    guard let l = modelo.leyendo, l.de > 0 else { return "Leyendo tus playlists…" }
    return "Leyendo tus playlists: \(l.hechas) de \(l.de)…"
  }

  private func contenido(_ c: Cuentas, _ a: Anadidas) -> some View {
    VStack(alignment: .leading, spacing: 30) {
      VStack(alignment: .leading, spacing: 0) {
        Text(a.distintas, format: .number).font(.system(size: 92, weight: .black)).fontWidth(.compressed).lineLimit(1).minimumScaleFactor(0.4)
        Text("canciones añadidas por ti en \(a.donde.count) \(a.donde.count == 1 ? "playlist" : "playlists")").font(.headline)
      }
      .foregroundStyle(Color.tinta).accessibilityElement(children: .combine)
      Cifras(xs: [
        (a.anadidas(c.hoy.claveMes...c.hoy.claveMes).formatted(), "este mes"), (a.anadidas((c.hoy.anio * 12)...c.hoy.claveMes).formatted(), "este año"),
        (a.artistas.formatted(), "artistas"),
      ])
      if let aviso = modelo.avisoPlaylists { Label(aviso, systemImage: "exclamationmark.triangle").font(.footnote.weight(.semibold)) }
      if a.fallidas > 0 { Label("\(a.fallidas) \(a.fallidas == 1 ? "playlist no se ha podido leer" : "playlists no se han podido leer").", systemImage: "exclamationmark.triangle").font(.footnote.weight(.semibold)) }
      if a.meses.count > 1 {
        VStack(alignment: .leading, spacing: 12) {
          Titulo("Cuándo añades")
          Trayectoria(meses: a.meses, unidad: .canciones)
        }
        .enTarjeta()
      }
      if let x = modelo.cruce { vuelves(c, x) }
      seccion("A quién más añades") { ForEach(a.aQuien.prefix(5)) { artista(c, $0, de: a.aQuien[0].n) } }
      if !a.ultimas.isEmpty {
        seccion("Lo último que has añadido") {
          ForEach(Array(a.ultimas.prefix(5).enumerated()), id: \.offset) { _, x in
            cancion(c, x, "\(x.nombre) · \(x.cuando?.formatted(.relative(presentation: .named)) ?? "")")
          }
        }
      }
      seccion("Dónde más añades") {
        ForEach(a.donde.prefix(5)) { p in barra(p.nombre, p.n, de: a.donde[0].n) }
      }
      .enTarjeta()
      if !a.repetidas.isEmpty {
        seccion("Las que repites") {
          ForEach(a.repetidas.prefix(5)) { r in cancion(c, r.cancion, "En \(r.playlists.count): \(r.playlists.formatted(.list(type: .and)))") }
        }
      }
      Creditos()
    }
    .padding(.horizontal, 18).padding(.bottom, 24)
  }

  /// Cuánto de lo que añades vuelves a poner, y lo que pones sin tenerlo guardado.
  @ViewBuilder private func vuelves(_ c: Cuentas, _ x: Cruce) -> some View {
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
    if !x.masPuestas.isEmpty {
      seccion("Las que más has puesto tras añadirlas") {
        ForEach(x.masPuestas, id: \.self) { p in cancion(c, p.cancion, "\(p.cancion.artistas.first ?? "") · \(p.veces.formatted()) \(p.veces == 1 ? "vez" : "veces")") }
      }
    }
    if !x.teFaltan.isEmpty {
      seccion("Te faltan en tus playlists") {
        Text("Las que más pones este último año sin tenerlas guardadas.").font(.subheadline).foregroundStyle(Color.apagado).frame(maxWidth: .infinity, alignment: .leading)
        ForEach(x.teFaltan) { FilaCancion(cuentas: c, puesto: $0) }
      }
    }
  }

  private func seccion(_ titulo: LocalizedStringKey, @ViewBuilder _ filas: () -> some View) -> some View {
    VStack(spacing: 8) {
      Titulo(titulo)
      filas()
    }
  }

  /// Si está en tu historial, lleva a tu historia con ella.
  @ViewBuilder private func cancion(_ c: Cuentas, _ x: Anadida, _ detalle: String) -> some View {
    let fila = Fila(titulo: x.titulo, detalle: detalle) { Foto(url: x.portada).clipShape(.rect(cornerRadius: 8)) }
    if let k = c.indice(cancion: x.titulo, de: x.artistas.first ?? "") {
      NavigationLink(value: Ruta.cancion(k)) { fila }.buttonStyle(.plain)
    } else { fila }
  }

  @ViewBuilder private func artista(_ c: Cuentas, _ x: Anadidas.Cuenta, de maximo: Int) -> some View {
    let cuantas = "\(x.n.formatted()) \(x.n == 1 ? "canción" : "canciones")"
    if let k = c.indice(artista: x.nombre) {
      NavigationLink(value: Ruta.artista(k)) { Fila(titulo: x.nombre, detalle: cuantas) { FotoArtista(cuentas: c, indice: k).clipShape(.circle) } }.buttonStyle(.plain)
    } else {
      Fila(titulo: x.nombre, detalle: cuantas) { Foto(url: Fotos.comun.artista(x.nombre), inicial: String(x.nombre.prefix(1)).uppercased()).clipShape(.circle) }
    }
  }

  private func barra(_ nombre: String, _ n: Int, de maximo: Int) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      HStack {
        Text(nombre).font(.body.weight(.semibold)).lineLimit(1)
        Spacer()
        Text(n, format: .number).monospacedDigit().foregroundStyle(Color.apagado)
      }
      .foregroundStyle(Color.tinta)
      Capsule().fill(Color.tinta.opacity(0.12)).frame(height: 8)
        .overlay(alignment: .leading) { GeometryReader { g in Capsule().fill(Color.acento).frame(width: max(8, g.size.width * Double(n) / Double(max(1, maximo)))) } }
    }
    .padding(.vertical, 4).accessibilityElement(children: .combine)
  }
}
