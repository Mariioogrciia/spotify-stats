import Nucleo
import SwiftUI

// MARK: Adivina tu número uno

/// Tres fotos y una pregunta, justo antes de enseñar tu cabeza de cartel.
struct Adivina: View {
  let cuentas: Cuentas, repaso: Repaso, buena: Int, fondo: Mundo.Fondo, alElegir: () -> Void
  @State private var opciones: [Int]
  @State private var elegida: Int?

  init(cuentas: Cuentas, repaso: Repaso, tres: [Int], fondo: Mundo.Fondo, alElegir: @escaping () -> Void) {
    (self.cuentas, self.repaso, buena, self.fondo) = (cuentas, repaso, tres[0], fondo)
    self.alElegir = alElegir
    _opciones = State(initialValue: tres.shuffled())
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Text("¿Quién ha sido tu número uno?").cartel().lineLimit(2).modifier(Entra(orden: 0))
      ForEach(Array(opciones.enumerated()), id: \.element) { n, a in carta(a).modifier(Entra(orden: n + 1)) }
      Text(respuesta).font(.title3.weight(.semibold)).lineLimit(2, reservesSpace: true).contentTransition(.opacity)
    }
    .sensoryFeedback(trigger: elegida) { _, x in x == nil ? nil : x == buena ? .success : .error }
  }

  private var respuesta: String {
    guard let elegida else { return "Elige sin mirar." }
    return (elegida == buena ? "¡Eso es!" : "Casi. Era \(cuentas.historial.artistas[buena]).") + Aciertos.frase
  }

  private func carta(_ a: Int) -> some View {
    let vista = elegida != nil, gana = a == buena
    return Button {
      guard elegida == nil else { return }
      Aciertos.apuntar(repaso, gana)
      withAnimation(.spring(duration: 0.6, bounce: 0.35)) { elegida = a }
      alElegir()
    } label: {
      FotoArtista(cuentas: cuentas, indice: a, lado: 640)
        .overlay { LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .center, endPoint: .bottom) }
        .overlay(alignment: .bottomLeading) {
          HStack(spacing: 10) {
            Text(cuentas.historial.artistas[a]).cartel(.title).lineLimit(1).minimumScaleFactor(0.5)
            Spacer(minLength: 0)
            if vista, gana { Image(systemName: "crown.fill").font(.title).transition(.scale) }
            if vista, !gana, a == elegida { Image(systemName: "xmark").font(.title.weight(.heavy)).transition(.scale) }
          }
          .foregroundStyle(.white).padding(14)
        }
        .clipShape(.rect(cornerRadius: 22, style: .continuous))
        .overlay { if vista, gana { RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(fondo.acento, lineWidth: 6) } }
        .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .opacity(vista && !gana ? 0.45 : 1).scaleEffect(vista ? (gana ? 1.03 : 0.94) : 1)
    .accessibilityLabel(cuentas.historial.artistas[a])
  }
}

// MARK: Edad musical

/// La edad, el reparto por décadas y las dos puntas. Vale para el Wrapped y para su pantalla.
struct EdadVista: View {
  let cuentas: Cuentas, edad: Fechas.Edad, letra: Color, acento: Color

