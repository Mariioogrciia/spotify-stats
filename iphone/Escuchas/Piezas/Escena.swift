import CoreMotion
import Nucleo
import RealityKit
import SwiftUI

/// Lo que hace una pieza en cada fotograma, con los segundos desde que empezó la escena.
typealias Bucle = @MainActor (Float) -> Void

/// Lo que se ve en 3D en una página: las piezas y desde dónde se miran.
struct Cuadro {
  let id: String
  /// Lo que se ve de ancho, en metros de la escena.
  var ancho: Float = 1.42
  /// Cuánto se mira desde arriba, en radianes.
  var picado: Float = 0.12
  /// Radianes por segundo. A cero, en vez de girar se balancea.
  var giro: Float = 0
  let montar: @MainActor (Entity) -> [Bucle]
}

/// La escena 3D del Wrapped. Es una sola para todas las páginas: crear otra en cada una era lo que lo atascaba.
struct Escena: View {
  let motor: Motor, cuadro: Cuadro?
  @Environment(\.accessibilityReduceMotion) private var quieto

  var body: some View {
    RealityView { content in
      content.camera = .virtual
      content.add(motor.camara)
      for (fuerza, sitio) in [(3200, [0.8, 1.6, 2.2]), (1400, [-1.8, 0.2, 1.4])] as [(Float, SIMD3<Float>)] {
        let luz = DirectionalLight()
        luz.light.intensity = fuerza
        luz.look(at: .zero, from: sitio, relativeTo: nil)
        content.add(luz)
      }
      content.add(motor.raiz)
      motor.poner(cuadro, quieto: quieto)
      motor.suscripcion = content.subscribe(to: SceneEvents.Update.self) { [motor] e in motor.avanzar(Float(e.deltaTime)) }
    } update: { _ in
      motor.poner(cuadro, quieto: quieto)
    }
    .onAppear { if !quieto { motor.sensor.startDeviceMotionUpdates() } }
    .onDisappear {
      motor.sensor.stopDeviceMotionUpdates()
      motor.suscripcion = nil
    }
    .allowsHitTesting(false).accessibilityHidden(true)
  }
}

@MainActor
final class Motor {
  fileprivate let raiz = Entity(), camara = PerspectiveCamera(), sensor = CMMotionManager()
  fileprivate var suscripcion: EventSubscription?

  private typealias Montado = (grupo: Entity, bucles: [Bucle])
  /// Las páginas ya montadas: al pasar a la siguiente, todo está hecho.
  private var montados: [String: Montado] = [:]
  private var puesto: String?, bucles: [Bucle] = [], parado = false
  private var picado: Float = 0, giro: Float = 0
  private var angulo: Float = 0, impulso: Float = 0, tiempo: Float = 0
  private var ladeo = SIMD2<Float>.zero

  init() {
    camara.camera.fieldOfViewOrientation = .horizontal
    camara.camera.fieldOfViewInDegrees = 30
  }

  /// Monta una página antes de que haga falta.
  func preparar(_ c: Cuadro?) { if let c { _ = montado(c) } }

  private func montado(_ c: Cuadro) -> Montado {
    if let ya = montados[c.id] { return ya }
    let grupo = Entity(), x = (grupo, c.montar(grupo))
    montados[c.id] = x
    return x
  }

  fileprivate func poner(_ c: Cuadro?, quieto: Bool) {
    parado = quieto
    guard c?.id != puesto else { return }
    puesto = c?.id
    raiz.children.removeAll()
    (bucles, angulo, impulso, tiempo) = ([], 0, 0, 0)
    guard let c else { return }
    let x = montado(c)
    (bucles, picado, giro) = (x.bucles, c.picado, quieto ? 0 : c.giro)
    camara.position = [0, 0, c.ancho / (2 * tan(.pi / 12))]
    raiz.addChild(x.grupo)
    avanzar(0)
  }

  func empujar(_ puntos: Float) {
    angulo += puntos * 0.01
    impulso = puntos * 0.35
  }

  fileprivate func avanzar(_ dt: Float) {
    guard !bucles.isEmpty else { return }
    // Un tirón al cargar no puede comerse la entrada.
    let dt = min(dt, 1 / 20)
    tiempo += dt
    // Con «Reducir movimiento», todo sale ya en su sitio y quieto.
    for b in bucles { b(parado ? 60 : tiempo) }
    impulso *= exp(-2.2 * dt)
    angulo += (giro + impulso) * dt
    // Sin giro propio, tras empujarla vuelve sola a mirar de frente.
    if giro == 0 { angulo *= exp(-0.9 * dt) }
    if let g = sensor.deviceMotion?.gravity {
      let meta = SIMD2<Float>(Float(g.x) * 0.5, (Float(g.y) + 0.8) * 0.35)
      ladeo += (meta - ladeo) * min(1, dt * 6)
    }
    let vaiven = giro == 0 && !parado ? sin(tiempo * 0.9) * 0.28 : 0
    raiz.orientation = simd_quatf(angle: picado + ladeo.y, axis: [1, 0, 0]) * simd_quatf(angle: angulo + vaiven + ladeo.x, axis: [0, 1, 0])
  }
}

