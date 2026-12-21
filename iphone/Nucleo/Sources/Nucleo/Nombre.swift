import Foundation

/// Clave de un nombre: mismas letras, sin invisibles, espacios simples y sin mayúsculas (igual que src/nombre.ts).
public func claveNombre(_ s: String) -> String {
  let visibles = s.precomposedStringWithCompatibilityMapping.unicodeScalars.filter { $0.properties.generalCategory != .format }
  return String(String.UnicodeScalarView(visibles))
    .split(whereSeparator: \.isWhitespace)
    .joined(separator: " ")
    .lowercased()
}

/// Sin tildes, para que «rosalia» encuentre a ROSALÍA.
public func llano(_ s: String) -> String {
  let sinMarcas = claveNombre(s).decomposedStringWithCanonicalMapping.unicodeScalars.filter {
    switch $0.properties.generalCategory {
    case .nonspacingMark, .spacingMark, .enclosingMark: false
    default: true
    }
  }
  return String(String.UnicodeScalarView(sinMarcas))
}
