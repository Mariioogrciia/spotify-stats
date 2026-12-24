import Foundation

/// El código de amigo de un enlace de Escuchas (el de la web o el de la app), o escrito tal cual.
public func codigoDeAmigo(_ texto: String) -> String? {
  let valen = Set("abcdefghijklmnopqrstuvwxyz23456789")
  let t = texto.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  let codigo = t.range(of: "amigo/").map { t[$0.upperBound...].prefix(while: valen.contains) } ?? t[...]
  return codigo.count == 8 && codigo.allSatisfy(valen.contains) ? String(codigo) : nil
}

extension Reloj {
  /// La próxima medianoche. No se suman horas a mano: por la noche se saltaba un día.
  public static func medianoche(tras ahora: Date = .now, calendario: Calendar = .current) -> Date {
    calendario.date(byAdding: .day, value: 1, to: calendario.startOfDay(for: ahora)) ?? ahora + 86_400
  }
}
