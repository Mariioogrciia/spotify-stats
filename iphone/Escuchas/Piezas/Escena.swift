import CoreMotion
import Nucleo
import RealityKit
import SwiftUI

/// Una escena 3D de verdad: gira sola, se mueve con el dedo y se inclina un poco al mover el iPhone.
struct Escena: View {
  /// Lo que se ve de ancho, en metros de la escena.
  var ancho: Float = 1.4
  /// Cuánto se mira desde arriba, en radianes.
  var picado: Float = 0.12
  /// Radianes por segundo. A cero, en vez de girar se balancea.
  var giro: Float = 0
  let montar: @MainActor (Entity) -> Void

  @Environment(\.accessibilityReduceMotion) private var quieto
  @State private var motor = Motor()
  @State private var antes = 0.0

  var body: some View {
    RealityView { content in
      content.camera = .virtual
      let camara = PerspectiveCamera()
      camara.camera.fieldOfViewOrientation = .horizontal
      camara.camera.fieldOfViewInDegrees = 30
      camara.position = [0, 0, ancho / (2 * tan(.pi / 12))]
      content.add(camara)
      for (fuerza, sitio) in [(3200, [0.8, 1.6, 2.2]), (1400, [-1.8, 0.2, 1.4])] as [(Float, SIMD3<Float>)] {
        let luz = DirectionalLight()
        luz.light.intensity = fuerza
        luz.look(at: .zero, from: sitio, relativeTo: nil)
        content.add(luz)
      }
      motor.preparar(picado: picado, giro: quieto ? 0 : giro, balanceo: quieto ? 0 : 0.28)
      // Primero a la escena: fuera de ella las animaciones no corren.
      content.add(motor.raiz)
      montar(motor.raiz)
      motor.suscripcion = content.subscribe(to: SceneEvents.Update.self) { [motor] e in motor.avanzar(Float(e.deltaTime)) }
    }
    .contentShape(.rect)
    .gesture(
      DragGesture(minimumDistance: 12)
        .onChanged { g in
          motor.empujar(Float(g.translation.width - antes))
          antes = g.translation.width
        }
        .onEnded { _ in antes = 0 }
    )
    .onAppear { if !quieto { motor.sensor.startDeviceMotionUpdates() } }
    .onDisappear { motor.sensor.stopDeviceMotionUpdates() }
    .accessibilityHidden(true)
  }
}

@MainActor
private final class Motor {
  let raiz = Entity()
  let sensor = CMMotionManager()
  var suscripcion: EventSubscription?

  private var picado: Float = 0, giro: Float = 0, balanceo: Float = 0
  private var angulo: Float = 0, impulso: Float = 0, tiempo: Float = 0
  private var ladeo = SIMD2<Float>.zero

  func preparar(picado: Float, giro: Float, balanceo: Float) {
    (self.picado, self.giro, self.balanceo) = (picado, giro, balanceo)
  }

  func empujar(_ puntos: Float) {
    angulo += puntos * 0.01
    impulso = puntos * 0.35
  }

