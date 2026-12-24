import Charts
import Nucleo
import SwiftUI

extension Aparato {
  var nombre: String {
    switch self {
    case .iphone: "iPhone"
    case .ipad: "iPad"
    case .android: "Móvil Android"
    case .tabletaAndroid: "Tableta Android"
    case .windows: "Windows"
    case .mac: "Mac"
    case .linux: "Linux"
    case .navegador: "Navegador"
    case .altavoz: "Altavoz"
    case .tele: "Tele"
    case .consola: "Consola"
    case .coche: "Coche"
    case .reloj: "Reloj"
    case .otro: "Otros"
    }
  }

  var simbolo: String {
    switch self {
    case .iphone: "iphone"
    case .ipad: "ipad"
    case .android: "smartphone"
    case .tabletaAndroid: "ipad.landscape"
    case .windows: "pc"
    case .mac: "laptopcomputer"
    case .linux: "desktopcomputer"
    case .navegador: "globe"
    case .altavoz: "hifispeaker.fill"
    case .tele: "tv"
    case .consola: "gamecontroller.fill"
    case .coche: "car.fill"
    case .reloj: "applewatch"
    case .otro: "questionmark.circle"
    }
  }
}

/// En Historial: los tres aparatos en los que más suena.
struct DondeSuena: View {
  let aparatos: Aparatos?, periodo: Periodo

  var body: some View {
    if let xs = aparatos {
      NavigationLink(value: Ruta.aparatos(periodo)) {
        VStack(alignment: .leading, spacing: 12) {
          Titulo(texto: "Dónde suena") { Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
          ForEach(xs.usos.prefix(3)) { BarraAparato(uso: $0, xs: xs, destaca: $0.id == xs.usos.first?.id) }
        }
        .enTarjeta().contentShape(.rect)
      }
      .buttonStyle(.plain)
    } else if periodo == .todo {
      // Solo en «Todo»: en una semana o un mes recientes es normal que no se sepa.
      VStack(alignment: .leading, spacing: 12) {
        Titulo("Dónde suena")
        Text("Si es en el iPhone, en el ordenador o en la tele solo lo dice el zip del historial ampliado de Spotify. Súbelo en la web de Escuchas, aunque ya lo hicieras: antes no se guardaba.")
          .font(.subheadline).foregroundStyle(Color.apagado)
        Link(destination: URL(string: "https://escuchas-seven.vercel.app/#historial")!) { Label("Abrir la web", systemImage: "arrow.up.forward.app") }
          .font(.subheadline.weight(.semibold))
      }
      .enTarjeta()
    }
  }
}

private struct BarraAparato: View {
  let uso: Aparatos.Uso, xs: Aparatos, destaca: Bool