  var body: some View {
    let e = edad.musical
    VStack(alignment: .leading, spacing: 14) {
      VStack(alignment: .leading, spacing: 0) {
        Text("Tu edad musical").font(.title2.weight(.semibold)).modifier(Entra(orden: 1))
        HStack(alignment: .lastTextBaseline, spacing: 10) {
          Text(e.edad, format: .number).letrero(130).foregroundStyle(acento)
          Text("años").cartel()
        }
        .lineLimit(1).minimumScaleFactor(0.5).modifier(Entra(orden: 2))
        Text("La mitad de lo que pones salió antes de \(String(e.anio)). Es la música de quien cumplió 18 ese año.").font(.title3.weight(.medium)).modifier(Entra(orden: 4))
      }
      .accessibilityElement(children: .combine)
      ForEach(Array(e.decadas.prefix(5).enumerated()), id: \.element) { n, d in
        HStack(spacing: 12) {
          Text(d.desde < 2000 ? "Los \(d.desde % 100)" : "Los \(String(d.desde))").font(.headline).frame(width: 84, alignment: .leading)
          Crece(parte: d.parte, alto: 16, color: d.desde == e.anio / 10 * 10 ? acento : letra.opacity(0.5), orden: n + 3)
          Text(d.parte, format: .percent.precision(.fractionLength(0))).font(.headline).monospacedDigit().frame(width: 52, alignment: .trailing)
        }
        .accessibilityElement(children: .combine)
      }
      VStack(alignment: .leading, spacing: 4) {
        Text("La más antigua: «\(cuentas.titulo(edad.vieja.cancion))», de \(String(edad.vieja.anio)).")
        Text("La más nueva: «\(cuentas.titulo(edad.nueva.cancion))», de \(String(edad.nueva.anio)).")
      }
      .font(.subheadline.weight(.medium)).padding(.top, 6).modifier(Entra(orden: 7))
    }
    .foregroundStyle(letra)
  }
}

struct EdadPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var edad: Fechas.Edad?
  @State private var intento = 0
  @State private var falla = false

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas {
        if let edad {
          VStack(alignment: .leading, spacing: 18) {
            EdadVista(cuentas: c, edad: edad, letra: .tinta, acento: .acento).enTarjeta()
            Text("Sale de las 25 canciones que más has puesto y de la fecha de su disco en Spotify. Una remasterización cuenta por su año nuevo.").font(.footnote).foregroundStyle(Color.apagado)
          }
          .padding(18)
        } else if falla {
          ContentUnavailableView {
            Label("Faltan fechas", systemImage: "calendar.badge.exclamationmark")
          } description: {
            Text("Spotify no ha dicho de qué año son tus canciones. Prueba dentro de un rato.")
          } actions: {
            Button("Reintentar") { intento += 1 }.buttonStyle(.glass)
          }
        } else {
          ProgressView("Mirando de qué año es tu música…").controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 160)
        }
      } else {
        SinDatos()
      }
    }
    .fondoEscuchas().navigationTitle("Edad musical").navigationBarTitleDisplayMode(.inline)
    .task(id: "\(intento) \(modelo.cuentas == nil)") {
      guard edad == nil, let c = modelo.cuentas else { return }
      falla = false
      let e = await Fechas.comun.edad(c, c.todo, anio: c.hoy.anio)
      withAnimation(.smooth) { (edad, falla) = (e, e == nil) }
    }
  }
}

// MARK: Batalla

