import AuthenticationServices
import SwiftUI

struct Bienvenida: View {
  @Environment(\.accessibilityReduceMotion) private var quieto

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      Spacer()
      Text("Tu música,\nen un cartel.").letrero(64).minimumScaleFactor(0.6)
      Text("Tus minutos, tus artistas y tus etapas, con todo lo que has escuchado en Spotify.").font(.title3)
      BotonEntrar(titulo: "Entrar con Spotify").tint(.noche)
      Text("Escuchas solo lee tu cuenta: no cambia nada en ella.").font(.footnote)
    }
    .foregroundStyle(Color.noche)
    .padding(24)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    // El disco va de fondo: es más ancho que la pantalla y, dentro de la pila, la ensanchaba.
    .background {
      Color.amarillo
        .overlay(alignment: .topTrailing) { Vinilo(gira: !quieto).frame(width: 520, height: 520).offset(x: 190, y: -110) }
        .clipped().ignoresSafeArea().accessibilityHidden(true)
    }
    .environment(\.colorScheme, .light)
  }
}

/// Abre la entrada de Spotify. También sirve para volver a entrar y dar un permiso que faltaba.
struct BotonEntrar: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.webAuthenticationSession) private var autenticar
  let titulo: String
  var letra = Color.white
  @State private var entrando = false
  @State private var fallo: String?

  var body: some View {
    Button(action: entrar) {
      Group {
        if entrando { ProgressView() } else { Text(titulo) }
      }
      .font(.headline).foregroundStyle(letra).frame(maxWidth: .infinity).padding(.vertical, 8)
    }
    .buttonStyle(.glassProminent).disabled(entrando)
    .alert("No se ha podido entrar", isPresented: .constant(fallo != nil), presenting: fallo) { _ in
      Button("Vale") { fallo = nil }
    } message: { Text($0) }
  }

  private func entrar() {
    entrando = true
    Task {
      defer { entrando = false }
      do {
        if let (entrada, vuelta) = try await autenticar.pasarPorSpotify() { try await modelo.entrar(entrada, vuelta: vuelta) }
      } catch {
        fallo = error.localizedDescription
      }
    }
  }
}

extension WebAuthenticationSession {
  /// Abre la entrada de Spotify. `nil` si se cierra la ventana sin entrar, que no es un fallo.
  @MainActor func pasarPorSpotify() async throws -> (Sesion.Entrada, URL)? {
    let entrada = try Sesion.comun.empezar()
    do {
      return (entrada, try await authenticate(using: entrada.url, callback: .customScheme(Sesion.esquema), additionalHeaderFields: [:]))
    } catch let e as ASWebAuthenticationSessionError where e.code == .canceledLogin { return nil }
  }
}

/// En Inicio, cuando Spotify retira el permiso.
struct SesionCaducada: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Label("Tu sesión de Spotify ha caducado", systemImage: "person.crop.circle.badge.exclamationmark").font(.headline)
      Text("Spotify retira el permiso cada seis meses. Vuelve a entrar para seguir contando: lo que hay en este iPhone no se ha borrado.")
        .font(.subheadline).foregroundStyle(Color.apagado)
      BotonEntrar(titulo: "Volver a entrar", letra: .sobreAcento).tint(.acento)
    }
    .foregroundStyle(Color.tinta).enTarjeta()
  }
}

/// El disco del logo.
private struct Vinilo: View {
  let gira: Bool
  @State private var vuelta = false

  var body: some View {
    ZStack {
      Circle().fill(Color(claro: 0x2D2958, oscuro: 0x2D2958))
      ForEach([0.84, 0.65, 0.46], id: \.self) { r in
        Circle().trim(from: 0, to: 0.72).stroke(Color.amarillo, style: .init(lineWidth: 26, lineCap: .round))
          .rotationEffect(.degrees(r * 300)).scaleEffect(r)
      }
      Circle().fill(Color(claro: 0xD42A24, oscuro: 0xD42A24)).scaleEffect(0.17)
    }
    .rotationEffect(.degrees(vuelta ? 360 : 0))
    .animation(gira ? .linear(duration: 24).repeatForever(autoreverses: false) : nil, value: vuelta)
    .onAppear { vuelta = gira }
  }
}
