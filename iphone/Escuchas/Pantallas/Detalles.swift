import Nucleo
import SwiftUI

struct ArtistaPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var compartiendo: Compartible?
  /// El nombre con el que se abrió: al recalcular el historial, los índices pueden cambiar.
  @State private var clave: String?
  @State private var ficha: Ficha?
  @State private var foto: URL?
  @State private var enlace: URL?
  private let alAbrir: Int
  /// Dentro de `FichasPantalla`: el hueco de las barras, y los botones los pone ella.
  private let margen: EdgeInsets?

  init(indice: Int, margen: EdgeInsets? = nil) { (alAbrir, self.margen) = (indice, margen) }

  private var indice: Int {
    guard let clave, let xs = modelo.cuentas?.historial.artistas, !(xs.indices.contains(alAbrir) && xs[alAbrir] == clave) else { return alAbrir }
    return xs.firstIndex(of: clave) ?? -1
  }

  var body: some View {
    if let c = modelo.cuentas, c.historial.artistas.indices.contains(indice) {
      let nombre = c.historial.artistas[indice]
      ScrollView {
        VStack(alignment: .leading, spacing: 26) {
          FotoArtista(cuentas: c, indice: indice, lado: 900)
            .frame(height: 420)
            // La foto se alarga por debajo de la barra de cristal y crece al tirar hacia abajo.
            .visualEffect { v, g in
              let tira = max(0, g.frame(in: .scrollView).minY)
              return v.scaleEffect(1 + tira / 420, anchor: .bottom)
            }
            .overlay(alignment: .bottomLeading) {
              Text(nombre).letrero(64).lineLimit(2).minimumScaleFactor(0.5)
                .foregroundStyle(.white).shadow(color: .black.opacity(0.6), radius: 12).padding(18)
            }
          VStack(alignment: .leading, spacing: 26) {
            if let f = ficha {
            Cifras(xs: [(f.ms.minutos.enHoras, "contigo"), (f.veces.formatted(), "reproducciones"), ("nº \(f.puesto)", "de tu historia")])
            VStack(alignment: .leading, spacing: 12) {
              Titulo("Vuestra historia, mes a mes")
              // Desde que apareció en tu vida, sin los meses de antes.
              Trayectoria(meses: Array(f.meses.drop { $0.ms == 0 }), unidad: .tiempo)
              Text("La primera fue «\(c.titulo(f.primera.cancion))», el \(f.primera.cuando.formatted(date: .long, time: .omitted)). La última, «\(c.titulo(f.ultima.cancion))», el \(f.ultima.cuando.formatted(date: .long, time: .omitted)).")
                .font(.subheadline).foregroundStyle(Color.apagado)
            }
            .enTarjeta()
            VStack(spacing: 6) {
              Titulo("Lo que más le pones")
              ForEach(Array(f.canciones.prefix(10).enumerated()), id: \.element) { n, p in FilaCancion(cuentas: c, puesto: p, numero: n + 1, lista: f.canciones) }
            }
            }
            if let enlace {
              Link(destination: enlace) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app").font(.headline).foregroundStyle(Color.sobreAcento).frame(maxWidth: .infinity).padding(.vertical, 8) }
                .buttonStyle(.glassProminent)
            }
          }
          .padding(.horizontal, 18)
        }
        .padding(.bottom, 24 + (margen?.bottom ?? 0))
      }
      .ignoresSafeArea(edges: margen == nil ? .top : .all)
      .fondo(deFoto: Fotos.comun.artista(nombre) ?? foto)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        if margen == nil { Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .artista(indice) } }
      }
      .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
      .task(id: nombre) {
        let x = await Fotos.comun.ficha(c, indice)
        (foto, enlace) = (x?.foto, x?.id.flatMap { URL(string: "https://open.spotify.com/artist/\($0)") })
      }
      // Las cuentas, fuera del hilo principal: la pantalla se abre al momento.
      .task(id: c.todo.ms) {
        if clave == nil { clave = nombre }
        let f = await c.ficha(artista: indice)
        withAnimation(.smooth) { ficha = f }
      }
    } else {
      ContentUnavailableView("Este artista ya no está en tu historial", systemImage: "music.microphone")
    }
  }
}

struct EtapasPantalla: View {
  @Environment(Modelo.self) private var modelo

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas {
        LazyVStack(spacing: 18) {
          ForEach(c.etapas.reversed()) { e in
            NavigationLink(value: Ruta.artista(e.artista)) {
              FotoArtista(cuentas: c, indice: e.artista, lado: 640).frame(height: 230)
                .overlay(alignment: .bottomLeading) {
                  VStack(alignment: .leading, spacing: 2) {
                    Text(e.desde == e.hasta ? nombreMes(e.desde) : "\(nombreMes(e.desde)) – \(nombreMes(e.hasta))").font(.caption.weight(.semibold))
                    Text(c.historial.artistas[e.artista]).cartel(.title)
                    if let k = e.cancion { Text("«\(c.titulo(k))», \(e.veces) \(e.veces == 1 ? "vez" : "veces")").font(.subheadline) }
                  }
                  .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                  .glassEffect(.regular, in: .rect(cornerRadius: 20, style: .continuous)).padding(10)
                }
                .clipShape(.rect(cornerRadius: 28, style: .continuous))
            }
            .buttonStyle(.plain)
            .scrollTransition { v, fase in v.scaleEffect(fase.isIdentity ? 1 : 0.94).opacity(fase.isIdentity ? 1 : 0.7) }
          }
        }
        .padding(18)
      }
    }
    .fondoEscuchas().navigationTitle("Tus etapas").navigationBarTitleDisplayMode(.inline)
  }
}

