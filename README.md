# spotify-stats

**Escuchas**: tu cartel de Spotify cuando quieras, sin esperar a diciembre.

Es una web sin servidor (Vite + TypeScript, sin framework). Se entra con Spotify mediante PKCE, sin client secret, y todos los datos se quedan en tu navegador.

## Qué hay ya

Esta versión monta el diseño «Panel de festival» ([maquetas en `design/`](design/README.md)) con datos de verdad:

| Parte | De dónde sale | Qué ves |
|---|---|---|
| Entrar | Cuentas de Spotify (PKCE) | La portada, el botón para entrar y avisos claros si algo falla: cuenta sin dar de alta, sin conexión, entrada cancelada o sesión caducada |
| Inicio | Web API (`/me/top`) | Tu nº 1 en grande, del 2 al 10 con sus fotos, tus 5 canciones y los nuevos del mes (en tu top de 4 semanas y no en el del año). Con 4 semanas, 6 meses o 1 año |
| Sonando ahora | Web API (`/me/player`) | Lo que suena, con su portada, su color y la barra que avanza sola; debajo, lo que viene en la cola o, si no se puede, lo que sonó antes. Si no suena nada, lo último que sonó. En escritorio es una tarjeta fija; en el móvil, una barra que se abre en un panel |
| Artistas | Web API (`/me/top/artists`) | Tu nº 1 con sus puestos en los tres periodos, tu cartel hasta el 50 con lo que sube, baja o entra nuevo frente al periodo más largo, los que están en tus tres tops a la vez y tus géneros |
| Canciones | Web API (`/me/top/tracks`) | Tu nº 1 y tu setlist hasta la 50 con lo que se mueve, los artistas que más se repiten en tu top (con su foto, de `/artists/{id}`) y tu top en cifras: duración, artistas distintos, explícitas, estrenos del año y la más antigua |
| Recientes | Web API (`/me/player/recently-played`) | Tus 50 últimas escuchas por días y sesiones (una sesión se corta tras más de 30 min sin música) y, del último día, cuánta música, quién más ha sonado y los minutos de cada hora. Cada canción cuenta lo que sonó: entera o hasta que la pasaste |
| Historial | — | Llega en la próxima versión; de momento la pestaña dice qué traerá y cómo pedir el historial ampliado |

La versión anterior, con todas las pestañas en el diseño oscuro, sigue en el historial de git (`7b9bda9`). El lector del historial descargado (`src/history.ts`) se conserva para la pestaña Historial.

### Paletas

Cartel, Riso, Cobalto y Noche, con su propio fondo. Cada uno elige la suya en el menú de la cuenta (el círculo con la inicial) y se guarda en ese dispositivo. Si nunca se ha elegido, sigue al sistema: oscuro → Noche, claro → Cartel. Un `?paleta=riso` en la dirección la cambia sin guardarla (sirve para capturas).

## Puesta en marcha

1. En <https://developer.spotify.com/dashboard> crea una app y marca «Web API».
2. En *Redirect URIs* añade `http://127.0.0.1:5173/`. Spotify ya no admite `localhost`. Si la publicas, añade también su URL https.
3. `cp .env.example .env.local` y pon tu `VITE_SPOTIFY_CLIENT_ID`.
4. `npm install && npm run dev` y abre <http://127.0.0.1:5173/>.

Permisos que pide: `user-read-private`, `user-top-read`, `user-read-recently-played`, `user-read-currently-playing` y `user-read-playback-state` (este último, para la cola).

## Pruebas

`pruebas/spotify-simulado.cjs` prueba la app compilada contra un Spotify simulado. Comprueba:
- la entrada con PKCE (que el verifier case con el challenge);
- la renovación del token, una sola aunque fallen varias peticiones a la vez;
- los errores de la API: cuenta sin acceso, cuota agotada, límite de ritmo y sin red;
- los estados de «Sonando ahora», el cambio de periodo, las paletas, el teclado, los nombres larguísimos y que nada se salga de la pantalla del móvil;
- Artistas y Canciones: lo que sube y baja frente al otro periodo, los géneros, los repetidos, las cifras, los tops de 50 con «Ver los 50» y que cada top se pida una sola vez;
- Recientes: los días y las sesiones, la canción que se pasa a los 40 s (cuenta solo lo que sonó) y los minutos por hora. Estas pruebas fijan la fecha del navegador para que «Hoy» y «Ayer» salgan siempre igual.

Usa los datos de prueba de las maquetas, y las capturas llevan la etiqueta «DATOS SIMULADOS».

```sh
VITE_SPOTIFY_CLIENT_ID=prueba npm run build && npm run preview   # en otra terminal
node pruebas/spotify-simulado.cjs                                # capturas en pruebas/capturas
```

Necesita Playwright con Chromium (`npm i -D playwright && npx playwright install chromium`, si no lo tienes).

## Código

- `src/main.ts`: arranque, pestañas y sesión.
- `src/auth.ts`: PKCE y tokens.
- `src/api.ts`: la Web API, con reintentos y errores.
- `src/shell.ts`: cabecera, menú de la cuenta y pestañas.
- `src/sonando.ts`: «Sonando ahora».
- `src/views/`: Entrar, Inicio, Artistas, Canciones, Recientes, avisos y la pestaña que llegará (`pronto.ts`). Lo que comparten (fotos, filas, esperas, el periodo, lo que se mueve) está en `piezas.ts`.
- `src/graficos.ts`: columnas y barras de un solo tono, con su tabla gemela («Ver como tabla») y un tooltip que funciona con ratón y con teclado.
- `src/store.ts`: el estado y la caché de peticiones (cada top se pide una vez; Recientes se vuelve a pedir pasado un minuto).
- `src/paleta.ts`, `src/color.ts` y `src/fit.ts`: paletas, color sacado de la portada y textos grandes que tienen que caber.
- `src/css/`: la base y el panel de las maquetas, más lo propio de la app (`app.css`).

## Límites de Spotify (2026)

En el nivel Personal, la cuenta dueña de la app tiene que ser Premium y como mucho hay 5 usuarios más, que se añaden en *User Management* del dashboard. Una cuenta sin dar de alta ve el aviso «Tu cuenta aún no tiene acceso».

Cada desarrollador puede tener hasta 25 apps, y las cuotas se cuentan por cuenta de desarrollador. Si se agotan, la app avisa y no reintenta.

Para abrirla a cualquiera hace falta el nivel Business: empresa registrada, verificación y aprobación de Spotify. Algunos campos o endpoints pueden llegar recortados; si una sección da 403, es por eso, y la app lo dice en esa sección.

## Publicarla

`npm run build` genera `dist/`, que sirve en cualquier hosting estático (Vercel, Netlify, GitHub Pages). Si va en una subcarpeta: `BASE_PATH=/spotify-stats/ npm run build`. Pon `VITE_SPOTIFY_CLIENT_ID` en las variables de entorno del hosting y añade la URL final a las Redirect URIs.
