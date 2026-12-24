import Nucleo
import SwiftUI
import UserNotifications

/// Los avisos, que pone el propio iPhone: no sale nada a ningún servidor.
@MainActor
enum Avisos {
  enum Tipo: String, CaseIterable, Identifiable {
    case racha, wrapped, semana
    var id: Self { self }
    var clave: String { "aviso-\(rawValue)" }

    var titulo: String {
      switch self {
      case .racha: "Mi racha, a las nueve de la noche"
      case .wrapped: "Mi Wrapped, el día que sale"
      case .semana: "Mi semana, los domingos"
      }
    }
  }

  nonisolated static func puesto(_ t: Tipo) -> Bool { UserDefaults.standard.bool(forKey: t.clave) }

  /// Lo enciende o lo apaga. Devuelve `false` si el iPhone no deja mandar avisos.
  static func poner(_ t: Tipo, _ si: Bool, _ c: Cuentas?) async -> Bool {
    if si {
      let deja = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
      guard deja else { return false }
    }
    UserDefaults.standard.set(si, forKey: t.clave)
    if let c { programar(c) }
    return true
  }

  static func quitar() { UNUserNotificationCenter.current().removeAllPendingNotificationRequests() }

  /// Se rehace entero cada vez que hay cuentas nuevas.
  static func programar(_ c: Cuentas) {
    guard !Demo.activa else { return }
    quitar()
    let cal = Calendar.current, ahora = Date.now
    if puesto(.racha), c.racha.dias >= 3 {
      // Si hoy ya ha sonado algo, el que hace falta es el de mañana.
      let dia = c.racha.hoy ? ahora + 86_400 : ahora
      if let hora = cal.date(bySettingHour: 21, minute: 0, second: 0, of: dia), hora > ahora {
        mandar("racha", "Tu racha de \(c.racha.dias) días", "Si hoy aún no ha sonado nada, con una canción basta para salvarla.", .inicio, cal.dateComponents([.year, .month, .day, .hour, .minute], from: hora), repite: false)
      }
    }
    if puesto(.wrapped) {
      let k = c.hoy.claveMes, siguiente = k + 1
      let texto = k % 12 == Repaso.mesDelAnual - 1 ? "Ya puedes abrir el de \(soloMes(k)) y el de todo \(k / 12)." : "Ya puedes abrir el de \(soloMes(k))."
      let capsula = Capsulas.comun.de(.mes(k - 12)) == nil ? "" : " Dentro hay una cápsula tuya de hace un año."
      mandar("wrapped", "Tu Wrapped está listo", texto + capsula, .wrapped, DateComponents(year: siguiente / 12, month: siguiente % 12 + 1, day: 1, hour: 10), repite: false)
    }
    if puesto(.semana) {
      mandar("semana", "Tu semana en música", "Mira cuánto has escuchado y quién ha mandado.", .historial, DateComponents(hour: 20, weekday: 1), repite: true)
    }
  }

  private static func mandar(_ id: String, _ titulo: String, _ texto: String, _ ir: Pantalla, _ cuando: DateComponents, repite: Bool) {
    let x = UNMutableNotificationContent()
    (x.title, x.body) = (titulo, texto)
    x.sound = .default
    x.userInfo = ["ir": ir.rawValue]
    let p = UNNotificationRequest(identifier: id, content: x, trigger: UNCalendarNotificationTrigger(dateMatching: cuando, repeats: repite))
    UNUserNotificationCenter.current().add(p, withCompletionHandler: nil)
  }
}

/// Al tocar un aviso se abre su pantalla.
final class Timbre: NSObject, UNUserNotificationCenterDelegate, Sendable {
  static let comun = Timbre()

  func userNotificationCenter(_: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler hecho: @escaping () -> Void) {
    let ir = (r.notification.request.content.userInfo["ir"] as? String).flatMap(Pantalla.init)
    if let ir { Task { @MainActor in Navegador.comun.ir(a: ir) } }
    hecho()
  }
}

/// Los interruptores de la cuenta.
struct SeccionAvisos: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.openURL) private var abrir
  @State private var puestos = Set(Avisos.Tipo.allCases.filter { Avisos.puesto($0) })
  @State private var negado = false
  @AppStorage(Isla.clave) private var isla = true

  var body: some View {
    Section("Avisos") {
      ForEach(Avisos.Tipo.allCases) { t in
        Toggle(t.titulo, isOn: Binding(get: { puestos.contains(t) }, set: { cambiar(t, $0) }))
      }
    }
    .tint(.acento)
    .alert("El iPhone no deja avisar", isPresented: $negado) {
      Button("Abrir Ajustes") { if let u = URL(string: UIApplication.openNotificationSettingsURLString) { abrir(u) } }
      Button("Ahora no", role: .cancel) {}
    } message: { Text("Permite los avisos de Escuchas en los Ajustes del iPhone.") }
    Section {
      Toggle("Mis minutos en la Isla Dinámica", isOn: $isla).tint(.acento)
        .onChange(of: isla) { if !isla { Task { await Isla.quitar() } } }
    } footer: {
      Text("Sale al abrir Escuchas con música sonando y cuenta hasta que acaba esa canción. Para que siga con la siguiente, vuelve a abrir la app.")
    }
  }

  private func cambiar(_ t: Avisos.Tipo, _ si: Bool) {
    if si { puestos.insert(t) } else { puestos.remove(t) }
    Task {
      if await !Avisos.poner(t, si, modelo.cuentas) {
        puestos.remove(t)
        negado = true
      }
    }
  }
}

/// Se ofrece una vez en Inicio.
struct SugerirAvisos: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.openURL) private var abrir
  @AppStorage("avisosOfrecidos") private var ofrecidos = false
  @State private var negado = false

  var body: some View {
    if !ofrecidos, !Demo.activa {
      VStack(alignment: .leading, spacing: 12) {
        Label("Que no se te escape la racha", systemImage: "bell.badge.fill").font(.headline)
        Text("Escuchas puede avisarte si vas a perderla y cuando salga tu Wrapped.").font(.subheadline).foregroundStyle(Color.apagado)
        HStack {
          Button {
            Task {
              // Solo los dos que dice el texto. El de la semana se enciende en Cuenta.
              for t in [Avisos.Tipo.racha, .wrapped] {
                guard await Avisos.poner(t, true, modelo.cuentas) else { return negado = true }
              }
              withAnimation(.smooth) { ofrecidos = true }
            }
          } label: { Text("Avísame").foregroundStyle(Color.sobreAcento) }
          .buttonStyle(.glassProminent).tint(.acento)
          Button("Ahora no") { withAnimation(.smooth) { ofrecidos = true } }.buttonStyle(.glass)
        }
      }
      .foregroundStyle(Color.tinta).enTarjeta()
      .alert("El iPhone no deja avisar", isPresented: $negado) {
        Button("Abrir Ajustes") { if let u = URL(string: UIApplication.openNotificationSettingsURLString) { abrir(u) } }
        Button("Ahora no", role: .cancel) {}
      } message: { Text("Permite los avisos de Escuchas en los Ajustes del iPhone.") }
    }
  }
}