/// Las piezas de las escenas.
@MainActor
enum Pieza {
  static func material(_ color: Color, brillo: Float = 0.6) -> PhysicallyBasedMaterial {
    var m = PhysicallyBasedMaterial()
    m.baseColor = .init(tint: UIColor(color))
    m.roughness = .init(floatLiteral: 0.45)
    m.clearcoat = .init(floatLiteral: brillo)
    return m
  }

  /// Una vista pintada, para pegarla en una o varias láminas. Si no se puede pintar, queda el color de reserva.
  struct Estampa { let pintura: PhysicallyBasedMaterial, proporcion: Float }

  static func estampa(_ vista: some View, puntos: CGSize, reserva: Color) -> Estampa {
    let pintor = ImageRenderer(content: vista.frame(width: puntos.width, height: puntos.height))
    pintor.scale = 2
    var m = material(reserva, brillo: 0.8)
    if let imagen = pintor.cgImage, let textura = try? TextureResource(image: imagen, options: .init(semantic: .color)) {
      m.baseColor = .init(texture: .init(textura))
    }
    return Estampa(pintura: m, proporcion: Float(puntos.height / puntos.width))
  }

  static func lamina(_ e: Estampa, ancho: Float, esquina: Float) -> ModelEntity {
    ModelEntity(mesh: .generatePlane(width: ancho, height: ancho * e.proporcion, cornerRadius: esquina), materials: [e.pintura])
  }

  /// Una figura maciza a partir de su silueta: dos caras y el canto.
  static func maciza(_ forma: Forma, radio: Float, grosor: Float) -> MeshResource {
    let borde = forma.puntos.map { $0 * radio }, n = borde.count, z = grosor / 2
    var sitios: [SIMD3<Float>] = [], normales: [SIMD3<Float>] = [], caras: [UInt32] = []
    for lado in [Float(1), -1] {
      let c = UInt32(sitios.count)
      sitios.append([0, 0, z * lado * 1.6])
      sitios += borde.map { [$0.x, $0.y, z * lado] }
      normales.append([0, 0, lado])
      normales += borde.map { simd_normalize([$0.x / radio * 0.35, $0.y / radio * 0.35, lado]) }
      for i in 0..<n {
        let a = c + 1 + UInt32(i), b = c + 1 + UInt32((i + 1) % n)
        caras += lado > 0 ? [c, a, b] : [c, b, a]
      }
    }
    let c = UInt32(sitios.count)
    for i in 0..<n {
      let d = borde[(i + 1) % n] - borde[(i + n - 1) % n], fuera = simd_normalize(SIMD3<Float>(d.y, -d.x, 0) + [0, 1e-6, 0])
      sitios += [[borde[i].x, borde[i].y, z], [borde[i].x, borde[i].y, -z]]
      normales += [fuera, fuera]
      let a = c + UInt32(2 * i), b = c + UInt32(2 * ((i + 1) % n))
      caras += [a, a + 1, b, b, a + 1, b + 1]
    }
    var d = MeshDescriptor()
    d.positions = .init(sitios)
    d.normals = .init(normales)
    d.primitives = .triangles(caras)
    return (try? MeshResource.generate(from: [d])) ?? .generateSphere(radius: radio)
  }

  /// De 0 a 1 pasándose un poco, como algo que cae en su sitio.
  private static func entra(_ t: Float, _ desde: Float, _ dura: Float) -> Float {
    let x = min(1, max(0, (t - desde) / dura)) - 1
    return 1 + 2.4 * x * x * x + 1.4 * x * x
  }

