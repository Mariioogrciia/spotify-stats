import Nucleo
import SwiftUI

/// La barra de cristal sobre las pestañas.
struct BarraSonando: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.tabViewBottomAccessoryPlacement) private var sitio
  @Environment(\.accessibilityReduceMotion) private var quieto
  @State private var abierta = false

  var body: some View {
    let tema = modelo.sonando?.item, suena = modelo.sonando?.is_playing == true
    Button { abierta = true } label: {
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
    .onChange(of: tema == nil) { _, nada in if nada { abierta = false } }
    .sheet(isPresented: $abierta) { if let tema { SonandoPantalla(tema: tema) } }
  }
}

struct SonandoPantalla: View {
  @Environment(Modelo.self) private var modelo
  let tema: Tema
  @State private var compartiendo: Compartible?

  /// Cuántas veces la has puesto tú, según tu historial.
  private var veces: Int? { modelo.cuentas?.puesto(de: tema)?.veces }

  var body: some View {
    VStack(spacing: 22) {
      Foto(url: tema.portada, lado: 900).aspectRatio(1, contentMode: .fit).clipShape(.rect(cornerRadius: 24, style: .continuous)).shadow(radius: 24, y: 12)
      VStack(spacing: 4) {
        Text(tema.name).cartel()
        Text(tema.autores).font(.title3).foregroundStyle(.secondary)
        if let veces { Text("La has puesto \(veces.formatted()) \(veces == 1 ? "vez" : "veces")").font(.headline).padding(.top, 8) }
      }
      .multilineTextAlignment(.center)
      if let url = tema.enlace {
        HStack {
          Link(destination: url) { Label("Abrir Spotify", systemImage: "arrow.up.forward.app").padding(6).foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          Button { compartiendo = .tema(tema) } label: { Label("Compartir", systemImage: "square.and.arrow.up").labelStyle(.iconOnly).padding(6) }.buttonStyle(.glass)
        }
      }
      Image("Spotify").resizable().scaledToFit().frame(height: 22).accessibilityLabel("Spotify")
    }
    .padding(28)
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
    .presentationDetents([.large])
    .presentationDragIndicator(.visible)
  }
}
