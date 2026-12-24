import AppIntents
import Nucleo
import OSLog
import SwiftUI
import Synchronization
import WidgetKit

private let registro = Logger(subsystem: "com.mariioogrciia.escuchas", category: "datos")

/// Todo lo que sale del historial, ya calculado.
struct Cuentas: Sendable {
  let historial: Historial, hoy: Momento
  let deHoy: Resumen, semana: Resumen, mes: Resumen, esteAnio: Resumen, todo: Resumen
  let racha: RachaActual, logros: [Logro], etapas: [Etapa], talDia: TalDia?
  /// Los Wrapped que ya se pueden abrir, el más nuevo primero.
  let repasos: [Repaso]
  /// Los años y meses ya contados: no se repiten cada vez que se repinta la pantalla.
  private final class Contados: Sendable { let xs = Mutex<[Periodo: Resumen]>([:]) }
  private let contados = Contados()

  /// `antes`: las cuentas a las que solo se ha añadido algo al final. Los años y meses ya cerrados siguen valiendo.
  init(_ h: Historial, ahora: Date, antes: Cuentas? = nil) {
    historial = h
    hoy = Reloj.hoy(ahora)
    deHoy = h.resumen(.hoy, hoy: hoy)
    semana = h.resumen(.semana, hoy: hoy)
    mes = h.resumen(.mes, hoy: hoy)
    esteAnio = h.resumen(.esteAnio, hoy: hoy)
    todo = h.resumen(.todo, hoy: hoy)
    racha = todo.rachaActual(hoy: hoy.dia)
    logros = todo.logros
    etapas = h.etapas()
    talDia = h.talDiaComoHoy(hoy)
    repasos = h.repasos(hoy: hoy)
    if let antes, h.escuchas.indices.contains(antes.historial.escuchas.count) {
      let desde = h.escuchas[antes.historial.escuchas.count].cuando.dia
      let valen = antes.contados.xs.withLock { $0 }.filter { p, _ in p.dias(hoy: hoy).map { $0.upperBound < desde } ?? false }
      contados.xs.withLock { $0 = valen }
    }
  }

  /// Suma lo último de Spotify a lo que ya está contado. Si no hay nada nuevo, son las mismas. `nil` si hay que hacerlo entero.
  @concurrent func sumando(_ recientes: [Apunte], ahora: Date) async -> Cuentas? {
    guard let h = historial.sumando(recientes) else { return nil }
    return esIgual(h, ahora) ? self : Cuentas(h, ahora: ahora, antes: self)
  }

  private func esIgual(_ h: Historial, _ ahora: Date) -> Bool {
    h.escuchas.count == historial.escuchas.count && hoy.dia == Reloj.hoy(ahora).dia
  }

  func resumen(_ p: Periodo) -> Resumen {
    switch p {
    case .hoy: deHoy
    case .semana: semana
    case .mes: mes
    case .esteAnio: esteAnio
    case .todo: todo
    case .anio, .unMes: contado(p)
    }
  }

  private func contado(_ p: Periodo) -> Resumen {
    if let ya = contados.xs.withLock({ $0[p] }) { return ya }
    let r = historial.resumen(p, hoy: hoy)
    contados.xs.withLock { $0[p] = r }
    return r
  }

  func indice(artista nombre: String) -> Int? { historial.indice(artista: nombre) }
  func indice(cancion titulo: String, de autor: String) -> Int? { historial.indice(cancion: titulo, de: autor) }

  /// Lo que se encuentra al buscar. Lleva sus cuentas: las posiciones solo valen con ellas.
  struct Hallado: Sendable { let texto: String, cuentas: Cuentas, artistas: [Puesto], canciones: [Puesto] }

  @concurrent func buscar(_ texto: String) async -> Hallado {
    Hallado(
      texto: texto, cuentas: self, artistas: historial.buscarArtistas(texto, entre: todo.todosLosArtistas),
      canciones: historial.buscarCanciones(texto, entre: todo.todasLasCanciones))
  }
  @concurrent func prepararBusqueda() async { historial.prepararBusqueda() }