  /// Figuras del mes dando vueltas alrededor, o saliendo despedidas desde el centro.
  static func satelites(_ forma: Forma, _ color: Color, cuantos: Int, radio: Float, estallan: Bool = false, en raiz: Entity) -> Bucle {
    let malla = maciza(forma, radio: 0.065, grosor: 0.03), pintura = material(color, brillo: 1)
    let xs = (0..<cuantos).map { _ in ModelEntity(mesh: malla, materials: [pintura]) }
    for x in xs { raiz.addChild(x) }
    return { t in
      for (i, x) in xs.enumerated() {
        let f = Float(i), a = 2 * .pi * f / Float(cuantos)
        if estallan {
          let v = (t * 0.35 + f * 0.37).truncatingRemainder(dividingBy: 1)
          x.position = [cos(a) * v * radio * 1.5, sin(a) * v * radio * 1.5, (v - 0.4) * 0.6]
          x.scale = .init(repeating: max(0.001, sin(v * .pi) * 1.4))
        } else {
          let g = a + t * 0.7
          x.position = [cos(g) * radio, sin(g * 2 + f) * 0.1, sin(g) * radio]
          x.scale = .init(repeating: max(0.001, entra(t, 0.1 * f, 0.6)))
        }
        x.orientation = .init(angle: t * 1.6 + f, axis: simd_normalize([0.3, 1, 0.2]))
      }
    }
  }

  /// La figura del mes, enorme, girando.
  static func figura(_ forma: Forma, _ color: Color, en raiz: Entity) -> Bucle {
    let x = ModelEntity(mesh: maciza(forma, radio: 0.4, grosor: 0.16), materials: [material(color, brillo: 1)])
    raiz.addChild(x)
    return { t in
      let e = entra(t, 0, 0.9)
      x.scale = .init(repeating: max(0.001, e * (1 + 0.04 * sin(t * 2.4))))
      x.orientation = .init(angle: (1 - e) * 5 + sin(t * 0.8) * 0.75, axis: [0, 1, 0])
    }
  }

  /// La funda del Wrapped con el disco asomando, que no deja de girar.
  static func discoConFunda(_ repaso: Repaso, foto: UIImage?, en raiz: Entity) -> Bucle {
    let grupo = Entity(), color = Mundo.de(repaso).fondo(1)
    let caja = ModelEntity(mesh: .generateBox(width: 0.8, height: 0.8, depth: 0.03, cornerRadius: 0.008), materials: [material(color.a)])
    let puntos = CGSize(width: 300, height: 300)
    let delante = lamina(estampa(Funda(repaso: repaso), puntos: puntos, reserva: color.a), ancho: 0.8, esquina: 0.008)
    delante.position.z = 0.016
    let detras = lamina(estampa(Funda(repaso: repaso, detras: true), puntos: puntos, reserva: color.a), ancho: 0.8, esquina: 0.008)
    detras.position.z = -0.016
    detras.orientation = .init(angle: .pi, axis: [0, 1, 0])
    let disco = disco(foto: foto, color: color.acento, galleta: 0.36)
    for x in [caja, delante, detras, disco] as [Entity] { grupo.addChild(x) }
    raiz.addChild(grupo)
    return { t in
      let sale = entra(t, 0.5, 1.1)
      grupo.position = [-0.16 * sale, 0.03 * sin(t * 1.4), 0]
      grupo.scale = .init(repeating: max(0.001, entra(t, 0, 0.7)))
      disco.transform = Transform(rotation: .init(angle: -t * 1.4, axis: [0, 0, 1]), translation: [0.34 * sale, 0, 0])
    }
  }

  private static func disco(foto: UIImage?, color: Color, galleta: Double) -> Entity {
    let disco = Entity()
    let vinilo = ModelEntity(mesh: .generateCylinder(height: 0.012, radius: 0.375), materials: [material(.fijo(0x0D0D10), brillo: 1)])
    vinilo.orientation = .init(angle: .pi / 2, axis: [1, 0, 0])
    disco.addChild(vinilo)
    let dibujo = estampa(CaraDisco(color: color, foto: foto, galleta: galleta), puntos: .init(width: 300, height: 300), reserva: .noche)
    for (z, vuelta) in [(0.0065, 0), (-0.0065, Float.pi)] as [(Float, Float)] {
      let cara = lamina(dibujo, ancho: 0.75, esquina: 0.375)
      cara.position.z = z
      cara.orientation = .init(angle: vuelta, axis: [0, 1, 0])
      disco.addChild(cara)
    }
    return disco
  }

