import Charts
import Nucleo
import SwiftUI

extension View {
  /// Con un toque se elige la barra y se queda elegida: lo del sistema pide mantener pulsado y se borra al soltar.
  func barrasConUnToque() -> some View {
    chartGesture { grafico in SpatialTapGesture().onEnded { grafico.selectXValue(at: $0.location.x) } }
  }
}

/// Una barra por mes, con los años escritos debajo. Al tocar una se ve qué mes es.
struct Trayectoria: View {
  enum Unidad { case tiempo, veces, canciones }
  let meses: [MesContigo], unidad: Unidad
  @State private var dedo: Date?

  private static let calendario = Calendar(identifier: .gregorian)

  private func fecha(_ clave: Int) -> Date {
    Self.calendario.date(from: DateComponents(year: clave / 12, month: clave % 12 + 1, day: 1)) ?? .now
  }

  private func valor(_ m: MesContigo) -> Double { unidad == .tiempo ? Double(m.ms) / (enHoras ? 3_600_000 : 60_000) : Double(m.veces) }
  private var enHoras: Bool { (meses.map(\.ms).max() ?? 0) >= 7_200_000 }

  private func cuanto(_ m: MesContigo) -> String {
    switch unidad {
    case .tiempo: m.ms.minutos.enHoras
    case .veces: "\(m.veces.formatted()) \(m.veces == 1 ? "vez" : "veces")"
    case .canciones: "\(m.veces.formatted()) \(m.veces == 1 ? "canción" : "canciones")"
    }
  }

  private var tocado: MesContigo? {
    guard let dedo else { return nil }
    let c = Self.calendario.dateComponents([.year, .month], from: dedo), k = (c.year ?? 0) * 12 + (c.month ?? 1) - 1
    // Con muchos meses las barras son finas: vale la más cercana.
    return meses.min { abs($0.clave - k) < abs($1.clave - k) }
  }

  /// Para afinar cuando las barras son muy finas.
  private func paso(_ n: Int, desde clave: Int) -> some View {
    let k = (meses.firstIndex { $0.clave == clave } ?? 0) + n, hay = meses.indices.contains(k)
    return Button {
      withAnimation(.smooth) { dedo = fecha(meses[k].clave) }
    } label: {
      Image(systemName: n < 0 ? "chevron.left" : "chevron.right").font(.headline).foregroundStyle(Color.acento)
        .frame(width: 44, height: 44).contentShape(.rect)
    }
    .buttonStyle(.plain).disabled(!hay).opacity(hay ? 1 : 0.3)
    .accessibilityLabel(n < 0 ? "Mes anterior" : "Mes siguiente")
  }

  var body: some View {
    let mejor = meses.max { valor($0) < valor($1) }, visto = tocado ?? mejor
    VStack(alignment: .leading, spacing: 10) {
      if let visto {
        HStack(spacing: 0) {
          VStack(alignment: .leading, spacing: 0) {
            Text(tocado == nil ? "El mejor mes: \(nombreMes(visto.clave))" : nombreMes(visto.clave)).font(.subheadline).foregroundStyle(Color.apagado)
            Text(cuanto(visto)).cartel(.title2).foregroundStyle(Color.acento).contentTransition(.numericText())
          }
          .accessibilityElement(children: .combine)
          if meses.count > 14 {
            Spacer()
            paso(-1, desde: visto.clave)
            paso(1, desde: visto.clave)
          }
        }
      }
      Chart(meses) { m in
        BarMark(x: .value("Mes", fecha(m.clave), unit: .month), y: .value("Cuánto", valor(m)))
          .foregroundStyle(m.clave == visto?.clave ? Color.acento : Color.tinta.opacity(0.32))
          .cornerRadius(meses.count > 40 ? 1 : 3)
          .accessibilityLabel(nombreMes(m.clave)).accessibilityValue(cuanto(m))
      }
      .chartXSelection(value: $dedo).barrasConUnToque()
      .chartXAxis { eje }
      .chartYAxis {
        AxisMarks(values: .automatic(desiredCount: 3)) { v in
          AxisGridLine()
          AxisValueLabel { if let n = v.as(Double.self) { Text(unidad == .tiempo ? "\(n.formatted()) \(enHoras ? "h" : "min")" : n.formatted()) } }
        }
      }
      .frame(height: 170)
      Text(meses.count > 14 ? "Cada barra es un mes; debajo, el año." : "Cada barra es un mes.").font(.caption).foregroundStyle(Color.apagado)
    }
    .sensoryFeedback(.selection, trigger: tocado?.clave)
  }

  @AxisContentBuilder private var eje: some AxisContent {
    if meses.count > 14 {
      // Una raya al empezar cada año y el año escrito en su hueco.
      AxisMarks(values: .stride(by: .year, count: meses.count > 100 ? 2 : 1)) { v in
        AxisGridLine()
        AxisTick()
        AxisValueLabel(anchor: .topLeading) {
          if let d = v.as(Date.self) { Text(String(Self.calendario.component(.year, from: d))) }
        }
      }
    } else {
      AxisMarks(values: .stride(by: .month, count: meses.count > 7 ? 2 : 1)) { v in
        AxisValueLabel(centered: true) {
          if let d = v.as(Date.self) {
            VStack(spacing: 0) {
              Text(d.formatted(.dateTime.month(.abbreviated)))
              // El año, en el primero y en cada enero.
              if v.index == 0 || Self.calendario.component(.month, from: d) == 1 { Text(String(Self.calendario.component(.year, from: d))).bold() }
            }
          }
        }
      }
    }
  }
}

/// Tres cifras seguidas en una tarjeta.
struct Cifras: View {
  let xs: [(valor: String, nombre: String)]

  var body: some View {
    HStack {
      ForEach(xs, id: \.nombre) { x in
        VStack(spacing: 2) {
          Text(x.valor).cartel(.title2).foregroundStyle(Color.tinta).minimumScaleFactor(0.6).lineLimit(1)
          Text(x.nombre).font(.caption).foregroundStyle(Color.apagado).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity).accessibilityElement(children: .combine)
      }
    }
    .enTarjeta()
  }
}