  @concurrent func ficha(artista a: Int) async -> Ficha? { historial.ficha(de: a, entre: todo.todosLosArtistas) }
  @concurrent func ficha(cancion c: Int) async -> FichaCancion? { historial.ficha(deCancion: c, entre: todo.todasLasCanciones) }

  /// Qué sube y qué baja respecto al periodo de antes.
  @concurrent func cambios(_ p: Periodo) async -> Cambios? { historial.cambios(p, hoy: hoy) }
  @concurrent func olvidados(deArtistas: Bool) async -> [Olvidado] { historial.olvidados(deArtistas: deArtistas, hoy: hoy) }
  @concurrent func aparatos(_ p: Periodo) async -> Aparatos? { historial.aparatos(p, hoy: hoy) }
  /// Los artistas que han sonado por primera vez este mes.
  @concurrent func nuevos() async -> [Puesto] { historial.novedades(.mes(hoy.claveMes), hoy: hoy) }

  @concurrent func batalla(_ a: Repaso, _ b: Repaso) async -> [Ronda] { historial.batalla(a, b, hoy: hoy) }

  func artista(_ p: Puesto) -> String { historial.artistas[p.indice] }
  func titulo(_ c: Int) -> String { historial.canciones[c].titulo }
  func autor(_ c: Int) -> String { historial.artistas[historial.canciones[c].artista] }

  /// Una canción suya con id de Spotify, para enseñar su portada si no hay foto.
  func cancion(de artista: Int) -> String? {
    todo.todasLasCanciones.lazy.map { historial.canciones[$0.indice] }.first { $0.artista == artista && !$0.id.isEmpty }?.id
  }

  func indice(de tema: Tema) -> Int? { indice(cancion: tema.name, de: tema.artists?.first?.name ?? "") }

  /// Una canción de Spotify, buscada en tu historial por título y autor.
  func puesto(de tema: Tema) -> Puesto? {
    guard let k = indice(de: tema) else { return nil }
    return todo.todasLasCanciones.first { $0.indice == k }
  }

  var instantanea: Instantanea {
    Instantanea(
      dia: hoy.dia, hoy: deHoy.minutos, semana: semana.minutos, esteAnio: esteAnio.minutos,
      ultimos: (-6...0).map { (todo.porDia[hoy.dia + $0] ?? 0).minutos }, racha: racha,
      artista: semana.todosLosArtistas.first.map(artista))
  }

  /// Lee lo de la nube, le suma lo último de Spotify y hace las cuentas, fuera del hilo principal.
  @concurrent static func hacer(nube: Data?, recientes: [Apunte], ahora: Date) async throws -> Cuentas {
    let paquete = try nube.map { try Paquete(json: $0.sinGzip()) }
    return Cuentas(Historial(diario: (paquete?.diario ?? []).juntando(recientes), paquete: paquete), ahora: ahora)
  }
}

/// Lo que tiene la copia de este iPhone y no la nube.
struct PorSubir: Sendable {
  let escuchas: Int, historial: Bool
  /// La nube y la copia, juntas y listas para subir.
  let paquete: Data

  @concurrent static func mirar(copia: Data, nube: Data?, apuntes: [Apunte] = []) async throws -> PorSubir? {
    guard let u = try Union(copia: copia.sinGzip(), nube: nube?.sinGzip(), apuntes: apuntes) else { return nil }
    return PorSubir(escuchas: u.escuchas, historial: u.historial, paquete: try u.json.conGzip())
  }
}

@MainActor @Observable
final class Modelo {
  static let comun = Modelo()
  private static let claveCaducada = "sesionCaducada"
  /// De quién es lo que hay guardado en este iPhone.
  private static let claveCuenta = "cuentaSpotify"

