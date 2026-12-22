import Nucleo
import SwiftUI

/// Tus Wrapped: uno por mes, que sale el día 1, y el del año, en diciembre. Cada uno es una funda que se abre.
struct Coleccion: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  @Environment(\.accessibilityReduceMotion) private var quieto
  @Namespace private var espacio
  @State private var abierto = Demo.repaso
  @AppStorage("wrappedVisto") private var visto = ""

  var body: some View {
    NavigationStack {
      ScrollView {
        if let c = modelo.cuentas, !c.historial.estaVacio {
          VStack(alignment: .leading, spacing: 30) {
            if !c.repasos.isEmpty { carrusel(Array(c.repasos.prefix(8))) }
            proximo(c)
            ForEach(anios(c.repasos.dropFirst(8)), id: \.self) { a in estante(a, c.repasos.dropFirst(8).filter { $0.anio == a }) }
          }
          .padding(.bottom, 24)
        } else {
          SinDatos()
        }
      }
      .fondoEscuchas()
      .navigationTitle("Tus Wrapped")
      .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Cerrar", systemImage: "xmark") { cerrar() } } }
      .fullScreenCover(item: $abierto) { r in
        HistoriaWrapped(repaso: r).navigationTransition(.zoom(sourceID: r, in: espacio))
      }
      .onChange(of: abierto) { if let nuevo = modelo.cuentas?.repasos.first, abierto == nuevo { visto = nuevo.clave } }
    }
  }

  private func anios(_ xs: ArraySlice<Repaso>) -> [Int] { Set(xs.map(\.anio)).sorted(by: >) }

  private func funda(_ r: Repaso, esquina: CGFloat) -> some View {
    Button { abierto = r } label: {
      Funda(repaso: r).clipShape(.rect(cornerRadius: esquina, style: .continuous)).shadow(color: .black.opacity(0.25), radius: esquina, y: esquina / 2)
    }
    .buttonStyle(.plain)
    .matchedTransitionSource(id: r, in: espacio)
  }

  /// Las fundas pasan en 3D, como al rebuscar en una tienda de discos.
  private func carrusel(_ xs: [Repaso]) -> some View {
    ScrollView(.horizontal) {
      LazyHStack(spacing: 0) {
        ForEach(xs) { r in
          funda(r, esquina: 14)
            .frame(width: 270, height: 270)
            .scrollTransition(.interactive, axis: .horizontal) { [quieto] v, fase in
              v.rotation3DEffect(.degrees(quieto ? 0 : fase.value * -55), axis: (x: 0, y: 1, z: 0), perspective: 0.6)
                .scaleEffect(1 - abs(fase.value) * 0.18)
                .offset(x: fase.value * -58)
            }
        }
      }
      .scrollTargetLayout()
      .padding(.vertical, 24)
    }
    .contentMargins(.horizontal, 60, for: .scrollContent)
    .scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden).scrollClipDisabled()
  }

  /// Lo que falta para el siguiente.
  private func proximo(_ c: Cuentas) -> some View {
    let siguiente = c.hoy.claveMes + 1, faltan = diaCivil(siguiente / 12, siguiente % 12 + 1, 1) - c.hoy.dia
    return HStack(spacing: 14) {
      Image(systemName: "lock.fill").font(.title2).foregroundStyle(Color.acento)
      VStack(alignment: .leading, spacing: 2) {
        Text("El de \(soloMes(c.hoy.claveMes)) se abre en \(faltan) \(faltan == 1 ? "día" : "días")").font(.headline)
        Text("Llevas \(c.mes.minutos.enHoras) este mes.").font(.subheadline).foregroundStyle(Color.apagado)
      }
      Spacer(minLength: 0)
    }
    .enTarjeta().padding(.horizontal, 18).accessibilityElement(children: .combine)
  }

  private func estante(_ anio: Int, _ xs: [Repaso]) -> some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(String(anio)).cartel(.title).foregroundStyle(Color.tinta).accessibilityAddTraits(.isHeader)
      LazyVGrid(columns: Array(repeating: .init(.flexible(), spacing: 12), count: 3), spacing: 12) {
        ForEach(xs) { funda($0, esquina: 8) }
      }
    }
    .padding(.horizontal, 18)
  }
}

