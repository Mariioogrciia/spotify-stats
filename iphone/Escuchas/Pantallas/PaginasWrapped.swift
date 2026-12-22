import Nucleo
import SwiftUI

/// Lo que se lee en cada página del Wrapped. Lo que está en 3D va detrás, en `Escena`.
struct PaginaWrapped: View {
  let pagina: Pagina, datos: DatosRepaso, repaso: Repaso, mundo: Mundo, fondo: Mundo.Fondo
  let generos: [Generos.Peso]?, sinGeneros: Bool, edad: Fechas.Edad?
  /// Al adivinar, para no hacer esperar.
  let seguir: () -> Void
  let abrir: (Ruta) -> Void

  private var c: Cuentas { datos.cuentas }
  private var r: Resumen { datos.resumen }
  private var esMes: Bool { repaso.esMes }

  var body: some View {
    switch pagina {
    case .portada: abajo { texto("Así ha sonado", esMes ? soloMes(clave) : "tu \(repaso.nombre)", mundo.lema) }
    case .minutos:
      abajo {
        Text("minutos de música").cartel().modifier(Entra(orden: 4))
        Text("Son \(seguidos) sin parar.\(puesto)").font(.title3.weight(.medium)).modifier(Entra(orden: 6))
      }
    case .contraste: contraste
    case .dias:
      abajo {
        if let x = r.diaRecord {
          texto(
            "Tu día más alto", x.ms.minutos.enHoras,
            "Fue el \(nombreDia(x.dia)). Cada \(mundo.dias == 2 ? "peldaño" : "torre") es \(datos.porSemanas ? "una semana" : "un día").")
        }
      }
    case .reloj: Reloj24(resumen: r, antes: datos.antes, fondo: fondo)
    case .caracter: if let x = datos.caracter { caracter(x) }
    case .adivina: Adivina(cuentas: c, repaso: repaso, tres: r.todosLosArtistas.prefix(3).map(\.indice), fondo: fondo, alElegir: seguir)
    case .edad:
      if let edad {
        VStack { EdadVista(cuentas: c, edad: edad, letra: fondo.letra, acento: fondo.acento); Spacer(minLength: 0) }
      }
    case .capsula: if let x = datos.capsula { CapsulaAbierta(capsula: x, datos: datos, fondo: fondo) }
    case .artista:
      if let a = r.todosLosArtistas.first {
        abajo {
          // El cromo ya lleva el nombre escrito.
          if mundo.artista == 0 {
            Text("Tu cabeza de cartel").cartel().modifier(Entra(orden: 1))
          } else {
            texto("Tu cabeza de cartel", c.artista(a), "\(a.minutos.enHoras) · \(a.veces.formatted()) reproducciones")
          }
          Button { abrir(.artista(a.indice)) } label: { Label("Vuestra historia", systemImage: "chart.bar.fill").font(.headline).padding(.horizontal, 6) }
            .buttonStyle(.glass).controlSize(.large).padding(.top, 10).modifier(Entra(orden: 6))
        }
      }
    case .artistas: artistas
    case .carrera: CarreraVista(cuentas: c, carrera: datos.carrera, fondo: fondo)
    case .canciones: canciones
    case .generos: vistaGeneros
    case .nuevos: nuevos
    case .final:
      abajo {
        Text("Y esto es todo.").cartel().modifier(Entra(orden: 0))
        cifrasFinales
      }
    }
  }

  private var clave: Int { if case .mes(let k) = repaso { k } else { 0 } }

  /// En días solo si pasa de dos: «0,4 días» no dice nada.
  private var seguidos: String {
    r.minutos < 2880 ? r.minutos.enHoras : "\((Double(r.minutos) / 1440).formatted(.number.precision(.fractionLength(1)))) días enteros"
  }

  private var puesto: String {
    guard datos.entre > 2 else { return "" }
    let que = esMes ? "mes" : "año"
    return datos.lugar == 1 ? " Tu \(que) con más música de siempre." : " Es tu \(datos.lugar).º \(que) con más música de \(datos.entre)."
  }