  private(set) var dentro = Sesion.comun.abierta || UserDefaults.standard.bool(forKey: Modelo.claveCaducada) || Demo.activa
  /// Spotify ha retirado el permiso (lo hace a los seis meses). Se sigue viendo lo de este iPhone hasta volver a entrar.
  private(set) var caducada = !Sesion.comun.abierta && UserDefaults.standard.bool(forKey: Modelo.claveCaducada)
  private(set) var cuentas: Cuentas?
  private(set) var usuario: Usuario?
  private(set) var sonando: Sonando? { didSet { sonandoDe = .now } }
  /// De cuándo es `sonando`: entre dos miradas, la canción sigue corriendo.
  @ObservationIgnored private(set) var sonandoDe = Date.now
  /// Lo que suena ahora y aún no está en `cuentas`.
  private(set) var vivo = EnVivo()
  private(set) var artistas: [Plazo: [ArtistaTop]] = [:]
  private(set) var canciones: [Plazo: [Tema]] = [:]
  private(set) var amigos: MisAmigos?
  private(set) var aviso: String?
  /// Lo que este iPhone tiene y la nube no.
  private(set) var porSubir: PorSubir?
  private(set) var avisoAmigos: String?
  /// Por qué no hay tops, si no los hay.
  private(set) var avisoTops: String?
  private(set) var anadidas: Anadidas?
  private(set) var cruce: Cruce?
  private(set) var avisoPlaylists: String?
  /// Cuántas playlists van leídas y cuántas hay, mientras se leen.
  private(set) var leyendo: (hechas: Int, de: Int)?
  /// Si falta aceptar que se lean las playlists.
  private(set) var faltaPermiso = !Sesion.comun.leePlaylists && !Demo.activa

  @ObservationIgnored private var refresco: Task<Void, Never>?
  @ObservationIgnored private var alDia = Date.distantPast
  @ObservationIgnored private var ultimaApuntada = 0.0
  @ObservationIgnored private var nombresSiri: [String]?
  /// La última vez que se supo qué sonaba, y la última que se pidió lo apuntado.
  @ObservationIgnored private var ultimaMirada = Date.distantPast
  @ObservationIgnored private var ultimaSuma = Date.distantPast
  @ObservationIgnored private var playlistsDe = Date.distantPast
  @ObservationIgnored private var topsDe: [Plazo: Date] = [:]

  // MARK: Sesión

  func entrar(_ entrada: Sesion.Entrada, vuelta: URL) async throws {
    try await Sesion.comun.acabar(entrada, vuelta: vuelta)
    try await comprobarCuenta()
    let volvia = caducada
    caducada = false
    UserDefaults.standard.removeObject(forKey: Self.claveCaducada)
    (dentro, faltaPermiso, playlistsDe) = (true, !Sesion.comun.leePlaylists, .distantPast)
    Estanteria.comun.reiniciar()
    if volvia { Task { await refrescar(forzar: true) } }
  }

  /// Si entra otra cuenta de Spotify, lo guardado en este iPhone es de otra persona: se borra antes de seguir.
  private func comprobarCuenta() async throws {
    let antes = UserDefaults.standard.string(forKey: Self.claveCuenta)
    let yo: Usuario
    do { yo = try await Spotify.yo() } catch {
      guard caducada || antes != nil else { return }
      // Sin saber quién es, no se arriesga a mezclar a dos personas.
      Sesion.comun.cerrar()
      revisarSesion()
      throw error
    }
    if antes.map({ $0 != yo.id }) ?? caducada {
      refresco?.cancel()
      refresco = nil
      await Diario.comun.borrar()
      olvidar()
    }
    apuntar(yo)
  }

  private func apuntar(_ yo: Usuario) {
    usuario = yo
    UserDefaults.standard.set(yo.id, forKey: Self.claveCuenta)
  }

  func salir() {
    refresco?.cancel()
    refresco = nil
    Sesion.comun.cerrar()
    Task { await Diario.comun.borrar() }
    olvidar()
    dentro = false
  }

  /// Borra de la nube todo lo tuyo y sale. No se puede deshacer.
  func borrarDatos() async throws {
    try await Nube.borrarTodo()
    salir()
  }

