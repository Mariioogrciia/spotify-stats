import Charts
import Nucleo
import SwiftUI
import WidgetKit

struct Inicio: View {
  @Environment(Modelo.self) private var modelo
  @Environment(Navegador.self) private var navegador
  @Namespace private var espacio
  @State private var plazo = Plazo.corto
  @State private var ajustes = Demo.ajustes
  @State private var compartiendo: Compartible?
  /// El último Wrapped abierto: mientras haya uno más nuevo, se anuncia aquí.
  @AppStorage("wrappedVisto") private var visto = ""

  var body: some View {
    NavigationStack {
      ScrollView {
        if let c = modelo.cuentas, !c.historial.estaVacio {
          VStack(spacing: 30) {
            // Con historial en pantalla, un fallo al ponerlo al día no puede quedarse callado.
            if let aviso = modelo.aviso {
              Label(aviso, systemImage: "exclamationmark.triangle").font(.footnote.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading)
            }
            if let falta = modelo.porSubir { SubirCopia(falta: falta) }
            if let nuevo = c.repasos.first, visto != nuevo.clave { AnuncioWrapped(repaso: nuevo) { navegador.wrapped = true } }
            Hoy(cuentas: c)
            SugerirAvisos()
            if let e = c.semana.todosLosArtistas.first { cabeza(c, e) }
            tops(c)
            if let t = c.talDia { talDia(c, t) }
            siguienteLogro(c)
            Juegos()
            Creditos()
          }
          .padding(.horizontal, 18).padding(.bottom, 24)
        } else {
          SinDatos()
        }
      }
      .fondoEscuchas()
      .navigationTitle(saludo)
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          Button("Wrapped", systemImage: "sparkles") { navegador.wrapped = true }.disabled(modelo.cuentas == nil)
        }
        ToolbarSpacer(.fixed, placement: .topBarTrailing)
        ToolbarItem(placement: .topBarTrailing) {
          Button("Cuenta", systemImage: "person.crop.circle") { ajustes = true }
        }
      }
      .rutas(espacio)
      .refreshable { await modelo.refrescar(forzar: true) }
      .task(id: plazo) { await modelo.cargarTops(plazo) }
      .sheet(isPresented: $ajustes) { Ajustes() }
      .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
    }
  }

  private var saludo: String {
    let nombre = modelo.usuario?.display_name?.split(separator: " ").first
    return nombre.map { "Hola, \($0)" } ?? "Hola"
  }

  /// La cabeza de cartel de la semana, a toda foto y con la ficha en cristal encima.
  private func cabeza(_ c: Cuentas, _ e: Puesto) -> some View {
    NavigationLink(value: Ruta.artista(e.indice)) {
      FotoArtista(cuentas: c, indice: e.indice, lado: 900)
        .frame(height: 340)
        .overlay(alignment: .bottomLeading) {
          VStack(alignment: .leading, spacing: 2) {
            Text("Cabeza de cartel de la semana").font(.caption.weight(.bold)).textCase(.uppercase)
            Text(c.artista(e)).cartel().lineLimit(2).minimumScaleFactor(0.6)
            Text("\(e.minutos.enHoras) contigo").font(.subheadline)
          }
          .foregroundStyle(.primary)
          .padding(16)
          .frame(maxWidth: .infinity, alignment: .leading)
          .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 22, style: .continuous))
          .padding(12)
        }
        .clipShape(.rect(cornerRadius: 32, style: .continuous))
    }
    .buttonStyle(.plain)
    .matchedTransitionSource(id: Ruta.artista(e.indice), in: espacio)
  }

  private func tops(_ c: Cuentas) -> some View {
    VStack(alignment: .leading, spacing: 16) {
      Titulo("Lo que más suena")
      Picker("Periodo", selection: $plazo.animation(.smooth)) {
        ForEach(Plazo.allCases) { Text($0.nombre).tag($0) }
      }
      .pickerStyle(.segmented)
      if modelo.artistas[plazo] == nil, !Demo.activa {
        if let aviso = modelo.avisoTops {
          VStack(spacing: 10) {
            Label(aviso, systemImage: "wifi.exclamationmark").font(.subheadline.weight(.semibold)).multilineTextAlignment(.center)
            Button("Reintentar") { Task { await modelo.cargarTops(plazo) } }.buttonStyle(.glass)
          }
          .foregroundStyle(Color.tinta).frame(maxWidth: .infinity, minHeight: 150)
        } else {
          ProgressView().frame(maxWidth: .infinity, minHeight: 150)
        }
      }
      ScrollView(.horizontal) {
        LazyHStack(spacing: 14) {
          ForEach((modelo.artistas[plazo] ?? []).prefix(12)) { a in
            enlazado(c.indice(artista: a.name).map(Ruta.artista)) {
              VStack(spacing: 8) {
                Foto(url: a.images?.first?.url, simbolo: "music.microphone", lado: 350).frame(width: 116, height: 116).clipShape(.circle)
                Text(a.name).font(.subheadline.weight(.semibold)).lineLimit(1).frame(width: 116)
              }
            }
            .scrollTransition(.interactive) { v, fase in v.scaleEffect(fase.isIdentity ? 1 : 0.86).opacity(fase.isIdentity ? 1 : 0.6) }
          }
        }
        .scrollTargetLayout()
      }
      .scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden).scrollClipDisabled()
      VStack(spacing: 6) {
        ForEach(Array((modelo.canciones[plazo] ?? []).prefix(5).enumerated()), id: \.offset) { n, t in
          enlazado(c.indice(cancion: t.name, de: t.artists?.first?.name ?? "").map(Ruta.cancion)) {
            Fila(numero: n + 1, titulo: t.name, detalle: t.autores) { Foto(url: t.portada).clipShape(.rect(cornerRadius: 8)) }
          }
            .contextMenu {
              if let url = t.enlace {
                Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app") }
              }
              Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .tema(t) }
            }
        }
      }
    }
  }

  /// Lo que está en tu historial lleva a tu historia con ello.
  @ViewBuilder private func enlazado(_ ruta: Ruta?, @ViewBuilder _ que: () -> some View) -> some View {
    if let ruta { NavigationLink(value: ruta) { que() }.buttonStyle(.plain) } else { que() }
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

/// Los minutos de hoy, los últimos siete días y la racha.
private struct Hoy: View {
  @Environment(Modelo.self) private var modelo
  let cuentas: Cuentas
  /// La barra tocada, por su inicial.
  @State private var tocada: String?

  var body: some View {
    // Mientras suena música, los minutos avanzan solos.
    TimelineView(.periodic(from: .now, by: 5)) { t in tarjeta(ahora(t.date)).animation(.smooth, value: ahora(t.date).hoy) }
  }

  private func ahora(_ fecha: Date) -> Instantanea {
    var x = cuentas.instantanea
    x.hoy = (cuentas.deHoy.ms + modelo.vivo.ms(fecha)).minutos
    x.ultimos[6] = x.hoy
    return x
  }

  private func tarjeta(_ x: Instantanea) -> some View {
    let media = x.ultimos.reduce(0, +) / 7
    let elegida = tocada.flatMap { t in (0..<7).first { inicial(cuentas.hoy.dia - 6 + $0) == t } }
    return VStack(alignment: .leading, spacing: 14) {
      HStack(alignment: .top) {
        VStack(alignment: .leading, spacing: 0) {
          HStack(spacing: 6) {
            Text("Hoy")
            if modelo.sonando?.is_playing == true { Image(systemName: "waveform").symbolEffect(.variableColor.iterative).foregroundStyle(Color.acento).accessibilityLabel("Contando") }
          }
          .font(.headline)
          Text(x.hoy, format: .number).letrero(84)
            .contentTransition(.numericText(value: Double(x.hoy))).minimumScaleFactor(0.5).lineLimit(1)
          Text(x.hoy == 1 ? "minuto de música" : "minutos de música").font(.subheadline).foregroundStyle(Color.apagado)
        }
        .accessibilityElement(children: .combine)
        Spacer()
        VStack(spacing: 2) {
          Image(systemName: "flame.fill").font(.title2).symbolEffect(.bounce, value: x.racha.dias)
          Text(x.racha.dias, format: .number).cartel()
          Text(x.racha.dias == 1 ? "día" : "días").font(.caption)
        }
        .foregroundStyle(x.racha.hoy ? AnyShapeStyle(Color.sobreMarca) : AnyShapeStyle(.secondary))
        .padding(.horizontal, 18).padding(.vertical, 12)
        .background(x.racha.hoy ? AnyShapeStyle(Color.marca) : AnyShapeStyle(.quaternary), in: .rect(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Racha de \(x.racha.dias) días seguidos con música")
      }
      Chart(Array(x.ultimos.enumerated()), id: \.offset) { i, min in
        BarMark(x: .value("Día", inicial(cuentas.hoy.dia - 6 + i)), y: .value("Minutos", min), width: .ratio(0.7))
          .foregroundStyle(i == elegida ?? 6 ? Color.acento : Color.tinta.opacity(0.25))
          .cornerRadius(5)
      }
      .chartXScale(domain: (0..<7).map { inicial(cuentas.hoy.dia - 6 + $0) })
      .chartXSelection(value: $tocada).barrasConUnToque()
      .chartYAxis(.hidden)
      .chartXAxis { AxisMarks { _ in AxisValueLabel() } }
      .frame(height: 96)
      if let elegida {
        Text("\(diaEntero(cuentas.hoy.dia - 6 + elegida)): \(x.ultimos[elegida].enHoras).").font(.footnote.weight(.semibold)).foregroundStyle(Color.acento)
      }
      Text(media == 0 ? "Sin música en los últimos siete días." : "Media de los últimos siete días: \(media.enHoras).").font(.footnote).foregroundStyle(Color.apagado)
    }
    .foregroundStyle(Color.tinta)
    .enTarjeta()
    .sensoryFeedback(.selection, trigger: tocada)
  }

  private func diaEntero(_ dia: Int) -> String {
    ["El lunes", "El martes", "El miércoles", "El jueves", "El viernes", "El sábado", "El domingo"][((dia + 3) % 7 + 7) % 7]
  }

  /// Dos letras, para que martes y miércoles no compartan barra.
  private func inicial(_ dia: Int) -> String { ["lu", "ma", "mi", "ju", "vi", "sá", "do"][((dia + 3) % 7 + 7) % 7] }
}

struct Creditos: View {
  var body: some View {
    HStack(spacing: 8) {
      Text("Datos de").font(.footnote).foregroundStyle(Color.apagado)
      Image("Spotify").resizable().scaledToFit().frame(height: 20).accessibilityLabel("Spotify")
    }
    .frame(maxWidth: .infinity)
  }
}

private struct Ajustes: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  @State private var saliendo = false

  var body: some View {
    NavigationStack {
      List {
        Section {
          HStack(spacing: 14) {
            Foto(url: modelo.usuario?.images?.first?.url, simbolo: "person.fill").frame(width: 56, height: 56).clipShape(.circle)
            Text(modelo.usuario?.display_name ?? "Tu cuenta de Spotify").font(.headline)
          }
        }
        Section("Colores") { SelectorPaleta() }
        SeccionAvisos()
        Section("Pídeselo a Siri") {
          Label("«¿Cuánto he escuchado hoy en Escuchas?»", systemImage: "clock")
          Label("«¿Cómo va mi racha en Escuchas?»", systemImage: "flame")
          Label("«¿A quién escucho más en Escuchas?»", systemImage: "music.microphone")
        }
        Section {
          Link(destination: URL(string: "https://escuchas-seven.vercel.app/")!) { Label("Subir mi historial en la web", systemImage: "square.and.arrow.up.on.square") }
          Link(destination: URL(string: "https://escuchas-seven.vercel.app/privacidad.html")!) { Label("Privacidad", systemImage: "hand.raised") }
        }
        Section {
          Button("Cerrar sesión", role: .destructive) { saliendo = true }
            .confirmationDialog("¿Cerrar la sesión en este iPhone?", isPresented: $saliendo, titleVisibility: .visible) {
              Button("Cerrar sesión", role: .destructive) { cerrar(); modelo.salir() }
            } message: {
              Text(modelo.porSubir == nil && modelo.aviso == nil
                ? "Tu historial sigue guardado en la nube de Escuchas."
                : "Ahora mismo la nube no tiene todo lo de este iPhone: si sales, lo que falte se pierde.")
            }
        }
      }
      .navigationTitle("Cuenta").navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Hecho", systemImage: "checkmark") { cerrar() } } }
    }
    .presentationDetents([.medium, .large])
    .preferredColorScheme(Colores.comun.paleta.esquema)
  }
}

/// Las cinco paletas, cada una con sus colores.
private struct SelectorPaleta: View {
  var body: some View {
    HStack(alignment: .top, spacing: 4) {
      ForEach(Paleta.allCases) { p in
        let elegida = p == Colores.comun.paleta
        Button {
          withAnimation(.smooth) { Colores.comun.paleta = p }
          WidgetCenter.shared.reloadAllTimelines()
        } label: {
          VStack(spacing: 6) {
            ZStack {
              // «Como el iPhone» enseña las dos que usa.
              if p == .sistema {
                HStack(spacing: 0) { muestra(.cartel); muestra(.noche) }
              } else { muestra(p) }
            }
            .frame(width: 44, height: 44).clipShape(.circle)
            .overlay { Circle().strokeBorder(.quaternary, lineWidth: 1) }
            .padding(4)
            .overlay { if elegida { Circle().strokeBorder(Color.acento, lineWidth: 3) } }
            Text(p.nombre).font(.caption2.weight(elegida ? .bold : .regular)).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
          }
          .foregroundStyle(Color.tinta)
          .frame(maxWidth: .infinity).contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityAddTraits(elegida ? .isSelected : [])
      }
    }
    .padding(.vertical, 6)
    .sensoryFeedback(.selection, trigger: Colores.comun.paleta)
  }

  private func muestra(_ p: Paleta) -> some View {
    ZStack { p.fondo; Rectangle().fill(p.marca).frame(height: 15); Circle().fill(p.acento).frame(width: 11) }
  }
}