extension Repaso {
  fileprivate var anio: Int {
    switch self {
    case .mes(let k): k / 12
    case .anio(let a): a
    }
  }
}

/// El aviso de Inicio cuando hay uno sin abrir.
struct AnuncioWrapped: View {
  let repaso: Repaso, abrir: () -> Void

  var body: some View {
    Button(action: abrir) {
      HStack(spacing: 16) {
        Funda(repaso: repaso).frame(width: 84).clipShape(.rect(cornerRadius: 8)).rotation3DEffect(.degrees(18), axis: (x: 0, y: 1, z: 0)).shadow(radius: 6, y: 4)
        VStack(alignment: .leading, spacing: 2) {
          Text("Tu Wrapped de \(repaso.nombre)").font(.headline)
          Text("Ya está listo. Ábrelo.").font(.subheadline).foregroundStyle(Color.apagado)
        }
        Spacer(minLength: 0)
        Image(systemName: "chevron.right").foregroundStyle(.tertiary)
      }
      .foregroundStyle(Color.tinta)
      .enTarjeta()
    }
    .buttonStyle(.plain)
  }
}

/// Un Wrapped abierto: páginas a pantalla completa con escenas 3D.
private struct HistoriaWrapped: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  @Environment(\.accessibilityReduceMotion) private var quieto
  let repaso: Repaso
  @State private var pagina = Demo.pagina
  @State private var datos: Datos?
  @State private var compartiendo: Compartible? = nil

  /// Las cuentas del periodo, hechas una vez al abrir.
  private struct Datos {
    let cuentas: Cuentas, resumen: Resumen, novedades: [Puesto], porDia: [Int]
    /// Minutos del mes o del año anterior, si los dos están enteros.
    let antes: Int?
    var foto: UIImage?
  }

  private let paginas = 7

  var body: some View {
    ZStack {
      FondoVivo(mundo: mundo, pagina: pagina).id(pagina).transition(.opacity)
      if let d = datos {
        contenido(d)
          .padding(.horizontal, 26).padding(.top, 84).padding(.bottom, 40)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
          .id(pagina)
          .transition(quieto ? .opacity : AnyTransition(BlurReplaceTransition(configuration: .downUp)))
      } else {
        ProgressView().controlSize(.large)
      }
    }
    .contentShape(.rect)
    .gesture(SpatialTapGesture().onEnded { mover($0.location.x < 120 ? -1 : 1) })
    .accessibilityAction(named: "Siguiente") { mover(1) }
    .accessibilityAction(named: "Anterior") { mover(-1) }
    .overlay(alignment: .top) { mandos }
    .overlay(alignment: .bottom) {
      if pagina == paginas - 1 {
        Button { compartiendo = .repaso(repaso) } label: {
          Label("Compartir", systemImage: "square.and.arrow.up").font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 8)
        }
        .buttonStyle(.glassProminent).tint(clara ? .noche : .azul).padding(.horizontal, 26).padding(.bottom, 8)
      }
    }
    .foregroundStyle(clara ? Color.noche : .white)
    .environment(\.colorScheme, clara ? .light : .dark)
    .sensoryFeedback(.impact(weight: .light), trigger: pagina)
    .statusBarHidden()
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
    .task(id: modelo.cuentas == nil) { await preparar() }
  }

  private func preparar() async {
    guard datos == nil, let c = modelo.cuentas else { return }
    let r = c.resumen(repaso.periodo), dias = repaso.periodo.dias(hoy: c.hoy) ?? 0...0
    let entero = dias.upperBound < c.hoy.dia
    let previo = entero && c.repasos.contains(repaso.anterior) ? c.resumen(repaso.anterior.periodo).minutos : nil
    var d = Datos(
      cuentas: c, resumen: r, novedades: c.historial.novedades(repaso, hoy: c.hoy),
      porDia: (dias.lowerBound...min(dias.upperBound, c.hoy.dia)).map { (r.porDia[$0] ?? 0).minutos }, antes: previo)
    // La foto se espera poco: sin ella, las láminas llevan la inicial.
    if let a = r.todosLosArtistas.first {
      let descarga = Task { await Fotos.comun.retrato(c, a.indice) }
      let limite = Task { try await Task.sleep(for: .seconds(4)); descarga.cancel() }
      d.foto = await descarga.value
      limite.cancel()
    }
    withAnimation(.smooth) { datos = d }
    if Demo.compartir {
      try? await Task.sleep(for: .seconds(2))
      compartiendo = .repaso(repaso)
    }
  }

  private func mover(_ n: Int) {
    let nueva = pagina + n
    if datos != nil, (0..<paginas).contains(nueva) { withAnimation(.smooth(duration: 0.45)) { pagina = nueva } }
  }

  private var mundo: Mundo { .de(repaso) }
  private var fondo: Mundo.Fondo { mundo.fondo(pagina) }
  private var clara: Bool { fondo.clara }

  private var mandos: some View {
    VStack(spacing: 14) {
      HStack(spacing: 5) { ForEach(0..<paginas, id: \.self) { Capsule().opacity($0 <= pagina ? 1 : 0.3).frame(height: 4) } }
        .accessibilityElement(children: .ignore).accessibilityLabel("Página \(pagina + 1) de \(paginas)")
      HStack {
        Text(repaso.nombre).font(.headline)
        Spacer()
        Button("Cerrar", systemImage: "xmark") { cerrar() }.labelStyle(.iconOnly).buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.large)
      }
    }
    .padding(.horizontal, 18).padding(.vertical, 10)
  }

  @ViewBuilder private func contenido(_ d: Datos) -> some View {
    let c = d.cuentas, r = d.resumen, m = mundo, f = fondo
    switch pagina {
    case 0:
      VStack(alignment: .leading) {
        Escena(ancho: 1.3) { raiz in
          switch m.portada {
          case 0: [Pieza.discoConFunda(repaso, foto: d.foto, en: raiz)]
          case 1:
            [
              Pieza.letras(nombreEn3D, color: f.acento, ancho: 1, baile: 1, en: raiz),
              Pieza.satelites(m.forma, f.letra, cuantos: 9, radio: 0.62, en: raiz),
            ]
          default: [Pieza.figura(m.forma, f.acento, en: raiz), Pieza.satelites(m.forma, f.letra, cuantos: 7, radio: 0.6, en: raiz)]
          }
        }
        texto("Así ha sonado", nombreCorto, m.lema)
      }
    case 1:
      VStack(alignment: .leading) {
        Escena(ancho: 1.3) { raiz in
          [
            Pieza.letras(r.minutos.formatted(), color: f.acento, ancho: 1.05, baile: m.cifras, en: raiz),
            Pieza.satelites(m.forma, f.letra, cuantos: 10, radio: 0.62, estallan: m.cifras == 2, en: raiz),
          ]
        }
        VStack(alignment: .leading, spacing: 8) {
          Text("minutos de música").cartel().modifier(Entra(orden: 4))
          Text(frase(d)).font(.title3.weight(.medium)).modifier(Entra(orden: 6))
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("\(r.minutos) minutos de música. \(frase(d))")
      }
    case 2:
      VStack(alignment: .leading) {
        Escena(ancho: 1.36, picado: m.dias == 2 ? 0.25 : 0.62, giro: 0.4) { raiz in
          [Pieza.dias(d.porDia, modo: m.dias, color: f.letra, destaca: f.acento, base: f.clara ? .white : .noche, en: raiz)]
        }
        if let x = r.diaRecord {
          texto(
            "Tu día más alto", x.ms.minutos.enHoras,
            "Fue el \(nombreDia(x.dia)). Cada \(m.dias == 2 ? "peldaño" : "torre") es un día.\(r.horaPunta.map { " Tu hora punta: las \($0):00." } ?? "")")
        }
      }
    case 3:
      if let a = r.todosLosArtistas.first {
        let cifras = "\(a.minutos.enHoras) · \(a.veces.formatted()) reproducciones"
        VStack(alignment: .leading) {
          if m.artista == 0 { Text("Tu cabeza de cartel").cartel().modifier(Entra(orden: 0)) }
          Escena(ancho: 1.24) { raiz in
            [Pieza.artista(c.artista(a), cifras, foto: d.foto, modo: m.artista, color: f.acento, en: raiz)]
              + (m.artista == 0 ? [] : [Pieza.satelites(m.forma, f.letra, cuantos: 8, radio: 0.6, en: raiz)])
          }
          // El cromo ya lleva el nombre escrito.
          if m.artista != 0 { texto("Tu cabeza de cartel", c.artista(a), cifras) }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("Tu cabeza de cartel: \(c.artista(a)), \(cifras)")
      }
    case 4: canciones(c, r)
    case 5: nuevos(d)
    default:
      VStack(alignment: .leading, spacing: 14) {
        Text("Y esto es todo.").cartel().modifier(Entra(orden: 0))
        Escena(ancho: 1.24) { raiz in [Pieza.discoConFunda(repaso, foto: d.foto, en: raiz), Pieza.satelites(m.forma, f.acento, cuantos: 9, radio: 0.62, en: raiz)] }
        resumenFinal(c, r)
        Spacer().frame(height: 70)
      }
    }
  }

  /// Los meses largos no caben con cuerpo: van sus tres primeras letras.
  private var nombreEn3D: String {
    switch repaso {
    case .mes(let k): let n = soloMes(k).uppercased(); return n.count > 6 ? String(n.prefix(3)) : n
    case .anio(let a): return String(a)
    }
  }

  private var nombreCorto: String {
    switch repaso {
    case .mes(let k): soloMes(k)
    case .anio(let a): "tu \(a)"
    }
  }

  private func frase(_ d: Datos) -> String {
    let dias = "Son \((Double(d.resumen.minutos) / 1440).formatted(.number.precision(.fractionLength(1)))) días enteros sin parar."
    guard let antes = d.antes, antes > 0 else { return dias }
    let cambio = Int((Double(d.resumen.minutos - antes) / Double(antes) * 100).rounded())
    let que = if case .mes = repaso { "el mes anterior" } else { "el año anterior" }
    return dias + (cambio == 0 ? " Lo mismo que \(que)." : " Un \(abs(cambio).formatted()) % \(cambio > 0 ? "más" : "menos") que \(que).")
  }

  /// En lista, en cartas desordenadas o en podio.
  private func canciones(_ c: Cuentas, _ r: Resumen) -> some View {
    let xs = Array(r.todasLasCanciones.prefix(5).enumerated()), modo = mundo.canciones
    return VStack(alignment: .leading, spacing: modo == 1 ? 10 : 18) {
      Text("Las que más has puesto").cartel().lineLimit(2).minimumScaleFactor(0.7).modifier(Entra(orden: 0))
      if modo == 2, xs.count >= 3 {
        HStack(alignment: .bottom, spacing: 10) { ForEach([1, 0, 2], id: \.self) { peldano(c, xs[$0].element, $0) } }.frame(maxHeight: .infinity)
        ForEach(xs.dropFirst(3), id: \.element) { n, p in fila(c, p, n).modifier(Entra(orden: n + 2)) }
      } else {
        ForEach(xs, id: \.element) { n, p in
          if modo == 1 {
            fila(c, p, n).padding(12).background(fondo.letra.opacity(0.14), in: .rect(cornerRadius: 18, style: .continuous))
              .rotationEffect(.degrees(n % 2 == 0 ? -2.5 : 2.5)).offset(x: n % 2 == 0 ? -4 : 6).modifier(Entra(orden: n + 1))
          } else {
            fila(c, p, n).modifier(Entra(orden: n + 1))
          }
        }
        Spacer(minLength: 0)
      }
    }
  }

  private func veces(_ p: Puesto) -> String { "\(p.veces.formatted()) \(p.veces == 1 ? "vez" : "veces")" }

  private func fila(_ c: Cuentas, _ p: Puesto, _ n: Int) -> some View {
    HStack(spacing: 14) {
      Text(n + 1, format: .number).font(.system(size: 46, weight: .black)).fontWidth(.compressed).foregroundStyle(fondo.acento).frame(width: 30)
      FotoCancion(id: c.historial.canciones[p.indice].id).frame(width: 60, height: 60).clipShape(.rect(cornerRadius: 8))
      VStack(alignment: .leading) {
        Text(c.titulo(p.indice)).font(.headline)
        Text("\(c.autor(p.indice)) · \(veces(p))").font(.subheadline).opacity(0.85)
      }
      .lineLimit(2)
      Spacer(minLength: 0)
    }
    .accessibilityElement(children: .combine)
  }

  /// Un cajón del podio: sube desde el suelo, el primero el último.
  private func peldano(_ c: Cuentas, _ p: Puesto, _ n: Int) -> some View {
    VStack(spacing: 8) {
      FotoCancion(id: c.historial.canciones[p.indice].id).aspectRatio(1, contentMode: .fit).clipShape(.rect(cornerRadius: 10))
      Text(c.titulo(p.indice)).font(.subheadline.weight(.bold)).lineLimit(2).multilineTextAlignment(.center)
      VStack(spacing: 0) {
        Text(n + 1, format: .number).font(.system(size: 60, weight: .black)).fontWidth(.compressed)
        Text(veces(p)).font(.caption.weight(.bold))
      }
      .foregroundStyle(fondo.clara ? Color.white : .noche)
      .padding(.top, 8)
      .frame(maxWidth: .infinity, alignment: .top).frame(height: [190, 140, 105][n], alignment: .top)
      .background(fondo.acento, in: .rect(topLeadingRadius: 14, topTrailingRadius: 14))
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
    .modifier(Entra(orden: 4 - n, desdeAbajo: true))
  }

  @ViewBuilder private func nuevos(_ d: Datos) -> some View {
    VStack(alignment: .leading, spacing: 20) {
      if d.novedades.isEmpty {
        Spacer()
        texto("Artistas nuevos", "Ninguno", "Te has quedado con los de siempre.")
        if let s = d.resumen.racha { Text("Tu racha más larga: \(s.dias) \(s.dias == 1 ? "día" : "días").").font(.title3.weight(.medium)) }
        Spacer()
      } else {
        texto("Has descubierto a", d.novedades.count.formatted(), d.novedades.count == 1 ? "artista que nunca habías puesto." : "artistas que nunca habías puesto.")
        ForEach(Array(d.novedades.prefix(3).enumerated()), id: \.element) { n, p in
          HStack(spacing: 16) {
            FotoArtista(cuentas: d.cuentas, indice: p.indice).frame(width: 84, height: 84).clipShape(.circle)
            VStack(alignment: .leading) {
              Text(d.cuentas.artista(p)).cartel(.title).lineLimit(2).minimumScaleFactor(0.6)
              Text(p.minutos.enHoras).font(.headline).opacity(0.85)
            }
          }
          .accessibilityElement(children: .combine)
          .modifier(Entra(orden: n))
        }
        Spacer(minLength: 0)
      }
    }
  }

  private func resumenFinal(_ c: Cuentas, _ r: Resumen) -> some View {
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

  private func texto(_ arriba: String, _ grande: String, _ abajo: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(arriba).font(.title2.weight(.semibold)).modifier(Entra(orden: 1))
      Text(grande).font(.system(size: 92, weight: .black)).fontWidth(.compressed).lineLimit(1).minimumScaleFactor(0.35).modifier(Entra(orden: 2))
      Text(abajo).font(.title3.weight(.medium)).modifier(Entra(orden: 4))
    }
    .accessibilityElement(children: .combine)
  }
}

/// Cada pieza cae en su sitio girando, una detrás de otra.
private struct Entra: ViewModifier {
  @Environment(\.accessibilityReduceMotion) private var quieto
  let orden: Int
  var desdeAbajo = false
  @State private var dentro = false

  func body(content: Content) -> some View {
    content
      .rotation3DEffect(.degrees(dentro || quieto || desdeAbajo ? 0 : -80), axis: (x: 1, y: 0, z: 0), anchor: .top, perspective: 0.5)
      .offset(y: dentro || quieto || !desdeAbajo ? 0 : 500)
      .opacity(dentro ? 1 : 0)
      .onAppear { withAnimation(.spring(duration: 0.7, bounce: 0.35).delay(0.12 * Double(orden) + 0.15)) { dentro = true } }
  }
}