  /// Quita de este iPhone todo lo de la cuenta, menos el diario, que va aparte.
  private func olvidar() {
    Copia.borrar()
    Biblioteca.borrar()
    Estanteria.comun.reiniciar()
    PonerEscaparate.parar()
    Escaparate.borrar()
    TopsGuardados.borrar()
    Capsulas.comun.borrar()
    for clave in ["tarjetaSubida", "wrappedVisto", "plazoTops", Aciertos.clave, Self.claveCaducada, Self.claveCuenta] {
      UserDefaults.standard.removeObject(forKey: clave)
    }
    Fotos.comun.borrar()
    Generos.comun.borrar()
    Fechas.comun.borrar()
    Avisos.quitar()
    Task { await Isla.quitar() }
    Instantanea.borrar()
    WidgetCenter.shared.reloadAllTimelines()
    (cuentas, usuario, sonando, amigos, aviso, avisoAmigos) = (nil, nil, nil, nil, nil, nil)
    porSubir = nil
    avisoTops = nil
    caducada = false
    (artistas, canciones, topsDe, alDia) = ([:], [:], [:], .distantPast)
    (vivo, ultimaApuntada) = (EnVivo(), 0)
    (anadidas, cruce, avisoPlaylists, leyendo, playlistsDe, faltaPermiso) = (nil, nil, nil, nil, .distantPast, true)
  }

  /// La sesión la ha cerrado Spotify, no tú: no se borra nada, que puede haber escuchas que aún no están en la nube.
  private func revisarSesion() {
    guard !Sesion.comun.abierta, !Demo.activa, dentro, !caducada else { return }
    UserDefaults.standard.set(true, forKey: Self.claveCaducada)
    withAnimation(.smooth) { (caducada, sonando, vivo, aviso) = (true, nil, EnVivo(), nil) }
    Task { await Isla.quitar() }
  }

  // MARK: Historial

  /// Pone todo al día. Si ya se está haciendo, espera a ese; si se hizo hace menos de un minuto, no repite.
  func refrescar(forzar: Bool = false) async {
    if let refresco { return await refresco.value }
    guard dentro, forzar || alDia < .now - 60 else { return }
    let tarea = Task { await ponerAlDia() }
    refresco = tarea
    await tarea.value
    refresco = nil
  }

  private func ponerAlDia() async {
    if let demo = Demo.paquete {
      await calcular(nube: demo, recientes: [])
      return
    }
    if cuentas == nil, let copia = Copia.leer() { await calcular(nube: copia, recientes: []) }

    // Con una copia de aquí, la nube solo manda el historial si ha cambiado desde entonces.
    let version = Copia.version
    let nube = Task { try await Nube.historial(siNoEs: version) }, recientes = Task { try await Spotify.recientes() }
    let n = await nube.result, r = await recientes.result
    revisarSesion()
    guard dentro, !Task.isCancelled else { return }

    let ultimas = (try? r.get()) ?? []
    var datos: Data?, falta: PorSubir?, nueva: String?
    switch n {
    case .success(.igual):
      if await sumar(ultimas) { (porSubir, aviso, alDia) = (nil, nil, .now) }
      return
    // Si a la nube le falta algo de la copia (porque la han vaciado, o es nueva), la copia no se pisa: se enseña todo junto
    // y quien manda decide si se sube.
    case .success(.nuevo(let d, version: let v)):
      if let copia = Copia.leer(), copia != d { falta = try? await PorSubir.mirar(copia: copia, nube: d) }
      datos = falta?.paquete ?? d
      // Lo que se guarda solo es «lo de la nube» si no se le ha juntado nada de aquí.
      nueva = falta == nil ? v : nil
      guard dentro, !Task.isCancelled else { return }
    // Sin la nube no se enseñan solo las 50 últimas como si fueran todo: se sigue con la copia.
    case .failure(let e):
      registro.error("Nube: \(e)")
      (datos, falta) = (Copia.leer(), porSubir)
      guard datos != nil else {
        _ = await Diario.comun.sumar(ultimas)
        aviso = caducada ? nil : e.localizedDescription
        return
      }
      // Con la sesión caducada ya hay un aviso propio, con el botón para volver a entrar.
      aviso = caducada ? nil : (e as? Nube.Fallo).map { $0.codigo >= 500 } == true
        ? "La nube está parada. Ves la copia de este iPhone, y lo nuevo se sigue contando aquí." : e.localizedDescription
    }
    if await calcular(nube: datos, recientes: ultimas) {
      porSubir = falta
      if case .success = n {
        if let datos { Copia.guardar(datos, version: nueva) }
        aviso = nil
        alDia = .now
      }
    }
  }

