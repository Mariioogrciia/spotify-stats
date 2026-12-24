import Charts
import Nucleo
import SwiftUI

struct HistorialPantalla: View {
  @Environment(Modelo.self) private var modelo
  @Namespace private var espacio
  @State private var periodo = Periodo.todo
  @State private var parte = Parte.resumen
  @State private var sitio = ScrollPosition(edge: .top)
  /// Los puestos de antes, con el periodo al que tocan.
  @State private var cambios: (de: Periodo, xs: Cambios?)?
  @State private var aparatos: (de: Periodo, xs: Aparatos?)?
  @State private var camino = Demo.camino

  enum Parte: Escuchas.Parte {
    case resumen, rankings, cuando
    var id: Self { self }
    var nombre: LocalizedStringKey {
      switch self {
      case .resumen: "Resumen"
      case .rankings: "Rankings"
      case .cuando: "Cuándo"
      }
    }
  }

  var body: some View {
    NavigationStack(path: $camino) {
      ScrollView {
        if let c = modelo.cuentas, !c.historial.estaVacio {
          contenido(c, c.resumen(periodo))
        } else {
          SinDatos()
        }
      }
      .scrollPosition($sitio)
      .fondoEscuchas()
      .safeAreaBar(edge: .top) { BarraPartes(parte: $parte) }
      .onChange(of: parte) { sitio.scrollTo(edge: .top) }
      .navigationTitle("Historial").navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          Menu {
            Picker("Periodo", selection: $periodo.animation(.smooth)) {
              ForEach([Periodo.todo, .semana, .mes], id: \.self) { Text($0.nombre).tag($0) }
            }
            Picker("Año", selection: $periodo.animation(.smooth)) {
              ForEach(modelo.cuentas?.historial.anios ?? [], id: \.self) { Text(String($0)).tag(Periodo.anio($0)) }
            }
          } label: {
            HStack(spacing: 6) {
              Text(periodo.nombre)
              Image(systemName: "chevron.down").font(.caption.weight(.bold))
            }
            .accessibilityLabel("Periodo: \(periodo.nombre)")
          }
        }
      }
      .rutas(espacio)
      .task(id: "\(periodo) \(modelo.cuentas?.todo.ms ?? 0)") {
        let p = periodo, xs = await modelo.cuentas?.cambios(p)
        if !Task.isCancelled { withAnimation(.smooth) { cambios = (p, xs) } }
        let suyos = await modelo.cuentas?.aparatos(p)
        if !Task.isCancelled { withAnimation(.smooth) { aparatos = (p, suyos) } }
      }
      .refreshable { await modelo.refrescar(forzar: true) }
      .sensoryFeedback(.selection, trigger: periodo)
    }
  }

  @ViewBuilder private func contenido(_ c: Cuentas, _ r: Resumen) -> some View {
    if r.ms == 0 {
      ContentUnavailableView("Sin música en este periodo", systemImage: "moon.zzz", description: Text("Elige otro arriba a la derecha."))
    } else {
      VStack(alignment: .leading, spacing: 30) {
        switch parte {
        case .resumen: resumen(c, r)
        case .rankings: rankings(c, r)
        case .cuando: cuando(c, r)
        }
        Creditos()
      }
      .padding(.horizontal, 18).padding(.vertical, 12)
    }
  }

  @ViewBuilder private func resumen(_ c: Cuentas, _ r: Resumen) -> some View {
    TimelineView(.periodic(from: .now, by: 5)) { t in
      let minutos = (r.ms + (llegaAHoy(c) ? modelo.vivo.ms(t.date) : 0)).minutos
      VStack(alignment: .leading, spacing: 0) {
        Text(minutos, format: .number).letrero(92)
          .lineLimit(1).minimumScaleFactor(0.4).contentTransition(.numericText(value: Double(minutos)))
        Text("minutos de música: \((Double(minutos) / 1440).formatted(.number.precision(.fractionLength(1)))) días enteros").font(.headline)
      }
      .animation(.smooth, value: minutos)
    }
    .foregroundStyle(Color.tinta).accessibilityElement(children: .combine)

    LazyVGrid(columns: [.init(.flexible(), spacing: 12), .init(.flexible())], spacing: 12) {
      Dato(valor: r.reproducciones.formatted(), nombre: "reproducciones", simbolo: "play.fill")
      Dato(valor: r.artistas.formatted(), nombre: "artistas", simbolo: "music.microphone")
      Dato(valor: r.canciones.formatted(), nombre: "canciones", simbolo: "music.note")
      Dato(valor: r.horaPunta.map { "\($0):00" } ?? "—", nombre: "tu hora punta", simbolo: "clock.fill")
    }
    if r.tramos.count > 1 { Minutos(resumen: r).id(periodo) }
    if let a = aparatos, a.de == periodo { DondeSuena(aparatos: a.xs, periodo: periodo) }
    Enlace(titulo: "Tus logros", detalle: "\(c.logros.count(where: \.conseguido)) de \(c.logros.count)", simbolo: "trophy.fill", ruta: .logros)
  }

  @ViewBuilder private func rankings(_ c: Cuentas, _ r: Resumen) -> some View {
    let antes = cambios?.de == periodo ? cambios?.xs : nil
    if antes != nil, let que = contraQue(periodo, hoy: c.hoy) { Text(que).font(.subheadline).foregroundStyle(Color.apagado) }
    lista("Tu cartel", .ranking(periodo, deArtistas: true)) {
      ForEach(Array(r.todosLosArtistas.prefix(10).enumerated()), id: \.element.id) { n, p in
        FilaArtista(cuentas: c, puesto: p, numero: n + 1, lista: r.todosLosArtistas, cambio: antes?.artista(p.indice, en: n)).buttonStyle(.plain)
          .matchedTransitionSource(id: Ruta.artista(p.indice), in: espacio)
      }
    }
    lista("Tus canciones", .ranking(periodo, deArtistas: false)) {
      ForEach(Array(r.todasLasCanciones.prefix(10).enumerated()), id: \.element.id) { n, p in
        FilaCancion(cuentas: c, puesto: p, numero: n + 1, lista: r.todasLasCanciones, cambio: antes?.cancion(p.indice, en: n))
      }
    }
    if !c.etapas.isEmpty { Enlace(titulo: "Tus etapas", detalle: "Quién mandó en cada época", simbolo: "rectangle.stack.fill", ruta: .etapas) }
  }

  @ViewBuilder private func cuando(_ c: Cuentas, _ r: Resumen) -> some View {
    Horas(resumen: r)
    records(c, r)
    VStack(spacing: 12) {
      Enlace(titulo: "Calendario", detalle: "Cada día, con lo que más sonó", simbolo: "calendar", ruta: .calendario)
      Enlace(titulo: "Recientes", detalle: "Todo lo que has puesto, rato a rato", simbolo: "clock.arrow.circlepath", ruta: .recientes)
    }
  }

  /// Lo que suena ahora solo se suma a los periodos que incluyen hoy.
  private func llegaAHoy(_ c: Cuentas) -> Bool { periodo.dias(hoy: c.hoy)?.contains(c.hoy.dia) ?? true }

  private func lista(_ titulo: LocalizedStringKey, _ ruta: Ruta, @ViewBuilder _ filas: () -> some View) -> some View {
    VStack(spacing: 6) {
      Titulo(texto: titulo) { NavigationLink("Ver todo", value: ruta) }
      filas()
    }
  }

  private func records(_ c: Cuentas, _ r: Resumen) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Titulo("Tus récords")
      if let d = r.diaRecord {
        NavigationLink(value: Ruta.dia(d.dia)) {
          HStack {
            Label("El día con más música: \(nombreDia(d.dia)), \(d.ms.minutos.enHoras).", systemImage: "calendar.badge.clock").multilineTextAlignment(.leading)
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").foregroundStyle(.tertiary)
          }
          .contentShape(.rect)
        }
        .buttonStyle(.plain)
      }
      if let m = r.maraton { Label("La sesión más larga: \(m.ms.minutos.enHoras) seguidas y \(m.canciones) canciones.", systemImage: "figure.run") }
      if let b = r.bucle { Label("En bucle: \(c.titulo(b.cancion)), \(b.veces) veces seguidas.", systemImage: "repeat") }
      if let s = r.racha { Label("La racha más larga: \(s.dias) \(s.dias == 1 ? "día" : "días").", systemImage: "flame.fill") }
    }
    .enTarjeta()
  }
}

