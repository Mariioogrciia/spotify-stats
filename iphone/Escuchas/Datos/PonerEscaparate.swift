import Nucleo
import UIKit
import WidgetKit

/// Prepara los widgets con portadas. Se hace después de las cuentas y sin prisa: hay que descargar las que falten.
@MainActor
enum PonerEscaparate {
  private static var ultima: Task<Void, Never>?

  static func programar(_ c: Cuentas) {
    ultima?.cancel()
    ultima = Task { await hacer(c) }
  }

  static func parar() { ultima?.cancel() }

  private static func hacer(_ c: Cuentas) async {
    let h = c.historial, mes = c.hoy.claveMes
    var x = Escaparate(
      mes: mes,
      ultimas: h.ultimas(5).map { .init(titulo: c.titulo($0.cancion), artista: c.autor($0.cancion), cuando: $0.acaba) }, dias: [])
    for (k, p) in h.ultimas(5).enumerated() {
      x.ultimas[k].portada = await portada(h.canciones[p.cancion].id)
      if Task.isCancelled { return }
    }
    for d in h.calendario(mes).values.sorted(by: { $0.dia < $1.dia }) {
      x.dias.append(.init(dia: d.dia, portada: await portada(h.canciones[d.cancion].id)))
      if Task.isCancelled { return }
    }
    guard x != Escaparate.leer() else { return }
    x.guardar()
    WidgetCenter.shared.reloadTimelines(ofKind: "ultimas")
    WidgetCenter.shared.reloadTimelines(ofKind: "calendario")
  }

  private static func portada(_ id: String) async -> String? {
    guard id.count == 22 else { return nil }
    let nombre = "\(id).jpg"
    if Escaparate.hay(nombre) { return nombre }
    guard let foto = await Imagenes.traer(await Fotos.comun.portada(id), lado: 150)?.jpegData(compressionQuality: 0.8), !Task.isCancelled else { return nil }
    Escaparate.poner(foto, nombre)
    return nombre
  }
}