  /// Sube a la nube lo que solo está en este iPhone, junto con lo que ya haya allí.
  func subirCopia() async throws {
    guard let copia = Copia.leer() else { return }
    guard case .nuevo(let nube, version: _) = try await Nube.historial() else { return }
    let apuntes = await Diario.comun.sumar([])
    let junto = try await PorSubir.mirar(copia: copia, nube: nube, apuntes: apuntes)
    if let junto { try await Nube.subir(historial: junto.paquete) }
    porSubir = nil
    await refrescar(forzar: true)
  }

  /// Se queda con lo de la nube y olvida lo que solo estaba en este iPhone.
  func quitarCopia() async {
    Copia.borrar()
    await Diario.comun.borrar()
    porSubir = nil
    await refrescar(forzar: true)
  }

  @discardableResult
  private func calcular(nube: Data?, recientes: [Apunte]) async -> Bool {
    do {
      let suyas = Demo.activa ? recientes : await Diario.comun.sumar(recientes)
      return poner(try await Cuentas.hacer(nube: nube, recientes: suyas, ahora: Demo.ahora), recientes)
    } catch {
      registro.error("Cuentas: \(error)")
      aviso = "No se ha podido leer tu historial."
      return false
    }
  }

  /// Suma lo último a las cuentas que ya hay. Solo si no se puede, se vuelve a leer la copia y se cuenta todo.
  private func sumar(_ recientes: [Apunte]) async -> Bool {
    guard let antes = cuentas, !Demo.activa else { return await calcular(nube: Copia.leer(), recientes: recientes) }
    let suyas = await Diario.comun.sumar(recientes)
    guard let c = await antes.sumando(suyas, ahora: .now) else { return await calcular(nube: Copia.leer(), recientes: recientes) }
    guard c.historial.escuchas.count > antes.historial.escuchas.count || c.hoy.dia != antes.hoy.dia else {
      vivo.revisar(recientes)
      return dentro
    }
    return poner(c, recientes)
  }

  private func poner(_ c: Cuentas, _ recientes: [Apunte]) -> Bool {
    guard dentro, !Task.isCancelled else { return false }
    withAnimation(.smooth) {
      if let antes = cuentas, c.todo.ms > antes.todo.ms { vivo.apuntadas() }
      vivo.revisar(recientes)
      cuentas = c
    }
    try? c.instantanea.guardar()
    WidgetCenter.shared.reloadAllTimelines()
    PonerEscaparate.programar(c)
    Avisos.programar(c)
    // Los nombres que entiende Siri: solo si han cambiado, que rehacerlos cuesta.
    let nombres = c.todo.todosLosArtistas.prefix(ArtistaEntidad.sugeridos).map(c.artista)
    if nombres != nombresSiri {
      nombresSiri = nombres
      Atajos.updateAppShortcutParameters()
    }
    return true
  }

  /// Suma lo último que ha apuntado Spotify, sin volver a bajar todo el historial.
  private func sumarUltimas() async {
    // Spotify tarda unos segundos en apuntar una canción acabada.
    try? await Task.sleep(for: .seconds(3))
    guard cuentas != nil, refresco == nil else { return }
    if alDia < .now - 900 { return await refrescar() }
    guard let xs = try? await Spotify.recientes(), let ultima = xs.map(\.f).max(), ultima != ultimaApuntada, refresco == nil else { return }
    if await sumar(xs) { ultimaApuntada = ultima }
  }

  // MARK: Spotify

  /// Spotify los rehace cada día: los de hace más de seis horas se vuelven a pedir.
  func cargarTops(_ p: Plazo, forzar: Bool = false) async {
    guard dentro, !Demo.activa else { return }
    if topsDe.isEmpty, let g = TopsGuardados.leer() { (artistas, canciones, topsDe) = (g.artistas, g.canciones, g.de) }
    if usuario == nil, let yo = try? await Spotify.yo() { apuntar(yo) }
    let hay = artistas[p] != nil && canciones[p] != nil
    let viejos = (topsDe[p] ?? .distantPast).timeIntervalSinceNow < -6 * 3600
    guard !hay || forzar || viejos else { return }
    do {
      async let a = Spotify.artistas(p)
      async let c = Spotify.canciones(p)
      let (deArtistas, deCanciones) = try await (a, c)
      guard dentro else { return }
      withAnimation(hay ? Animation.smooth : nil) { (artistas[p], canciones[p]) = (deArtistas, deCanciones) }
      topsDe[p] = .now
      Fotos.comun.anotar(deArtistas)
      TopsGuardados(artistas: artistas, canciones: canciones, de: topsDe).guardar()
      avisoTops = nil
    } catch is CancellationError {
    } catch let e as URLError where e.code == .cancelled {
    } catch {
      avisoTops = error.localizedDescription
    }
    revisarSesion()
  }

