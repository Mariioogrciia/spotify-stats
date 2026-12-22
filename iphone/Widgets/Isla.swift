import ActivityKit
import SwiftUI
import WidgetKit

/// Tus minutos de hoy subiendo en la Isla Dinámica y en la pantalla de bloqueo.
struct IslaMinutos: Widget {
  private static let destino = URL(string: "com.mariioogrciia.escuchas://ir/inicio")

  var body: some WidgetConfiguration {
    ActivityConfiguration(for: MinutosAtributos.self) { x in
      let p = Paleta.guardada
      HStack(spacing: 16) {
        VStack(alignment: .leading, spacing: 2) {
          Text(x.isStale ? "Hoy, más o menos" : "Hoy llevas").font(.subheadline.weight(.semibold))
          Contador(x.state).letrero(48)
        }
        Spacer(minLength: 0)
        VStack(alignment: .trailing, spacing: 2) {
          Image(systemName: "waveform").font(.title2.weight(.bold))
          if !x.isStale {
            Text(x.state.titulo).font(.subheadline.weight(.semibold))
            Text(x.state.artista).font(.caption)
          }
        }
        .lineLimit(1)
      }
      .foregroundStyle(p.sobreMarca).padding(16)
      .activityBackgroundTint(p.marca).activitySystemActionForegroundColor(p.sobreMarca)
      .widgetURL(Self.destino)
    } dynamicIsland: { x in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label("Escuchas", systemImage: "waveform").font(.headline).foregroundStyle(Color.amarillo)
        }
        DynamicIslandExpandedRegion(.trailing) { Text(x.isStale ? "más o menos" : "hoy").font(.subheadline).foregroundStyle(.secondary) }
        DynamicIslandExpandedRegion(.bottom) {
          HStack(alignment: .lastTextBaseline) {
            Contador(x.state).letrero(44)
            Spacer(minLength: 12)
            if !x.isStale { Text("\(x.state.titulo) · \(x.state.artista)").font(.subheadline).lineLimit(2).multilineTextAlignment(.trailing) }
          }
        }
      } compactLeading: {
        Image(systemName: "waveform").foregroundStyle(Color.amarillo)
      } compactTrailing: {
        Contador(x.state).font(.caption.weight(.bold)).frame(maxWidth: 58)
      } minimal: {
        Image(systemName: "waveform").foregroundStyle(Color.amarillo)
      }
      .widgetURL(Self.destino).keylineTint(.amarillo)
    }
  }
}

/// Cuenta sola, sin que la app tenga que despertarse, y se para al llegar a `fin`.
private struct Contador: View {
  let x: MinutosAtributos.ContentState
  init(_ x: MinutosAtributos.ContentState) { self.x = x }

  var body: some View {
    Text(timerInterval: x.cero...max(x.cero, x.fin), countsDown: false, showsHours: true).monospacedDigit().multilineTextAlignment(.leading)
  }
}