/// Dos meses (o dos años) frente a frente, asalto a asalto.
struct BatallaPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var deAnios = false
  @State private var uno: Repaso?
  @State private var otro: Repaso?
  @State private var rondas: [Ronda] = []
  @State private var vistas = 0
  @State private var pelea = 0

  private struct Cartelera: Hashable { let uno: Repaso?, otro: Repaso?, pelea: Int }

  private func opciones(_ c: Cuentas) -> [Repaso] { c.repasos.filter { $0.esMes != deAnios } }
  private func gana(_ g: Ronda.Gana) -> Int { rondas.prefix(vistas).count { $0.gana == g } }

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas {
        VStack(spacing: 22) {
          if c.repasos.count(where: { !$0.esMes }) > 1 {
            Picker("Qué se enfrenta", selection: $deAnios) { Text("Meses").tag(false); Text("Años").tag(true) }.pickerStyle(.segmented)
          }
          if opciones(c).count > 1 { ring(c) } else {
            ContentUnavailableView("Falta un rival", systemImage: "figure.boxing", description: Text("Hacen falta dos meses acabados con música."))
          }
        }
        .padding(18)
      } else {
        SinDatos()
      }
    }
    .fondoEscuchas().navigationTitle("Batalla").navigationBarTitleDisplayMode(.inline)
    .onChange(of: "\(deAnios) \(modelo.cuentas == nil)", initial: true) { elegir() }
    .task(id: Cartelera(uno: uno, otro: otro, pelea: pelea)) { await pelear() }
  }

  private func ring(_ c: Cuentas) -> some View {
    let acabada = !rondas.isEmpty && vistas == rondas.count
    return VStack(spacing: 22) {
      HStack(alignment: .top, spacing: 12) {
        esquina(c, $uno, rival: otro, pierde: acabada && gana(.primero) < gana(.segundo))
        VStack(spacing: 4) {
          Text("\(gana(.primero))–\(gana(.segundo))").cartel().monospacedDigit().contentTransition(.numericText())
            .accessibilityLabel("\(gana(.primero)) a \(gana(.segundo))")
          Image(systemName: "figure.boxing").font(.title2).foregroundStyle(Color.acento).symbolEffect(.bounce, value: vistas).accessibilityHidden(true)
        }
        .foregroundStyle(Color.tinta).frame(width: 74).padding(.top, 34)
        esquina(c, $otro, rival: uno, pierde: acabada && gana(.primero) > gana(.segundo))
      }
      VStack(spacing: 10) { ForEach(rondas.prefix(vistas)) { asalto($0).transition(.scale(scale: 0.7).combined(with: .opacity)) } }
      if acabada {
        VStack(spacing: 14) {
          Text(veredicto).cartel(.title).multilineTextAlignment(.center).foregroundStyle(Color.tinta)
          Button("Repetir", systemImage: "arrow.counterclockwise") { pelea += 1 }.buttonStyle(.glass)
        }
        .transition(.scale.combined(with: .opacity))
      }
    }
    .sensoryFeedback(.impact(weight: .heavy), trigger: vistas) { _, n in n > 0 }
  }

  private var veredicto: String {
    let a = gana(.primero), b = gana(.segundo)
    guard a != b, let g = a > b ? uno : otro else { return "Empate." }
    return "Gana \(g.nombre)."
  }

  private func esquina(_ c: Cuentas, _ cual: Binding<Repaso?>, rival: Repaso?, pierde: Bool) -> some View {
    Menu {
      Picker("Elige", selection: cual) { ForEach(opciones(c).filter { $0 != rival }) { Text($0.nombre).tag(Optional($0)) } }
    } label: {
      VStack(spacing: 8) {
        if let r = cual.wrappedValue {
          Funda(repaso: r).clipShape(.rect(cornerRadius: 12, style: .continuous)).shadow(color: .black.opacity(0.25), radius: 8, y: 5)
            .grayscale(pierde ? 1 : 0).rotationEffect(.degrees(pierde ? -7 : 0))
          Label(r.nombre, systemImage: "chevron.up.chevron.down").labelStyle(.titleAndIcon).font(.subheadline.weight(.bold)).multilineTextAlignment(.center)
        }
      }
      .foregroundStyle(Color.tinta).frame(maxWidth: .infinity)
    }
    .accessibilityHint("Cambia quién pelea")
  }

  private func asalto(_ r: Ronda) -> some View {
    HStack(spacing: 10) {
      cifra(r, r.a, r.gana == .primero)
      Text(r.que.nombre).font(.subheadline.weight(.semibold)).multilineTextAlignment(.center).foregroundStyle(Color.apagado).frame(maxWidth: .infinity)
      cifra(r, r.b, r.gana == .segundo)
    }
    .padding(8).background(Color.tarjeta, in: .rect(cornerRadius: 20, style: .continuous))
    .accessibilityElement(children: .combine)
  }

  private func cifra(_ r: Ronda, _ v: Int, _ gana: Bool) -> some View {
    Text(r.que.enHoras ? v.enHoras : v.formatted()).cartel(.title2).lineLimit(1).minimumScaleFactor(0.5)
      .foregroundStyle(gana ? Color.sobreMarca : .tinta).padding(.horizontal, 10)
      .frame(width: 112, height: 50).background { if gana { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.marca) } }
  }

  /// De salida: el último contra el mismo de hace un año o, si no hay, contra el anterior.
  private func elegir() {
    guard let c = modelo.cuentas else { return }
    let xs = opciones(c)
    uno = xs.first
    otro = xs.first.flatMap { x in xs.contains(x.haceUnAnio) ? x.haceUnAnio : xs.dropFirst().first }
  }

  private func pelear() async {
    (rondas, vistas) = ([], 0)
    guard let c = modelo.cuentas, let uno, let otro else { return }
    let xs = await c.batalla(uno, otro)
    guard !Task.isCancelled else { return }
    rondas = xs
    for n in xs.indices {
      try? await Task.sleep(for: .seconds(0.75))
      guard !Task.isCancelled else { return }
      withAnimation(.spring(duration: 0.5, bounce: 0.4)) { vistas = n + 1 }
    }
  }
}

