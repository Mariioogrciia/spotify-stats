import Nucleo
import SwiftUI

/// Las fichas de una lista, una al lado de otra.
struct Fichas: Hashable {
  let deArtistas: Bool, xs: [Int]
  /// Cuál se abre, y qué puesto tiene la primera de `xs` en la lista.
  let en: Int, desde: Int
  var primera: Int { xs[en] }

  /// Solo las de alrededor: no hace falta arrastrar una lista de miles. `numero` cuenta desde uno.
  init?(_ lista: [Puesto], en numero: Int?, deArtistas: Bool) {
    guard let numero, lista.count > 1, lista.indices.contains(numero - 1) else { return nil }
    let lo = max(0, numero - 1 - 30), hi = min(lista.count, numero + 30)
    (self.deArtistas, xs, en, desde) = (deArtistas, lista[lo..<hi].map(\.indice), numero - 1 - lo, lo)
  }
}

/// Se pasa de una a otra deslizando, sin volver a la lista.
struct FichasPantalla: View {
  @Environment(Modelo.self) private var modelo
  private let fichas: Fichas
  @State private var visible: Int?
  @State private var compartiendo: Compartible?

  init(_ f: Fichas) {
    fichas = f
    _visible = State(initialValue: f.en)
  }

  private func nombre(_ k: Int) -> String {
    guard let h = modelo.cuentas?.historial else { return "" }
    let i = fichas.xs[k]
    if fichas.deArtistas { return h.artistas.indices.contains(i) ? h.artistas[i] : "" }
    return h.canciones.indices.contains(i) ? h.canciones[i].titulo : ""
  }

  var body: some View {
    let k = visible ?? fichas.en
    GeometryReader { g in
      // Las páginas ocupan toda la pantalla, por debajo de las barras, y cada una se deja su margen.
      let margen = g.safeAreaInsets
      ScrollView(.horizontal) {
        LazyHStack(spacing: 0) {
          ForEach(fichas.xs.indices, id: \.self) { n in
            Group {
              if fichas.deArtistas { ArtistaPantalla(indice: fichas.xs[n], margen: margen) } else { CancionPantalla(indice: fichas.xs[n], margen: margen) }
            }
            .frame(width: g.size.width, height: g.size.height + margen.top + margen.bottom)
          }
        }
        .scrollTargetLayout()
      }
      .scrollTargetBehavior(.paging).scrollPosition(id: $visible).scrollIndicators(.hidden)
      .ignoresSafeArea()
    }
    .fondoEscuchas()
    .navigationTitle(nombre(k)).navigationSubtitle("Nº \(fichas.desde + k + 1)").navigationBarTitleDisplayMode(.inline)
    .toolbar {
      Button("Compartir", systemImage: "square.and.arrow.up") {
        // El índice puede haber cambiado si el historial se ha recalculado: solo se comparte lo que sigue en él.
        guard let h = modelo.cuentas?.historial, fichas.xs[k] < (fichas.deArtistas ? h.artistas.count : h.canciones.count) else { return }
        compartiendo = fichas.deArtistas ? .artista(fichas.xs[k]) : .cancion(fichas.xs[k])
      }
    }
    .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
    .sensoryFeedback(.selection, trigger: visible)
  }
}
