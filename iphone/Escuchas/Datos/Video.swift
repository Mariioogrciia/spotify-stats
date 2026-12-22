import AVFoundation
import Nucleo
import SwiftUI

/// El Wrapped en un vídeo vertical para historias: las piezas se pintan una vez y se mueven fotograma a fotograma.
enum Video {
  enum Fallo: Error { case noEscribe }

  /// En puntos; a escala 3 sale a 1080 × 1920.
  static let ancho: CGFloat = 360, alto: CGFloat = 640, escala: CGFloat = 3
  static let porSegundo = 30

  /// Una pieza ya pintada. `CGImage` no cambia nunca, así que se puede pasar de un hilo a otro.
  struct Capa: @unchecked Sendable {
    enum Entrada { case abajo, lado, escala }
    /// Con más de una, pasan seguidas durante el primer segundo: el contador.
    let imagenes: [CGImage]
    /// La esquina de arriba a la izquierda.
    let x: CGFloat, y: CGFloat
    var entra = 0.0, modo = Entrada.abajo
    /// Vueltas por segundo, y puntos por segundo que baja sin parar.
    var giro = 0.0, cae: CGFloat = 0
  }

  struct Toma: @unchecked Sendable { let fondo: CGImage, capas: [Capa], dura: Double }

  private struct Renglon { let titulo: String, detalle: String, foto: UIImage? }

  // MARK: Montaje

  @MainActor private static func foto(_ v: some View, ancho: CGFloat, alto: CGFloat? = nil) -> CGImage? {
    let r = ImageRenderer(content: v.frame(width: ancho, height: alto, alignment: .leading).fixedSize(horizontal: false, vertical: alto == nil).dynamicTypeSize(.large))
    r.scale = escala
    return r.cgImage
  }

