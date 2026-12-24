import Nucleo
import SwiftUI

/// Lo último que has escuchado, rato a rato, hasta donde llegue tu historial.
struct RecientesPantalla: View {
  @Environment(Modelo.self) private var modelo
  @State private var que = Que.canciones
  @State private var dias: [Int] = []
  /// Cuántos días se enseñan: al llegar abajo, más.
  @State private var hasta = 7

  enum Que: Parte {
    case canciones, artistas
    var id: Self { self }
    var nombre: LocalizedStringKey { self == .canciones ? "Canciones" : "Artistas" }
  }

  var body: some View {
    List {
      if let c = modelo.cuentas {
        if que == .canciones, modelo.sonando?.is_playing == true, let t = modelo.sonando?.item { ahora(c, t) }
        ForEach(dias.prefix(hasta), id: \.self) { d in
          switch que {
          case .canciones: ForEach(c.historial.tandas(d)) { rato(c, d, $0) }
          case .artistas: quien(c, d)
          }
        }
        if hasta < dias.count {
          ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear).listRowSeparator(.hidden)
            .id(hasta).onAppear { hasta += 10 }
        }
      }
    }
    .listStyle(.plain).scrollContentBackground(.hidden).fondoEscuchas()
    .overlay { if modelo.cuentas == nil || dias.isEmpty { SinDatos() } }
    .safeAreaBar(edge: .top) { BarraPartes(parte: $que) }
    .navigationTitle("Recientes").navigationBarTitleDisplayMode(.inline)
    .toolbar { NavigationLink(value: Ruta.calendario) { Label("Ir a un día", systemImage: "calendar") } }
    .refreshable { await modelo.refrescar(forzar: true) }
    .task(id: modelo.cuentas?.todo.ms) { dias = modelo.cuentas?.historial.diasConMusica ?? [] }
  }

  private func ahora(_ c: Cuentas, _ t: Tema) -> some View {
    Section {
      let fila = Fila(titulo: t.name, detalle: t.autores) { Foto(url: t.portada).clipShape(.rect(cornerRadius: 8)) }
      Group {
        if let k = c.indice(cancion: t.name, de: t.artists?.first?.name ?? "") { NavigationLink(value: Ruta.cancion(k)) { fila } } else { fila }
      }
      .listRowBackground(Color.clear)
    } header: {
      Label("Sonando ahora", systemImage: "waveform").font(.subheadline.weight(.bold)).foregroundStyle(Color.acento)
    }
  }

  private func rato(_ c: Cuentas, _ dia: Int, _ t: Tanda) -> some View {
    let xs = c.historial.puestas(t.escuchas)
    return Section {
      ForEach(xs) { FilaPuesta(cuentas: c, puesta: $0).listRowBackground(Color.clear) }
    } header: {
      if !xs.isEmpty { CabezaTanda(tanda: t, canciones: xs.count, dia: nombreCercano(dia, hoy: c.hoy)) }
    }
  }

  private func quien(_ c: Cuentas, _ dia: Int) -> some View {
    Section {
      ForEach(c.historial.artistas(delDia: dia)) { FilaArtista(cuentas: c, puesto: $0).listRowBackground(Color.clear) }
    } header: {
      HStack {
        Text(nombreCercano(dia, hoy: c.hoy)).foregroundStyle(Color.tinta)
        Spacer()
        Text((c.todo.porDia[dia] ?? 0).minutos.enHoras).foregroundStyle(Color.apagado)
      }
      .font(.subheadline.weight(.bold))
    }
  }
}

/// Cuándo fue un rato de música y cuánta hubo.
struct CabezaTanda: View {
  let tanda: Tanda, canciones: Int
  var dia: String?

  var body: some View {
    let horas = "\(hora(tanda.empieza))–\(hora(tanda.acaba))"
    VStack(alignment: .leading, spacing: 1) {
      Text([dia, horas].compactMap(\.self).joined(separator: ", ")).font(.subheadline.weight(.bold)).foregroundStyle(Color.tinta)
      Text("\(canciones) \(canciones == 1 ? "canción" : "canciones") · \(tanda.ms.minutos.enHoras)").font(.caption).foregroundStyle(Color.apagado)
    }
    .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
  }

  private func hora(_ d: Date) -> String { d.formatted(date: .omitted, time: .shortened) }
}

struct FilaPuesta: View {
  let cuentas: Cuentas, puesta: Puesta

  var body: some View {
    let c = cuentas.historial.canciones[puesta.cancion], autor = cuentas.autor(puesta.cancion)
    NavigationLink(value: Ruta.cancion(puesta.cancion)) {
      HStack {
        Fila(titulo: c.titulo, detalle: puesta.veces == 1 ? autor : "\(autor) · \(puesta.veces) seguidas") { FotoCancion(id: c.id).clipShape(.rect(cornerRadius: 8)) }
        Text(puesta.acaba.formatted(date: .omitted, time: .shortened)).font(.footnote).monospacedDigit().foregroundStyle(Color.apagado)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .contextMenu {
      if let url = c.enlace { Link(destination: url) { Label("Abrir en Spotify", systemImage: "arrow.up.forward.app") } }
    }
  }
}

/// La tarjeta de Inicio.
struct LoUltimo: View {
  let cuentas: Cuentas

  var body: some View {
    let xs = cuentas.historial.ultimas(5)
    VStack(spacing: 6) {
      Titulo(texto: "Lo último") { NavigationLink("Ver todo", value: Ruta.recientes) }
      ForEach(xs) { FilaPuesta(cuentas: cuentas, puesta: $0) }
    }
  }
}

// MARK: Calendario

/// Cada mes en una cuadrícula, con la portada de lo que más sonó cada día.
struct CalendarioPantalla: View {
  @Environment(Modelo.self) private var modelo

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas, let primero = c.historial.escuchas.first?.cuando.claveMes {
        LazyVStack(alignment: .leading, spacing: 30) {
          ForEach((min(primero, c.hoy.claveMes)...c.hoy.claveMes).reversed(), id: \.self) { MesDePortadas(cuentas: c, mes: $0) }
        }
        .padding(18)
      } else {
        SinDatos()
      }
    }
    .fondoEscuchas().navigationTitle("Calendario").navigationBarTitleDisplayMode(.inline)
  }
}

