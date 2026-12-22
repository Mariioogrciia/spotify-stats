import ActivityKit
import BackgroundTasks
import Foundation

/// La actividad en directo. Sin un servidor que avise, la app solo la cambia abierta o cuando el iPhone la despierta:
/// por eso el reloj cuenta solo, hasta donde llegue la cola de Spotify y como mucho media hora.
enum Isla {
  static let clave = "isla"
  static var activada: Bool { UserDefaults.standard.object(forKey: clave) as? Bool ?? true }

  @concurrent static func poner(titulo: String, artista: String, hoy: Double, queda: Double, cola: Double) async {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let ahora = Date.now, finCancion = ahora + queda
    let nuevo = MinutosAtributos.ContentState(titulo: titulo, artista: artista, cero: ahora - hoy, fin: finCancion + min(cola, 1800))
    // Al acabar esta canción ya no se sabe si sigue sonando: desde ahí se enseña como aproximado.
    let contenido = ActivityContent(state: nuevo, staleDate: finCancion + 5)
    let puestas = Activity<MinutosAtributos>.activities
    guard let a = puestas.first else {
      _ = try? Activity.request(attributes: MinutosAtributos(), content: contenido)
      return
    }
    let antes = a.content.state
    // Un par de segundos de diferencia no merecen gastar una actualización.
    if antes.titulo == titulo, abs(antes.cero.timeIntervalSince(nuevo.cero)) < 3, abs(antes.fin.timeIntervalSince(nuevo.fin)) < 3 { return }
    await a.update(contenido)
  }

  @concurrent static func quitar() async {
    for a in Activity<MinutosAtributos>.activities { await a.end(nil, dismissalPolicy: .immediate) }
  }
}

/// Pide al iPhone que despierte la app de vez en cuando, para que los widgets y los avisos no se queden viejos.
enum Refresco {
  static let id = "com.mariioogrciia.escuchas.refresco"

  static func pedir() {
    let p = BGAppRefreshTaskRequest(identifier: id)
    p.earliestBeginDate = .now + 30 * 60
    try? BGTaskScheduler.shared.submit(p)
  }
}