struct LogrosPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var compartiendo: Compartible?

  var body: some View {
    ScrollView {
      LazyVGrid(columns: [.init(.adaptive(minimum: 158), spacing: 14)], spacing: 14) {
        ForEach(modelo.cuentas?.logros ?? []) { l in
          VStack(spacing: 10) {
            Gauge(value: l.hecho) { EmptyView() } currentValueLabel: { Image(systemName: l.simbolo).foregroundStyle(l.conseguido ? Color.sobreMarca : .tinta) }
              .gaugeStyle(.accessoryCircularCapacity).scaleEffect(1.25).padding(10).tint(l.conseguido ? .marca : .acento)
              // Los conseguidos van rellenos: se distinguen de un vistazo.
              .background { if l.conseguido { Circle().fill(Color.marca).frame(width: 72, height: 72) } }
            Text(l.titulo).font(.headline)
            Text(l.conseguido ? l.meta : l.llevas).font(.caption).foregroundStyle(Color.apagado)
          }
          .multilineTextAlignment(.center)
          .frame(maxWidth: .infinity, minHeight: 172, alignment: .top)
          .enTarjeta()
          // Los conseguidos se pueden presumir.
          .overlay(alignment: .topTrailing) {
            if l.conseguido {
              Button("Compartir \(l.titulo)", systemImage: "square.and.arrow.up") { compartiendo = .logro(l) }
                .labelStyle(.iconOnly).font(.footnote.weight(.semibold)).foregroundStyle(Color.acento).frame(width: 44, height: 44)
            }
          }
          .accessibilityElement(children: .contain)
          .accessibilityLabel("\(l.titulo). \(l.conseguido ? "Conseguido" : l.llevas). \(l.meta)")
        }
      }
      .padding(18)
    }
    .fondoEscuchas().navigationTitle("Tus logros").navigationBarTitleDisplayMode(.inline)
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
  }
}

struct Buscar: View {
  @Environment(Modelo.self) private var modelo
  @Namespace private var espacio
  @State private var texto = ""
  @State private var hallado: Cuentas.Hallado?

  /// Qué se busca y en qué historial: al sonar algo nuevo, se repite.
  private struct Busqueda: Equatable { let texto: String, ms: Int? }

  private var buscado: String { texto.trimmingCharacters(in: .whitespaces) }

  var body: some View {
    NavigationStack {
      Group {
        if let c = modelo.cuentas, !c.historial.estaVacio {
          resultados(c)
        } else {
          SinDatos()
        }
      }
      .fondoEscuchas()
      .navigationTitle("Buscar").navigationBarTitleDisplayMode(.inline)
      .rutas(espacio)
    }
    .searchable(text: $texto, prompt: "Artistas y canciones")
    // Se busca fuera del hilo principal y cuando paras un momento, no con cada letra.
    .task(id: Busqueda(texto: buscado, ms: modelo.cuentas?.todo.ms)) {
      guard let c = modelo.cuentas else { return }
      guard !buscado.isEmpty else {
        hallado = nil
        return await c.prepararBusqueda()
      }
      try? await Task.sleep(for: .milliseconds(80))
      guard !Task.isCancelled else { return }
      let x = await c.buscar(buscado)
      if !Task.isCancelled { hallado = x }
    }
  }

  @ViewBuilder private func resultados(_ c: Cuentas) -> some View {
    let vacio = buscado.isEmpty, x = vacio ? nil : hallado, c = x?.cuentas ?? c
    let artistas = vacio ? Array(c.esteAnio.todosLosArtistas.prefix(12)) : x?.artistas ?? [], canciones = x?.canciones ?? []
    if let x, artistas.isEmpty, canciones.isEmpty {
      ContentUnavailableView.search(text: x.texto)
    } else {
      List {
        if !artistas.isEmpty {
          Section(vacio ? "Los de este año" : "Artistas") { ForEach(artistas) { FilaArtista(cuentas: c, puesto: $0) } }.listRowBackground(Color.clear)
        }
        if !canciones.isEmpty {
          Section("Canciones") { ForEach(canciones) { FilaCancion(cuentas: c, puesto: $0) } }.listRowBackground(Color.clear)
        }
      }
      .listStyle(.plain).scrollContentBackground(.hidden)
    }
  }
}
