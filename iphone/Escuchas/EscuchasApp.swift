import SwiftUI
import UserNotifications

@main
struct EscuchasApp: App {
  @State private var modelo = Modelo.comun
  @State private var navegador = Navegador.comun

  init() { UNUserNotificationCenter.current().delegate = Timbre.comun }

  var body: some Scene {
    WindowGroup {
      Group {
        if modelo.dentro { Principal() } else { Bienvenida() }
      }
      .animation(.smooth, value: modelo.dentro)
      .environment(modelo)
      .environment(navegador)
      .tint(.acento)
      .preferredColorScheme(Colores.comun.paleta.esquema)
      .onOpenURL { navegador.abrir($0) }
      .task { if let p = Demo.pantalla { navegador.ir(a: p) } }
    }
    .backgroundTask(.appRefresh(Refresco.id)) { await Modelo.comun.segundoPlano() }
  }
}

/// La barra de pestañas de cristal, con lo que suena encima, como en Música.
struct Principal: View {
  @Environment(Modelo.self) private var modelo
  @Environment(Navegador.self) private var navegador
  @Environment(\.scenePhase) private var fase

  var body: some View {
    @Bindable var navegador = navegador
    TabView(selection: $navegador.pestana) {
      Tab("Inicio", systemImage: "house.fill", value: Pantalla.inicio) { Inicio() }
      Tab("Historial", systemImage: "chart.bar.fill", value: Pantalla.historial) { HistorialPantalla() }
      Tab("Playlists", systemImage: "music.note.list", value: Pantalla.playlists) { PlaylistsPantalla() }
      Tab("Amigos", systemImage: "person.2.fill", value: Pantalla.amigos) { AmigosPantalla() }
      Tab(value: Pantalla.buscar, role: .search) { Buscar() }
    }
    .tabBarMinimizeBehavior(.onScrollDown)
    .modifier(ConBarraSonando(suena: modelo.sonando?.item != nil))
    .sensoryFeedback(.selection, trigger: navegador.pestana)
    .fullScreenCover(isPresented: $navegador.wrapped) { Coleccion() }
    // Al volver a la app se pone al día; al salir, se deja de mirar qué suena.
    .task(id: fase) {
      if fase == .background {
        Refresco.pedir()
        await modelo.seguirAlSalir()
      }
      guard fase == .active else { return }
      // A la vez: lo que suena no espera a que baje el historial.
      async let historial: Void = modelo.refrescar()
      await modelo.seguirSonando()
      await historial
    }
  }
}

/// La barra de lo que suena, solo cuando suena algo. En iOS 26.0 no se puede quitar sin fallos: ahí se queda siempre.
private struct ConBarraSonando: ViewModifier {
  let suena: Bool

  func body(content: Content) -> some View {
    if #available(iOS 26.1, *) {
      content.tabViewBottomAccessory(isEnabled: suena) { BarraSonando() }
    } else {
      content.tabViewBottomAccessory { BarraSonando() }
    }
  }
}