  /// Al volver a la app o al tirar hacia abajo: los que ya se han visto, al día.
  func renovarTops(forzar: Bool = false) async {
    for p in Plazo.allCases where artistas[p] != nil { await cargarTops(p, forzar: forzar) }
  }

  /// Mira qué suena mientras la app está delante, sin gastar cuota de más.
  /// `hasta`: solo un rato, con la app recién cerrada.
  func seguirSonando(hasta: Date = .distantFuture) async {
    guard !Demo.activa else { return }
    let cerrada = hasta != .distantFuture
    var primera = !cerrada, parada = false, sonaba = Date.now
    while dentro, !Task.isCancelled, Date.now < hasta {
      var espera = 10.0
      do {
        let nuevo = try await Spotify.sonando()
        guard !Task.isCancelled else { return }
        sonando = nuevo
        if nuevo?.is_playing == true { sonaba = .now }
        espera = EnVivo.espera(
          suena: nuevo?.is_playing == true, queda: nuevo?.item.map { $0.duration_ms - (nuevo?.progress_ms ?? 0) }, callado: Date.now.timeIntervalSince(sonaba))
        // Los pódcast no llevan artistas y no cuentan como música.
        let t = sonando?.item.flatMap { $0.artists?.isEmpty == false ? $0 : nil }
        // Al volver a la app, lo que sonó mientras tanto ya viene en el historial: contarlo aquí lo doblaría.
        // Si solo ha sido un momento (el centro de control, un aviso), se sigue contando.
        if primera, ultimaMirada < .now - 60 { vivo = EnVivo() }
        ultimaMirada = .now
        let acaba = vivo.mira(
          id: t.map { $0.id ?? $0.name }, suena: sonando?.is_playing == true, progreso: sonando?.progress_ms ?? 0, duracion: t?.duration_ms ?? 0, ahora: .now)
        if primera || acaba || ultimaSuma < .now - 20 && vivo.pendiente(.now) > 0 || max(ultimaSuma, alDia) < .now - 900 {
          ultimaSuma = .now
          Task { await sumarUltimas() }
        }
        primera = false
        // Con la app cerrada no se puede volver a poner: no se quita por el hueco entre dos canciones.
        parada = nuevo?.is_playing != true
        if !(cerrada && parada) { await moverIsla(t) }
      } catch Spotify.Fallo.frenado(let libre) {
        espera = max(10, libre.timeIntervalSinceNow)
      } catch {
        revisarSesion()
      }
      try? await Task.sleep(for: .seconds(min(espera, max(0.1, hasta.timeIntervalSinceNow))))
    }
    if cerrada, parada, !Task.isCancelled { await Isla.quitar() }
  }

  /// Al salir a Spotify a cambiar de canción, la Isla se entera: iOS deja seguir unos 30 segundos.
  func seguirAlSalir() async {
    guard Isla.activada, sonando?.is_playing == true else { return }
    let permiso = UIApplication.shared.beginBackgroundTask()
    defer { UIApplication.shared.endBackgroundTask(permiso) }
    await seguirSonando(hasta: .now + 22)
  }

  /// Pone en la Isla Dinámica los minutos de hoy, o la quita si no suena nada.
  private func moverIsla(_ t: Tema?) async {
    guard Isla.activada, let c = cuentas, let t, let s = sonando, s.is_playing else { return await Isla.quitar() }
    let ahora = Date.now, hoy = (c.hoy.dia == Reloj.hoy(ahora).dia ? c.deHoy.ms : 0) + vivo.ms(ahora)
    await Isla.poner(
      titulo: t.name, artista: t.autores, hoy: Double(hoy) / 1000, queda: Double(max(0, t.duration_ms - (s.progress_ms ?? 0))) / 1000)
  }

