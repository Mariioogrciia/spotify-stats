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
            capsulas(c)
            ForEach(anios(c.repasos.dropFirst(8)), id: \.self) { a in estante(a, c.repasos.dropFirst(8).filter { $0.anio == a }) }
          }
          .padding(.bottom, 24)
        } else {
          SinDatos()
        }
      }
      .fondoEscuchas()
      .navigationTitle("Tus Wrapped").navigationBarTitleDisplayMode(.inline)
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

  /// Las cápsulas que aún no se han abierto.
  @ViewBuilder private func capsulas(_ c: Cuentas) -> some View {
    let xs = Capsulas.comun.todas.map(\.repaso.dentroDeUnAnio).filter { !c.repasos.contains($0) }.sorted { ($0.anio, $0.clave) < ($1.anio, $1.clave) }
    if let primera = xs.first {
      HStack(spacing: 14) {
        Image(systemName: "hourglass").font(.title2).foregroundStyle(Color.acento)
        VStack(alignment: .leading, spacing: 2) {
          Text(xs.count == 1 ? "Una cápsula cerrada" : "\(xs.count) cápsulas cerradas").font(.headline)
          Text("\(xs.count == 1 ? "Se abre" : "La primera se abre") con tu Wrapped de \(primera.nombre).").font(.subheadline).foregroundStyle(Color.apagado)
        }
        Spacer(minLength: 0)
      }
      .enTarjeta().padding(.horizontal, 18).accessibilityElement(children: .combine)
    }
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
  var anio: Int {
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

/// Cada pieza cae en su sitio girando, una detrás de otra.
struct Entra: ViewModifier {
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