extension Ronda.Que {
  fileprivate var nombre: String {
    switch self {
    case .minutos: "Tiempo"
    case .reproducciones: "Reproducciones"
    case .artistas: "Artistas"
    case .canciones: "Canciones"
    case .nuevos: "Artistas nuevos"
    case .diaAlto: "Mejor día"
    case .racha: "Días seguidos"
    }
  }
  fileprivate var enHoras: Bool { self == .minutos || self == .diaAlto }
}

/// La entrada a los dos, en Inicio.
struct Juegos: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Titulo("Juega con tu música")
      HStack(spacing: 14) {
        ficha(.edad, "Edad musical", "¿De cuándo es lo que pones?", "birthday.cake.fill")
        ficha(.batalla, "Batalla", "Dos meses, siete asaltos.", "figure.boxing")
      }
      .fixedSize(horizontal: false, vertical: true)
    }
  }

  private func ficha(_ ruta: Ruta, _ nombre: String, _ que: String, _ simbolo: String) -> some View {
    NavigationLink(value: ruta) {
      VStack(alignment: .leading, spacing: 6) {
        Image(systemName: simbolo).font(.largeTitle).foregroundStyle(Color.acento)
        Spacer(minLength: 8)
        Text(nombre).font(.headline).foregroundStyle(Color.tinta)
        Text(que).font(.subheadline).foregroundStyle(Color.apagado).multilineTextAlignment(.leading)
      }
      .frame(maxHeight: .infinity).enTarjeta()
    }
    .buttonStyle(.plain).accessibilityElement(children: .combine)
  }
}

// MARK: Cápsula del tiempo

/// Se escribe al acabar un Wrapped y se cierra hasta el del año siguiente.
struct CapsulaHoja: View {
  @Environment(\.dismiss) private var cerrar
  let repaso: Repaso, datos: DatosRepaso
  @State private var texto = ""
  @State private var falla = false
  @FocusState private var escribiendo: Bool

  private static let maximo = 200