  var body: some View {
    let parte = xs.parte(uso), mayor = xs.usos.first.map { xs.parte($0) } ?? 1
    HStack(spacing: 14) {
      Image(systemName: uso.aparato.simbolo).font(.title3).foregroundStyle(destaca ? Color.acento : Color.apagado).frame(width: 30)
      VStack(alignment: .leading, spacing: 5) {
        HStack {
          Text(uso.aparato.nombre).font(.body.weight(.semibold))
          Spacer()
          Text(enTanto(parte)).monospacedDigit().foregroundStyle(Color.apagado)
        }
        Capsule().fill(Color.tinta.opacity(0.12)).frame(height: 10)
          .overlay(alignment: .leading) {
            GeometryReader { g in Capsule().fill(destaca ? Color.acento : Color.tinta.opacity(0.5)).frame(width: max(10, g.size.width * parte / mayor)) }
          }
      }
    }
    .foregroundStyle(Color.tinta).accessibilityElement(children: .combine)
  }
}

/// «62 %», y «<1 %» para lo que no llega.
private func enTanto(_ parte: Double) -> String {
  parte > 0 && parte < 0.01 ? "<1 %" : parte.formatted(.percent.precision(.fractionLength(0)))
}

/// En qué aparatos escuchas, qué suena en cada uno y cómo cambia con los años.
struct AparatosPantalla: View {
  @Environment(Modelo.self) private var modelo
  let periodo: Periodo
  @State private var xs: Aparatos?
  @State private var mirado = false
  @State private var elegido: Aparato?

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas {
        VStack(alignment: .leading, spacing: 30) {
          if let xs, let u = xs.usos.first(where: { $0.aparato == elegido }) ?? xs.usos.first {
            reparto(xs, visto: u)
            detalle(c, u)
            if xs.anios.count > 1 { anioAAnio(xs, u) }
            Text("El aparato solo lo dice el zip de Spotify: lo que has escuchado después de pedirlo no cuenta aquí.").font(.footnote).foregroundStyle(Color.apagado)
          } else if mirado {
            ContentUnavailableView("No se sabe", systemImage: "hifispeaker.and.homepod", description: Text("De este periodo no hay datos de tus aparatos."))
          } else {
            ProgressView("Mirando dónde escuchas…").controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 120)
          }
        }
        .padding(.horizontal, 18).padding(.vertical, 12)
        .task(id: c.todo.ms) {
          let hallados = await c.aparatos(periodo)
          if !Task.isCancelled { (xs, mirado) = (hallados, true) }
        }
      } else {
        SinDatos()
      }
    }
    .fondoEscuchas()
    .navigationTitle("Dónde suena").navigationSubtitle(periodo.nombre).navigationBarTitleDisplayMode(.inline)
    .sensoryFeedback(.selection, trigger: elegido)
  }

  private func reparto(_ xs: Aparatos, visto: Aparatos.Uso) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(xs.usos[0].aparato.nombre).letrero(72).foregroundStyle(Color.tinta).lineLimit(1).minimumScaleFactor(0.4)
      Text("Es donde más escuchas: \(xs.usos[0].ms.minutos.enHoras).").font(.headline).foregroundStyle(Color.tinta).padding(.bottom, 12)
      ForEach(xs.usos) { u in
        Button { withAnimation(.smooth) { elegido = u.aparato } } label: {
          BarraAparato(uso: u, xs: xs, destaca: u.aparato == visto.aparato).padding(.vertical, 7).contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityAddTraits(u.aparato == visto.aparato ? .isSelected : [])
      }
      if xs.usos.count > 1 { Text("Toca uno para ver qué suena en él.").font(.footnote).foregroundStyle(Color.apagado) }
    }
  }

  private func detalle(_ c: Cuentas, _ u: Aparatos.Uso) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Titulo(texto: "\(u.aparato.nombre)") { Text(u.ms.minutos.enHoras).foregroundStyle(Color.apagado) }
      NavigationLink(value: Ruta.artista(u.artista)) { dato("Quien más suena: \(c.historial.artistas[u.artista]).", "music.microphone") }
      NavigationLink(value: Ruta.cancion(u.cancion)) { dato("La canción: \(c.titulo(u.cancion)).", "music.note") }
      Label("Sobre todo, de \(u.hora):00 a \((u.hora + 1) % 24):00.", systemImage: "clock.fill")
      Label(u.primero == u.ultimo ? "Solo el \(nombreDia(u.primero))." : "Del \(nombreDia(u.primero)) al \(nombreDia(u.ultimo)).", systemImage: "calendar")
    }
    .buttonStyle(.plain).foregroundStyle(Color.tinta).enTarjeta()
  }

  private func dato(_ texto: String, _ simbolo: String) -> some View {
    HStack {
      Label(texto, systemImage: simbolo).multilineTextAlignment(.leading)
      Spacer(minLength: 0)
      Image(systemName: "chevron.right").foregroundStyle(.tertiary)
    }
    .contentShape(.rect)
  }

  private func anioAAnio(_ xs: Aparatos, _ u: Aparatos.Uso) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Titulo(texto: "\(u.aparato.nombre), año a año") { EmptyView() }
      Chart(xs.anios, id: \.self) { a in
        let parte = xs.parte(u, en: a)
        BarMark(x: .value("Año", String(a)), y: .value("Parte", parte ?? 0), width: .ratio(0.65))
          .foregroundStyle(Color.acento).cornerRadius(5)
          .annotation(position: .top) { Text(parte.map(enTanto) ?? "—").font(.caption2.weight(.bold)).foregroundStyle(Color.tinta).fixedSize() }
      }
      .chartYAxis(.hidden).chartYScale(domain: 0...1.12)
      .chartXAxis { AxisMarks { v in AxisValueLabel { if let a = v.as(String.self) { Text(xs.anios.count > 7 ? "’\(a.suffix(2))" : a) } } } }
      .frame(height: 170)
      Text("Qué parte de tus minutos de cada año.").font(.footnote).foregroundStyle(Color.apagado)
    }
    .enTarjeta()
  }
}