private struct Dato: View {
  let valor: String, nombre: LocalizedStringKey, simbolo: String

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Image(systemName: simbolo).foregroundStyle(Color.acento).frame(height: 24)
      Text(valor).cartel(.title).foregroundStyle(Color.tinta).contentTransition(.numericText())
      Text(nombre).font(.subheadline).foregroundStyle(Color.apagado)
    }
    .enTarjeta().accessibilityElement(children: .combine)
  }
}

/// Minutos por año o por mes. Al tocar una barra se ve cada uno.
private struct Minutos: View {
  let resumen: Resumen
  @State private var elegido: String?

  /// Como mucho cinco, para que no se pisen, y siempre la última: con nombres, Charts las pone todas.
  private var etiquetas: [String] {
    let claves = resumen.tramos.map(\.clave), salto = max(1, (claves.count + 4) / 5)
    return claves.reversed().enumerated().filter { $0.offset % salto == 0 }.map { nombre($0.element) }
  }

  private func nombre(_ clave: Int) -> String { resumen.unidad == .anio ? String(clave) : nombreMes(clave, corto: true) }

  var body: some View {
    let visto = resumen.tramos.first { nombre($0.clave) == elegido } ?? resumen.tramos.max { $0.ms < $1.ms }
    VStack(alignment: .leading, spacing: 12) {
      Titulo(texto: resumen.unidad == .anio ? "Año a año" : "Mes a mes") {
        if let visto { Text("\(nombre(visto.clave)): \(visto.ms.minutos.enHoras)").foregroundStyle(Color.apagado).monospacedDigit() }
      }
      Chart(resumen.tramos) { t in
        BarMark(x: .value("Periodo", nombre(t.clave)), y: .value("Horas", Double(t.ms) / 3_600_000))
          .foregroundStyle(t.clave == visto?.clave ? Color.acento : Color.tinta.opacity(0.3))
          .cornerRadius(5)
      }
      .chartXSelection(value: $elegido).barrasConUnToque()
      .chartXAxis { AxisMarks(values: etiquetas) { _ in AxisValueLabel() } }
      .chartYAxis {
        AxisMarks(values: .automatic(desiredCount: 4)) { v in
          AxisGridLine()
          AxisValueLabel { if let h = v.as(Double.self) { Text("\(h.formatted()) h") } }
        }
      }
      .frame(height: 190)
      .sensoryFeedback(.selection, trigger: elegido)
    }
    .enTarjeta()
  }
}