  /// Lo que hace el iPhone por su cuenta, de vez en cuando, con la app cerrada.
  func segundoPlano() async {
    Refresco.pedir()
    guard dentro else { return }
    await refrescar(forzar: true)
    guard let s = try? await Spotify.sonando() else { return await Isla.quitar() }
    (sonando, vivo) = (s, EnVivo())
    let t = s.item.flatMap { $0.artists?.isEmpty == false ? $0 : nil }
    _ = vivo.mira(id: t.map { $0.id ?? $0.name }, suena: s.is_playing, progreso: s.progress_ms ?? 0, duracion: t?.duration_ms ?? 0, ahora: .now)
    await moverIsla(t)
  }

  // MARK: Playlists

  /// Lee tus playlists. Las que no han cambiado no se vuelven a pedir.
  func cargarPlaylists(forzar: Bool = false) async {
    guard dentro, leyendo == nil, let c = cuentas else { return }
    if Demo.activa {
      let xs = Demo.anadidas(c)
      (anadidas, cruce) = (Anadidas(xs, playlists: 4, hoy: c.hoy), c.historial.cruzar(xs, cuantas: 100))
      return
    }
    guard !faltaPermiso, forzar || playlistsDe < .now - 1800 else { return }
    leyendo = (0, 0)
    defer { leyendo = nil }
    do {
      if usuario == nil { apuntar(try await Spotify.yo()) }
      guard let yo = usuario?.id else { return }
      let xs = try await Biblioteca.anadidas(yo: yo, hoy: c.hoy) { leyendo = ($0, $1) }
      let cruzadas = await Self.cruzar(c.historial, xs.todas)
      guard dentro else { return }
      withAnimation(.smooth) { (anadidas, cruce) = (xs, cruzadas) }
      (avisoPlaylists, playlistsDe) = (nil, .now)
    } catch is CancellationError {
    } catch let e as URLError where e.code == .cancelled {
    } catch {
      avisoPlaylists = error.localizedDescription
      revisarSesion()
    }
  }

  @concurrent private static func cruzar(_ h: Historial, _ xs: [Anadida]) async -> Cruce? { h.cruzar(xs, cuantas: 100) }

  // MARK: Amigos

  func cargarAmigos() async {
    guard dentro, !Demo.activa else { return }
    do {
      amigos = try await Nube.amigos()
      avisoAmigos = nil
    } catch let e as URLError where e.code == .cancelled {
    } catch {
      avisoAmigos = error.localizedDescription
      revisarSesion()
    }
  }

  /// Tus gustos de los últimos seis meses, para compararlos. Los géneros pueden tardar.
  func miTarjeta() async -> Tarjeta? {
    await cargarTops(.medio)
    guard let xs = artistas[.medio], let ts = canciones[.medio], !xs.isEmpty else { return nil }
    let generos = await Generos.comun.de(xs.map(\.id))
    return Tarjeta(
      nombre: usuario?.display_name ?? "", artistas: xs.map { ($0.id, $0.name, generos[$0.id] ?? []) },
      canciones: ts.map { .init(id: $0.id ?? "", nombre: $0.name, artista: $0.artists?.first?.name ?? "") })
  }

  /// Como la web: al abrir Amigos, y como mucho dos veces al día.
  func subirTarjeta() async {
    guard dentro, !Demo.activa, amigos != nil, UserDefaults.standard.double(forKey: "tarjetaSubida") < Date.now.timeIntervalSince1970 - 43_200,
      let t = await miTarjeta(), !Task.isCancelled, (try? await Nube.subir(tarjeta: t)) != nil
    else { return }
    UserDefaults.standard.set(Date.now.timeIntervalSince1970, forKey: "tarjetaSubida")
  }

  func responder(_ p: Peticion, aceptar: Bool) async { await cambiarAmigos { try await Nube.responder(p, aceptar: aceptar) } }

