import Charts
import Nucleo
import SwiftUI

struct ArtistaPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var compartiendo: Compartible?
  /// El nombre con el que se abrió: al recalcular el historial, los índices pueden cambiar.
  @State private var clave: String?
  private let alAbrir: Int

  init(indice: Int) { alAbrir = indice }

  private var indice: Int {
    guard let clave, let xs = modelo.cuentas?.historial.artistas, !(xs.indices.contains(alAbrir) && xs[alAbrir] == clave) else { return alAbrir }
    return xs.firstIndex(of: clave) ?? -1
  }

  var body: some View {
    if let c = modelo.cuentas, c.historial.artistas.indices.contains(indice), let f = c.historial.ficha(de: indice) {
      let nombre = c.historial.artistas[indice]
      ScrollView {
        VStack(alignment: .leading, spacing: 26) {
          FotoArtista(cuentas: c, indice: indice)
            .frame(height: 420)
            // La foto se alarga por debajo de la barra de cristal y crece al tirar hacia abajo.
            .visualEffect { v, g in
              let tira = max(0, g.frame(in: .scrollView).minY)
              return v.scaleEffect(1 + tira / 420, anchor: .bottom)
            }
            .overlay(alignment: .bottomLeading) {
              Text(nombre).font(.system(size: 64, weight: .black)).fontWidth(.compressed).lineLimit(2).minimumScaleFactor(0.5)
                .foregroundStyle(.white).shadow(color: .black.opacity(0.6), radius: 12).padding(18)
            }
          VStack(alignment: .leading, spacing: 26) {
            HStack {
              cifra(f.ms.minutos.enHoras, "contigo")
              cifra("\(f.veces.formatted())", "reproducciones")
              cifra("nº \(f.puesto)", "de tu historia")
            }
            .enTarjeta()
            VStack(alignment: .leading, spacing: 12) {
              Titulo("Vuestra historia")
              Chart(f.meses) { m in
                AreaMark(x: .value("Mes", m.clave), y: .value("Minutos", m.ms.minutos)).interpolationMethod(.monotone)
                  .foregroundStyle(LinearGradient(colors: [.acento.opacity(0.7), .acento.opacity(0.05)], startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Mes", m.clave), y: .value("Minutos", m.ms.minutos)).interpolationMethod(.monotone).foregroundStyle(Color.acento)
              }
              .chartXScale(domain: (f.meses.first?.clave ?? 0)...max((f.meses.first?.clave ?? 0) + 1, f.meses.last?.clave ?? 1))
              .chartXAxis {
                AxisMarks(values: .automatic(desiredCount: 4)) { v in
                  AxisValueLabel { if let k = v.as(Int.self) { Text(nombreMes(k, corto: true)) } }
                }
              }
              .frame(height: 180)
              Text("La primera fue «\(c.titulo(f.primera.cancion))», el \(f.primera.cuando.formatted(date: .long, time: .omitted)). La última, «\(c.titulo(f.ultima.cancion))», el \(f.ultima.cuando.formatted(date: .long, time: .omitted)).")
                .font(.subheadline).foregroundStyle(Color.apagado)
            }
            .enTarjeta()
            VStack(spacing: 6) {
              Titulo("Lo que más le pones")
              ForEach(Array(f.canciones.prefix(10).enumerated()), id: \.element) { n, p in FilaCancion(cuentas: c, puesto: p, numero: n + 1) }
            }
          }
          .padding(.horizontal, 18)
        }
        .padding(.bottom, 24)
      }
      .ignoresSafeArea(edges: .top)
      .fondoEscuchas()
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .artista(indice) }
      }
      .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
      .onAppear { if clave == nil { clave = nombre } }
    } else {
      ContentUnavailableView("Este artista ya no está en tu historial", systemImage: "music.microphone")
    }
  }

  private func cifra(_ valor: String, _ nombre: LocalizedStringKey) -> some View {
    VStack(spacing: 2) {
      Text(valor).cartel(.title2).foregroundStyle(Color.tinta).minimumScaleFactor(0.6).lineLimit(1)
      Text(nombre).font(.caption).foregroundStyle(Color.apagado)
    }
    .frame(maxWidth: .infinity).accessibilityElement(children: .combine)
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
              FotoArtista(cuentas: c, indice: e.artista).frame(height: 230)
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
    .fondoEscuchas().navigationTitle("Tus etapas")
  }
}

struct LogrosPantalla: View {
  @Environment(Modelo.self) private var modelo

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
          .accessibilityElement(children: .ignore)
          .accessibilityLabel("\(l.titulo). \(l.conseguido ? "Conseguido" : l.llevas). \(l.meta)")
        }
      }
      .padding(18)
    }
    .fondoEscuchas().navigationTitle("Tus logros")
  }
}

struct Buscar: View {
  @Environment(Modelo.self) private var modelo
  @Namespace private var espacio
  @State private var texto = ""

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
      .navigationTitle("Buscar")
      .rutas(espacio)
    }
    .searchable(text: $texto, prompt: "Artistas y canciones")
  }

  @ViewBuilder private func resultados(_ c: Cuentas) -> some View {
    let vacio = texto.trimmingCharacters(in: .whitespaces).isEmpty
    let artistas = vacio ? Array(c.esteAnio.todosLosArtistas.prefix(12)) : c.historial.buscarArtistas(texto, entre: c.todo.todosLosArtistas)
    let canciones = vacio ? [] : c.historial.buscarCanciones(texto, entre: c.todo.todasLasCanciones)
    if !vacio, artistas.isEmpty, canciones.isEmpty {
      ContentUnavailableView.search(text: texto)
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