  /// Letras o cifras macizas: caen girando de una en una y luego siguen bailando, cada una a su compás.
  static func letras(_ texto: String, color: Color, ancho: Float, baile: Int, en raiz: Entity) -> Bucle {
    let letra = UIFont.systemFont(ofSize: 1, weight: .black, width: .compressed)
    let anchos = texto.map { Float((String($0) as NSString).size(withAttributes: [.font: letra]).width) }
    let grupo = Entity(), total = anchos.reduce(0, +), pintura = material(color, brillo: 1)
    raiz.addChild(grupo)
    grupo.scale = .init(repeating: min(ancho / max(total, 0.1), 0.95))
    var x = -total / 2, ejes: [(Entity, SIMD3<Float>)] = []
    for (i, c) in texto.enumerated() {
      let malla = MeshResource.generateText(String(c), extrusionDepth: 0.24, font: letra)
      let pieza = ModelEntity(mesh: malla, materials: [pintura]), eje = Entity(), centro = malla.bounds.center
      // Cada una gira sobre su propio centro.
      pieza.position = [-centro.x, 0, -centro.z]
      eje.addChild(pieza)
      grupo.addChild(eje)
      ejes.append((eje, [x + centro.x, -0.36, 0]))
      x += anchos[i]
    }
    return { t in
      for (i, (eje, sitio)) in ejes.enumerated() {
        let f = Float(i), e = entra(t, 0.16 * f, 0.7), pulso = t * 2.6 - f * 0.6
        // El baile empieza cuando ya han caído todas.
        let ganas = min(1, max(0, t - 0.16 * Float(ejes.count) - 0.6))
        var p = sitio + [0, (1 - e) * 1.6, 0], giro = (1 - e) * 4
        switch baile {
        case 0: p.y += ganas * 0.09 * max(0, sin(pulso))
        case 1: giro += ganas * 0.5 * sin(pulso)
        default:
          // De vez en cuando, una vuelta entera por turnos.
          let v = (t * 0.45 - f * 0.12).truncatingRemainder(dividingBy: 2)
          giro += ganas * (v > 0 && v < 0.5 ? (1 - cos(v * 2 * .pi)) * .pi : 0)
        }
        eje.transform = Transform(scale: .init(repeating: max(0.001, min(1, e))), rotation: .init(angle: giro, axis: [0, 1, 0]), translation: p)
      }
    }
  }

  /// Una torre por día: en corona, en cuadrícula o en escalera de caracol. Suben una tras otra y laten como un ecualizador.
  static func dias(_ minutos: [Int], modo: Int, color: Color, destaca: Color, base: Color, en raiz: Entity) -> Bucle {
    let n = max(1, minutos.count), maximo = Float(max(1, minutos.max() ?? 1)), grupo = Entity()
    raiz.addChild(grupo)
    grupo.position.y = -0.12
    let malla = MeshResource.generateBox(size: 1), normal = material(color, brillo: 1), alta = material(destaca, brillo: 1)
    let columnas = n > 62 ? 31 : 7, filas = (n + columnas - 1) / columnas, celda = 0.98 / Float(max(columnas, filas))
    if modo == 0 {
      let suelo = ModelEntity(mesh: .generateCylinder(height: 0.02, radius: 0.6), materials: [material(base, brillo: 1)])
      suelo.position.y = -0.01
      grupo.addChild(suelo)
    } else if modo == 1 {
      let suelo = ModelEntity(
        mesh: .generateBox(width: celda * Float(columnas) + 0.06, height: 0.03, depth: celda * Float(filas) + 0.06, cornerRadius: 0.01), materials: [material(base, brillo: 1)])
      suelo.position.y = -0.015
      grupo.addChild(suelo)
    } else {
      let eje = ModelEntity(mesh: .generateCylinder(height: 0.86, radius: 0.045), materials: [material(base, brillo: 1)])
      eje.position.y = 0.08
      grupo.addChild(eje)
    }
    let torres = minutos.enumerated().map { i, m -> (Entity, Transform, Float) in
      let torre = Entity(), cuerpo = ModelEntity(mesh: malla, materials: [Float(m) == maximo ? alta : normal])
      torre.addChild(cuerpo)
      grupo.addChild(torre)
      let f = Float(i), parte = Float(m) / maximo
      switch modo {
      case 0:
        cuerpo.position.y = 0.5
        let a = 2 * .pi * f / Float(n), grosor = min(0.075, 2 * .pi * 0.5 / Float(n) * 0.72)
        return (torre, Transform(scale: [grosor, 1, 0.1], rotation: .init(angle: a, axis: [0, 1, 0]), translation: [0.5 * sin(a), 0, 0.5 * cos(a)]), 0.012 + 0.5 * parte)
      case 1:
        cuerpo.position.y = 0.5
        let x = (Float(i % columnas) - Float(columnas - 1) / 2) * celda, z = (Float(i / columnas) - Float(filas - 1) / 2) * celda
        return (torre, Transform(scale: [celda * 0.78, 1, celda * 0.78], translation: [x, 0, z]), 0.012 + 0.5 * parte)
      default:
        // Los peldaños salen hacia fuera, así que lo que crece es el largo. Entre uno y otro queda aire.
        cuerpo.position.z = 0.5
        let vueltas: Float = 1.5, a = 2 * .pi * vueltas * f / Float(n)
        let alto = min(0.05, 0.8 / Float(n) * 0.72)
        return (torre, Transform(scale: [0.13, alto, 1], rotation: .init(angle: a, axis: [0, 1, 0]), translation: [0, -0.32 + 0.8 * f / Float(n), 0]), 0.06 + 0.5 * parte)
      }
    }
    return { t in
      for (i, (torre, reposo, largo)) in torres.enumerated() {
        let f = Float(i) / Float(n)
        let v = max(0.001, largo * entra(t, 1.4 * f, 0.6) * (1 + 0.14 * sin(t * 3.2 - f * 14)))
        var x = reposo
        if modo == 2 { x.scale.z = v } else { x.scale.y = v }
        torre.transform = x
      }
    }
  }