  /// Devuelve si se ha quitado.
  func quitar(_ a: Amigo) async -> Bool { await cambiarAmigos { try await Nube.quitar(amigo: a.id) } }

  func enseniar(minutos: Bool) async {
    amigos?.minutos = minutos
    if await !cambiarAmigos({ try await Nube.enseniar(minutos: minutos) }) { amigos?.minutos = !minutos }
  }

  @discardableResult
  private func cambiarAmigos(_ como: @MainActor () async throws -> Void) async -> Bool {
    do {
      try await como()
      await cargarAmigos()
      return true
    } catch {
      avisoAmigos = error.localizedDescription
      revisarSesion()
      return false
    }
  }
}

/// Para las capturas del simulador: `DEMO_PAQUETE` (un fichero) y `DEMO_AHORA` (ms desde 1970). Solo al depurar.
enum Demo {
  #if DEBUG
    private static let entorno = ProcessInfo.processInfo.environment
    static let paquete = entorno["DEMO_PAQUETE"].flatMap { try? Data(contentsOf: URL(filePath: $0)) }
    static var ahora: Date { entorno["DEMO_AHORA"].flatMap(Double.init).map { Date(timeIntervalSince1970: $0 / 1000) } ?? .now }
    static let pagina = entorno["DEMO_PAGINA"]
    /// El Wrapped que se abre solo: `anio` o el número de un mes de 2025 (0-11).
    static let repaso: Repaso? = entorno["DEMO_REPASO"].flatMap { $0 == "anio" ? .anio(2025) : Int($0).map { .mes(2025 * 12 + $0) } }
    static let compartir = entorno["DEMO_COMPARTIR"] != nil
    static let ajustes = entorno["DEMO_AJUSTES"] != nil
    static var camino: [Ruta] {
      switch entorno["DEMO_RUTA"] {
      case "artista": [.artista(0)]
      case "etapas": [.etapas]
      case "logros": [.logros]
      case "ranking": [.ranking(.todo, deArtistas: false)]
      case "cancion": [.cancion(0)]
      case "edad": [.edad]
      case "batalla": [.batalla]
      case "recientes": [.recientes]
      case "calendario": [.calendario]
      case "olvidados": [.olvidados]
      case "generos": [.generos]
      case "aparatos": [.aparatos(.todo)]
      default: []
      }
    }
    static let pantalla = entorno["DEMO_PANTALLA"].flatMap(Pantalla.init(rawValue:))
    static func generos(_ artista: String) -> [String] {
      ["Quevedo": ["reggaeton", "latin trap"], "ROSALÍA": ["flamenco pop", "reggaeton"], "Bad Bunny": ["latin trap", "reggaeton"],
       "Arctic Monkeys": ["indie rock", "garage rock"], "Björk": ["art pop", "electronic"], "C. Tangana": ["latin pop", "flamenco pop"],
       "Aitana": ["latin pop"], "Myke Towers": ["reggaeton", "latin trap"]][artista.trimmingCharacters(in: .whitespaces)] ?? []
    }
    static func anadidas(_ c: Cuentas) -> [Anadida] {
      let listas = ["Coche", "Fiesta", "Para currar", "De siempre"]
      return c.todo.todasLasCanciones.prefix(70).enumerated().flatMap { n, p in
        (n % 9 == 0 ? [0, 1] : [0]).map { i in
          let k = (n + i) % 4, dias = Double((n * 37 + i * 11) % 1100) + 12
          return Anadida(
            id: nil, titulo: c.titulo(p.indice), artistas: [c.autor(p.indice)], portada: nil, cuando: n % 5 == 4 ? nil : ahora - dias * 86_400, playlist: "\(k)", nombre: listas[k])
        }
      }
    }
  #else
    static let paquete: Data? = nil
    static var ahora: Date { .now }
    static let pantalla: Pantalla? = nil
    static let pagina: String? = nil
    static func generos(_: String) -> [String] { [] }
    static func anadidas(_: Cuentas) -> [Anadida] { [] }
    static let repaso: Repaso? = nil
    static let compartir = false
    static let ajustes = false
    static let camino: [Ruta] = []
  #endif
  static var activa: Bool { paquete != nil }
}
