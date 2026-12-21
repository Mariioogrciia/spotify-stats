import SwiftUI

struct AmigosPantalla: View {
  @Environment(Modelo.self) private var modelo

  private struct Puesto: Identifiable {
    let id: String, nombre: String, foto: URL?, semana: Semana?
  }

  var body: some View {
    NavigationStack {
      ScrollView {
        if let a = modelo.amigos {
          VStack(alignment: .leading, spacing: 26) {
            ForEach(a.pendientes) { peticion($0) }
            podio(a)
            if a.amigos.isEmpty {
              ContentUnavailableView(
                "Aún no tienes amigos en Escuchas", systemImage: "person.2",
                description: Text("Comparte tu enlace. Cuando lo abran y les aceptes, veréis quién escucha más cada semana."))
            }
            if let aviso = modelo.avisoAmigos { Label(aviso, systemImage: "exclamationmark.triangle").font(.footnote) }
          }
          .padding(.horizontal, 18).padding(.bottom, 24)
        } else if let aviso = modelo.avisoAmigos {
          ContentUnavailableView {
            Label("No se han podido cargar", systemImage: "wifi.exclamationmark")
          } description: { Text(aviso) } actions: {
            Button { Task { await modelo.cargarAmigos() } } label: { Text("Reintentar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          }
        } else {
          ProgressView().controlSize(.large).frame(maxWidth: .infinity).padding(.vertical, 160)
        }
      }
      .fondoEscuchas()
      .navigationTitle("Amigos")
      .toolbar {
        if let codigo = modelo.amigos?.codigo, let url = URL(string: "https://escuchas-seven.vercel.app/#amigo/\(codigo)") {
          ShareLink(item: url, message: Text("Añádeme en Escuchas")) { Label("Añadir amigo", systemImage: "person.badge.plus") }
        }
      }
      .refreshable { await modelo.cargarAmigos() }
      .task { await modelo.cargarAmigos() }
    }
  }

  private func peticion(_ p: Peticion) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 12) {
        Foto(url: URL(string: p.foto), simbolo: "person.fill").frame(width: 48, height: 48).clipShape(.circle)
        Text("\(p.nombre) quiere ser tu amigo en Escuchas").font(.headline)
      }
      GlassEffectContainer {
        HStack {
          Button { Task { await modelo.responder(p, aceptar: true) } } label: { Text("Aceptar").foregroundStyle(Color.sobreAcento) }.buttonStyle(.glassProminent)
          Button("Rechazar") { Task { await modelo.responder(p, aceptar: false) } }.buttonStyle(.glass)
        }
      }
    }
    .enTarjeta()
  }

  private func podio(_ a: MisAmigos) -> some View {
    let yo = Puesto(id: "yo", nombre: "Tú", foto: modelo.usuario?.images?.first?.url, semana: a.semana)
    let todos = ([yo] + a.amigos.map { Puesto(id: $0.id, nombre: $0.nombre, foto: URL(string: $0.foto), semana: $0.semana) })
      .sorted { ($0.semana?.min ?? -1) > ($1.semana?.min ?? -1) }
    let maximo = max(1, todos.first?.semana?.min ?? 1)
    return VStack(alignment: .leading, spacing: 18) {
      Titulo("Esta semana")
      ForEach(Array(todos.enumerated()), id: \.element.id) { n, p in
        HStack(spacing: 14) {
          Text(n + 1, format: .number).cartel(.title).foregroundStyle(Color.acento).frame(width: 26)
          Foto(url: p.foto, simbolo: "person.fill").frame(width: 52, height: 52).clipShape(.circle)
          VStack(alignment: .leading, spacing: 6) {
            HStack {
              Text(p.nombre).font(.headline)
              Spacer()
              Text(p.semana?.minutos.enHoras ?? "No lo comparte").font(.subheadline.weight(.semibold)).foregroundStyle(p.semana == nil ? Color.apagado : .tinta)
            }
            if let s = p.semana {
              ProgressView(value: s.min, total: maximo).tint(p.id == "yo" ? .acento : .tinta)
              Text([s.uno.map { "Sobre todo \($0.nombre)" }, s.racha > 1 ? "\(s.racha) días de racha" : nil].compactMap(\.self).joined(separator: " · "))
                .font(.caption).foregroundStyle(Color.apagado)
            }
          }
        }
        .accessibilityElement(children: .combine)
      }
    }
    .enTarjeta()
  }
}