  @MainActor static func tomas(_ repaso: Repaso, _ d: DatosRepaso) async -> [Toma] {
    let c = d.cuentas, r = d.resumen, m = Mundo.de(repaso)
    let artistas = Array(r.todosLosArtistas.prefix(5)), canciones = Array(r.todasLasCanciones.prefix(5))
    var caras: [UIImage?] = [], portadas: [UIImage?] = []
    for a in artistas { caras.append(await Fotos.comun.retrato(c, a.indice)) }
    for p in canciones {
      let id = c.historial.canciones[p.indice].id
      portadas.append(id.isEmpty ? nil : await Fotos.comun.imagen(await Fotos.comun.portada(id)))
    }

    func grande(_ t: String, _ n: CGFloat, _ f: Mundo.Fondo, color: Color? = nil, lineas: Int = 1) -> some View {
      Text(t).font(.system(size: n, weight: .black)).fontWidth(.compressed).lineLimit(lineas).minimumScaleFactor(0.3).foregroundStyle(color ?? f.letra)
    }
    func normal(_ t: String, _ f: Mundo.Fondo, _ n: CGFloat = 20, lineas: Int = 3) -> some View {
      Text(t).font(.system(size: n, weight: .semibold)).lineLimit(lineas).foregroundStyle(f.letra)
    }
    func capa(_ v: some View, _ x: CGFloat, _ y: CGFloat, ancho: CGFloat = 308, alto: CGFloat? = nil, entra: Double, _ modo: Capa.Entrada = .abajo, giro: Double = 0) -> [Capa] {
      foto(v, ancho: ancho, alto: alto).map { [Capa(imagenes: [$0], x: x, y: y, entra: entra, modo: modo, giro: giro)] } ?? []
    }
    /// Las figuras del mes, que no dejan de caer por detrás.
    func lluvia(_ f: Mundo.Fondo) -> [Capa] {
      (0..<9).flatMap { i -> [Capa] in
        let lado = CGFloat(22 + i * 11 % 34)
        let figura = Canvas { g, t in
          g.translateBy(x: t.width / 2, y: t.height / 2)
          g.scaleBy(x: t.width / 2.2, y: t.height / 2.2)
          g.fill(m.forma.trazo, with: .color(f.acento.opacity(0.4)))
        }
        guard let x = foto(figura, ancho: lado, alto: lado) else { return [] }
        return [Capa(imagenes: [x], x: CGFloat(i * 137 % 340), y: CGFloat(i * 211 % 640), entra: -1, giro: i % 2 == 0 ? 0.12 : -0.1, cae: CGFloat(26 + i * 17 % 40))]
      }
    }
    func toma(_ pagina: Int, _ dura: Double, _ capas: (Mundo.Fondo) -> [[Capa]]) -> Toma? {
      let f = m.fondo(pagina)
      return foto(LinearGradient(colors: [f.a, f.b], startPoint: .topLeading, endPoint: .bottomTrailing), ancho: ancho, alto: alto)
        .map { Toma(fondo: $0, capas: lluvia(f) + capas(f).flatMap(\.self), dura: dura) }
    }
    func lista(_ titulo: String, _ f: Mundo.Fondo, _ filas: [Renglon], redondas: Bool) -> [Capa] {
      var capas = capa(grande(titulo, 54, f), 26, 84, entra: 0.2)
      for (n, x) in filas.enumerated() {
        let fila = HStack(spacing: 14) {
          grande("\(n + 1)", 44, f, color: f.acento).frame(width: 26)
          Retrato(foto: x.foto, inicial: x.titulo).frame(width: 66, height: 66).clipShape(.rect(cornerRadius: redondas ? 33 : 8))
          VStack(alignment: .leading, spacing: 0) {
            grande(x.titulo, 26, f)
            normal(x.detalle, f, 14, lineas: 1)
          }
        }
        capas += capa(fila, 26, 166 + CGFloat(n) * 82, entra: 0.45 + 0.16 * Double(n), .lado)
      }
      return capas
    }

    func cifra(_ v: Int, _ nombre: String, _ n: Int, _ f: Mundo.Fondo) -> [Capa] {
      let fila = HStack(alignment: .firstTextBaseline, spacing: 10) { grande(v.formatted(), 64, f, color: f.acento); normal(nombre, f, 24) }
      return capa(fila, 26, 262 + CGFloat(n) * 76, entra: 0.4 + 0.15 * Double(n), .lado)
    }

    var xs: [Toma?] = []
    xs.append(toma(0, 2.6) { f in
      [
        capa(CaraDisco(color: f.acento, foto: nil), 96, 112, ancho: 250, alto: 250, entra: 0.5, .lado, giro: 0.4),
        capa(Funda(repaso: repaso).clipShape(.rect(cornerRadius: 6)), 26, 104, ancho: 264, alto: 264, entra: 0.1, .escala),
        capa(grande("Mi Wrapped", 76, f), 26, 420, entra: 0.6),
        capa(normal(m.lema, f), 26, 506, entra: 0.8),
      ]
    })
    xs.append(toma(1, 3.2) { f in
      let cifras = (1...24).compactMap { i -> CGImage? in
        // Va frenando hasta la cifra de verdad.
        let parte: Double = 1 - pow(1 - Double(i) / 24, 3)
        let va = i == 24 ? r.minutos : Int(Double(r.minutos) * parte)
        return foto(grande(va.formatted(), 150, f, color: f.acento).frame(maxWidth: .infinity, alignment: .leading), ancho: 308, alto: 170)
      }
      return [
        capa(normal("He escuchado", f, 24), 26, 184, entra: 0.1),
        cifras.isEmpty ? [] : [Capa(imagenes: cifras, x: 26, y: 214, entra: 0.2)],
        capa(grande("minutos de música", 46, f), 26, 380, entra: 0.6),
        capa(normal("en \(repaso.nombre)", f, 24), 26, 438, entra: 0.8),
      ]
    })
    if let a = artistas.first {
      let cifras = "\(a.minutos.enHoras) y \(a.veces.formatted()) reproducciones"
      xs.append(toma(2, 3.2) { f in
        [
          capa(CaraDisco(color: f.acento, foto: caras[0], galleta: 0.62), 30, 84, ancho: 300, alto: 300, entra: 0.1, .escala, giro: 0.12),
          capa(normal("Mi número uno", f, 24), 26, 410, entra: 0.5),
          capa(grande(c.artista(a), 84, f, color: f.acento), 26, 438, entra: 0.65),
          capa(normal(cifras, f), 26, 536, entra: 0.85),
        ]
      })
    }
    if artistas.count > 1 {
      let filas = zip(artistas, caras).map { p, cara in Renglon(titulo: c.artista(p), detalle: p.minutos.enHoras, foto: cara) }
      xs.append(toma(3, 3.6) { f in [lista("Mis artistas", f, filas, redondas: true)] })
    }
    if canciones.count > 1 {
      let filas = zip(canciones, portadas).map { p, portada in
        Renglon(titulo: c.titulo(p.indice), detalle: "\(c.autor(p.indice)) · \(p.veces.formatted()) \(p.veces == 1 ? "vez" : "veces")", foto: portada)
      }
      xs.append(toma(4, 3.6) { f in [lista("Mis canciones", f, filas, redondas: false)] })
    }
    xs.append(toma(5, 2.8) { f in
      let creditos = HStack(spacing: 6) { normal("Datos de", f, 13); Image("Spotify").resizable().scaledToFit().frame(height: 20) }
      return [
        capa(grande("ESCUCHAS.", 88, f), 26, 150, entra: 0.1, .escala),
        cifra(r.artistas, "artistas", 0, f), cifra(r.canciones, "canciones", 1, f), cifra(d.novedades.count, "descubrimientos", 2, f),
        capa(creditos, 26, 560, entra: 0.9),
      ]
    })
    return xs.compactMap(\.self)
  }

  // MARK: Fotogramas