  /// El artista: un cromo, un cubo con su foto en cada cara o un disco con la foto impresa.
  static func artista(_ nombre: String, _ detalle: String, foto: UIImage?, modo: Int, color: Color, en raiz: Entity) -> Bucle {
    let grupo = Entity()
    raiz.addChild(grupo)
    switch modo {
    case 0:
      let tamano = CGSize(width: 260, height: 364), ancho: Float = 0.86
      grupo.addChild(ModelEntity(mesh: .generateBox(width: ancho * 0.985, height: ancho * 1.38, depth: 0.024, cornerRadius: 0.01), materials: [material(.amarillo, brillo: 1)]))
      let delante = lamina(estampa(CaraCromo(nombre: nombre, detalle: detalle, foto: foto, color: color), puntos: tamano, reserva: color), ancho: ancho, esquina: 0.05)
      delante.position.z = 0.013
      let detras = lamina(estampa(DorsoCromo(), puntos: tamano, reserva: .noche), ancho: ancho, esquina: 0.05)
      detras.position.z = -0.013
      detras.orientation = .init(angle: .pi, axis: [0, 1, 0])
      grupo.addChild(delante)
      grupo.addChild(detras)
      return { t in
        let e = entra(t, 0, 1.2)
        // Cada ocho segundos da una vuelta y enseña el dorso.
        let v = (t - 5).truncatingRemainder(dividingBy: 8), extra: Float = t > 5 && v < 1.6 ? (1 - cos(v / 1.6 * .pi)) * .pi : 0
        grupo.transform = Transform(
          scale: .init(repeating: max(0.001, e)), rotation: .init(angle: (1 - e) * 6 + extra, axis: [0, 1, 0]), translation: [0, 0.02 * sin(t * 1.5), 0])
      }
    case 1:
      let l: Float = 0.66
      grupo.addChild(ModelEntity(mesh: .generateBox(size: l * 0.985, cornerRadius: 0.02), materials: [material(color, brillo: 1)]))
      let dibujo = estampa(Retrato(foto: foto, inicial: nombre), puntos: .init(width: 260, height: 260), reserva: color)
      for i in 0..<6 {
        let cara = lamina(dibujo, ancho: l * 0.93, esquina: 0.03)
        let giro = i < 4 ? simd_quatf(angle: Float(i) * .pi / 2, axis: [0, 1, 0]) : simd_quatf(angle: i == 4 ? -.pi / 2 : .pi / 2, axis: [1, 0, 0])
        cara.orientation = giro
        cara.position = giro.act([0, 0, l / 2 + 0.001])
        grupo.addChild(cara)
      }
      return { t in
        let e = entra(t, 0, 1)
        grupo.transform = Transform(
          scale: .init(repeating: max(0.001, e)),
          rotation: simd_quatf(angle: 0.32 + 0.12 * sin(t), axis: [1, 0, 0]) * simd_quatf(angle: t * 0.75 + (1 - e) * 5, axis: [0, 1, 0]), translation: [0, 0.03 * sin(t * 1.7), 0])
      }
    default:
      let x = disco(foto: foto, color: color, galleta: 0.8)
      x.scale = .init(repeating: 1.35)
      grupo.addChild(x)
      return { t in
        let e = entra(t, 0, 1)
        x.orientation = .init(angle: -t * 1.2, axis: [0, 0, 1])
        grupo.transform = Transform(
          scale: .init(repeating: max(0.001, e)), rotation: simd_quatf(angle: -0.35, axis: [1, 0, 0]) * simd_quatf(angle: (1 - e) * 5, axis: [0, 1, 0]), translation: .zero)
      }
    }
  }
}
