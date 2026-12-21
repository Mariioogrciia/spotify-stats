// swift-tools-version: 6.0
import PackageDescription

// Los datos y las cuentas de Escuchas, sin pantallas: solo Foundation, para poder probarlo en cualquier sistema.
let package = Package(
  name: "Nucleo",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "Nucleo", targets: ["Nucleo"])],
  targets: [
    .target(name: "Nucleo"),
    .testTarget(name: "NucleoTests", dependencies: ["Nucleo"], resources: [.copy("Datos")]),
  ]
)
