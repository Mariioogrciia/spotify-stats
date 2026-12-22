import Nucleo
import SwiftUI
import WidgetKit

struct Expuesta: TimelineEntry { let date: Date, datos: Escaparate? }

struct ProveedorPortadas: TimelineProvider {
  func placeholder(in context: Context) -> Expuesta { .init(date: .now, datos: .ejemplo) }

  func getSnapshot(in context: Context, completion: @escaping (Expuesta) -> Void) {
    completion(.init(date: .now, datos: Escaparate.leer() ?? (context.isPreview ? .ejemplo : nil)))
  }

  /// La app avisa cuando hay algo nuevo; a medianoche cambia el día señalado.
  func getTimeline(in context: Context, completion: @escaping (Timeline<Expuesta>) -> Void) {
    let manana = Calendar.current.startOfDay(for: .now + 86_400 + 7200), datos = Escaparate.leer()
    completion(Timeline(entries: [.init(date: .now, datos: datos), .init(date: manana, datos: datos)], policy: .atEnd))
  }
}

extension Escaparate {
  static var ejemplo: Escaparate {
    let hoy = Reloj.hoy(), dias = Periodo.unMes(hoy.claveMes).dias(hoy: hoy) ?? hoy.dia...hoy.dia
    let xs = [("DESPECHÁ", "ROSALÍA"), ("Columbia", "Quevedo"), ("505", "Arctic Monkeys"), ("Las Babys", "Aitana"), ("Jóga", "Björk")]
    return Escaparate(
      mes: hoy.claveMes, ultimas: xs.enumerated().map { .init(titulo: $1.0, artista: $1.1, cuando: .now - Double($0) * 240) },
      dias: dias.filter { $0 <= hoy.dia && $0 % 4 != 0 }.map { .init(dia: $0) })
  }
}

/// La portada guardada o, si no hay, el hueco con una nota.
private struct Portada: View {
  let nombre: String?, radio: CGFloat

  var body: some View {
    let paleta = Paleta.guardada
    paleta.sobreMarca.opacity(0.18)
      .overlay {
        if let d = Escaparate.imagen(nombre), let foto = UIImage(data: d) {
          Image(uiImage: foto).resizable().widgetAccentedRenderingMode(.fullColor).scaledToFill()
        } else { Image(systemName: "music.note").font(.caption).opacity(0.5) }
      }
      .clipShape(.rect(cornerRadius: radio, style: .continuous))
      .accessibilityHidden(true)
  }
}

private struct SinAbrir: View {
  var body: some View { Text("Abre Escuchas para empezar").font(.caption).multilineTextAlignment(.center) }
}

// MARK: Últimas escuchas

struct UltimasWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ultimas", provider: ProveedorPortadas()) { UltimasVista(datos: $0.datos) }
      .configurationDisplayName("Últimas escuchas")
      .description("Lo último que has puesto, con sus portadas.")
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

private struct UltimasVista: View {
  @Environment(\.widgetFamily) private var familia
  let datos: Escaparate?

  var body: some View {
    let paleta = Paleta.guardada
    Group {
      if let xs = datos?.ultimas, let primera = xs.first {
        switch familia {
        case .systemSmall: una(primera)
        case .systemMedium: tira(xs)
        default: lista(xs)
        }
      } else { SinAbrir() }
    }
    .foregroundStyle(paleta.sobreMarca)
    .containerBackground(paleta.marca, for: .widget)
    .widgetURL(URL(string: "com.mariioogrciia.escuchas://ir/inicio"))
  }

