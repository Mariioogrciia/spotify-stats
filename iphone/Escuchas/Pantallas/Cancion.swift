import Nucleo
import SwiftUI

/// Tu historia con una canción.
struct CancionPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var compartiendo: Compartible?
  @State private var ficha: FichaCancion?
  /// Título y autor con los que se abrió: al recalcular el historial, los índices pueden cambiar.
  @State private var clave: [String]?
  @State private var portada: URL?
  private let alAbrir: Int
  /// Dentro de `FichasPantalla`: el hueco de las barras, y los botones los pone ella.
  private let margen: EdgeInsets?

  init(indice: Int, margen: EdgeInsets? = nil) { (alAbrir, self.margen) = (indice, margen) }

  private func indice(_ c: Cuentas) -> Int? {
    guard let clave else { return c.historial.canciones.indices.contains(alAbrir) ? alAbrir : nil }
    return c.indice(cancion: clave[0], de: clave[1])
  }

  var body: some View {
    if let c = modelo.cuentas, let k = indice(c) {
      let cancion = c.historial.canciones[k]
      ScrollView {
        VStack(alignment: .leading, spacing: 26) {
          FotoCancion(id: cancion.id, lado: 900).aspectRatio(1, contentMode: .fit)
            .clipShape(.rect(cornerRadius: 24, style: .continuous)).shadow(color: .black.opacity(0.3), radius: 18, y: 10)
            .padding(.horizontal, 44)
          VStack(alignment: .leading, spacing: 6) {
            Text(cancion.titulo).cartel().lineLimit(3).minimumScaleFactor(0.6)
            NavigationLink(value: Ruta.artista(cancion.artista)) {
              HStack(spacing: 10) {
                FotoArtista(cuentas: c, indice: cancion.artista).frame(width: 34, height: 34).clipShape(.circle)
                Text(c.autor(k)).font(.title3.weight(.semibold))
                Image(systemName: "chevron.right").font(.footnote.weight(.bold)).foregroundStyle(Color.apagado)
              }
              .frame(minHeight: 44).contentShape(.rect)
            }
            .buttonStyle(.plain)
          }
          .foregroundStyle(Color.tinta)
          if let f = ficha {
            Cifras(xs: [(f.veces.formatted(), f.veces == 1 ? "vez" : "veces"), (f.ms.minutos.enHoras, "sonando"), ("nº \(f.puesto)", "de tus canciones")])
            VStack(alignment: .leading, spacing: 12) {
              Titulo("Tu historia con ella")
              Trayectoria(meses: f.meses, unidad: .veces)
            }
            .enTarjeta()
            VStack(alignment: .leading, spacing: 14) {
              Label("La descubriste el \(f.primera.formatted(date: .long, time: .omitted)).", systemImage: "sparkle.magnifyingglass")
              if f.veces > 1 { Label("La última vez, el \(f.ultima.formatted(date: .long, time: .omitted)).", systemImage: "clock.arrow.circlepath") }
              if f.mejorDia.veces > 1 { Label("Tu día de más enganche: el \(nombreDia(f.mejorDia.dia)), \(f.mejorDia.veces) veces.", systemImage: "repeat") }
            }
            .foregroundStyle(Color.tinta)
            .enTarjeta()
          }
          if let url = cancion.enlace {
            Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app").font(.headline).foregroundStyle(Color.sobreAcento).frame(maxWidth: .infinity).padding(.vertical, 8) }
              .buttonStyle(.glassProminent)
          }
        }
        .padding(.horizontal, 18).padding(.vertical, 24)
        .padding(.top, margen?.top ?? 0).padding(.bottom, margen?.bottom ?? 0)
      }
      .ignoresSafeArea(edges: margen == nil ? [] : .all)
      .fondo(deFoto: Fotos.comun.portadaSabida(cancion.id) ?? portada)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        if margen == nil { Button("Compartir", systemImage: "square.and.arrow.up") { compartiendo = .cancion(k) } }
      }
      .task(id: cancion.id) { portada = await Fotos.comun.portada(cancion.id) }
      .sheet(item: $compartiendo) { CompartirHoja(que: $0) }
      .task(id: c.todo.ms) {
        if clave == nil { clave = [cancion.titulo, c.autor(k)] }
        let f = await c.ficha(cancion: k)
        withAnimation(.smooth) { ficha = f }
      }
    } else {
      ContentUnavailableView("Esta canción ya no está en tu historial", systemImage: "music.note")
    }
  }
}

/// Una ficha abierta desde el Wrapped, con su propia navegación.
struct FichaHoja: View {
  @Environment(\.dismiss) private var cerrar
  @Namespace private var espacio
  let ruta: Ruta

  var body: some View {
    NavigationStack {
      Group {
        switch ruta {
        case .artista(let a): ArtistaPantalla(indice: a)
        case .cancion(let c): CancionPantalla(indice: c)
        default: EmptyView()
        }
      }
      .rutas(espacio)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", systemImage: "xmark") { cerrar() } } }
    }
  }
}
