import AppIntents
import Nucleo
import SwiftUI
import WidgetKit

@main
struct EscuchasWidgets: WidgetBundle {
  var body: some Widget {
    MinutosWidget()
    UltimasWidget()
    CalendarioWidget()
    WrappedControl()
    IslaMinutos()
  }
}

struct Momentanea: TimelineEntry { let date: Date, datos: Instantanea? }

struct Proveedor: TimelineProvider {
  func placeholder(in context: Context) -> Momentanea { .init(date: .now, datos: .ejemplo) }

  func getSnapshot(in context: Context, completion: @escaping (Momentanea) -> Void) {
    completion(.init(date: .now, datos: Instantanea.leer() ?? (context.isPreview ? .ejemplo : nil)))
  }

  /// La app avisa cuando hay datos nuevos, también desde el segundo plano; aquí solo hace falta otra entrada a medianoche, con el día a cero.
  func getTimeline(in context: Context, completion: @escaping (Timeline<Momentanea>) -> Void) {
    let manana = Calendar.current.startOfDay(for: .now + 86_400 + 7200)
    completion(
      Timeline(
        entries: [.init(date: .now, datos: Instantanea.leer()), .init(date: manana, datos: Instantanea.leer(hoy: Reloj.hoy(manana)))],
        policy: .atEnd))
  }
}

struct MinutosWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "minutos", provider: Proveedor()) { MinutosVista(datos: $0.datos) }
      .configurationDisplayName("Tu música")
      .description("Tus minutos de hoy, la semana y la racha.")
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

private struct MinutosVista: View {
  @Environment(\.widgetFamily) private var familia
  /// Se lee cada vez: la app puede haberla cambiado desde otro proceso.
  private var paleta: Paleta { .guardada }
  let datos: Instantanea?

  var body: some View {
    Group {
      if let datos { contenido(datos) } else { Text("Abre Escuchas para empezar").font(.caption).multilineTextAlignment(.center) }
    }
    .containerBackground(paleta.marca, for: .widget)
    .widgetURL(URL(string: "com.mariioogrciia.escuchas://ir/inicio"))
  }

  @ViewBuilder private func contenido(_ x: Instantanea) -> some View {
    switch familia {
    case .accessoryInline:
      Label("\(x.hoy) min · racha de \(x.racha.dias)", systemImage: "waveform")
    case .accessoryCircular:
      Gauge(value: Double(x.hoy), in: 0...Double(max(1, x.hoy, x.ultimos.max() ?? 1))) { Text("min") } currentValueLabel: { Text(x.hoy, format: .number) }
        .gaugeStyle(.accessoryCircular)
        .accessibilityLabel("\(x.hoy) minutos hoy")
    case .accessoryRectangular:
      VStack(alignment: .leading) {
        Label("\(x.hoy) min hoy", systemImage: "waveform").font(.headline).widgetAccentable()
        Text("Racha: \(x.racha.dias) \(x.racha.dias == 1 ? "día" : "días")")
        if let a = x.artista { Text(a).foregroundStyle(.secondary) }
      }
      .lineLimit(1)
    case .systemMedium:
      HStack(alignment: .bottom, spacing: 18) {
        hoy(x)
        VStack(alignment: .leading, spacing: 8) {
          barras(x.ultimos)
          Text([x.artista, "\(x.semana.enHoras) esta semana"].compactMap(\.self).joined(separator: " · ")).font(.caption.weight(.semibold)).lineLimit(2)
        }
      }
      .foregroundStyle(paleta.sobreMarca)
    default:
      hoy(x).foregroundStyle(paleta.sobreMarca)
    }
  }

  private func hoy(_ x: Instantanea) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Label("\(x.racha.dias)", systemImage: x.racha.hoy ? "flame.fill" : "flame").font(.headline).accessibilityLabel("Racha de \(x.racha.dias) días")
      Spacer(minLength: 0)
      Text(x.hoy, format: .number).letrero(64).lineLimit(1).minimumScaleFactor(0.5)
        .contentTransition(.numericText(value: Double(x.hoy))).widgetAccentable()
      Text(x.hoy == 1 ? "minuto hoy" : "minutos hoy").font(.caption.weight(.semibold))
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func barras(_ xs: [Int]) -> some View {
    let maximo = Double(max(1, xs.max() ?? 1))
    return GeometryReader { g in
      HStack(alignment: .bottom, spacing: 5) {
        ForEach(Array(xs.enumerated()), id: \.offset) { i, v in
          RoundedRectangle(cornerRadius: 4).opacity(i == xs.count - 1 ? 1 : 0.35).frame(height: max(4, g.size.height * Double(v) / maximo))
        }
      }
      .frame(maxHeight: .infinity, alignment: .bottom)
    }
    .accessibilityHidden(true)
  }
}

/// El botón del Centro de control, la pantalla de bloqueo y el botón de acción.
struct WrappedControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "wrapped") {
      ControlWidgetButton(action: AbrirPantalla(.wrapped)) { Label("Mi Wrapped", systemImage: "sparkles") }
    }
    .displayName("Mi Wrapped")
    .description("Abre tu Wrapped de Escuchas.")
  }
}