  var body: some View {
    let ya = Capsulas.comun.de(repaso)
    NavigationStack {
      VStack(spacing: 18) {
        Image(systemName: ya == nil ? "lock.open.fill" : "lock.fill").font(.system(size: 54, weight: .black)).foregroundStyle(Color.acento)
          .contentTransition(.symbolEffect(.replace)).accessibilityHidden(true)
        if let ya {
          Text("Cerrada.").cartel()
          Text("Se abre con tu Wrapped de \(repaso.dentroDeUnAnio.nombre), junto a lo que escuchabas ahora.").multilineTextAlignment(.center).foregroundStyle(Color.apagado)
          Spacer()
          Button("Romperla y escribir otra", role: .destructive) { withAnimation(.smooth) { Capsulas.comun.romper(ya) } }.buttonStyle(.glass)
        } else {
          Text("Escríbete algo").cartel()
          Text("Lo leerás en tu Wrapped de \(repaso.dentroDeUnAnio.nombre).").multilineTextAlignment(.center).foregroundStyle(Color.apagado)
          TextField("Ahora mismo estoy…", text: $texto, axis: .vertical).font(.title3).lineLimit(4...7).focused($escribiendo)
            .padding(16).background(Color.tarjeta, in: .rect(cornerRadius: 20, style: .continuous))
            .onChange(of: texto) { if texto.count > Self.maximo { texto = String(texto.prefix(Self.maximo)) } }
          Text("\(texto.count) de \(Self.maximo). Se guarda solo en este iPhone.").font(.footnote).foregroundStyle(Color.apagado)
          Spacer()
          Button(action: guardar) { Text("Cerrar la cápsula").font(.headline).foregroundStyle(Color.sobreAcento).frame(maxWidth: .infinity).padding(.vertical, 8) }
            .buttonStyle(.glassProminent).tint(.acento).disabled(limpio.isEmpty)
        }
      }
      .foregroundStyle(Color.tinta).padding(24).frame(maxWidth: .infinity)
      .fondoEscuchas()
      .navigationTitle("Cápsula del tiempo").navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Salir", systemImage: "xmark") { cerrar() } } }
      .sensoryFeedback(.success, trigger: ya != nil) { _, x in x }
      .alert("No se ha podido guardar", isPresented: $falla) { Button("Vale") {} } message: { Text("Mira si queda sitio en el iPhone.") }
    }
    .preferredColorScheme(Colores.comun.paleta.esquema)
    .onAppear { escribiendo = ya == nil }
  }

  private var limpio: String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

  private func guardar() {
    let r = datos.resumen, c = datos.cuentas
    let nueva = Capsula(
      repaso: repaso, texto: limpio, cuando: .now, minutos: r.minutos, artista: r.todosLosArtistas.first.map(c.artista),
      cancion: r.todasLasCanciones.first.map { c.titulo($0.indice) })
    escribiendo = false
    withAnimation(.smooth) { falla = !Capsulas.comun.cerrar(nueva) }
  }
}

/// La cápsula de hace un año, abierta dentro del Wrapped.
struct CapsulaAbierta: View {
  let capsula: Capsula, datos: DatosRepaso, fondo: Mundo.Fondo

  var body: some View {
    let r = datos.resumen, c = datos.cuentas
    VStack(alignment: .leading, spacing: 22) {
      Label("Te escribiste hace un año", systemImage: "lock.open.fill").font(.title2.weight(.semibold)).modifier(Entra(orden: 0))
      Text("«\(capsula.texto)»").letrero(46).lineLimit(8).minimumScaleFactor(0.45).modifier(Entra(orden: 2))
      Text(capsula.cuando.formatted(.dateTime.day().month(.wide).year())).font(.headline).opacity(0.85).modifier(Entra(orden: 4))
      Spacer(minLength: 0)
      HStack(alignment: .top, spacing: 14) {
        lado("Entonces", capsula.minutos, capsula.artista, capsula.cancion)
        lado("Ahora", r.minutos, r.todosLosArtistas.first.map(c.artista), r.todasLasCanciones.first.map { c.titulo($0.indice) })
      }
      .modifier(Entra(orden: 6))
    }
  }

  private func lado(_ cuando: String, _ minutos: Int, _ artista: String?, _ cancion: String?) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(cuando).font(.subheadline.weight(.bold)).foregroundStyle(fondo.acento)
      Text(minutos.enHoras).cartel(.title).lineLimit(1).minimumScaleFactor(0.5)
      if let artista { Text(artista).font(.headline).lineLimit(1) }
      if let cancion { Text("«\(cancion)»").font(.subheadline).lineLimit(2) }
    }
    .frame(maxWidth: .infinity, alignment: .topLeading).padding(16)
    .background(fondo.letra.opacity(0.12), in: .rect(cornerRadius: 20, style: .continuous))
    .accessibilityElement(children: .combine)
  }
}