private struct MesDePortadas: View {
  let cuentas: Cuentas, mes: Int

  var body: some View {
    let xs = cuentas.historial.calendario(mes), dias = Periodo.unMes(mes).dias(hoy: cuentas.hoy) ?? 0...0
    let huecos = (dias.lowerBound + 3) % 7, crudo = nombreMes(mes), nombre: String = crudo.prefix(1).uppercased() + crudo.dropFirst()
    VStack(alignment: .leading, spacing: 12) {
      Titulo(texto: "\(nombre)") {
        Text(xs.values.reduce(0) { $0 + $1.ms }.minutos.enHoras).foregroundStyle(Color.apagado)
      }
      LazyVGrid(columns: Array(repeating: .init(.flexible(), spacing: 5), count: 7), spacing: 5) {
        ForEach(["L", "M", "X", "J", "V", "S", "D"], id: \.self) { Text($0).font(.caption2.weight(.bold)).foregroundStyle(Color.apagado).accessibilityHidden(true) }
        ForEach(0..<huecos, id: \.self) { _ in Color.clear.frame(height: 1).accessibilityHidden(true) }
        ForEach(dias, id: \.self) { d in casilla(d, d - dias.lowerBound + 1, xs[d]) }
      }
    }
  }

  @ViewBuilder private func casilla(_ dia: Int, _ numero: Int, _ x: DiaDeMusica?) -> some View {
    if let x {
      NavigationLink(value: Ruta.dia(dia)) {
        FotoCancion(id: cuentas.historial.canciones[x.cancion].id, lado: 140).aspectRatio(1, contentMode: .fit)
          .overlay(alignment: .topLeading) {
            Text(numero, format: .number).font(.caption2.weight(.heavy)).foregroundStyle(.white).shadow(color: .black, radius: 2).padding(4)
          }
          .clipShape(.rect(cornerRadius: 9, style: .continuous))
          .overlay { if dia == cuentas.hoy.dia { RoundedRectangle(cornerRadius: 9, style: .continuous).strokeBorder(Color.acento, lineWidth: 3) } }
      }
      .buttonStyle(.plain)
      .accessibilityLabel("\(nombreDia(dia)): \(x.ms.minutos.enHoras). Sobre todo, \(cuentas.titulo(x.cancion))")
    } else {
      RoundedRectangle(cornerRadius: 9, style: .continuous).fill(Color.tinta.opacity(0.07)).aspectRatio(1, contentMode: .fit)
        .overlay { Text(numero, format: .number).font(.caption2).foregroundStyle(Color.apagado) }
        .accessibilityHidden(true)
    }
  }
}

/// Un día entero.
struct DiaPantalla: View {
  @Environment(Modelo.self) private var modelo
  let dia: Int
  @State private var portada: URL?

  var body: some View {
    ScrollView {
      if let c = modelo.cuentas {
        let mas = c.historial.calendario(clave)[dia], artistas = c.historial.artistas(delDia: dia)
        VStack(alignment: .leading, spacing: 26) {
          HStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 0) {
              Text((c.todo.porDia[dia] ?? 0).minutos.enHoras).letrero(58).lineLimit(1).minimumScaleFactor(0.5)
              if let mas { Text("Sobre todo, «\(c.titulo(mas.cancion))», de \(c.autor(mas.cancion))").font(.headline) }
            }
            Spacer(minLength: 12)
            if let mas {
              FotoCancion(id: c.historial.canciones[mas.cancion].id).frame(width: 96, height: 96).clipShape(.rect(cornerRadius: 14, style: .continuous))
            }
          }
          .foregroundStyle(Color.tinta).accessibilityElement(children: .combine)
          if !artistas.isEmpty {
            VStack(spacing: 6) {
              Titulo("Quién sonó")
              ForEach(artistas.prefix(5)) { FilaArtista(cuentas: c, puesto: $0).buttonStyle(.plain) }
            }
          }
          ForEach(c.historial.tandas(dia)) { t in
            let xs = c.historial.puestas(t.escuchas)
            if !xs.isEmpty {
              VStack(spacing: 6) {
                CabezaTanda(tanda: t, canciones: xs.count)
                ForEach(xs) { FilaPuesta(cuentas: c, puesta: $0) }
              }
            }
          }
        }
        .padding(.horizontal, 18).padding(.vertical, 12)
        .task(id: mas) { if let mas { portada = await Fotos.comun.portada(c.historial.canciones[mas.cancion].id) } }
      }
    }
    .fondo(deFoto: portada)
    .navigationTitle(modelo.cuentas.map { nombreCercano(dia, hoy: $0.hoy) } ?? "").navigationBarTitleDisplayMode(.inline)
  }

  private var clave: Int { let f = fechaCivil(dia); return f.anio * 12 + f.mes - 1 }
}