  private func una(_ x: Escaparate.Escucha) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Portada(nombre: x.portada, radio: 10).aspectRatio(1, contentMode: .fit)
      Spacer(minLength: 0)
      Text(x.titulo).font(.subheadline.weight(.heavy)).lineLimit(1)
      Text(x.artista).font(.caption).lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
  }

  private func tira(_ xs: [Escaparate.Escucha]) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("Lo último").font(.headline.weight(.heavy)).widgetAccentable()
      HStack(alignment: .top, spacing: 10) {
        ForEach(xs.prefix(4), id: \.self) { x in
          VStack(alignment: .leading, spacing: 3) {
            Portada(nombre: x.portada, radio: 9).aspectRatio(1, contentMode: .fit)
            Text(x.titulo).font(.caption2.weight(.bold)).lineLimit(1)
            Text(x.artista).font(.caption2).lineLimit(1)
          }
          .frame(maxWidth: .infinity).accessibilityElement(children: .combine)
        }
      }
    }
  }

  private func lista(_ xs: [Escaparate.Escucha]) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Lo último").font(.title2.weight(.heavy)).widgetAccentable()
      ForEach(xs, id: \.self) { x in
        HStack(spacing: 12) {
          Portada(nombre: x.portada, radio: 9).aspectRatio(1, contentMode: .fit)
          VStack(alignment: .leading, spacing: 1) {
            Text(x.titulo).font(.subheadline.weight(.bold))
            Text(x.artista).font(.caption)
          }
          Spacer(minLength: 0)
          Text(x.cuando, format: .dateTime.hour().minute()).font(.caption).monospacedDigit()
        }
        .lineLimit(1).accessibilityElement(children: .combine)
      }
    }
  }
}

// MARK: Calendario

struct CalendarioWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "calendario", provider: ProveedorPortadas()) { CalendarioVista(datos: $0.datos, cuando: $0.date) }
      .configurationDisplayName("Calendario")
      .description("Este mes, con la portada de lo que más sonó cada día.")
      .supportedFamilies([.systemLarge])
  }
}

private struct CalendarioVista: View {
  let datos: Escaparate?, cuando: Date

  var body: some View {
    let paleta = Paleta.guardada
    Group {
      if let datos { mes(datos, hoy: Reloj.hoy(cuando), paleta) } else { SinAbrir() }
    }
    .foregroundStyle(paleta.sobreMarca)
    .containerBackground(paleta.marca, for: .widget)
    .widgetURL(URL(string: "com.mariioogrciia.escuchas://ir/historial"))
  }

  /// Si ha cambiado el mes y la app no se ha abierto, sale el mes nuevo, vacío.
  private func mes(_ x: Escaparate, hoy: Momento, _ paleta: Paleta) -> some View {
    let dias = Periodo.unMes(hoy.claveMes).dias(hoy: hoy) ?? hoy.dia...hoy.dia, hueco = (dias.lowerBound + 3) % 7
    let sonado = Dictionary(x.dias.map { ($0.dia, $0) }) { a, _ in a }, semanas = (hueco + dias.count + 6) / 7
    return VStack(alignment: .leading, spacing: 8) {
      Text(cuando, format: .dateTime.month(.wide)).font(.title2.weight(.heavy)).textCase(.uppercase).widgetAccentable()
      Grid(horizontalSpacing: 4, verticalSpacing: 4) {
        ForEach(0..<semanas, id: \.self) { s in
          GridRow {
            ForEach(0..<7, id: \.self) { d in casilla(dias.lowerBound + s * 7 + d - hueco, dias, sonado, hoy, paleta) }
          }
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Calendario: música en \(sonado.keys.count(where: dias.contains)) días de este mes")
  }

  @ViewBuilder private func casilla(_ dia: Int, _ dias: ClosedRange<Int>, _ sonado: [Int: Escaparate.Dia], _ hoy: Momento, _ paleta: Paleta) -> some View {
    if dias.contains(dia) {
      let x = sonado[dia], numero = dia - dias.lowerBound + 1
      Group {
        if let x { Portada(nombre: x.portada, radio: 6) } else { RoundedRectangle(cornerRadius: 6, style: .continuous).fill(paleta.sobreMarca.opacity(0.08)) }
      }
      .overlay(alignment: x == nil ? .center : .topLeading) {
        Text(numero, format: .number).font(.caption2.weight(.heavy)).foregroundStyle(x?.portada == nil ? paleta.sobreMarca : .white)
          .shadow(color: x?.portada == nil ? .clear : .black, radius: 1.5).padding(3)
      }
      .overlay { if dia == hoy.dia { RoundedRectangle(cornerRadius: 6, style: .continuous).strokeBorder(paleta.acento, lineWidth: 2.5) } }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else {
      Color.clear.frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}
