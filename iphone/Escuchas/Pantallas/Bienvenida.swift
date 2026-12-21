import AuthenticationServices
import SwiftUI

struct Bienvenida: View {
  @Environment(Modelo.self) private var modelo
  @Environment(\.webAuthenticationSession) private var autenticar
  @Environment(\.accessibilityReduceMotion) private var quieto
  @State private var entrando = false
  @State private var fallo: String?

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      Spacer()
      Text("Tu música,\nen un cartel.").font(.system(size: 64, weight: .black)).fontWidth(.compressed).minimumScaleFactor(0.6)
      Text("Tus minutos, tus artistas y tus etapas, con todo lo que has escuchado en Spotify.").font(.title3)
      Button(action: entrar) {
        Group {
          if entrando { ProgressView() } else { Text("Entrar con Spotify") }
        }
        // La letra del resto de la pantalla es del mismo color que este botón.
        .font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 8)
      }
      .buttonStyle(.glassProminent).tint(.sobreMarca).disabled(entrando)
      Text("Escuchas solo lee tu cuenta: no cambia nada en ella.").font(.footnote)
      }
    .foregroundStyle(Color.sobreMarca)
    .padding(24)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    // El disco va de fondo: es más ancho que la pantalla y, dentro de la pila, la ensanchaba.
    .background {
      Color.marca
        .overlay(alignment: .topTrailing) { Vinilo(gira: !quieto).frame(width: 520, height: 520).offset(x: 190, y: -110) }
        .clipped().ignoresSafeArea().accessibilityHidden(true)
    }
    .environment(\.colorScheme, .light)
    .alert("No se ha podido entrar", isPresented: .constant(fallo != nil), presenting: fallo) { _ in
      Button("Vale") { fallo = nil }
    } message: { Text($0) }
  }

  private func entrar() {
    entrando = true
    Task {
      defer { entrando = false }
      do {
        let entrada = try Sesion.comun.empezar()
        let vuelta = try await autenticar.authenticate(
          using: entrada.url, callback: .customScheme(Sesion.esquema), additionalHeaderFields: [:])
        try await modelo.entrar(entrada, vuelta: vuelta)
      } catch let e as ASWebAuthenticationSessionError where e.code == .canceledLogin {
        // Ha cerrado la ventana: no es un fallo.
      } catch {
        fallo = error.localizedDescription
      }
    }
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
        Circle().trim(from: 0, to: 0.72).stroke(Color.marca, style: .init(lineWidth: 26, lineCap: .round))
          .rotationEffect(.degrees(r * 300)).scaleEffect(r)
      }
      Circle().fill(Color(claro: 0xD42A24, oscuro: 0xD42A24)).scaleEffect(0.17)
    }
    .rotationEffect(.degrees(vuelta ? 360 : 0))
    .animation(gira ? .linear(duration: 24).repeatForever(autoreverses: false) : nil, value: vuelta)
    .onAppear { vuelta = gira }
  }
}