  @concurrent static func escribir(_ tomas: [Toma], avance: @escaping @MainActor @Sendable (Double) -> Void) async throws -> URL {
    let url = URL.temporaryDirectory.appending(path: "wrapped-\(UUID().uuidString).mp4")
    let w = try AVAssetWriter(outputURL: url, fileType: .mp4)
    let an = Int(ancho * escala), al = Int(alto * escala)
    let entrada = AVAssetWriterInput(
      mediaType: .video,
      outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: an, AVVideoHeightKey: al,
        AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 10_000_000],
      ])
    let adaptador = AVAssetWriterInputPixelBufferAdaptor(
      assetWriterInput: entrada,
      sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: an, kCVPixelBufferHeightKey as String: al,
      ])
    w.add(entrada)
    guard w.startWriting() else { throw w.error ?? Fallo.noEscribe }
    w.startSession(atSourceTime: .zero)
    do {
      let total = tomas.reduce(0) { $0 + Int($1.dura * Double(porSegundo)) }
      var n = 0
      for (k, t) in tomas.enumerated() {
        for i in 0..<Int(t.dura * Double(porSegundo)) {
          try Task.checkCancellation()
          while !entrada.isReadyForMoreMediaData {
            guard w.status == .writing else { throw w.error ?? Fallo.noEscribe }
            try await Task.sleep(for: .milliseconds(4))
          }
          guard let deposito = adaptador.pixelBufferPool, let lienzo = pintado(deposito, t, k > 0 ? tomas[k - 1] : nil, Double(i) / Double(porSegundo)),
            adaptador.append(lienzo, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: CMTimeScale(porSegundo)))
          else { throw w.error ?? Fallo.noEscribe }
          n += 1
          if n % 10 == 0 { await avance(Double(n) / Double(total)) }
        }
      }
      entrada.markAsFinished()
      await w.finishWriting()
      guard w.status == .completed else { throw w.error ?? Fallo.noEscribe }
      return url
    } catch {
      if w.status == .writing { w.cancelWriting() }
      try? FileManager.default.removeItem(at: url)
      throw error
    }
  }

  private static func pintado(_ deposito: CVPixelBufferPool, _ t: Toma, _ antes: Toma?, _ s: Double) -> CVPixelBuffer? {
    var b: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, deposito, &b) == kCVReturnSuccess, let b else { return nil }
    CVPixelBufferLockBaseAddress(b, [])
    defer { CVPixelBufferUnlockBaseAddress(b, []) }
    guard
      let c = CGContext(
        data: CVPixelBufferGetBaseAddress(b), width: Int(ancho * escala), height: Int(alto * escala), bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
    else { return nil }
    c.interpolationQuality = .low
    c.scaleBy(x: escala, y: escala)
    // Cada toma empuja a la anterior hacia arriba.
    let pasa = CGFloat(1 - pow(1 - min(1, s / 0.45), 3)) * alto
    if let antes, pasa < alto {
      pintar(antes, antes.dura + s, en: c, sube: pasa)
      pintar(t, s, en: c, sube: pasa - alto)
    } else {
      pintar(t, s, en: c, sube: 0)
    }
    return b
  }

  /// `sube`: cuánto se desplaza todo hacia arriba. Core Graphics cuenta la y desde abajo.
  private static func pintar(_ t: Toma, _ s: Double, en c: CGContext, sube: CGFloat) {
    c.saveGState()
    defer { c.restoreGState() }
    c.translateBy(x: 0, y: sube)
    c.draw(t.fondo, in: CGRect(x: 0, y: 0, width: ancho, height: alto))
    for x in t.capas {
      let lleva = s - x.entra
      guard lleva > 0 else { continue }
      let p = min(1, lleva / 0.6), llega = CGFloat(1 + 2.2 * pow(p - 1, 3) + 1.2 * pow(p - 1, 2))
      let i = min(x.imagenes.count - 1, Int(lleva * Double(x.imagenes.count))), imagen = x.imagenes[i]
      let w = CGFloat(imagen.width) / escala, h = CGFloat(imagen.height) / escala
      var izquierda = x.x, arriba = x.y
      if x.cae > 0 { arriba = (arriba + x.cae * CGFloat(s)).truncatingRemainder(dividingBy: alto + h) - h }
      switch x.modo {
      case .abajo: arriba += (1 - llega) * 70
      case .lado: izquierda += (1 - llega) * 180
      case .escala: break
      }
      c.saveGState()
      c.setAlpha(min(1, p * 2))
      c.translateBy(x: izquierda + w / 2, y: alto - arriba - h / 2)
      if x.modo == .escala { c.scaleBy(x: 0.5 + 0.5 * llega, y: 0.5 + 0.5 * llega) }
      if x.giro != 0 { c.rotate(by: -CGFloat(s * x.giro) * 2 * .pi) }
      c.draw(imagen, in: CGRect(x: -w / 2, y: -h / 2, width: w, height: h))
      c.restoreGState()
    }
  }
}