/// El mapa de calor: qué días y a qué horas suena más.
private struct Horas: View {
  let resumen: Resumen
  private let dias = ["L", "M", "X", "J", "V", "S", "D"]

  var body: some View {
    let maximo = Double(max(1, resumen.calor.joined().max() ?? 1))
    VStack(alignment: .leading, spacing: 12) {
      Titulo("Cuándo escuchas")
      Grid(horizontalSpacing: 2, verticalSpacing: 3) {
        ForEach(0..<7, id: \.self) { d in
          GridRow {
            Text(dias[d]).font(.caption2.weight(.bold)).foregroundStyle(Color.apagado)
            ForEach(0..<24, id: \.self) { h in
              RoundedRectangle(cornerRadius: 3).fill(Color.acento.opacity(0.08 + 0.92 * Double(resumen.calor[d][h]) / maximo)).frame(height: 20)
            }
          }
        }
        GridRow {
          Text("")
          ForEach([0, 6, 12, 18], id: \.self) { Text("\($0) h").font(.caption2).foregroundStyle(Color.apagado).gridCellColumns(6).frame(maxWidth: .infinity, alignment: .leading) }
        }
      }
    }
    .enTarjeta()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Cuándo escuchas. Tu hora punta: las \(resumen.horaPunta ?? 0)")
  }
}

struct Ranking: View {
  @Environment(Modelo.self) private var modelo
  let periodo: Periodo, deArtistas: Bool
  @State private var cambios: Cambios?

  var body: some View {
    List {
      if let c = modelo.cuentas {
        let r = c.resumen(periodo), xs = deArtistas ? r.todosLosArtistas : r.todasLasCanciones
        if cambios != nil, let que = contraQue(periodo, hoy: c.hoy) {
          Text(que).font(.footnote).foregroundStyle(Color.apagado).listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        ForEach(Array(xs.enumerated()), id: \.element.id) { n, p in
          Group {
            if deArtistas {
              FilaArtista(cuentas: c, puesto: p, numero: n + 1, lista: xs, cambio: cambios?.artista(p.indice, en: n))
            } else {
              FilaCancion(cuentas: c, puesto: p, numero: n + 1, lista: xs, cambio: cambios?.cancion(p.indice, en: n))
            }
          }
          .listRowBackground(Color.clear)
        }
      }
    }
    .task(id: modelo.cuentas?.todo.ms) { cambios = await modelo.cuentas?.cambios(periodo) }
    .listStyle(.plain).scrollContentBackground(.hidden).fondoEscuchas()
    .navigationTitle(deArtistas ? "Tu cartel" : "Tus canciones").navigationSubtitle(periodo.nombre).navigationBarTitleDisplayMode(.inline)
  }
}

/// Con qué se comparan las flechas.
private func contraQue(_ p: Periodo, hoy: Momento) -> String? {
  let que: String? =
    switch p {
    case .hoy: "ayer"
    case .semana: "la semana pasada a estas alturas"
    case .mes: "el mes pasado a estas alturas"
    case .esteAnio: "el año pasado a estas alturas"
    case .unMes(let k): nombreMes(k - 1)
    case .anio(let a): a == hoy.anio ? "el año pasado a estas alturas" : String(a - 1)
    case .todo: nil
    }
  return que.map { "Las flechas comparan con \($0)." }
}

extension Periodo {
  var nombre: String {
    switch self {
    case .hoy: "Hoy"
    case .semana: "Esta semana"
    case .mes: "Este mes"
    case .esteAnio: "Este año"
    case .unMes(let k): nombreMes(k)
    case .anio(let a): String(a)
    case .todo: "Todo"
    }
  }
}
