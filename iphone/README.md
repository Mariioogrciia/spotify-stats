# Escuchas para iPhone

App nativa en SwiftUI, sin web dentro. Pide iOS 26, por Liquid Glass.

- `Nucleo/`: leer la nube y hacer las cuentas, sin pantallas. Sus pruebas comparan el resultado con el de la web, con los datos de `Datos-origen/generar.mjs` y, para la afinidad con los amigos, los de `Datos-origen/tarjetas.mjs`.
- `Escuchas/`: la app. `Siri/Atajos.swift` tiene las frases de Siri.
- `Widgets/`: minutos, últimas escuchas y calendario para la pantalla de inicio, los de la pantalla de bloqueo y el Centro de control. Las portadas se las deja la app ya reducidas (`Comun/Escaparate.swift`): un widget no las descarga.
- `Comun/`: lo que comparten la app y los widgets.

La app lee el historial de la nube, y solo lo sube o lo borra si tú se lo pides («Borrar todos mis datos», en Cuenta). Al abrir Amigos sube tu tarjeta de gustos, como la web.

Biblioteca pide `user-library-read` y `user-follow-read`. Quien entró antes de que existiera sigue con sus playlists, y en Me gusta, Álbumes y Artistas se le pide aceptarlos una vez.

Usa el mismo identificador y la misma Redirect URI (`com.mariioogrciia.escuchas://callback`) que la app anterior, así que la sustituye al instalarla.

Spotify retira el permiso a los seis meses. Entonces la app no borra nada: enseña lo guardado y pide volver a entrar (`Modelo.caducada`). Si entra otra cuenta, lo de la anterior se borra del iPhone antes de seguir.

El enlace de un amigo (`…/#amigo/<código>`) lleva a la web. Allí, en un iPhone, hay un botón que abre la app con `com.mariioogrciia.escuchas://amigo/<código>`. Que el enlace abra la app directamente pide un dominio asociado, y un IPA sin firmar no puede llevarlo.

## Compilar

En un Mac con Xcode 26 y XcodeGen: `cd iphone && xcodegen && open Escuchas.xcodeproj`, y poner `SPOTIFY_CLIENT_ID` en los ajustes del proyecto.

Sin Mac, lo hace GitHub (`.github/workflows/iphone.yml`) con cada subida a la rama `app-iphone-nativa` que toque esta carpeta: pasa las pruebas, saca capturas en el simulador y deja un IPA sin firmar.

Los widgets reciben los datos por un App Group. Si al firmar el IPA por fuera se pierde ese permiso, la app funciona, pero los widgets salen vacíos.