  // MARK: Piezas comunes

  private func abajo(@ViewBuilder _ que: () -> some View) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Spacer(minLength: 0)
      que()
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func texto(_ arriba: String, _ grande: String, _ abajo: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(arriba).font(.title2.weight(.semibold)).modifier(Entra(orden: 1))
      Text(grande).letrero(92).lineLimit(1).minimumScaleFactor(0.35).modifier(Entra(orden: 2))
      Text(abajo).font(.title3.weight(.medium)).modifier(Entra(orden: 4))
    }
    .accessibilityElement(children: .combine)
  }

  private func titular(_ t: String) -> some View {
    Text(t).cartel().lineLimit(2).minimumScaleFactor(0.7).modifier(Entra(orden: 0))
  }

  private func veces(_ p: Puesto) -> String { "\(p.veces.formatted()) \(p.veces == 1 ? "vez" : "veces")" }

  private func enCorto(_ x: Repaso) -> String {
    switch x {
    case .mes(let k): k / 12 == clave / 12 ? soloMes(k) : "\(soloMes(k)) \(k / 12)"
    case .anio(let a): String(a)
    }
  }

  // MARK: Tú contra tú

  private var contraste: some View {
    var xs: [(nombre: String, r: Resumen, yo: Bool)] = []
    if case .mes(let k) = repaso, let x = datos.haceUnAnio { xs.append((enCorto(.mes(k - 12)), x, false)) }
    if let x = datos.antes { xs.append((enCorto(repaso.anterior), x, false)) }
    xs.append((enCorto(repaso), r, true))
    let maximo = max(1, xs.map(\.r.ms).max() ?? 1)
    let otro = xs.count > 1 ? xs[xs.count - 2] : nil, d = otro.map { cambia(r.ms, $0.r.ms) } ?? 0
    return VStack(alignment: .leading, spacing: 18) {
      if let otro {
        texto("Tú contra tú", d == 0 ? "Igual" : "\(d > 0 ? "+" : "−")\(abs(d)) %", d == 0 ? "que en \(otro.nombre)." : "\(d > 0 ? "más" : "menos") música que en \(otro.nombre).")
      }
      ForEach(Array(xs.enumerated()), id: \.offset) { n, x in
        VStack(alignment: .leading, spacing: 4) {
          HStack(alignment: .firstTextBaseline) {
            Text(x.nombre.prefix(1).uppercased() + x.nombre.dropFirst()).font(x.yo ? .title2.weight(.heavy) : .title3.weight(.semibold))
            Spacer()
            Text("\(x.r.minutos.formatted()) min").font(.title3.weight(.bold)).monospacedDigit()
          }
          Crece(parte: Double(x.r.ms) / Double(maximo), alto: x.yo ? 34 : 20, color: x.yo ? fondo.acento : fondo.letra.opacity(0.45), orden: n)
        }
        .accessibilityElement(children: .combine)
      }
      Spacer(minLength: 0)
      if let a = datos.antes {
        VStack(spacing: 12) {
          cambio("Reproducciones", r.reproducciones, a.reproducciones)
          cambio("Artistas distintos", r.artistas, a.artistas)
          cambio("Canciones distintas", r.canciones, a.canciones)
          if let g = datos.guardadas {
            HStack { Text("Guardadas en playlists"); Spacer(); Text(g, format: .number).fontWeight(.heavy) }.font(.title3.weight(.medium))
          }
        }
        .padding(18).background(fondo.letra.opacity(0.12), in: .rect(cornerRadius: 22, style: .continuous))
        .modifier(Entra(orden: 4))
      }
    }
  }

  private func cambia(_ ahora: Int, _ antes: Int) -> Int { antes == 0 ? 0 : Int((Double(ahora - antes) / Double(antes) * 100).rounded()) }

  private func cambio(_ nombre: String, _ ahora: Int, _ antes: Int) -> some View {
    let d = cambia(ahora, antes)
    return HStack {
      Text(nombre).lineLimit(1).minimumScaleFactor(0.8)
      Spacer()
      Text(ahora, format: .number).fontWeight(.heavy).monospacedDigit()
      Label("\(abs(d)) %", systemImage: d == 0 ? "equal" : d > 0 ? "arrow.up" : "arrow.down").font(.subheadline.weight(.bold)).labelStyle(.titleAndIcon).frame(width: 84, alignment: .trailing)
        .accessibilityLabel(d == 0 ? "Igual que antes" : "\(abs(d)) % \(d > 0 ? "más" : "menos") que antes")
    }
    .font(.title3.weight(.medium)).accessibilityElement(children: .combine)
  }

  // MARK: Tu carácter

  private func caracter(_ x: Caracter) -> some View {
    let (nombre, simbolo, frase): (String, String, String) =
      switch x.rasgo {
      case .buho: ("Búho", "owl", "de tu música sonó entre las diez de la noche y las cinco")
      case .madrugador: ("Madrugón", "sunrise.fill", "de tu música sonó entre las cinco y las nueve de la mañana")
      case .finde: ("Finde", "party.popper.fill", "de tu música sonó en sábado o domingo")
      case .fiel: ("Fidelidad", "heart.fill", "de tu música fue de \(r.todosLosArtistas.first.map(c.artista) ?? "tu número uno")")
      case .bucle: ("Bucle", "repeat", "de lo que pusiste fueron las mismas cinco canciones")
      case .explorador: ("Exploración", "safari.fill", "es lo que cambias: artistas distintos por cada cien canciones")
      case .impaciente: ("Impaciencia", "forward.fill", "de las canciones las quitaste antes de medio minuto")
      }
    let pct = { (v: Double) in v.formatted(.percent.precision(.fractionLength(0))) }
    return VStack(alignment: .leading, spacing: 10) {
      Spacer(minLength: 0)
      Image(systemName: simbolo == "owl" ? "moon.stars.fill" : simbolo).font(.system(size: 130, weight: .black)).foregroundStyle(fondo.acento)
        .symbolEffect(.bounce, options: .repeat(.periodic(delay: 2.5))).frame(maxWidth: .infinity).modifier(Entra(orden: 0))
      Spacer(minLength: 0)
      texto(esMes ? "Tu mes ha sido de" : "Tu año ha sido de", nombre, "El \(pct(x.valor)) \(frase).")
      HStack(spacing: 14) {
        medida("Ahora", x.valor, fondo.acento)
        medida("Lo normal en ti", x.normal, fondo.letra.opacity(0.5))
      }
      .padding(.top, 12)
      Text("Es en lo que más te has salido de lo tuyo.").font(.subheadline.weight(.medium)).modifier(Entra(orden: 6))
    }
  }

  private func medida(_ nombre: String, _ v: Double, _ color: Color) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(v, format: .percent.precision(.fractionLength(0))).cartel(.title)
      Crece(parte: v, alto: 10, color: color, orden: 5)
      Text(nombre).font(.subheadline.weight(.semibold))
    }
    .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine).modifier(Entra(orden: 5))
  }

  // MARK: Artistas

  private var artistas: some View {
    let xs = Array(r.todosLosArtistas.prefix(5).enumerated()), maximo = Double(max(1, xs.first?.element.ms ?? 1))
    let antes = Dictionary((datos.antes?.todosLosArtistas ?? []).enumerated().map { ($1.indice, $0) }) { a, _ in a }
    return VStack(alignment: .leading, spacing: 14) {
      titular("Tus artistas")
      ForEach(xs, id: \.element) { n, p in
        Button { abrir(.artista(p.indice)) } label: {
          HStack(spacing: 14) {
            FotoArtista(cuentas: c, indice: p.indice, lado: 350).frame(width: n == 0 ? 112 : 72, height: n == 0 ? 112 : 72).clipShape(.circle)
              .overlay(alignment: .bottomLeading) {
                Text(n + 1, format: .number).font(.system(size: n == 0 ? 30 : 20, weight: .black)).fontWidth(.compressed).foregroundStyle(fondo.clara ? Color.white : .noche)
                  .frame(width: n == 0 ? 38 : 28, height: n == 0 ? 38 : 28).background(fondo.acento, in: .circle)
                  .overlay { Circle().stroke(fondo.a, lineWidth: 3) }
              }
            VStack(alignment: .leading, spacing: 4) {
              Text(c.artista(p)).cartel(n == 0 ? .largeTitle : .title2).lineLimit(1).minimumScaleFactor(0.5)
              Crece(parte: Double(p.ms) / maximo, alto: 8, color: fondo.acento, orden: n)
              HStack(spacing: 6) {
                Text(p.minutos.enHoras)
                if datos.antes != nil { movimiento(n, antes[p.indice]) }
              }
              .font(.subheadline.weight(.semibold))
            }
            Image(systemName: "chevron.right").font(.footnote.weight(.bold)).opacity(0.6)
          }
          .contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
        .modifier(Entra(orden: n + 1))
      }
      Spacer(minLength: 0)
    }
  }

  /// Lo que ha subido o bajado desde el periodo anterior.
  private func movimiento(_ ahora: Int, _ antes: Int?) -> some View {
    let (t, s): (String, String) =
      if let antes {
        antes == ahora ? ("igual", "equal") : antes > ahora ? ("sube \(antes - ahora)", "arrow.up") : ("baja \(ahora - antes)", "arrow.down")
      } else { ("entra nuevo", "sparkles") }
    return Label(t, systemImage: s).labelStyle(.titleAndIcon).padding(.horizontal, 8).padding(.vertical, 2).background(fondo.letra.opacity(0.14), in: .capsule)
  }

  // MARK: Canciones, en lista, en cartas desordenadas o en podio

  private var canciones: some View {
    let xs = Array(r.todasLasCanciones.prefix(5).enumerated()), modo = mundo.canciones
    return VStack(alignment: .leading, spacing: modo == 1 ? 10 : 16) {
      titular("Las que más has puesto")
      if modo == 2, xs.count >= 3 {
        HStack(alignment: .bottom, spacing: 10) { ForEach([1, 0, 2], id: \.self) { peldano(xs[$0].element, $0) } }.frame(maxHeight: .infinity)
        ForEach(xs.dropFirst(3), id: \.element) { n, p in fila(p, n).modifier(Entra(orden: n + 2)) }
      } else {
        ForEach(xs, id: \.element) { n, p in
          if modo == 1 {
            fila(p, n).padding(12).background(fondo.letra.opacity(0.14), in: .rect(cornerRadius: 18, style: .continuous))
              .rotationEffect(.degrees(n % 2 == 0 ? -2 : 2)).offset(x: n % 2 == 0 ? -4 : 6).modifier(Entra(orden: n + 1))
          } else {
            fila(p, n).modifier(Entra(orden: n + 1))
          }
        }
        Spacer(minLength: 0)
      }
    }
  }

  private func fila(_ p: Puesto, _ n: Int) -> some View {
    Button { abrir(.cancion(p.indice)) } label: {
      HStack(spacing: 14) {
        Text(n + 1, format: .number).letrero(46).foregroundStyle(fondo.acento).frame(width: 30)
        FotoCancion(id: c.historial.canciones[p.indice].id).frame(width: 60, height: 60).clipShape(.rect(cornerRadius: 8))
        VStack(alignment: .leading) {
          Text(c.titulo(p.indice)).font(.headline)
          Text("\(c.autor(p.indice)) · \(veces(p))").font(.subheadline).opacity(0.85)
        }
        .lineLimit(2).multilineTextAlignment(.leading)
        Spacer(minLength: 0)
        Image(systemName: "chevron.right").font(.footnote.weight(.bold)).opacity(0.6)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
  }

  /// Un cajón del podio: sube desde el suelo, el primero el último.
  private func peldano(_ p: Puesto, _ n: Int) -> some View {
    Button { abrir(.cancion(p.indice)) } label: {
      VStack(spacing: 8) {
        FotoCancion(id: c.historial.canciones[p.indice].id, lado: 350).aspectRatio(1, contentMode: .fit).clipShape(.rect(cornerRadius: 10))
        Text(c.titulo(p.indice)).font(.subheadline.weight(.bold)).lineLimit(2).multilineTextAlignment(.center)
        VStack(spacing: 0) {
          Text(n + 1, format: .number).letrero(60)
          Text(veces(p)).font(.caption.weight(.bold))
        }
        .foregroundStyle(fondo.clara ? Color.white : .noche)
        .padding(.top, 8)
        .frame(maxWidth: .infinity, alignment: .top).frame(height: [190, 140, 105][n], alignment: .top)
        .background(fondo.acento, in: .rect(topLeadingRadius: 14, topTrailingRadius: 14))
      }
    }
    .buttonStyle(.plain).frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    .modifier(Entra(orden: 4 - n, desdeAbajo: true))
  }

  // MARK: Géneros

  @ViewBuilder private var vistaGeneros: some View {
    if let g = generos, let primero = g.first {
      VStack(alignment: .leading, spacing: 16) {
        texto("Lo tuyo ha sido", primero.nombre.prefix(1).uppercased() + primero.nombre.dropFirst(), "\(primero.parte.formatted(.percent.precision(.fractionLength(0)))) de tu música, por los minutos de cada artista.")
        Spacer(minLength: 0)
        ForEach(Array(g.enumerated()), id: \.element) { n, x in
          VStack(alignment: .leading, spacing: 4) {
            HStack {
              Text(x.nombre.prefix(1).uppercased() + x.nombre.dropFirst()).font(.title3.weight(n == 0 ? .heavy : .semibold))
              Spacer()
              Text(x.parte, format: .percent.precision(.fractionLength(0))).font(.title3.weight(.bold)).monospacedDigit()
            }
            Crece(parte: x.parte / max(0.01, primero.parte), alto: 22, color: n == 0 ? fondo.acento : fondo.letra.opacity(0.55 - 0.07 * Double(n)), orden: n + 2)
          }
          .accessibilityElement(children: .combine)
        }
        Spacer(minLength: 0)
        Text("Géneros de MusicBrainz").font(.footnote).opacity(0.8)
      }
    } else {
      VStack(spacing: 16) {
        if sinGeneros {
          Text("No se han podido saber tus géneros ahora.")
        } else {
          ProgressView().controlSize(.large)
          Text("Buscando tus géneros…")
        }
      }
      .font(.title3.weight(.semibold)).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  // MARK: Nuevos y final

  @ViewBuilder private var nuevos: some View {
    VStack(alignment: .leading, spacing: 20) {
      if datos.novedades.isEmpty {
        Spacer()
        texto("Artistas nuevos", "Ninguno", "Te has quedado con los de siempre.")
        if let s = r.racha { Text("Tu racha más larga: \(s.dias) \(s.dias == 1 ? "día" : "días").").font(.title3.weight(.medium)).modifier(Entra(orden: 5)) }
        if let b = r.bucle { Text("Y en bucle: «\(c.titulo(b.cancion))», \(b.veces) veces seguidas.").font(.title3.weight(.medium)).modifier(Entra(orden: 6)) }
        Spacer()
      } else {
        texto("Has descubierto a", datos.novedades.count.formatted(), datos.novedades.count == 1 ? "artista que nunca habías puesto." : "artistas que nunca habías puesto.")
        ForEach(Array(datos.novedades.prefix(4).enumerated()), id: \.element) { n, p in
          Button { abrir(.artista(p.indice)) } label: {
            HStack(spacing: 16) {
              FotoArtista(cuentas: c, indice: p.indice).frame(width: 80, height: 80).clipShape(.circle)
              VStack(alignment: .leading) {
                Text(c.artista(p)).cartel(.title).lineLimit(1).minimumScaleFactor(0.5)
                Text(p.minutos.enHoras).font(.headline).opacity(0.85)
              }
              Spacer(minLength: 0)
              Image(systemName: "chevron.right").font(.footnote.weight(.bold)).opacity(0.6)
            }
            .contentShape(.rect)
          }
          .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
          .modifier(Entra(orden: n + 3))
        }
        Spacer(minLength: 0)
      }
    }
  }

  private var cifrasFinales: some View {
    HStack(alignment: .top, spacing: 16) {
      ForEach([(r.minutos.formatted(), "minutos"), (r.artistas.formatted(), "artistas"), (r.canciones.formatted(), "canciones")], id: \.1) { valor, nombre in
        VStack(alignment: .leading, spacing: 0) {
          Text(valor).cartel().lineLimit(1).minimumScaleFactor(0.5)
          Text(nombre).font(.subheadline.weight(.semibold))
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
        .modifier(Entra(orden: 3))
      }
    }
  }
}

/// Una barra que crece hasta su medida.
struct Crece: View {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let parte: Double, alto: CGFloat, color: Color, orden: Int
  @State private var dentro = false

  var body: some View {
    GeometryReader { g in
      Capsule().fill(color).frame(width: dentro || quieto ? max(alto, g.size.width * min(1, max(0, parte))) : alto)
    }
    .frame(height: alto)
    .onAppear { withAnimation(.spring(duration: 1, bounce: 0.2).delay(0.12 * Double(orden) + 0.3)) { dentro = true } }
    .accessibilityHidden(true)
  }
}

/// Las 24 horas en círculo: cada rayo es una hora y su largo, lo que suena.
private struct Reloj24: View {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let resumen: Resumen, antes: Resumen?, fondo: Mundo.Fondo
  @State private var dentro = false

  private static func horas(_ r: Resumen) -> [Int] { (0..<24).map { h in r.calor.reduce(0) { $0 + $1[h] } } }

  var body: some View {
    let xs = Self.horas(resumen), maximo = Double(max(1, xs.max() ?? 1)), punta = resumen.horaPunta ?? 0
    VStack(alignment: .leading, spacing: 10) {
      Text("Tu reloj").cartel().modifier(Entra(orden: 0))
      GeometryReader { g in
        let lado = min(g.size.width, g.size.height), hueco = lado * 0.2, largo = lado * 0.5 - hueco - 24
        ZStack {
          ForEach(0..<24, id: \.self) { h in
            let mide = 6 + (largo - 6) * Double(xs[h]) / maximo
            Capsule().fill(h == punta ? fondo.acento : fondo.letra.opacity(0.75))
              .frame(width: lado * 0.034, height: dentro || quieto ? mide : 6)
              // Crecen hacia fuera desde el círculo de dentro.
              .frame(height: largo, alignment: .bottom).offset(y: -(hueco + largo / 2))
              .rotationEffect(.degrees(Double(h) * 15))
              .animation(quieto ? nil : .spring(duration: 0.8, bounce: 0.35).delay(0.2 + 0.05 * Double(h)), value: dentro)
          }
          ForEach([0, 6, 12, 18], id: \.self) { h in
            let a = Double(h) * .pi / 12
            Text("\(h)").font(.headline).offset(x: sin(a) * (lado / 2 - 10), y: -cos(a) * (lado / 2 - 10))
          }
          VStack(spacing: -4) {
            Text("\(punta):00").font(.system(size: lado * 0.13, weight: .black)).fontWidth(.compressed)
            Text("hora punta").font(.caption.weight(.semibold))
          }
        }
        .frame(width: g.size.width, height: g.size.height)
      }
      Text(frase(xs, punta)).font(.title3.weight(.medium)).modifier(Entra(orden: 5))
    }
    .onAppear { dentro = true }
    .accessibilityElement(children: .ignore).accessibilityLabel("Tu reloj. \(frase(xs, punta))")
  }

  private func frase(_ xs: [Int], _ punta: Int) -> String {
    let total = Double(max(1, xs.reduce(0, +)))
    func parte(_ hs: Range<Int>) -> Double { Double(hs.reduce(0) { $0 + xs[$1] }) / total }
    let tramos = [("de madrugada", parte(0..<6)), ("por la mañana", parte(6..<13)), ("por la tarde", parte(13..<20)), ("por la noche", parte(20..<24))]
    let t = tramos.max { $0.1 < $1.1 }!
    var s = "Donde más suena es \(t.0): el \(t.1.formatted(.percent.precision(.fractionLength(0))))."
    if let p = antes?.horaPunta { s += p == punta ? " La misma hora punta que la vez anterior." : " La vez anterior, tu hora punta eran las \(p):00." }
    return s
  }
}

/// La carrera de tus artistas: los minutos se van sumando día a día y se adelantan unos a otros.
private struct CarreraVista: View {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let cuentas: Cuentas, carrera: Carrera, fondo: Mundo.Fondo
  @State private var paso = 0

  private struct Corredor: Identifiable { let id: Int, puesto: Int, ms: Int }

  private var orden: [Corredor] {
    let xs = carrera.pasos[paso]
    return carrera.artistas.enumerated().map { k, a in Corredor(id: a, puesto: k, ms: xs[k]) }.sorted { ($1.ms, $0.puesto) < ($0.ms, $1.puesto) }
  }

  var body: some View {
    let xs = orden, maximo = Double(max(1, xs.first?.ms ?? 1)), acaba = paso == carrera.pasos.count - 1
    VStack(alignment: .leading, spacing: 18) {
      VStack(alignment: .leading, spacing: 0) {
        Text("La carrera").cartel()
        Text(nombreDia(carrera.dias[paso])).font(.title3.weight(.semibold)).monospacedDigit().contentTransition(.identity)
      }
      .modifier(Entra(orden: 0))
      Spacer(minLength: 0)
      VStack(spacing: 16) {
        ForEach(xs) { x in
          HStack(spacing: 12) {
            FotoArtista(cuentas: cuentas, indice: x.id).frame(width: 64, height: 64).clipShape(.circle)
            VStack(alignment: .leading, spacing: 4) {
              HStack {
                Text(cuentas.historial.artistas[x.id]).font(.headline).lineLimit(1)
                Spacer()
                Text(x.ms.minutos.enHoras).font(.subheadline.weight(.bold)).monospacedDigit()
              }
              GeometryReader { g in
                Capsule().fill(x.id == xs.first?.id ? fondo.acento : fondo.letra.opacity(0.55)).frame(width: max(22, g.size.width * Double(x.ms) / maximo))
              }
              .frame(height: 22)
            }
          }
        }
      }
      Spacer(minLength: 0)
      Text(final).font(.title3.weight(.medium)).opacity(acaba ? 1 : 0).lineLimit(3, reservesSpace: true)
    }
    .accessibilityElement(children: .ignore).accessibilityLabel("La carrera. \(final)")
    .task {
      guard !quieto else { paso = carrera.pasos.count - 1; return }
      try? await Task.sleep(for: .seconds(0.8))
      let cada = min(0.24, 7 / Double(max(1, carrera.pasos.count)))
      for p in carrera.pasos.indices {
        guard !Task.isCancelled else { return }
        withAnimation(.linear(duration: cada)) { paso = p }
        try? await Task.sleep(for: .seconds(cada))
      }
    }
  }

  /// Quién ganó y si mandó de principio a fin.
  private var final: String {
    let delante = carrera.pasosDelante, gana = carrera.artistas[0], nombres = cuentas.historial.artistas
    guard let k = delante.indices.max(by: { delante[$0] < delante[$1] }) else { return "" }
    if delante[0] == delante.reduce(0, +) { return "\(nombres[gana]) ha ido delante de principio a fin." }
    if k == 0 { return "Gana \(nombres[gana]), que fue delante casi todo el tiempo." }
    return "Gana \(nombres[gana]), pero \(nombres[carrera.artistas[k]]) fue delante más tiempo."
  }
}
