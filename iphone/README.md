# Escuchas para iPhone

App nativa en SwiftUI, sin web dentro. Pide iOS 26, por Liquid Glass.

- `Nucleo/`: leer la nube y hacer las cuentas, sin pantallas. Sus pruebas comparan el resultado con el de la web, con los datos de `Datos-origen/generar.mjs`.
- `Escuchas/`: la app. `Siri/Atajos.swift` tiene las frases de Siri.
- `Widgets/`: inicio, pantalla de bloqueo y Centro de control.
- `Comun/`: lo que comparten la app y los widgets.

El historial de la nube solo se lee: la app nunca lo sube ni lo borra. Usa el mismo identificador y la misma Redirect URI (`com.mariioogrciia.escuchas://callback`) que la app anterior, así que la sustituye al instalarla.

## Compilar

En un Mac con Xcode 26 y XcodeGen: `cd iphone && xcodegen && open Escuchas.xcodeproj`, y poner `SPOTIFY_CLIENT_ID` en los ajustes del proyecto.

Sin Mac, lo hace GitHub (`.github/workflows/iphone.yml`) con cada subida a la rama `app-iphone-nativa` que toque esta carpeta: pasa las pruebas, saca capturas en el simulador y deja un IPA sin firmar.

Los widgets reciben los datos por un App Group. Si al firmar el IPA por fuera se pierde ese permiso, la app funciona, pero los widgets salen vacíos.
