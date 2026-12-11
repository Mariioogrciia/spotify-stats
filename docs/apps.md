# Las apps de Android e iOS

Son la misma web (`dist/`) metida en una app nativa con [Capacitor](https://capacitorjs.com) 9. El código nativo está en `android/` e `ios/`, y lo propio de la app en `src/nativo.ts`.

## Cómo se compilan

El workflow `.github/workflows/apps.yml` (pestaña **Actions → Apps (Android e iOS)**):

| Cuándo | Qué sale |
|---|---|
| Cada push a `main` | Android: `escuchas-debug.apk` (y, con el keystore, `escuchas.apk` y `escuchas.aab`) |
| A mano (*Run workflow*) | Android y, si marcas «iOS», el IPA. Con «TestFlight», además lo sube a App Store Connect |
| Al subir una etiqueta `v1.2.0` | Android e iOS con la versión 1.2.0, y el IPA firmado se sube a TestFlight |

Los ficheros salen en la ejecución, abajo del todo, en *Artifacts* (`escuchas-android`, `escuchas-ios`).

En local hace falta Node 24 (lo pide la CLI de Capacitor), Android Studio y, para iOS, un Mac con Xcode:

```sh
npm run build && npx cap sync      # copia dist/ a las dos apps
npx cap open android               # o: npx cap open ios
```

## La entrada con Spotify en la app

En la app, «Entrar con Spotify» abre el navegador del sistema (Custom Tabs en Android, Safari en iOS) y Spotify vuelve a la app por un esquema propio. En el [dashboard de Spotify](https://developer.spotify.com/dashboard), en *Redirect URIs*, añade **tal cual**:

```
com.mariioogrciia.escuchas://callback
```

junto a las que ya tengas de la web. Spotify admite esquemas propios en apps móviles ([su guía](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri)).

## Secretos (Settings → Secrets and variables → Actions)

| Nombre | Para qué | Sin él |
|---|---|---|
| `VITE_SPOTIFY_CLIENT_ID` (variable o secreto) | El Client ID de tu app de Spotify | La app abre, pero no puede entrar |
| `VITE_SYNC_URL` (variable) | La dirección de la nube del historial, p. ej. `https://escuchas.vercel.app/api/sync` | Cada dispositivo guarda su historial por su cuenta |
| `ANDROID_KEYSTORE_BASE64` | El keystore de publicación, en base64 (`base64 -w0 escuchas.jks`) | Solo sale el APK de prueba (debug) |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Las contraseñas y el alias de ese keystore | — |
| `APPSTORE_API_KEY_P8` | El contenido del `.p8` de una clave de API de App Store Connect con rol **Admin** (para que Xcode cree los certificados y perfiles solo) | Sale un IPA **sin firmar** |
| `APPSTORE_KEY_ID`, `APPSTORE_ISSUER_ID` | El Key ID y el Issuer ID de esa clave | — |
| `IOS_TEAM_ID` | El Team ID de tu cuenta de Apple Developer | — |

El keystore se crea una vez y **no se puede perder**: sin él no se pueden publicar actualizaciones en Google Play (salvo con *Play App Signing*, que es lo recomendado).

```sh
keytool -genkeypair -v -keystore escuchas.jks -alias escuchas -keyalg RSA -keysize 2048 -validity 10000
```

## Instalarla en un móvil

- **Android**: descarga `escuchas-debug.apk` (o `escuchas.apk`) en el móvil y ábrelo; pedirá permitir «instalar apps desconocidas».
- **iPhone**: un IPA sin firmar no se instala tal cual. Opciones: firmarlo con tu Apple ID con Sideloadly o AltStore (caduca a los 7 días con una cuenta gratuita), o, con la cuenta de Apple Developer y los secretos de arriba, subirlo a **TestFlight** e instalarlo desde la app TestFlight.

## Para publicarla en las tiendas, para todo el mundo

1. **Spotify** (lo que más frena): en el nivel Personal solo entran la cuenta dueña (Premium) y 5 usuarios dados de alta a mano. Para abrirla a cualquiera hace falta el nivel **Business** de Spotify: empresa registrada, verificación y aprobación de Spotify. Sin eso, las tiendas pueden aprobar la app, pero casi nadie podrá entrar.
2. **Google Play**: cuenta de desarrollador (pago único de 25 USD). Las cuentas personales nuevas tienen que pasar una prueba cerrada con al menos 12 testers durante 14 días antes de publicar.
3. **App Store**: Apple Developer Program (99 USD al año). La app pasa la revisión de Apple; una app que es «solo una web» puede rechazarse (guía 4.2), así que conviene que se sienta nativa.
4. En las dos: **política de privacidad** en una URL pública, iconos y pantalla de inicio propios (`npx @capacitor/assets generate` a partir de un icono de 1024×1024), capturas, la ficha de la tienda y los formularios de datos (*Data safety* en Google, *App Privacy* en Apple). La app no manda datos a ningún servidor propio: todo se queda en el móvil.
5. Las [normas de marca de Spotify](https://developer.spotify.com/documentation/design): no usar «Spotify» en el nombre de la app ni su logo como icono.

El identificador de la app es `com.mariioogrciia.escuchas` (en `capacitor.config.ts`, `android/app/build.gradle` y el proyecto de Xcode). Una vez publicada no se puede cambiar.

## La nube del historial

El diario y lo que subes del zip se guardan en cada dispositivo (IndexedDB). Para tenerlos iguales en el móvil y en el
ordenador, `api/sync.ts` es una función de Vercel que guarda un fichero comprimido por cuenta en un almacén **privado** de
Vercel Blob. No hay usuarios propios: cada petición lleva tu sesión de Spotify y el servidor pregunta a Spotify quién
eres, así que cada cuenta solo lee y borra lo suyo. Al abrir la app (y al volver a ella) se baja, se junta con lo local
y se sube lo que faltaba; borrar el historial lo quita también de la nube.

Para montarla: importa el repo en Vercel, crea un almacén Blob **privado** y conéctalo al proyecto (pone solo
`BLOB_READ_WRITE_TOKEN`), y pon `VITE_SYNC_URL` con `https://<tu-proyecto>.vercel.app/api/sync` en las variables de
GitHub (para las apps) y en las del hosting de la web.
