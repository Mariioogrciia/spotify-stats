import Charts
import Nucleo
import SwiftUI
import WidgetKit

struct Inicio: View {
  @Environment(Modelo.self) private var modelo
  @Environment(Navegador.self) private var navegador
  @Namespace private var espacio
  @State private var parte = Parte.hoy
  @State private var sitio = ScrollPosition(edge: .top)
  @State private var ajustes = Demo.ajustes
  /// El último Wrapped abierto: mientras haya uno más nuevo, se anuncia aquí.
  @AppStorage("wrappedVisto") private var visto = ""

  enum Parte: Escuchas.Parte {
    case hoy, tops, descubre
    var id: Self { self }
    var nombre: LocalizedStringKey {
      switch self {
      case .hoy: "Hoy"
      case .tops: "Tops"
      case .descubre: "Descubre"
      }
    }
  }

  var body: some View {
    NavigationStack {
      ScrollView {
        if let c = modelo.cuentas, !c.historial.estaVacio {
          VStack(spacing: 30) {
            if modelo.caducada { SesionCaducada() }
            // Con historial en pantalla, un fallo al ponerlo al día no puede quedarse callado.
            if let aviso = modelo.aviso {
              Label(aviso, systemImage: "exclamationmark.triangle").font(.footnote.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading)
            }
            switch parte {
            case .hoy: hoy(c)
            case .tops: ParteTops(cuentas: c)
            case .descubre: ParteDescubre(cuentas: c)
            }
            Creditos()
          }
          .padding(.horizontal, 18).padding(.top, 12).padding(.bottom, 24)
        } else {
          SinDatos()
        }
      }
      .scrollPosition($sitio)
      .fondoEscuchas()
      .safeAreaBar(edge: .top) { BarraPartes(parte: $parte) }
      .onChange(of: parte) { sitio.scrollTo(edge: .top) }
      .navigationTitle(saludo).navigationBarTitleDisplayMode(.inline)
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
      .refreshable {
        await modelo.refrescar(forzar: true)
        if parte == .tops { await modelo.renovarTops(forzar: true) }
      }
      .task { await modelo.cargarTops(.corto) }
      .sheet(isPresented: $ajustes) { Ajustes() }
    }
  }

  @ViewBuilder private func hoy(_ c: Cuentas) -> some View {
    if let falta = modelo.porSubir { SubirCopia(falta: falta) }
    if let nuevo = c.repasos.first, visto != nuevo.clave { AnuncioWrapped(repaso: nuevo) { navegador.wrapped = true } }
    Hoy(cuentas: c)
    SugerirAvisos()
    LoUltimo(cuentas: c)
    if let e = c.semana.todosLosArtistas.first { cabeza(c, e) }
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
  @State private var borrando = false
  @State private var ocupado = false
  @State private var fallo: String?

  /// Lo que se pierde al salir.
  private var alSalir: String {
    let nube = modelo.porSubir == nil && modelo.aviso == nil && !modelo.caducada
      ? "Tu historial sigue guardado en la nube de Escuchas."
      : "Ahora mismo la nube puede no tener todo lo de este iPhone: si sales, lo que falte se pierde."
    let n = Capsulas.comun.todas.count
    return n == 0 ? nube : "\(nube) \(n == 1 ? "Tu cápsula del tiempo solo está en este iPhone y se borra." : "Tus \(n) cápsulas del tiempo solo están en este iPhone y se borran.")"
  }

  private func borrar() {
    ocupado = true
    Task {
      defer { ocupado = false }
      do {
        try await modelo.borrarDatos()
        cerrar()
      } catch { fallo = error.localizedDescription }
    }
  }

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
        SeccionFondo()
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
            } message: { Text(alSalir) }
        }
        Section {
          Button(role: .destructive) { borrando = true } label: {
            HStack {
              Text("Borrar todos mis datos")
              if ocupado { Spacer(); ProgressView() }
            }
          }
          .disabled(ocupado)
          .confirmationDialog("¿Borrar todos tus datos de Escuchas?", isPresented: $borrando, titleVisibility: .visible) {
            Button("Borrar todo", role: .destructive, action: borrar)
          } message: {
            Text("Se borran de la nube tu historial, tus amigos y el permiso para contar con la app cerrada, y se cierra la sesión en este iPhone. No se puede deshacer.")
          }
        } footer: {
          Text("Si también usas la web de Escuchas, borra allí tu historial: guarda su propia copia y volvería a subirla.")
        }
      }
      .navigationTitle("Cuenta").navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Hecho", systemImage: "checkmark") { cerrar() } } }
      .alert("No se han podido borrar", isPresented: .constant(fallo != nil), presenting: fallo) { _ in
        Button("Vale") { fallo = nil }
      } message: { Text($0) }
    }
    .presentationDetents([.medium, .large])
    .preferredColorScheme(Colores.comun.paleta.esquema)
  }
}

/// Que la nube apunte lo que suena aunque no se abra la app. Pide otra llave a Spotify, solo para eso.
private struct SeccionFondo: View {
  @Environment(\.webAuthenticationSession) private var autenticar
  @State private var estado: Fondo?
  @State private var ocupado = false
  @State private var parando = false
  @State private var aviso: String?

  var body: some View {
    Section {
      if let e = estado {
        if !e.disponible {
          Text("Ahora mismo no está disponible.").foregroundStyle(.secondary)
        } else if e.activo {
          LabeledContent("Activo, miró por última vez") { if let v = e.visto, v > 0 { Text(Date(timeIntervalSince1970: v / 1000), format: .relative(presentation: .named)) } }
          Button("Dejar de contar", role: .destructive) { parando = true }.disabled(ocupado)
            .confirmationDialog("¿Dejar de contar con la app cerrada?", isPresented: $parando, titleVisibility: .visible) {
              Button("Dejar de contar", role: .destructive) { hacer { try await Nube.apagarFondo(); estado = try await Nube.fondo() } }
            } message: { Text("Spotify solo recuerda tus 50 últimas canciones: lo que suene de más entre una visita y otra se pierde.") }
        } else {
          Button(e.caducada == true ? "Volver a activarlo" : "Contar aunque no abra Escuchas") { hacer(activar) }.disabled(ocupado)
        }
      } else if aviso == nil { ProgressView() }
      if let aviso { Label(aviso, systemImage: "exclamationmark.triangle").font(.footnote) }
    } header: {
      Text("Con la app cerrada")
    } footer: {
      Text(estado?.caducada == true
        ? "Se dejó de contar: Spotify retira el permiso a los seis meses."
        : "La nube mira cada hora lo último que ha sonado en tu Spotify y lo apunta. Para eso guarda, cifrado, un permiso tuyo que puedes quitar cuando quieras.")
    }
    .task { if !Demo.activa { hacer { estado = try await Nube.fondo() } } }
  }

  private func activar() async throws {
    guard let (entrada, vuelta) = try await autenticar.pasarPorSpotify() else { return }
    estado = try await Nube.activarFondo(try await Sesion.comun.llaveAparte(entrada, vuelta: vuelta))
  }

  private func hacer(_ que: @escaping @MainActor () async throws -> Void) {
    guard !ocupado else { return }
    (ocupado, aviso) = (true, nil)
    Task {
      defer { ocupado = false }
      do { try await que() } catch { aviso = error.localizedDescription }
    }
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
