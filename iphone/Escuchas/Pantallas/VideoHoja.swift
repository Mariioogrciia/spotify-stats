import AVKit
import Nucleo
import SwiftUI

/// Monta el vídeo, lo enseña en bucle y lo comparte.
struct VideoHoja: View {
  @Environment(\.dismiss) private var cerrar
  @Environment(\.scenePhase) private var fase
  let repaso: Repaso, datos: DatosRepaso

  @State private var avance = 0.0
  @State private var url: URL?
  @State private var reproductor = AVQueuePlayer()
  @State private var bucle: AVPlayerLooper?
  @State private var falla = false
  @State private var intento = 0

  var body: some View {
    NavigationStack {
      VStack(spacing: 20) {
        Group {
          if let url {
            VideoPlayer(player: reproductor).aspectRatio(9 / 16, contentMode: .fit).clipShape(.rect(cornerRadius: 22, style: .continuous))
              .shadow(color: .black.opacity(0.25), radius: 18, y: 10).accessibilityLabel("Vídeo de tu Wrapped de \(repaso.nombre)")
              .frame(maxHeight: .infinity)
            Text("Va sin música: al subirlo a una historia, ponle la tuya.").font(.footnote).foregroundStyle(Color.apagado)
            ShareLink(item: url) {
              Label("Compartir vídeo", systemImage: "square.and.arrow.up").font(.headline).foregroundStyle(Color.sobreAcento).frame(maxWidth: .infinity).padding(.vertical, 8)
            }
            .buttonStyle(.glassProminent).tint(.acento)
          } else if falla {
            ContentUnavailableView {
              Label("No se ha podido montar", systemImage: "film")
            } description: {
              Text("Deja Escuchas abierta mientras se hace.")
            } actions: {
              Button("Reintentar") { intento += 1 }.buttonStyle(.glass)
            }
          } else {
            VStack(spacing: 14) {
              ProgressView(value: avance).tint(.acento).frame(maxWidth: 240)
              Text(avance == 0 ? "Buscando fotos…" : "Montando tu vídeo: \(avance.formatted(.percent.precision(.fractionLength(0))))").font(.headline).monospacedDigit()
              Text("Deja Escuchas abierta.").font(.subheadline).foregroundStyle(Color.apagado)
            }
            .frame(maxHeight: .infinity)
          }
        }
      }
      .foregroundStyle(Color.tinta).padding(.horizontal, 24).padding(.bottom, 16).frame(maxWidth: .infinity)
      .fondoEscuchas()
      .navigationTitle("Tu vídeo").navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", systemImage: "xmark") { cerrar() } } }
    }
    .preferredColorScheme(Colores.comun.paleta.esquema)
    .task(id: intento) { await montar() }
    .onChange(of: fase) { if fase == .active, url != nil { reproductor.play() } }
    .onDisappear {
      reproductor.pause()
      if let url { try? FileManager.default.removeItem(at: url) }
    }
  }

  private func montar() async {
    guard url == nil else { return }
    (falla, avance) = (false, 0)
    do {
      let hecho = try await Video.escribir(await Video.tomas(repaso, datos)) { avance = $0 }
      guard !Task.isCancelled else { return }
      reproductor.isMuted = true
      bucle = AVPlayerLooper(player: reproductor, templateItem: AVPlayerItem(url: hecho))
      withAnimation(.smooth) { url = hecho }
      reproductor.play()
    } catch is CancellationError {
    } catch { falla = true }
  }
}
