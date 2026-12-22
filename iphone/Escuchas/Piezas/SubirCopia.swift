import SwiftUI

/// Este iPhone tiene escuchas que la nube no: se pueden subir o dejar de guardar.
struct SubirCopia: View {
  let falta: PorSubir
  @Environment(Modelo.self) private var modelo
  @State private var subiendo = false
  @State private var quitando = false
  @State private var fallo: String?

  private var titulo: String {
    if falta.historial { return "Tu historial solo está en este iPhone" }
    return falta.escuchas == 1 ? "Aquí hay 1 escucha que la nube no tiene" : "Aquí hay \(falta.escuchas.formatted()) escuchas que la nube no tiene"
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Label(titulo, systemImage: "icloud.and.arrow.up").font(.headline)
      Text("Súbelo a la nube para verlo también en la web y no perderlo si cambias de iPhone.").font(.subheadline).foregroundStyle(Color.apagado)
      if let fallo { Label(fallo, systemImage: "exclamationmark.triangle").font(.footnote.weight(.semibold)) }
      HStack(spacing: 10) {
        Button {
          Task {
            (subiendo, fallo) = (true, nil)
            do { try await modelo.subirCopia() } catch { fallo = error.localizedDescription }
            subiendo = false
          }
        } label: {
          Text(subiendo ? "Subiendo…" : "Subir a la nube").foregroundStyle(Color.sobreAcento)
        }
        .buttonStyle(.glassProminent)
        Button("No guardarlo", role: .destructive) { quitando = true }.buttonStyle(.glass)
      }
      .disabled(subiendo)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .confirmationDialog("¿Quitar de este iPhone lo que no está en la nube?", isPresented: $quitando, titleVisibility: .visible) {
      Button("Quitarlo", role: .destructive) { Task { await modelo.quitarCopia() } }
    } message: { Text("No se puede deshacer. Si la nube lo ha perdido, esta copia puede ser la única.") }
  }
}
