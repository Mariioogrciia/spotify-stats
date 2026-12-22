import Nucleo
import SwiftUI

/// La barra de cristal sobre las pestañas.
struct BarraSonando: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.tabViewBottomAccessoryPlacement) private var sitio
  @Environment(\.accessibilityReduceMotion) private var quieto
  let abrir: () -> Void

  var body: some View {
    let tema = modelo.sonando?.item, suena = modelo.sonando?.is_playing == true
    Button(action: abrir) {
      HStack(spacing: 12) {
        if let tema {
          Foto(url: tema.portada).frame(width: 32, height: 32).clipShape(.rect(cornerRadius: 7))
          VStack(alignment: .leading, spacing: 0) {
            Text(tema.name).font(.subheadline.weight(.semibold)).contentTransition(.opacity)
            if sitio != .inline { Text(tema.autores).font(.caption).foregroundStyle(.secondary) }
          }
          Spacer(minLength: 0)
          Image(systemName: suena ? "waveform" : "pause.fill")
            .symbolEffect(.variableColor.iterative, isActive: suena && !quieto)
            .foregroundStyle(Color.acento)
        } else {
          Image(systemName: "music.note").foregroundStyle(.secondary)
          Text("Nada sonando").font(.subheadline).foregroundStyle(.secondary)
          Spacer(minLength: 0)
        }
      }
      .lineLimit(1)
      .padding(.horizontal, 14)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .disabled(tema == nil)
    .animation(.smooth, value: tema)
  }
}

/// Lo que suena, a toda pantalla, con tu historia con ello.
struct SonandoPantalla: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.dismiss) private var cerrar
  @Namespace private var espacio
  @State private var compartiendo: Compartible?
  @State private var ficha: FichaCancion?

  var body: some View {
    let tema = modelo.sonando?.item
    NavigationStack {
      ScrollView {
        if let tema { contenido(tema) } else { ContentUnavailableView("Nada sonando", systemImage: "music.note").padding(.top, 120) }
      }
      .fondo(deFoto: tema?.portada)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cerrar", systemImage: "chevron.down") { cerrar() } }
        if let tema {
          ToolbarItem(placement: .topBarTrailing) { Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .tema(tema) } }
        }
      }
      .rutas(espacio)
      .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
      .task(id: tema?.id) { await mirar(tema) }
    }
  }

  private func mirar(_ tema: Tema?) async {
    guard let c = modelo.cuentas, let tema, let k = c.indice(de: tema) else { ficha = nil; return }
    let f = await c.ficha(cancion: k)
    if !Task.isCancelled { withAnimation(.smooth) { ficha = f } }
  }

  private func contenido(_ tema: Tema) -> some View {
    let c = modelo.cuentas, k = c?.indice(de: tema), suena = modelo.sonando?.is_playing == true
    return VStack(spacing: 24) {
      Foto(url: tema.portada, lado: 900).aspectRatio(1, contentMode: .fit)
        .clipShape(.rect(cornerRadius: 24, style: .continuous)).shadow(color: .black.opacity(0.35), radius: 24, y: 12)
        // En pausa se encoge un poco, como en Música.
        .scaleEffect(suena ? 1 : 0.88).animation(.spring(duration: 0.5, bounce: 0.3), value: suena)
      VStack(spacing: 4) {
        Text(tema.name).cartel().lineLimit(3).minimumScaleFactor(0.6)
        if let c, let a = c.indice(artista: tema.artists?.first?.name ?? "") {
          NavigationLink(value: Ruta.artista(a)) {
            HStack(spacing: 6) {
              Text(tema.autores)
              Image(systemName: "chevron.right").font(.footnote.weight(.bold))
            }
            .font(.title3.weight(.semibold)).frame(minHeight: 44).contentShape(.rect)
          }
          .buttonStyle(.plain)
        } else {
          Text(tema.autores).font(.title3)
        }
      }
      .multilineTextAlignment(.center).foregroundStyle(Color.tinta)
      TimelineView(.periodic(from: .now, by: 1)) { t in avance(tema, t.date) }
      if let f = ficha, let k {
        Cifras(xs: [(f.veces.formatted(), f.veces == 1 ? "vez" : "veces"), (f.ms.minutos.enHoras, "sonando"), ("nº \(f.puesto)", "de tus canciones")])
        VStack(alignment: .leading, spacing: 14) {
          Label("La descubriste el \(f.primera.formatted(date: .long, time: .omitted)).", systemImage: "sparkle.magnifyingglass")
          if f.mejorDia.veces > 1 { Label("Tu día de más enganche: el \(nombreDia(f.mejorDia.dia)), \(f.mejorDia.veces) veces.", systemImage: "repeat") }
        }
        .foregroundStyle(Color.tinta).enTarjeta()
        Enlace(titulo: "Tu historia con ella", detalle: "Mes a mes, desde el principio", simbolo: "chart.bar.fill", ruta: .cancion(k))
      } else if c != nil, k == nil {
        Text("Es la primera vez que la pones.").font(.headline).foregroundStyle(Color.tinta).enTarjeta()
      }
      if let url = tema.enlace {
        Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app").font(.headline).foregroundStyle(Color.sobreAcento).frame(maxWidth: .infinity).padding(.vertical, 8) }
          .buttonStyle(.glassProminent)
      }
      Creditos()
    }
    .padding(.horizontal, 28).padding(.vertical, 12)
  }

  /// Por dónde va. Spotify lo dice cada pocos segundos; entre medias corre solo.
  private func avance(_ tema: Tema, _ ahora: Date) -> some View {
    let s = modelo.sonando, corre = s?.is_playing == true ? max(0, ahora.timeIntervalSince(modelo.sonandoDe)) : 0
    let dura = Double(max(1, tema.duration_ms)) / 1000, va = min(dura, Double(s?.progress_ms ?? 0) / 1000 + corre)
    return VStack(spacing: 6) {
      ProgressView(value: va, total: dura).tint(.acento).animation(.linear(duration: 1), value: va)
      HStack {
        Text(Duration.seconds(va), format: .time(pattern: .minuteSecond))
        Spacer()
        Text(Duration.seconds(dura), format: .time(pattern: .minuteSecond))
      }
      .font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(Color.tinta.opacity(0.8))
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Va por \(Int(va) / 60) minutos y \(Int(va) % 60) segundos")
  }
}