  func avanzar(_ dt: Float) {
    tiempo += dt
    impulso *= exp(-2.2 * dt)
    angulo += (giro + impulso) * dt
    // Sin giro propio, tras empujarla vuelve sola a mirar de frente.
    if giro == 0 { angulo *= exp(-0.9 * dt) }
    if let g = sensor.deviceMotion?.gravity {
      let meta = SIMD2<Float>(Float(g.x) * 0.5, (Float(g.y) + 0.8) * 0.35)
      ladeo += (meta - ladeo) * min(1, dt * 6)
    }
    let vaiven = giro == 0 ? sin(tiempo * 0.9) * balanceo : 0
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

  /// Pinta una vista en una lámina. Si no se puede, la lámina queda del color de reserva.
  static func lamina(_ vista: some View, puntos: CGSize, ancho: Float, esquina: Float, reserva: Color) -> ModelEntity {
    let alto = ancho * Float(puntos.height / puntos.width)
    let pintor = ImageRenderer(content: vista.frame(width: puntos.width, height: puntos.height))
    pintor.scale = 3
    var m = material(reserva, brillo: 0.8)
    if let imagen = pintor.cgImage, let textura = try? TextureResource(image: imagen, options: .init(semantic: .color)) {
      m.baseColor = .init(texture: .init(textura))
    }
    return ModelEntity(mesh: .generatePlane(width: ancho, height: alto, cornerRadius: esquina), materials: [m])
  }

  /// La funda del Wrapped con el disco asomando.
  static func discoConFunda(_ repaso: Repaso, foto: UIImage?, en raiz: Entity) {
    let grupo = Entity()
    grupo.position.x = -0.16
    let caja = ModelEntity(mesh: .generateBox(width: 0.8, height: 0.8, depth: 0.03, cornerRadius: 0.008), materials: [material(repaso.color)])
    let delante = lamina(Funda(repaso: repaso), puntos: .init(width: 300, height: 300), ancho: 0.8, esquina: 0.008, reserva: repaso.color)
    delante.position.z = 0.016
    let detras = lamina(Funda(repaso: repaso, detras: true), puntos: .init(width: 300, height: 300), ancho: 0.8, esquina: 0.008, reserva: repaso.color)
    detras.position.z = -0.016
    detras.orientation = .init(angle: .pi, axis: [0, 1, 0])

    let disco = Entity()
    let vinilo = ModelEntity(mesh: .generateCylinder(height: 0.012, radius: 0.375), materials: [material(Color(claro: 0x0D0D10, oscuro: 0x0D0D10), brillo: 1)])
    vinilo.orientation = .init(angle: .pi / 2, axis: [1, 0, 0])
    disco.addChild(vinilo)
    for (z, vuelta) in [(0.0065, 0), (-0.0065, Float.pi)] as [(Float, Float)] {
      let cara = lamina(CaraDisco(color: repaso.sobreColor, foto: foto), puntos: .init(width: 300, height: 300), ancho: 0.75, esquina: 0.375, reserva: .noche)
      cara.position.z = z
      cara.orientation = .init(angle: vuelta, axis: [0, 1, 0])
      disco.addChild(cara)
    }
    for x in [caja, delante, detras, disco] as [Entity] { grupo.addChild(x) }
    raiz.addChild(grupo)
    // El disco sale de la funda rodando.
    disco.move(
      to: Transform(rotation: .init(angle: -1.6, axis: [0, 0, 1]), translation: [0.34, 0, 0]), relativeTo: grupo, duration: 1.6, timingFunction: .easeInOut)
  }

  /// Un número en letras macizas que entran girando de una en una.
  static func numero(_ texto: String, color: Color, ancho: Float, en raiz: Entity) {
    let letra = UIFont.systemFont(ofSize: 1, weight: .black, width: .compressed)
    let anchos = texto.map { Float((String($0) as NSString).size(withAttributes: [.font: letra]).width) }
    let grupo = Entity(), total = anchos.reduce(0, +)
    let escala = min(ancho / max(total, 0.1), 0.95)
    // Antes de mover nada: lo que no está en la escena no se anima.
    raiz.addChild(grupo)
    var x = -total / 2
    for (i, c) in texto.enumerated() {
      let malla = MeshResource.generateText(String(c), extrusionDepth: 0.22, font: letra)
      let pieza = ModelEntity(mesh: malla, materials: [material(color, brillo: 1)])
      // Cada cifra gira sobre su propio centro.
      let eje = Entity(), centro = malla.bounds.center
      pieza.position = [-centro.x, 0, -centro.z]
      eje.addChild(pieza)
      let sitio = SIMD3<Float>(x + centro.x, -0.36, 0)
      eje.transform = Transform(scale: .init(repeating: 0.01), rotation: .init(angle: -.pi, axis: [0, 1, 0]), translation: sitio - [0, 0.7, 0])
      grupo.addChild(eje)
      eje.move(to: Transform(translation: sitio), relativeTo: grupo, duration: 0.7 + 0.22 * Double(i), timingFunction: .easeOut)
      x += anchos[i]
    }
    grupo.scale = .init(repeating: escala)
  }

  /// Una torre por día, puestas en corona como los surcos de un disco. La más alta va en `destaca`.
  static func corona(_ minutos: [Int], color: Color, destaca: Color, base: Color, en raiz: Entity) {
    let maximo = Float(max(1, minutos.max() ?? 1)), radio: Float = 0.5
    let suelo = ModelEntity(mesh: .generateCylinder(height: 0.02, radius: radio + 0.1), materials: [material(base, brillo: 1)])
    suelo.position.y = -0.01
    let grupo = Entity()
    raiz.addChild(grupo)
    grupo.position.y = -0.12
    grupo.addChild(suelo)
    let malla = MeshResource.generateBox(size: 1, cornerRadius: 0)
    let paso = 2 * Float.pi / Float(max(minutos.count, 1))
    let normal = material(color), alta = material(destaca, brillo: 1)
    for (i, m) in minutos.enumerated() {
      let torre = Entity(), cuerpo = ModelEntity(mesh: malla, materials: [Float(m) == maximo ? alta : normal])
      cuerpo.position.y = 0.5
      torre.addChild(cuerpo)
      let a = paso * Float(i), alto = 0.012 + 0.5 * Float(m) / maximo
      let grosor = min(0.075, paso * radio * 0.72)
      var t = Transform(rotation: .init(angle: a, axis: [0, 1, 0]), translation: [radio * sin(a), 0, radio * cos(a)])
      t.scale = [grosor, 0.001, 0.1]
      torre.transform = t
      grupo.addChild(torre)
      t.scale.y = alto
      torre.move(to: t, relativeTo: grupo, duration: 0.6 + 1.4 * Double(i) / Double(minutos.count), timingFunction: .easeOut)
    }
  }

  /// El cromo de un artista: entra dando la vuelta.
  static func cromo(_ nombre: String, _ detalle: String, foto: UIImage?, color: Color, en raiz: Entity) {
    let cromo = Entity(), tamano = CGSize(width: 260, height: 364)
    let ancho: Float = 0.86, alto = ancho * 1.4
    cromo.addChild(ModelEntity(mesh: .generateBox(width: ancho, height: alto, depth: 0.024, cornerRadius: 0.01), materials: [material(.amarillo, brillo: 1)]))
    let delante = lamina(CaraCromo(nombre: nombre, detalle: detalle, foto: foto, color: color), puntos: tamano, ancho: ancho, esquina: 0.05, reserva: color)
    delante.position.z = 0.013
    let detras = lamina(DorsoCromo(), puntos: tamano, ancho: ancho, esquina: 0.05, reserva: .noche)
    detras.position.z = -0.013
    detras.orientation = .init(angle: .pi, axis: [0, 1, 0])
    cromo.addChild(delante)
    cromo.addChild(detras)
    // 180° y no 360°: entre dos posturas se va siempre por el camino corto.
    cromo.transform = Transform(scale: .init(repeating: 0.4), rotation: .init(angle: .pi * 0.98, axis: [0, 1, 0]), translation: [0, -0.5, 0])
    raiz.addChild(cromo)
    cromo.move(to: Transform.identity, relativeTo: raiz, duration: 1.3, timingFunction: .easeOut)
  }
}
